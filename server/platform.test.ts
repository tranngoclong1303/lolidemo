// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from './app';
import { closePool, openPool, platformTx, shopTx } from './db';
import { DEMO_ADMIN, DEMO_PASSWORD } from './demo';

const A = 'dang-fashion.localhost:5173'; const B = 'luna-rental.localhost:5173'; const P = 'admin.localhost:5173';
type Res = { status: number; body: any; cookie: string };
async function call(host: string, path: string, o: { body?: unknown; cookie?: string; origin?: string | null; type?: string } = {}): Promise<Res> {
  const r = await app.fetch(new Request(`http://${host}/api${path}`, { method: o.body === undefined ? 'GET' : 'POST', headers: { host, ...(o.origin === null ? {} : { origin: o.origin ?? `http://${host}` }), 'content-type': o.type ?? 'application/json', ...(o.cookie ? { cookie: o.cookie } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }));
  return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] };
}
const login = async (host: string, email: string, password = DEMO_PASSWORD) => { const r = await call(host, host === P ? '/platform/login' : '/auth/login', { body: { email, password } }); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.cookie; };
const cmd = (host: string, cookie: string, name: string, args: unknown) => call(host, '/command', { cookie, body: { name, args } });
const state = async (host: string, cookie: string) => (await call(host, '/state', { cookie })).body.state;

let ownerA = ''; let staffA = ''; let ownerB = ''; let opsB = ''; let root = '';
beforeAll(async () => {
  await openPool('memory://');
  ownerA = await login(A, 'admin@dang.demo'); staffA = await login(A, 'nhanvien@dang.demo');
  ownerB = await login(B, 'admin@luna.demo'); opsB = await login(B, 'nhanvien@luna.demo'); root = await login(P, DEMO_ADMIN.email);
}, 60_000);
afterAll(() => closePool());

describe('nhận diện shop theo địa chỉ', () => {
  it('phân biệt shop, sai địa chỉ, bị khóa, địa chỉ cũ, trang gốc và trang nền tảng', async () => {
    const kind = async (h: string) => (await call(h, '/context')).body.kind;
    expect(await kind(A)).toBe('shop'); expect(await kind('khong-co.localhost:5173')).toBe('notfound'); expect(await kind('moc-studio.localhost:5173')).toBe('locked');
    expect(await kind('localhost:5173')).toBe('root'); expect(await kind(P)).toBe('platform');
    const moved = (await call('dang-shop.localhost:5173', '/context')).body;
    expect(moved.kind).toBe('moved'); expect(moved.url).toBe(`http://${A}`);
  });
  it('trang đăng nhập không lộ dữ liệu, shop khóa không cho đăng nhập', async () => {
    const c = (await call(A, '/context')).body;
    expect(c.shop.name).toBe('Đăng Fashion'); expect(c.me).toBeNull(); expect(JSON.stringify(c)).not.toContain('lock_reason');
    expect((await call('moc-studio.localhost:5173', '/auth/login', { body: { email: 'admin@moc.demo', password: DEMO_PASSWORD } })).body.code).toBe('shop_locked');
    expect(JSON.stringify((await call('moc-studio.localhost:5173', '/context')).body)).not.toContain('Quá hạn');
  });
});

