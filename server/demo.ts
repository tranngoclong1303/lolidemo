import { blankShop, loadShop, type Account } from './shopdata';
import { dangFashion, lunaRental } from './demo-data';
import { platformTx, shopTx } from './db';
import { createShop } from './provision';
import { hashPassword, newId } from './security';
import type { Shop } from './tenants';

/** Tài khoản chỉ tồn tại trong dữ liệu mẫu khi chạy local. Bản chạy thật không bao giờ tạo các tài khoản này. */
export const DEMO_PASSWORD = 'Demo@2027';
export const DEMO_ADMIN = { email: 'platform@nhip.demo', name: 'Quản trị nền tảng' };
export const DEMO_SHOPS = [
  { subdomain: 'dang-fashion', data: dangFashion, owner: { name: 'Phạm Quốc An', email: 'admin@dang.demo', phone: '0901234567' }, staff: { u_manager: 'quanly@dang.demo', u_sales1: 'nhanvien@dang.demo', u_sales2: 'lan@dang.demo' }, old: 'dang-shop' },
  { subdomain: 'luna-rental', data: lunaRental, owner: { name: 'Đỗ Khánh Vy', email: 'admin@luna.demo', phone: '0987000111' }, staff: { u_ops: 'nhanvien@luna.demo' } },
  { subdomain: 'moc-studio', data: () => blankShop('Mộc Studio'), owner: { name: 'Trần Mộc Miên', email: 'admin@moc.demo', phone: '0912000333' }, staff: {}, locked: 'Quá hạn thanh toán phí phần mềm' },
] as { subdomain: string; data: () => ReturnType<typeof dangFashion>; owner: { name: string; email: string; phone: string }; staff: Record<string, string>; old?: string; locked?: string }[];

let done: Promise<void> | undefined;
export const ensureDemo = () => (done ??= seedDemo().catch((e) => { done = undefined; throw e; }));

async function seedDemo() {
  const [any] = await platformTx((q) => q.query('select 1 from platform_admins union all select 1 from shops limit 1'));
  if (any) return;
  const hash = await hashPassword(DEMO_PASSWORD);
  await platformTx((q) => q.query('insert into platform_admins (id, email, name, password_hash) values ($1, $2, $3, $4)', [newId('pa'), DEMO_ADMIN.email, DEMO_ADMIN.name, hash]));
  for (const s of DEMO_SHOPS) {
    const db = s.data();
    const made = await createShop({ subdomain: s.subdomain, owner: s.owner, note: '', db, passwordHash: hash, mustChange: false, demo: true });
    for (const [id, email] of Object.entries(s.staff)) await platformTx((q) => q.query('update accounts set email = $1, password_hash = $2, active = true where shop_id = $3 and id = $4', [email, hash, made.shopId, id]));
    if (s.old) await platformTx((q) => q.query('insert into shop_old_subdomains (subdomain, shop_id) values ($1, $2)', [s.old, made.shopId]));
    if (s.locked) await platformTx((q) => q.query(`update shops set status = 'locked', lock_reason = $1 where id = $2`, [s.locked, made.shopId]));
  }
  // Chị Hồng là quản lý ở Đăng Fashion và làm giao nhận ở Luna Rental: dùng để thử chuyển shop
  await platformTx((q) => q.query(`update accounts set person_id = 'person_demo_hong' where email in ('quanly@dang.demo', 'nhanvien@luna.demo')`));
}
export const demoShops = () => platformTx((q) => q.query<Shop>(`select * from shops where is_demo and status = 'active' order by created_at`));
export async function demoAccounts(shop: Shop) {
  const known = new Set(DEMO_SHOPS.flatMap((s) => [s.owner.email, ...Object.values(s.staff)]));
  return shopTx(shop.id, async (q) => {
    const roles = (await loadShop(q)).db.roles;
    return (await q.query<Account>('select * from accounts where active order by created_at, id')).filter((a) => known.has(a.email)).map((a) => ({ email: a.email, name: a.name, role: roles.find((r) => r.id === a.role_id)?.name ?? '', password: DEMO_PASSWORD }));
  });
}
