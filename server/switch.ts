import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { nowISO } from '../src/lib/date';
import { platformTx, shopTx } from './db';
import { HttpError } from './errors';
import { body, email, hostOf, ipOf, pass, type Env } from './http';
import { checkPassword, guardLogin, hashToken, newId, newToken } from './security';
import { requireAccount, startSession } from './session';
import { addShopLog, type Account } from './shopdata';
import { normalizeSubdomain, urlFor } from './tenants';

const me = async (c: Context<Env, any, any>) => {
  const t = c.var.target;
  if (t.kind !== 'shop') throw new HttpError(404, 'Không tìm thấy.');
  return shopTx(t.shop.id, (q) => requireAccount(q, c));
};
type Linked = { shop_id: string; account_id: string; name: string; subdomain: string; color: string | null; email: string; ok: boolean };
/** Các tài khoản đã được chính người này chứng minh là của mình (nhập đúng mật khẩu ở cả hai shop). */
const linked = (person: string) => platformTx((q) => q.query<Linked>(
  `select a.shop_id, a.id as account_id, s.name, s.subdomain, s.branding->>'color' as color, a.email, (a.active and a.password_hash is not null and s.status = 'active') as ok
   from accounts a join shops s on s.id = a.shop_id where a.person_id = $1 order by s.name`, [person]));

export const switchRoutes = new Hono<Env>()
  .get('/shops', async (c) => {
    const a = await me(c);
    return c.json({ shops: (await linked(a.person_id)).map((x) => ({ shopId: x.shop_id, accountId: x.account_id, name: x.name, subdomain: x.subdomain, color: x.color, email: x.email, available: x.ok, current: x.shop_id === a.shop_id && x.account_id === a.id })) });
  })
  .post('/link', async (c) => {
    const a = await me(c);
    const v = await body(c, z.object({ subdomain: z.string().max(100), email, password: pass }));
    const sub = normalizeSubdomain(v.subdomain);
    const [shop] = await platformTx((q) => q.query<{ id: string; status: string }>('select id, status from shops where subdomain = $1', [sub]));
    // Không nói rõ sai ở đâu, để không dò được shop hay email nào tồn tại
    const found = await guardLogin(shop?.id ?? `none|${sub}`, v.email, ipOf(c), async () => {
      const [x] = shop ? await shopTx(shop.id, (q) => q.query<Account>('select * from accounts where email = $1', [v.email])) : [];
      return (await checkPassword(v.password, x?.password_hash)) && x.active && shop.status === 'active' ? x : null;
    }).catch((e) => { throw e instanceof HttpError && e.code === 'bad_login' ? new HttpError(422, 'Địa chỉ shop, email hoặc mật khẩu không đúng.') : e; });
    if (found.must_change) throw new HttpError(422, 'Tài khoản ở shop đó đang dùng mật khẩu tạm. Hãy đăng nhập shop đó và đổi mật khẩu trước.');
    await platformTx((q) => q.query('update accounts set person_id = $1 where person_id = $2', [a.person_id, found.person_id]));
    return c.json({ ok: true });
  })
  .post('/unlink', async (c) => {
    const a = await me(c); const v = await body(c, z.object({ shopId: z.string().max(100), accountId: z.string().max(100) }));
    await platformTx((q) => q.query('update accounts set person_id = $1 where shop_id = $2 and id = $3 and person_id = $4', [newId('person'), v.shopId, v.accountId, a.person_id]));
    return c.json({ ok: true });
  })
  .post('/switch', async (c) => {
    const a = await me(c); const v = await body(c, z.object({ shopId: z.string().max(100), accountId: z.string().max(100) }));
    const to = (await linked(a.person_id)).find((x) => x.shop_id === v.shopId && x.account_id === v.accountId);
    if (!to) throw new HttpError(403, 'Bạn không có tài khoản đã liên kết ở shop này.', 'forbidden');
    if (!to.ok) throw new HttpError(403, 'Shop đang bị khóa hoặc tài khoản của bạn ở đó đã bị khóa.', 'forbidden');
    const ticket = newToken();
    await platformTx(async (q) => {
      await q.query('delete from switch_tickets where expires_at < now()');
      await q.query(`insert into switch_tickets (ticket_hash, shop_id, account_id, expires_at) values ($1, $2, $3, now() + interval '60 seconds')`, [hashToken(ticket), to.shop_id, to.account_id]);
    });
    // Vé nằm sau dấu # nên không đi vào log của máy chủ hay proxy
    return c.json({ url: `${urlFor(to.subdomain, hostOf(c))}/#ve=${ticket}` });
  })
  .post('/ticket', async (c) => {
    const t = c.var.target; const v = await body(c, z.object({ ticket: z.string().max(200) }));
    if (t.kind !== 'shop') throw new HttpError(404, 'Không tìm thấy.');
    const [x] = await platformTx((q) => q.query<{ shop_id: string; account_id: string; ok: boolean }>('delete from switch_tickets where ticket_hash = $1 returning shop_id, account_id, expires_at > now() as ok', [hashToken(v.ticket)]));
    const bad = () => new HttpError(401, 'Lượt chuyển shop đã hết hạn. Hãy đăng nhập.', 'bad_ticket');
    if (!x?.ok || x.shop_id !== t.shop.id) throw bad();
    await shopTx(t.shop.id, async (q) => {
      // Kiểm tra lại ở shop đích: tài khoản có thể vừa bị khóa
      const [a] = await q.query<Account>('select * from accounts where id = $1 and active', [x.account_id]);
      if (!a) throw bad();
      await startSession(q, c, t.shop.id, a.id);
      await addShopLog(q, t.shop.id, { userId: a.id, action: 'login', entity: 'user', entityId: a.id, summary: `${a.name} chuyển sang từ shop khác`, at: nowISO() });
    });
    return c.json({ ok: true });
  });