describe('tách dữ liệu giữa các shop', () => {
  it('mỗi shop chỉ nhận dữ liệu của mình', async () => {
    const a = await state(A, ownerA); const b = await state(B, ownerB);
    expect(a.settings.storeName).toBe('Đăng Fashion'); expect(b.settings.storeName).toBe('Luna Rental');
    const ids = (s: any) => new Set([...s.rental.items, ...s.rental.models].map((x: any) => x.code));
    for (const code of ids(b)) expect(ids(a).has(code)).toBe(false);
    expect(JSON.stringify(b)).not.toContain('Đăng Fashion');
  });
  it('phiên của shop A không dùng được ở shop B và trang nền tảng', async () => {
    expect((await call(B, '/state', { cookie: ownerA })).status).toBe(401);
    expect((await cmd(B, ownerA, 'settings.save', { storeName: 'x' })).status).toBe(401);
    expect((await call(P, '/platform/shops', { cookie: ownerA })).status).toBe(401);
    expect((await call(A, '/state', { cookie: root })).status).toBe(401);
  });
  it('ID của shop khác bị từ chối ở backend và không làm đổi dữ liệu', async () => {
    const item = (await state(B, ownerB)).rental.items.find((i: any) => i.code === 'LD03-S');
    const r = await cmd(A, ownerA, 'rental.lockItem', { id: item.id, locked: true, reason: 'thử' });
    expect(r.status).toBe(404);
    expect((await state(B, ownerB)).rental.items.find((i: any) => i.id === item.id).locked).toBe(false);
    const acc = (await state(B, ownerB)).users.find((u: any) => u.name === 'Lê Thị Hồng');
    expect((await call(A, `/users/${acc.id}/active`, { cookie: ownerA, body: { active: false } })).status).toBe(404);
  });
  it('gửi kèm shopId hay vai trò cũng bị bỏ qua', async () => {
    const before = await state(B, ownerB);
    const r = await call(A, '/command', { cookie: staffA, body: { name: 'role.save', shopId: 'x', role: 'role_admin', userId: 'u_owner', args: {} } });
    expect(r.status).toBe(403); expect(await state(B, ownerB)).toEqual(before);
  });
  it('database tự chặn cả câu lệnh quên điều kiện shop', async () => {
    const shops = await platformTx((q) => q.query<{ id: string; subdomain: string }>('select id, subdomain from shops'));
    const a = shops.find((s) => s.subdomain === 'dang-fashion')!.id; const b = shops.find((s) => s.subdomain === 'luna-rental')!.id;
    const seen = await shopTx(a, (q) => q.query<{ shop_id: string }>('select distinct shop_id from records'));
    expect(seen.map((s) => s.shop_id)).toEqual([a]);
    expect(await shopTx(a, (q) => q.query('update records set data = data where shop_id = $1 returning id', [b]))).toEqual([]);
    await expect(shopTx(a, (q) => q.query(`insert into records (shop_id, kind, id, data) values ($1, 'products', 'x', '{}'::jsonb)`, [b]))).rejects.toThrow();
    await expect(shopTx(a, (q) => q.query(`delete from records where kind = 'auditLogs' returning id`)).then((r) => { if (!r.length) throw new Error('chặn'); })).rejects.toThrow();
    await expect(platformTx((q) => q.query('select * from records'))).rejects.toThrow();
    await expect(shopTx(a, (q) => q.query('select * from platform_admins'))).rejects.toThrow();
    await expect(shopTx(a, (q) => q.query(`update shops set status = 'locked'`))).rejects.toThrow();
  });
});

