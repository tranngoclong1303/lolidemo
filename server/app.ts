import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { z } from 'zod';
import { config } from './config';
import { getCommand } from '../src/domain/commands';
import { CommandError, allowed } from '../src/domain/commands/core';
import { CatalogError } from '../src/domain/catalog';
import { RentalError } from '../src/domain/rental/actions';
import { rentalNow } from '../src/domain/rental/core';
import { roleName } from '../src/domain/permissions';
import { nowISO } from '../src/lib/date';
import { accountRoutes } from './accounts';
import { keepOldUsers, readBackup } from './backup';
import { shopTx } from './db';
import { demoAccounts, demoShops, ensureDemo } from './demo';
import { HttpError } from './errors';
import { body, email, hostOf, ipOf, siteOf, parse, pass, type Env } from './http';
import { platformRoutes, platformMe } from './platform';
import { checkPassword, guardLogin, hashPassword, hashToken, requireStrong } from './security';
import { clearToken, currentAccount, readToken, requireAccount, startSession } from './session';
import { addShopLog, loadShop, lockShop, saveShop, type Account } from './shopdata';
import { switchRoutes } from './switch';
import { baseFor, resolveHost, urlFor, type Shop } from './tenants';
import { makeCan, patchOf, viewFor } from './view';

export const app = new Hono<Env>();
const brandOf = (s: Shop) => ({ name: s.name, subdomain: s.subdomain, ...s.branding });
const shopOf = (c: { var: Env['Variables'] }): Shop => { const t = c.var.target; if (t.kind !== 'shop') throw new HttpError(404, 'Không tìm thấy.'); return t.shop; };

app.onError((e, c) => {
  if (e instanceof HttpError) return c.json({ error: e.message, code: e.code }, e.status);
  console.error('[api]', c.req.method, c.req.path, e);
  return c.json({ error: 'Máy chủ gặp lỗi, thao tác chưa được lưu. Hãy thử lại.', code: 'server' }, 500);
});
app.notFound((c) => c.json({ error: 'Không tìm thấy.', code: 'not_found' }, 404));

app.use('/api/*', compress());
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  if (config.demo) await ensureDemo();
  if (c.req.path === '/api/health') return c.json({ ok: true });
  if (c.req.method !== 'GET') {
    // Các shop là subdomain của cùng tên miền nên SameSite chưa đủ; yêu cầu ghi phải đến từ đúng địa chỉ của shop này
    const origin = c.req.header('origin');
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== hostOf(c) || (config.https && new URL(origin).protocol !== 'https:')) throw new HttpError(403, 'Yêu cầu đến từ địa chỉ khác nên bị từ chối.', 'bad_origin');
    if (!c.req.header('content-type')?.startsWith('application/json')) throw new HttpError(400, 'Chỉ nhận dữ liệu JSON.');
  }
  c.set('target', await resolveHost(hostOf(c), siteOf(c)));
  await next();
});
app.use('/api/*', bodyLimit({ maxSize: 40 * 1024 * 1024, onError: () => { throw new HttpError(413, 'Dữ liệu gửi lên quá lớn.'); } }));

/** Trang web hỏi: địa chỉ này là gì, và ai đang đăng nhập. */
app.get('/api/context', async (c) => {
  const t = c.var.target; const base = baseFor(hostOf(c));
  const adminUrl = urlFor(config.adminSubdomain, hostOf(c));
  if (t.kind === 'root') return c.json({ kind: 'root', base, demo: config.demo ? { shops: (await demoShops()).map((s) => ({ name: s.name, color: s.branding.color, url: urlFor(s.subdomain, hostOf(c)) })), adminUrl } : undefined });
  if (t.kind === 'platform') return c.json({ kind: 'platform', base, rootUrl: urlFor('', hostOf(c)), ...(await platformMe(c)) });
  if (t.kind === 'notfound') return c.json({ kind: 'notfound', subdomain: t.subdomain, base, rootUrl: urlFor('', hostOf(c)) });
  if (t.shop.status === 'locked') return c.json({ kind: 'locked', shop: brandOf(t.shop) });
  if (t.kind === 'moved') return c.json({ kind: 'moved', shop: brandOf(t.shop), url: urlFor(t.shop.subdomain, hostOf(c)) });
  const me = await shopTx(t.shop.id, (q) => currentAccount(q, c));
  return c.json({ kind: 'shop', base, shop: brandOf(t.shop), me: me && { id: me.id, name: me.name, email: me.email, mustChange: me.must_change }, demo: config.demo && t.shop.is_demo ? await demoAccounts(t.shop) : undefined });
});

app.route('/api/platform', platformRoutes);

// ---------- Từ đây trở xuống chỉ dành cho địa chỉ của một shop đang hoạt động ----------
const shop = new Hono<Env>();
shop.use('*', async (c, next) => {
  const t = c.var.target;
  if (t.kind === 'shop' && t.shop.status === 'locked') throw new HttpError(403, 'Shop đang bị khóa.', 'shop_locked');
  shopOf(c);
  await next();
});

