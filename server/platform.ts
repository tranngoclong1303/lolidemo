import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { nowISO } from '../src/lib/date';
import { setTempPassword } from './accounts';
import { readBackup } from './backup';
import { config, SESSION_IDLE_MS, SESSION_MAX_MS } from './config';
import { enterPlatform, enterShop, platformTx, type Sql } from './db';
import { dangFashion } from './demo-data';
import { DEMO_ADMIN, DEMO_PASSWORD } from './demo';
import { HttpError } from './errors';
import { body, email, hostOf, ipOf, pass, type Env } from './http';
import { createShop } from './provision';
import { checkPassword, guardLogin, hashPassword, hashToken, newToken, requireStrong, tempPassword } from './security';
import { clearToken, expired, readToken, writeToken } from './session';
import { addShopLog, blankShop } from './shopdata';
import { baseFor, normalizeSubdomain, requireFree, urlFor, type Shop } from './tenants';

interface Admin { id: string; email: string; name: string; password_hash: string; must_change: boolean }
async function find(q: Sql, c: Context): Promise<Admin | null> {
  const token = readToken(c, 'platform');
  if (!token) return null;
  const [a] = await q.query<Admin>(`update platform_sessions s set last_seen_at = now() from platform_admins a where a.id = s.admin_id and s.token_hash = $1 and s.expires_at > now() and s.last_seen_at > now() - $2 * interval '1 millisecond' returning a.*`, [hashToken(token), SESSION_IDLE_MS]);
  return a ?? null;
}
async function start(q: Sql, c: Context, adminId: string) {
  const token = newToken();
  await q.query('delete from platform_sessions where expires_at < now()');
  await q.query(`insert into platform_sessions (token_hash, admin_id, expires_at) values ($1, $2, now() + $3 * interval '1 millisecond')`, [hashToken(token), adminId, SESSION_MAX_MS]);
  writeToken(c, 'platform', token);
}
export async function platformMe(c: Context) {
  const a = await platformTx((q) => find(q, c));
  return { me: a && { id: a.id, name: a.name, email: a.email, mustChange: a.must_change }, demo: config.demo ? [{ email: DEMO_ADMIN.email, name: DEMO_ADMIN.name, role: 'Platform Admin', password: DEMO_PASSWORD }] : undefined };
}
type C = Context<Env>;
async function as<T>(c: C, fn: (q: Sql, me: Admin) => Promise<T>, allowTemp = false): Promise<T> {
  return platformTx(async (q) => {
    const me = await find(q, c);
    if (!me) throw expired();
    if (me.must_change && !allowTemp) throw new HttpError(403, 'Hãy đổi mật khẩu tạm trước khi tiếp tục.', 'must_change');
    return fn(q, me);
  });
}
const log = (q: Sql, c: C, me: Admin, action: string, shop: { id: string; name: string } | null, summary: string) =>
  q.query('insert into platform_audit (admin_id, admin_name, action, shop_id, shop_name, summary, ip) values ($1,$2,$3,$4,$5,$6,$7)', [me.id, me.name, action, shop?.id ?? null, shop?.name ?? '', summary, ipOf(c)]);
async function shopById(q: Sql, id: string): Promise<Shop> {
  const [s] = await q.query<Shop>('select * from shops where id = $1 for update', [id]);
  if (!s) throw new HttpError(404, 'Không tìm thấy shop.');
  return s;
}
const person = z.string().trim().min(1, 'nhập tên chủ shop').max(120);

export const platformRoutes = new Hono<Env>();
platformRoutes.use('*', async (c, next) => { if (c.var.target.kind !== 'platform') throw new HttpError(404, 'Không tìm thấy.', 'not_found'); await next(); });