describe('phân quyền', () => {
  it('nhân viên giao nhận chỉ thấy và làm phần của mình', async () => {
    const s = await state(B, opsB);
    expect(s.rental.items.length).toBeGreaterThan(0); expect(s.orders).toEqual([]); expect(s.vouchers).toEqual([]); expect(s.auditLogs).toEqual([]);
    expect(s.rental.items.every((i: any) => !i.purchaseCost)).toBe(true);
    const id = s.rental.items.find((i: any) => i.code === 'LD03-S').id;
    expect((await cmd(B, opsB, 'rental.createJob', { type: 'wash', itemId: id, assignee: 'Nội bộ', cost: 0, dueAt: '2027-01-05T10:00', note: 'Bẩn gấu' })).status).toBe(200);
    for (const [n, a] of [['rental.saveSettings', {}], ['voucher.create', {}], ['settings.save', {}], ['product.toggle', { id: 'p_1' }], ['role.delete', { id: 'role_ops' }]] as const) expect((await cmd(B, opsB, n, a)).status, n).toBe(403);
    expect((await call(B, '/users', { cookie: opsB, body: { name: 'x', email: 'x@x.vn', phone: '', roleId: 'role_admin', branchIds: [] } })).status).toBe(403);
    expect((await call(B, '/restore', { cookie: opsB, body: { backup: {} } })).status).toBe(403);
  });
  it('quản lý không tự nâng quyền và không đụng được Chủ shop', async () => {
    const m = await login(A, 'quanly@dang.demo'); const s = await state(A, ownerA);
    const v = { name: 'Mới', email: 'moi@dang.demo', phone: '', branchIds: ['br_main'] };
    expect((await call(A, '/users', { cookie: m, body: { ...v, roleId: 'role_admin' } })).status).toBe(403);
    expect((await call(A, '/users/u_owner/reset-password', { cookie: m, body: {} })).status).toBe(403);
    expect(s.roles.find((r: any) => r.id === 'role_admin').name).toBe('Chủ shop');
    expect((await call(A, '/users/u_owner/active', { cookie: ownerA, body: { active: false } })).status).toBe(422);
  });
  it('tạo nhân viên, buộc đổi mật khẩu tạm, khóa là mất phiên ngay', async () => {
    const r = await call(A, '/users', { cookie: ownerA, body: { name: 'Thử Việc', email: 'thuviec@dang.demo', phone: '', roleId: 'role_sales', branchIds: ['br_main'] } });
    expect(r.status).toBe(200);
    let c = await login(A, 'thuviec@dang.demo', r.body.password);
    expect((await call(A, '/state', { cookie: c })).body.code).toBe('must_change');
    expect((await call(A, '/auth/password', { cookie: c, body: { current: r.body.password, next: '123' } })).status).toBeGreaterThanOrEqual(400);
    const old = c; c = (await call(A, '/auth/password', { cookie: c, body: { current: r.body.password, next: 'Vay-Do-Muoi-2027' } })).cookie;
    expect((await call(A, '/state', { cookie: c })).status).toBe(200); expect((await call(A, '/state', { cookie: old })).status).toBe(401);
    expect((await call(A, `/users/${r.body.id}/active`, { cookie: ownerA, body: { active: false } })).status).toBe(200);
    expect((await call(A, '/state', { cookie: c })).status).toBe(401);
    expect((await call(A, '/auth/login', { body: { email: 'thuviec@dang.demo', password: 'Vay-Do-Muoi-2027' } })).status).toBe(403);
    expect((await state(A, ownerA)).auditLogs.some((l: any) => l.summary.includes('Khóa tài khoản Thử Việc'))).toBe(true);
  });
});

