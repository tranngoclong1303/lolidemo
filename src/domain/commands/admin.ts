import { z } from 'zod';
import type { Database } from '../types';
import { MODULES } from '../permissions';
import { contrastWithWhite } from '../../lib/color';
import { uid } from '../../lib/id';
import { adjustStock } from '../actions';
import { branchUse } from '../branches';
import { audit, cmd, color, ensure, fail, find, id, image, optId, optTxt, txt, type CmdCtx } from './core';

export const OWNER_ROLE = 'role_admin';
export const roleOf = (db: Database, userId: string) => db.users.find((u) => u.id === userId)?.roleId;
/** Người không phải Chủ shop chỉ được trao những quyền chính họ đang có. */
export function canGrant(db: Database, c: CmdCtx, permissions: Record<string, string[]>): boolean {
  return roleOf(db, c.userId) === OWNER_ROLE || Object.entries(permissions).every(([m, list]) => list.every((x) => c.can(m, x)));
}

function ownerOnly(db: Database, c: CmdCtx) { ensure(roleOf(db, c.userId) === OWNER_ROLE, 'Chỉ Chủ shop được thêm, sửa, xóa chi nhánh.'); }
export const adminCommands = {
  'settings.save': cmd('admin.update', z.object({
    storeName: txt(120), storeLegalName: txt(200), taxCode: txt(40), phone: txt(40), address: txt(300), contactEmail: optTxt(200), tagline: optTxt(160), logo: image.optional(), brandColor: color, industry: id,
    invoicePaper: z.enum(['a5', '80']), lowStockThreshold: z.number().int().min(0).max(1e6), expiryWarningDays: z.number().int().min(0).max(3650), taxEnabled: z.boolean(), taxRate: z.number().min(0).max(100),
    enableLoyalty: z.boolean(), enableExpiryTracking: z.boolean(), invoiceFooter: txt(300),
  }), (db, c, a) => {
    ensure(a.storeName.trim(), 'Nhập tên cửa hàng.');
    ensure(contrastWithWhite(a.brandColor) >= 4.5, 'Màu này quá nhạt, chữ trắng trên nền màu sẽ khó đọc. Chọn màu đậm hơn.');
    find(db.industries, a.industry, 'ngành hàng');
    Object.assign(db.settings, a, { storeName: a.storeName.trim() });
    audit(db, c, 'update', 'settings', undefined, 'Cập nhật cấu hình cửa hàng');
  }),
  'branch.save': cmd('admin.update', z.object({ id: optId, name: txt(120), address: txt(300), phone: txt(40), active: z.boolean() }), (db, c, a) => {
    ensure(a.name.trim(), 'Nhập tên chi nhánh.');
    ensure(!db.branches.some((b) => !b.deleted && b.id !== a.id && b.name.trim().toLowerCase() === a.name.trim().toLowerCase()), 'Tên chi nhánh đã có.');
    ownerOnly(db, c);
    const old = a.id ? find(db.branches.filter((b) => !b.deleted), a.id, 'chi nhánh') : undefined;
    ensure(a.active || db.branches.some((b) => b.active && b.id !== a.id), 'Cần giữ ít nhất một chi nhánh hoạt động.');
    if (old) Object.assign(old, { name: a.name.trim(), address: a.address, phone: a.phone, active: a.active });
    else {
      const n = db.branches.length + 1; const branchId = uid('br');
      db.branches.push({ id: branchId, code: `CN${String(n).padStart(2, '0')}`, name: a.name.trim(), address: a.address, phone: a.phone, active: a.active });
      db.warehouses.push({ id: uid('wh'), branchId, code: `KHO${String(db.warehouses.length + 1).padStart(2, '0')}`, name: `Kho ${a.name.trim()}`, isDefault: true });
    }
    audit(db, c, old ? 'update' : 'create', 'settings', a.id, `${old ? 'Sửa' : 'Thêm'} chi nhánh ${a.name.trim()}`);
  }),
  /** Đồ, tồn kho và việc còn dở được chuyển sang chi nhánh nhận. Đơn cũ vẫn ghi đúng tên chi nhánh đã xóa. */
  'branch.delete': cmd('admin.update', z.object({ id, moveTo: optId }), (db, c, a) => {
    ownerOnly(db, c);
    const live = db.branches.filter((b) => !b.deleted);
    const b = find(live, a.id, 'chi nhánh');
    ensure(live.some((x) => x.id !== b.id && x.active), 'Shop cần ít nhất một chi nhánh hoạt động.');
    const use = branchUse(db, b.id);
    if (use.total) {
      ensure(a.moveTo && a.moveTo !== b.id, 'Chọn chi nhánh nhận đồ, tồn kho và các đơn chưa xong.');
      const to = find(live.filter((x) => x.active), a.moveTo, 'chi nhánh nhận');
      const wh = db.warehouses.find((w) => !w.deleted && w.branchId === to.id && w.isDefault) ?? db.warehouses.find((w) => !w.deleted && w.branchId === to.id) ?? fail('Chi nhánh nhận chưa có kho.');
      const old = new Set(db.warehouses.filter((w) => w.branchId === b.id).map((w) => w.id));
      for (const i of db.rental.items) if (i.branchId === b.id) i.branchId = to.id;
      for (const x of use.rentals) x.branchId = to.id;
      for (const x of use.bookings) x.branchId = to.id;
      for (const x of [...use.orders, ...use.purchases]) { x.branchId = to.id; x.warehouseId = wh.id; }
      for (const s of use.stock) {
        const n = s.quantity; const line = { productId: s.productId, variantId: s.variantId, refType: 'transfer' as const, userId: c.userId, at: c.now, reason: `Chuyển kho do xóa ${b.name}` };
        adjustStock(db, { ...line, warehouseId: s.warehouseId, delta: -n, type: 'transfer_out' });
        adjustStock(db, { ...line, warehouseId: wh.id, delta: n, type: 'transfer_in' });
      }
      for (const l of db.stockLots) if (old.has(l.warehouseId)) l.warehouseId = wh.id;
      for (const u of db.users) if (u.branchIds.includes(b.id)) u.branchIds = [...new Set(u.branchIds.map((x) => (x === b.id ? to.id : x)))];
    }
    b.deleted = true; b.active = false;
    for (const w of db.warehouses) if (w.branchId === b.id) w.deleted = true;
    audit(db, c, 'delete', 'settings', b.id, `Xóa chi nhánh ${b.name}${use.total ? `, chuyển dữ liệu sang ${db.branches.find((x) => x.id === a.moveTo)?.name}` : ''}`);
  }),
  'role.save': cmd('admin.approve', z.object({ id: optId, name: txt(80), description: txt(300), permissions: z.record(z.string(), z.array(z.string().max(40)).max(20)) }), (db, c, a) => {
    ensure(a.id !== OWNER_ROLE, 'Vai trò Chủ shop luôn có toàn quyền, không sửa được.');
    ensure(a.name.trim(), 'Nhập tên vai trò.');
    ensure(!db.roles.some((r) => r.id !== a.id && r.name.trim().toLowerCase() === a.name.trim().toLowerCase()), 'Tên vai trò đã có.');
    const old = a.id ? find(db.roles, a.id, 'vai trò') : undefined;
    ensure(!old || roleOf(db, c.userId) !== old.id, 'Bạn không tự sửa quyền của chính vai trò mình đang dùng.');
    const permissions = Object.fromEntries(MODULES.map((m) => [m.key, m.actions.map((x) => x.key).filter((x) => a.permissions[m.key]?.includes(x))]));
    // Mọi quyền khác đều vô nghĩa khi không được mở chức năng đó
    for (const list of Object.values(permissions)) if (list.length && !list.includes('view')) list.unshift('view');
    if (!canGrant(db, c, permissions) || (old && !canGrant(db, c, old.permissions))) fail('Bạn chỉ phân được những quyền mà chính bạn đang có.');
    if (old) Object.assign(old, { name: a.name.trim(), description: a.description, permissions });
    else db.roles.push({ id: uid('role'), name: a.name.trim(), description: a.description, builtIn: false, permissions });
    audit(db, c, old ? 'update' : 'create', 'role', a.id, `${old ? 'Cập nhật phân quyền' : 'Tạo'} vai trò ${a.name.trim()}`);
  }),
  'role.delete': cmd('admin.approve', z.object({ id }), (db, c, a) => {
    const r = find(db.roles, a.id, 'vai trò');
    ensure(!r.builtIn, 'Không xóa được vai trò mặc định.');
    ensure(!db.users.some((u) => u.roleId === r.id), 'Còn nhân viên đang dùng vai trò này. Chuyển họ sang vai trò khác trước.');
    if (!canGrant(db, c, r.permissions)) fail('Bạn không có quyền xóa vai trò này.');
    db.roles = db.roles.filter((x) => x.id !== r.id);
    audit(db, c, 'delete', 'role', r.id, `Xóa vai trò ${r.name}`);
  }),
  'integration.save': cmd('admin.approve', z.object({ id, configured: z.boolean() }), (db, c, a) => {
    const x = find(db.integrations, a.id, 'tích hợp');
    x.status = a.configured ? 'configured' : 'not_configured';
    audit(db, c, 'update', 'settings', x.id, `${a.configured ? 'Đánh dấu cấu hình' : 'Xóa cấu hình'} tích hợp ${x.name}`);
  }),
};
