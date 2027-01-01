import type { Database } from '../src/domain/types';
import { can as canDo } from '../src/domain/permissions';

export type Can = (module: string, action: string) => boolean;
export function makeCan(db: Database, userId: string): Can {
  const user = db.users.find((u) => u.id === userId);
  return (m, a) => canDo(db, user, m, a);
}

/** Phần dữ liệu mà người này được phép thấy. Những gì không có quyền thì không rời khỏi server. */
export function viewFor(db: Database, userId: string): Database {
  const can = makeCan(db, userId);
  const any = (...mods: string[]) => mods.some((m) => can(m, 'view'));
  const list = <T>(ok: boolean, x: T[]): T[] => (ok ? x : []);
  const overview = ['dashboard', 'reports'];
  const goodsCost = ['products', 'pos', 'inventory', 'purchases', 'reports'].some((m) => can(m, 'view_cost'));
  const admin = can('admin', 'view');
  const myRole = db.users.find((u) => u.id === userId)?.roleId;
  const goods = any('products', 'pos', 'inventory', 'purchases', 'orders', 'bookings', ...overview);
  const noCost = <T extends { costPrice: number }>(x: T): T => (goodsCost ? x : { ...x, costPrice: 0 });
  const rental = can('rental', 'view');
  const rentalCost = can('rental', 'view_cost');
  return {
    ...db,
    counters: {},
    users: db.users.map((u) => (admin || u.id === userId ? u : { ...u, email: '', phone: '', lastLoginAt: undefined, hasPassword: undefined })),
    roles: db.roles.map((r) => (admin || r.id === myRole ? r : { ...r, permissions: {} })),
    products: list(goods, db.products).map(noCost),
    variants: list(goods, db.variants).map(noCost),
    stockLevels: list(goods, db.stockLevels),
    stockLots: list(any('inventory', ...overview), db.stockLots),
    movements: list(any('inventory', ...overview), db.movements).map((m) => (goodsCost ? m : { ...m, unitCost: undefined })),
    transfers: list(any('inventory'), db.transfers),
    adjustments: list(any('inventory'), db.adjustments),
    customers: list(any('customers', 'pos', 'rental', 'orders', 'bookings', 'finance', ...overview), db.customers),
    suppliers: list(any('purchases', 'finance'), db.suppliers),
    orders: list(any('orders', 'customers', 'finance', ...overview), db.orders).map((o) => (goodsCost ? o : { ...o, lines: o.lines.map(noCost), returns: o.returns.map((r) => ({ ...r, lines: r.lines.map(noCost) })) })),
    bookings: list(any('bookings', ...overview), db.bookings),
    purchases: list(any('purchases', 'finance', 'reports'), db.purchases),
    supplierReturns: list(any('purchases', 'finance'), db.supplierReturns),
    vouchers: list(any('finance', 'reports'), db.vouchers),
    auditLogs: list(admin, db.auditLogs),
    integrations: list(admin, db.integrations),
    rental: {
      ...db.rental,
      models: list(rental, db.rental.models),
      items: list(rental, db.rental.items).map((i) => (rentalCost ? i : { ...i, purchaseCost: 0 })),
      bookings: list(rental, db.rental.bookings),
      jobs: list(rental, db.rental.jobs),
      events: list(rental, db.rental.events),
    },
  };
}

/** Chỉ gửi về những nhóm dữ liệu vừa đổi, thay vì toàn bộ, sau mỗi thao tác. */
export function patchOf(before: Database, after: Database): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(after) as (keyof Database)[]) if (k !== 'rental' && JSON.stringify(before[k]) !== JSON.stringify(after[k])) out[k] = after[k];
  for (const k of Object.keys(after.rental) as (keyof Database['rental'])[]) if (JSON.stringify(before.rental[k]) !== JSON.stringify(after.rental[k])) out[`rental.${k}`] = after.rental[k];
  return out;
}