platformRoutes.post('/login', async (c) => {
  const v = await body(c, z.object({ email, password: pass }));
  const a = await guardLogin('platform', v.email, ipOf(c), async () => {
    const [x] = await platformTx((q) => q.query<Admin>('select * from platform_admins where email = $1', [v.email]));
    return (await checkPassword(v.password, x?.password_hash)) ? x : null;
  });
  await platformTx(async (q) => { await start(q, c, a.id); await log(q, c, a, 'login', null, 'Đăng nhập trang quản trị nền tảng'); });
  return c.json({ mustChange: a.must_change });
});
platformRoutes.post('/logout', async (c) => {
  const token = readToken(c, 'platform');
  if (token) await platformTx((q) => q.query('delete from platform_sessions where token_hash = $1', [hashToken(token)]));
  clearToken(c, 'platform');
  return c.json({ ok: true });
});
platformRoutes.post('/password', async (c) => {
  const v = await body(c, z.object({ current: pass, next: pass }));
  const me = await as(c, async (_q, a) => a, true);
  requireStrong(v.next, me.email);
  if (v.next === v.current) throw new HttpError(422, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
  await guardLogin('pw|platform', me.email, ipOf(c), async () => (await checkPassword(v.current, me.password_hash)) || null).catch((e) => { throw e instanceof HttpError && e.code === 'bad_login' ? new HttpError(422, 'Mật khẩu hiện tại không đúng.') : e; });
  const hash = await hashPassword(v.next);
  await platformTx(async (q) => {
    await q.query('update platform_admins set password_hash = $1, must_change = false where id = $2', [hash, me.id]);
    await q.query('delete from platform_sessions where admin_id = $1', [me.id]);
    await start(q, c, me.id); await log(q, c, me, 'password', null, 'Đổi mật khẩu');
  });
  return c.json({ ok: true });
});

/** Danh sách khách hàng của phần mềm. Chỉ có thông tin liên hệ và số liệu sử dụng, không có dữ liệu kinh doanh của shop. */
platformRoutes.get('/shops', (c) => as(c, async (q) => {
  const shops = await q.query<Shop>('select * from shops order by created_at desc');
  const users = await q.query<{ shop_id: string; n: number; last: Date | null }>('select shop_id, count(*) filter (where active)::int as n, max(last_login_at) as last from accounts group by shop_id');
  const owners = await q.query<{ shop_id: string; id: string; name: string; email: string; active: boolean; last_login_at: Date | null }>(`select shop_id, id, name, email, active, last_login_at from accounts where role_id = 'role_admin' order by created_at`);
  const olds = await q.query<{ subdomain: string; shop_id: string }>('select subdomain, shop_id from shop_old_subdomains order by changed_at desc');
  return c.json({ base: baseFor(hostOf(c)), shops: shops.map((s) => {
    const u = users.find((x) => x.shop_id === s.id);
    const times = [s.last_activity_at, u?.last].filter(Boolean).map((d) => new Date(d!).getTime());
    return { id: s.id, name: s.name, subdomain: s.subdomain, url: urlFor(s.subdomain, hostOf(c)), color: s.branding.color, status: s.status, lockReason: s.lock_reason, ownerName: s.owner_name, ownerEmail: s.owner_email, ownerPhone: s.owner_phone, note: s.note, demo: s.is_demo, createdAt: s.created_at, lastActivityAt: times.length ? new Date(Math.max(...times)) : null, users: u?.n ?? 0, owners: owners.filter((o) => o.shop_id === s.id).map((o) => ({ id: o.id, name: o.name, email: o.email, active: o.active, lastLoginAt: o.last_login_at })), oldSubdomains: olds.filter((o) => o.shop_id === s.id).map((o) => o.subdomain) };
  }) });
}));
platformRoutes.get('/audit', (c) => as(c, async (q) => c.json({ rows: await q.query('select id::int, at, admin_name as "adminName", action, shop_name as "shopName", summary, ip from platform_audit order by id desc limit 300') })));

platformRoutes.post('/shops', async (c) => {
  const me = await as(c, async (_q, a) => a);
  const v = await body(c, z.object({ name: z.string().trim().min(1, 'nhập tên shop').max(120), subdomain: z.string().max(100), ownerName: person, ownerEmail: email, ownerPhone: z.string().max(40), note: z.string().max(1000), source: z.enum(['blank', 'sample', 'backup']), backup: z.unknown().optional() }));
  const subdomain = normalizeSubdomain(v.subdomain);
  const db = v.source === 'backup' ? readBackup(v.backup) : v.source === 'sample' ? { ...dangFashion(), users: [] } : blankShop(v.name);
  db.settings.storeName = v.name;
  const password = tempPassword();
  const { shopId } = await createShop({ subdomain, owner: { name: v.ownerName, email: v.ownerEmail, phone: v.ownerPhone }, note: v.note, db, passwordHash: await hashPassword(password), mustChange: true },
    async (q, id) => { await log(q, c, me, 'create', { id, name: v.name }, `Tạo shop ${v.name} tại ${subdomain}.${config.baseDomain}, chủ shop ${v.ownerName} (${v.ownerEmail})`); });
  return c.json({ id: shopId, url: urlFor(subdomain, hostOf(c)), email: v.ownerEmail, password });
});
platformRoutes.post('/shops/:id/info', async (c) => {
  const v = await body(c, z.object({ ownerName: person, ownerEmail: email, ownerPhone: z.string().max(40), note: z.string().max(1000) }));
  return as(c, async (q, me) => {
    const s = await shopById(q, c.req.param('id'));
    await q.query('update shops set owner_name = $1, owner_email = $2, owner_phone = $3, note = $4 where id = $5', [v.ownerName, v.ownerEmail, v.ownerPhone, v.note, s.id]);
    await log(q, c, me, 'update', s, 'Sửa thông tin liên hệ khách hàng');
    return c.json({ ok: true });
  });
});
platformRoutes.post('/shops/:id/status', async (c) => {
  const v = await body(c, z.object({ locked: z.boolean(), reason: z.string().max(300) }));
  if (v.locked && !v.reason.trim()) throw new HttpError(422, 'Nhập lý do khóa shop.');
  return as(c, async (q, me) => {
    const s = await shopById(q, c.req.param('id'));
    await q.query('update shops set status = $1, lock_reason = $2 where id = $3', [v.locked ? 'locked' : 'active', v.locked ? v.reason.trim() : '', s.id]);
    if (v.locked) await q.query('delete from sessions where shop_id = $1', [s.id]);
    await log(q, c, me, v.locked ? 'lock' : 'unlock', s, v.locked ? `Khóa shop: ${v.reason.trim()}` : 'Mở khóa shop');
    return c.json({ ok: true });
  });
});
/** Đổi địa chỉ chỉ sửa một cột của bảng shops. Dữ liệu gắn với mã shop nên không bị động tới. */
platformRoutes.post('/shops/:id/subdomain', async (c) => {
  const v = await body(c, z.object({ subdomain: z.string().max(100), confirm: z.string().max(100) }));
  const next = normalizeSubdomain(v.subdomain);
  return as(c, async (q, me) => {
    const s = await shopById(q, c.req.param('id'));
    if (v.confirm.trim().toLowerCase() !== s.subdomain) throw new HttpError(422, 'Gõ đúng subdomain hiện tại để xác nhận.');
    if (next === s.subdomain) throw new HttpError(422, 'Subdomain mới trùng với subdomain đang dùng.');
    await requireFree(q, next, s.id);
    await q.query('delete from shop_old_subdomains where subdomain = $1', [next]);
    await q.query('insert into shop_old_subdomains (subdomain, shop_id) values ($1, $2) on conflict (subdomain) do update set changed_at = now()', [s.subdomain, s.id]);
    await q.query('update shops set subdomain = $1 where id = $2', [next, s.id]);
    await log(q, c, me, 'subdomain', s, `Đổi subdomain ${s.subdomain} → ${next}`);
    return c.json({ url: urlFor(next, hostOf(c)) });
  });
});
platformRoutes.post('/shops/:id/reset-owner', async (c) => {
  const v = await body(c, z.object({ accountId: z.string().max(100) }));
  const password = tempPassword(); const hash = await hashPassword(password);
  return as(c, async (q, me) => {
    const s = await shopById(q, c.req.param('id'));
    const [a] = await q.query<{ id: string; name: string; email: string }>(`select id, name, email from accounts where shop_id = $1 and id = $2 and role_id = 'role_admin'`, [s.id, v.accountId]);
    if (!a) throw new HttpError(404, 'Không tìm thấy tài khoản Chủ shop này.');
    await setTempPassword(q, s.id, a.id, hash);
    await log(q, c, me, 'reset_password', s, `Đặt lại mật khẩu Chủ shop ${a.name} (${a.email})`);
    // Chủ shop thấy được việc này trong nhật ký của shop mình
    await enterShop(q, s.id);
    await addShopLog(q, s.id, { userId: 'platform', action: 'update', entity: 'user', entityId: a.id, summary: `Quản trị nền tảng đặt lại mật khẩu của ${a.name}`, at: nowISO() });
    await enterPlatform(q);
    return c.json({ email: a.email, password });
  });
});