describe('xóa sản phẩm, chi nhánh và thêm nhanh đồ cho thuê', () => {
  let manager = '';
  beforeAll(async () => { manager = await login(A, 'quanly@dang.demo'); });
  it('chỉ Chủ shop và quản lý xóa được sản phẩm, đơn cũ vẫn giữ nguyên', async () => {
    const before = await state(A, ownerA);
    const sold = before.products.find((p: any) => before.orders.some((o: any) => o.stockDeducted && o.lines.some((l: any) => l.productId === p.id)) && !before.orders.some((o: any) => !o.stockDeducted && !['cancelled', 'returned'].includes(o.status) && o.lines.some((l: any) => l.productId === p.id)) && !before.bookings.some((b: any) => !['completed', 'cancelled'].includes(b.status) && b.items.some((i: any) => i.productId === p.id)) && !before.purchases.some((x: any) => ['draft', 'ordered'].includes(x.status) && x.lines.some((l: any) => l.productId === p.id)));
    expect((await cmd(A, staffA, 'product.delete', { id: sold.id })).status).toBe(403);
    // Hai shop mẫu có thể trùng mã nội bộ: lệnh của shop B chỉ chạm hàng của shop B
    await cmd(B, ownerB, 'product.delete', { id: sold.id });
    expect((await state(A, ownerA)).products).toEqual(before.products);
    expect((await cmd(A, manager, 'product.delete', { id: sold.id })).status).toBe(200);
    const after = await state(A, ownerA);
    expect(after.products.find((p: any) => p.id === sold.id)).toMatchObject({ status: 'hidden' });
    expect(after.products.find((p: any) => p.id === sold.id).deletedAt).toBeTruthy();
    expect(after.stockLevels.filter((x: any) => x.productId === sold.id).every((x: any) => x.quantity === 0)).toBe(true);
    expect(after.orders).toEqual(before.orders);
    expect((await cmd(A, manager, 'product.toggle', { id: sold.id })).status).toBe(422);
    // Chưa từng phát sinh thì xóa hẳn, và mã SKU của hàng đã xóa dùng lại được
    const v = { sku: sold.sku, name: 'Hàng thử', categoryId: '', unit: 'Cái', costPrice: 1000, price: 2000, industry: after.settings.industry, description: '', expiryRequired: false, status: 'active', isService: false, minStock: 0 };
    expect((await cmd(A, manager, 'product.save', v)).status).toBe(200);
    const made = (await state(A, ownerA)).products.find((p: any) => p.name === 'Hàng thử');
    expect((await cmd(A, ownerA, 'product.delete', { id: made.id })).status).toBe(200);
    expect((await state(A, ownerA)).products.some((p: any) => p.id === made.id)).toBe(false);
  });
  it('chỉ Chủ shop thêm, sửa, xóa chi nhánh; xóa thì đồ, tồn kho và nhân viên chuyển đi đủ', async () => {
    const v = { name: 'Chi nhánh thử', address: '', phone: '', active: true };
    for (const c of [manager, staffA]) { expect((await cmd(A, c, 'branch.save', v)).status).not.toBe(200); expect((await cmd(A, c, 'branch.delete', { id: 'br_main' })).status).not.toBe(200); }
    expect((await cmd(A, ownerA, 'branch.save', v)).status).toBe(200);
    const s = await state(A, ownerA); const made = s.branches.find((b: any) => b.name === v.name);
    const sum = (x: any) => x.stockLevels.reduce((n: number, l: any) => n + l.quantity, 0);
    const from = s.branches.find((b: any) => b.id === 'br_main');
    expect((await cmd(A, ownerA, 'branch.delete', { id: from.id })).status).toBe(422);
    expect((await cmd(A, ownerA, 'branch.delete', { id: from.id, moveTo: made.id })).status).toBe(200);
    const n = await state(A, ownerA);
    expect(n.branches.find((b: any) => b.id === from.id)).toMatchObject({ deleted: true, active: false });
    expect(n.rental.items.some((i: any) => i.branchId === from.id)).toBe(false);
    expect(n.rental.items.length).toBe(s.rental.items.length); expect(sum(n)).toBe(sum(s));
    const gone = new Set(n.warehouses.filter((w: any) => w.branchId === from.id).map((w: any) => w.id));
    expect(n.stockLevels.some((l: any) => gone.has(l.warehouseId) && l.quantity > 0)).toBe(false);
    expect(n.users.some((u: any) => u.branchIds.includes(from.id))).toBe(false); expect(n.users.some((u: any) => u.branchIds.includes(made.id))).toBe(true);
  });
  it('thêm nhanh: một lần ra mẫu và đủ từng món, mã không trùng', async () => {
    const s = await state(A, ownerA); const branchId = s.branches.find((b: any) => !b.deleted).id;
    const v = { name: 'Váy lụa đào', category: 'Váy dạ hội', dayPrice: 300000, securityDeposit: 0, replacementValue: 0, accessories: [], color: 'Hồng', branchId, purchaseCost: 0, sizes: [{ size: 'S', quantity: 2 }, { size: 'M', quantity: 1 }] };
    expect((await cmd(A, staffA, 'rental.quickAdd', v)).status).toBe(403);
    const r = (await cmd(A, manager, 'rental.quickAdd', v)).body.result;
    expect(r.codes).toHaveLength(3); expect(new Set(r.codes).size).toBe(3); expect(r.codes[0]).toMatch(/^VL\d\d-S-01$/);
    const more = (await cmd(A, manager, 'rental.quickAdd', { ...v, modelId: r.modelId, name: '', sizes: [{ size: 'S', quantity: 1 }] })).body.result;
    expect(more.codes).toEqual([r.codes[0].slice(0, 4) + '-S-03']);
    const n = await state(A, ownerA);
    expect(n.rental.models.length).toBe(s.rental.models.length + 1);
    expect(n.rental.items.filter((i: any) => i.modelId === r.modelId).every((i: any) => i.status === 'ready' && i.branchId === branchId)).toBe(true);
    expect((await cmd(A, manager, 'rental.quickAdd', { ...v, sizes: [] })).status).toBe(422);
  });
});