shop.post('/auth/login', async (c) => {
  const s = shopOf(c); const v = await body(c, z.object({ email, password: pass }));
  const a = await guardLogin(s.id, v.email, ipOf(c), async () => {
    const [found] = await shopTx(s.id, (q) => q.query<Account>('select * from accounts where email = $1', [v.email]));
    return (await checkPassword(v.password, found?.password_hash)) ? found : null;
  });
  if (!a.active) throw new HttpError(403, 'Tài khoản này đã bị khóa. Liên hệ quản lý của shop.', 'account_locked');
  await shopTx(s.id, async (q) => { await startSession(q, c, s.id, a.id); await addShopLog(q, s.id, { userId: a.id, action: 'login', entity: 'user', entityId: a.id, summary: `${a.name} đăng nhập`, at: nowISO() }); });
  return c.json({ mustChange: a.must_change });
});
shop.post('/auth/logout', async (c) => {
  const token = readToken(c, 'shop');
  if (token) await shopTx(shopOf(c).id, (q) => q.query('delete from sessions where token_hash = $1', [hashToken(token)]));
  clearToken(c, 'shop');
  return c.json({ ok: true });
});
shop.post('/auth/password', async (c) => {
  const s = shopOf(c); const v = await body(c, z.object({ current: pass, next: pass }));
  const me = await shopTx(s.id, (q) => requireAccount(q, c, true));
  requireStrong(v.next, me.email);
  if (v.next === v.current) throw new HttpError(422, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
  await guardLogin(`pw|${s.id}`, me.email, ipOf(c), async () => (await checkPassword(v.current, me.password_hash)) || null).catch((e) => { throw e instanceof HttpError && e.code === 'bad_login' ? new HttpError(422, 'Mật khẩu hiện tại không đúng.') : e; });
  const hash = await hashPassword(v.next);
  await shopTx(s.id, async (q) => {
    await q.query('update accounts set password_hash = $1, must_change = false where id = $2', [hash, me.id]);
    // Đăng xuất mọi thiết bị khác rồi cấp phiên mới cho thiết bị này
    await q.query('delete from sessions where account_id = $1', [me.id]);
    await startSession(q, c, s.id, me.id);
    await addShopLog(q, s.id, { userId: me.id, action: 'update', entity: 'user', entityId: me.id, summary: `${me.name} đổi mật khẩu`, at: nowISO() });
  });
  return c.json({ ok: true });
});
shop.route('/auth', switchRoutes);
shop.route('/users', accountRoutes);

shop.get('/state', async (c) => {
  const since = Number(c.req.query('since') ?? 0);
  return shopTx(shopOf(c).id, async (q) => {
    const me = await requireAccount(q, c);
    const [{ version }] = await q.query<{ version: number }>('select version from shops');
    if (version === since) return c.json({ version, unchanged: true });
    return c.json({ version, me: me.id, state: viewFor((await loadShop(q)).db, me.id) });
  });
});

/** Cửa duy nhất để ghi dữ liệu nghiệp vụ. Shop, người làm, vai trò và thời điểm đều do server tự xác định. */
shop.post('/command', async (c) => {
  const s = shopOf(c);
  const v = await body(c, z.object({ name: z.string().max(60), args: z.unknown(), version: z.number().optional() }));
  const command = getCommand(v.name);
  if (!command) throw new HttpError(404, 'Thao tác không tồn tại.');
  return shopTx(s.id, async (q) => {
    const version = await lockShop(q);
    const me = await requireAccount(q, c);
    const loaded = await loadShop(q);
    const can = makeCan(loaded.db, me.id);
    // Kiểm tra quyền trước khi xét nội dung, để người không có quyền không dò được gì qua thông báo lỗi
    const need = typeof command.need === 'function' ? null : command.need;
    const deny = () => { throw new HttpError(403, `Vai trò ${roleName(loaded.db, me.role_id)} không được làm việc này.`, 'forbidden'); };
    if (need && !allowed(need, can)) deny();
    const args = parse(command.input, v.args ?? {});
    if (typeof command.need === 'function' && !allowed(command.need(args), can)) deny();
    const draft = structuredClone(loaded.db);
    let result: unknown;
    try { result = command.run(draft, { userId: me.id, now: rentalNow(draft), can }, args); } catch (e) {
      if (e instanceof CommandError || e instanceof RentalError || e instanceof CatalogError) throw e.message.startsWith('Không tìm thấy') ? new HttpError(404, e.message, 'not_found') : new HttpError(422, e.message, 'rejected');
      throw e;
    }
    await saveShop(q, s.id, { db: draft, saved: loaded.saved });
    // Tài khoản nằm ở bảng riêng; lệnh duy nhất chạm tới là xóa chi nhánh, chuyển nơi làm việc của nhân viên
    for (const u of draft.users) {
      const branches = JSON.stringify(u.branchIds);
      if (branches !== JSON.stringify(loaded.db.users.find((x) => x.id === u.id)?.branchIds)) await q.query('update accounts set branch_ids = $1::jsonb where id = $2', [branches, u.id]);
    }
    const after = viewFor(draft, me.id);
    return c.json({ result: result ?? null, version: version + 1, ...(v.version === version ? { patch: patchOf(viewFor(loaded.db, me.id), after) } : { state: after }) });
  });
});

/** Khôi phục từ bản sao lưu: chỉ Chủ shop, giữ nguyên tài khoản đăng nhập và nhật ký. */
shop.post('/restore', async (c) => {
  const s = shopOf(c); const v = await body(c, z.object({ backup: z.unknown() }));
  await shopTx(s.id, async (q) => {
    await lockShop(q);
    const me = await requireAccount(q, c);
    if (me.role_id !== 'role_admin') throw new HttpError(403, 'Chỉ Chủ shop được khôi phục dữ liệu.', 'forbidden');
    const next = readBackup(v.backup);
    const { db, saved } = await loadShop(q);
    next.roles = [...db.roles, ...next.roles.filter((r) => !db.roles.some((x) => x.id === r.id))];
    await keepOldUsers(q, s.id, next, new Set(db.users.map((u) => u.id)));
    await saveShop(q, s.id, { db: next, saved });
    await addShopLog(q, s.id, { userId: me.id, action: 'import', entity: 'data', summary: 'Khôi phục dữ liệu shop từ file sao lưu', at: nowISO() });
  });
  return c.json({ ok: true });
});
app.route('/api', shop);
