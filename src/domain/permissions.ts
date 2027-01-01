import type { Database, Role, User } from './types';

export interface ModuleDef {
  key: string;
  label: string;
  actions: { key: string; label: string }[];
}

export const ALL_ACTIONS = ['view', 'create', 'update', 'delete', 'approve', 'export', 'view_cost'] as const;

export const MODULES: ModuleDef[] = [
  { key: 'rental', label: 'Cho thuê trang phục', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo booking' }, { key: 'update', label: 'Giao / nhận đồ, thu tiền, giặt sửa' }, { key: 'approve', label: 'Hủy, hoàn tiền, bỏ phí' }, { key: 'manage', label: 'Quản lý món đồ, bảng giá, cấu hình' }, { key: 'view_cost', label: 'Xem chi phí / lợi nhuận' }] },
  { key: 'dashboard', label: 'Tổng quan', actions: [{ key: 'view', label: 'Xem' }] },
  { key: 'pos', label: 'Bán hàng (POS)', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo đơn' }, { key: 'view_cost', label: 'Xem giá vốn / lợi nhuận' }] },
  { key: 'orders', label: 'Đơn hàng', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo' }, { key: 'update', label: 'Sửa / xác nhận' }, { key: 'approve', label: 'Hủy / hoàn tiền / trả hàng' }, { key: 'export', label: 'Xuất dữ liệu' }] },
  { key: 'products', label: 'Sản phẩm', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo' }, { key: 'update', label: 'Sửa' }, { key: 'delete', label: 'Ẩn / xóa' }, { key: 'export', label: 'Nhập / xuất Excel' }, { key: 'view_cost', label: 'Xem giá vốn' }] },
  { key: 'bookings', label: 'Lịch đặt', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo' }, { key: 'update', label: 'Sửa / đổi trạng thái' }, { key: 'approve', label: 'Hủy lịch' }] },
  { key: 'inventory', label: 'Kho', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Nhập / điều chuyển' }, { key: 'update', label: 'Kiểm kê / điều chỉnh' }, { key: 'approve', label: 'Duyệt điều chỉnh' }, { key: 'export', label: 'Xuất dữ liệu' }, { key: 'view_cost', label: 'Xem giá vốn tồn kho' }] },
  { key: 'purchases', label: 'Mua hàng & NCC', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo phiếu nhập' }, { key: 'update', label: 'Sửa phiếu' }, { key: 'approve', label: 'Nhận hàng / trả NCC / thanh toán' }, { key: 'export', label: 'Xuất dữ liệu' }, { key: 'view_cost', label: 'Xem giá vốn' }] },
  { key: 'customers', label: 'Khách hàng', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo' }, { key: 'update', label: 'Sửa' }, { key: 'delete', label: 'Ngừng hoạt động' }, { key: 'export', label: 'Xuất dữ liệu' }] },
  { key: 'finance', label: 'Thu chi & Công nợ', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo phiếu thu / chi' }, { key: 'update', label: 'Thu nợ / trả nợ NCC' }, { key: 'approve', label: 'Duyệt chi' }, { key: 'export', label: 'Xuất dữ liệu' }] },
  { key: 'reports', label: 'Báo cáo', actions: [{ key: 'view', label: 'Xem' }, { key: 'export', label: 'Xuất Excel/CSV' }, { key: 'view_cost', label: 'Xem lợi nhuận / giá vốn / chi phí' }] },
  { key: 'admin', label: 'Quản trị (người dùng, vai trò, cấu hình)', actions: [{ key: 'view', label: 'Xem' }, { key: 'create', label: 'Tạo' }, { key: 'update', label: 'Sửa' }, { key: 'delete', label: 'Xóa' }, { key: 'approve', label: 'Phân quyền / cấu hình' }] },
];

const ALL_KEYS = MODULES.map((m) => m.key);

function fullAccess(): Record<string, string[]> {
  const p: Record<string, string[]> = {};
  for (const m of MODULES) p[m.key] = m.actions.map((a) => a.key);
  return p;
}

export function defaultPermissionSets(): Record<'admin' | 'manager' | 'sales', Record<string, string[]>> {
  const admin = fullAccess();

  const manager: Record<string, string[]> = {
    rental: ['view', 'create', 'update', 'approve', 'manage', 'view_cost'],
    dashboard: ['view'],
    pos: ['view', 'create', 'view_cost'],
    orders: ['view', 'create', 'update', 'approve', 'export'],
    products: ['view', 'create', 'update', 'delete', 'export', 'view_cost'],
    bookings: ['view', 'create', 'update', 'approve'],
    inventory: ['view', 'create', 'update', 'approve', 'export', 'view_cost'],
    purchases: ['view', 'create', 'update', 'approve', 'export', 'view_cost'],
    customers: ['view', 'create', 'update', 'export'],
    finance: ['view', 'create', 'update', 'export'],
    reports: ['view', 'export', 'view_cost'],
    admin: ['view'],
  };

  const sales: Record<string, string[]> = {
    rental: ['view', 'create', 'update'],
    dashboard: ['view'],
    pos: ['view', 'create'],
    orders: ['view', 'create', 'update'],
    products: ['view'],
    bookings: ['view', 'create', 'update'],
    inventory: ['view'],
    customers: ['view', 'create', 'update'],
  };

  for (const k of ALL_KEYS) {
    if (!manager[k]) manager[k] = [];
    if (!sales[k]) sales[k] = [];
  }
  return { admin, manager, sales };
}

export function can(
  db: Pick<Database, 'roles' | 'users'>,
  user: User | null | undefined,
  moduleKey: string,
  action: string,
): boolean {
  if (!user) return false;
  if (!user.active) return false;
  const role = db.roles.find((r) => r.id === user.roleId);
  if (!role) return false;
  return (role.permissions[moduleKey] ?? []).includes(action);
}

export function roleName(db: Pick<Database, 'roles'>, roleId: string): string {
  return db.roles.find((r) => r.id === roleId)?.name ?? 'Không rõ';
}

export function userName(db: Pick<Database, 'users'>, userId?: string): string {
  return db.users.find((u) => u.id === userId)?.name ?? 'Hệ thống';
}

export function cloneRole(role: Role): Role {
  return { ...role, permissions: Object.fromEntries(Object.entries(role.permissions).map(([k, v]) => [k, [...v]])) };
}