describe('phiên đăng nhập', () => {
  it('đăng xuất và hết hạn thì không đọc được dữ liệu', async () => {
    let c = await login(A, 'lan@dang.demo');
    await call(A, '/auth/logout', { cookie: c, body: {} }); expect((await call(A, '/state', { cookie: c })).body.code).toBe('session_expired');
    c = await login(A, 'lan@dang.demo');
    await (await openPool()).exec(`update sessions set last_seen_at = now() - interval '13 hours' where account_id = 'u_sales2'`);
    expect((await call(A, '/state', { cookie: c })).body.code).toBe('session_expired');
  });
  it('chặn yêu cầu ghi đến từ shop khác hoặc không rõ nguồn', async () => {
    expect((await call(A, '/command', { cookie: ownerA, origin: `http://${B}`, body: { name: 'x', args: {} } })).body.code).toBe('bad_origin');
    expect((await call(A, '/command', { cookie: ownerA, origin: null, body: { name: 'x', args: {} } })).body.code).toBe('bad_origin');
    expect((await call(A, '/command', { cookie: ownerA, type: 'text/plain', body: { name: 'x', args: {} } })).status).toBe(400);
  });
  it('thử sai mật khẩu nhiều lần thì bị tạm khóa', async () => {
    let last = 0;
    for (let i = 0; i < 12 && last !== 429; i++) last = (await call(B, '/auth/login', { body: { email: 'khong@co.vn', password: 'sai' } })).status;
    expect(last).toBe(429);
  });
  it('chuyển shop: vé dùng một lần, đúng shop, vai trò tính lại theo shop đích', async () => {
    const h = await login(A, 'quanly@dang.demo'); const { shops } = (await call(A, '/auth/shops', { cookie: h })).body;
    const to = shops.find((s: any) => s.subdomain === 'luna-rental'); const r = await call(A, '/auth/switch', { cookie: h, body: to });
    const ticket = new URL(r.body.url).hash.slice(4);
    const t = await call(B, '/auth/ticket', { body: { ticket } }); expect(t.status).toBe(200);
    const s = await state(B, t.cookie); expect(s.users.find((u: any) => u.name === 'Lê Thị Hồng').roleId).toBe('role_ops'); expect(s.orders).toEqual([]);
    expect((await call(B, '/auth/ticket', { body: { ticket } })).status).toBe(401);
    const r2 = await call(A, '/auth/switch', { cookie: h, body: to });
    expect((await call(A, '/auth/ticket', { body: { ticket: new URL(r2.body.url).hash.slice(4) } })).status).toBe(401);
    expect((await call(A, '/auth/switch', { cookie: staffA, body: to })).status).toBe(403);
  });
});

describe('quản trị nền tảng', () => {
  const P2 = (path: string, body?: unknown) => call(P, `/platform${path}`, { cookie: root, body });
  it('chỉ mở ở địa chỉ quản trị và không trả dữ liệu kinh doanh', async () => {
    expect((await call(A, '/platform/shops', { cookie: root })).status).toBe(404);
    const r = await P2('/shops'); expect(r.body.shops.length).toBe(3); expect(JSON.stringify(r.body)).not.toMatch(/password|booking|"orders"/i);
  });
  it('tạo shop, kiểm tra subdomain, đổi địa chỉ, khóa và mở lại', async () => {
    const v = { name: 'Shop Thử', ownerName: 'Người Thử', ownerEmail: 'chu@thu.vn', ownerPhone: '', note: '', source: 'blank' };
    for (const bad of ['a b', 'admin', 'www', '-x', 'Đẹp', 'luna-rental', 'dang-shop', 'xn--abc']) expect((await P2('/shops', { ...v, subdomain: bad })).status, bad).toBeGreaterThanOrEqual(400);
    const made = await P2('/shops', { ...v, subdomain: 'shop-thu' }); expect(made.status, JSON.stringify(made.body)).toBe(200);
    const H = 'shop-thu.localhost:5173'; let c = await login(H, 'chu@thu.vn', made.body.password);
    c = (await call(H, '/auth/password', { cookie: c, body: { current: made.body.password, next: 'Vay-Do-Muoi-2027' } })).cookie;
    const s = await state(H, c); expect(s.settings.storeName).toBe('Shop Thử'); expect(s.products).toEqual([]); expect(s.branches.length).toBe(1);
    expect((await P2(`/shops/${made.body.id}/subdomain`, { subdomain: 'shop-moi', confirm: 'sai' })).status).toBe(422);
    expect((await P2(`/shops/${made.body.id}/subdomain`, { subdomain: 'shop-moi', confirm: 'shop-thu' })).status).toBe(200);
    expect((await call(H, '/context')).body.kind).toBe('moved'); expect((await state('shop-moi.localhost:5173', c))).toEqual(s);
    expect((await P2('/shops', { ...v, subdomain: 'shop-thu' })).status).toBeGreaterThanOrEqual(400);
    expect((await P2(`/shops/${made.body.id}/status`, { locked: true, reason: 'Thử khóa' })).status).toBe(200);
    expect((await call('shop-moi.localhost:5173', '/state', { cookie: c })).body.code).toBe('shop_locked');
    await P2(`/shops/${made.body.id}/status`, { locked: false, reason: '' });
    expect((await call('shop-moi.localhost:5173', '/state', { cookie: c })).status).toBe(401);
    const log = (await P2('/audit')).body.rows.map((r: any) => r.action); for (const a of ['create', 'subdomain', 'lock', 'unlock']) expect(log).toContain(a);
  });
  it('tạo shop từ file sao lưu giữ nguyên dữ liệu cũ', async () => {
    const backup = { ...(await state(A, ownerA)) };
    const r = await P2('/shops', { name: 'Bản Sao', subdomain: 'ban-sao', ownerName: 'Chủ', ownerEmail: 'chu@bansao.vn', ownerPhone: '', note: '', source: 'backup', backup });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const H = 'ban-sao.localhost:5173'; let c = await login(H, 'chu@bansao.vn', r.body.password); c = (await call(H, '/auth/password', { cookie: c, body: { current: r.body.password, next: 'Vay-Do-Muoi-2027' } })).cookie;
    const s = await state(H, c); expect(s.products.length).toBe(backup.products.length); expect(s.rental.bookings.length).toBe(backup.rental.bookings.length);
    expect((await call(H, '/auth/login', { body: { email: 'nhanvien@dang.demo', password: DEMO_PASSWORD } })).status).toBe(401);
    expect((await P2('/shops', { name: 'x', subdomain: 'hong-file', ownerName: 'x', ownerEmail: 'x@x.vn', ownerPhone: '', note: '', source: 'backup', backup: { a: 1 } })).status).toBe(422);
  });
});
