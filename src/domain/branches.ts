import type { Database } from './types';

/** Những gì còn đang gắn với chi nhánh và phải có nơi nhận trước khi xóa. Giao diện dùng lại để báo số lượng. */
export function branchUse(db: Database, branchId: string) {
  const wh = new Set(db.warehouses.filter((w) => w.branchId === branchId).map((w) => w.id));
  const items = db.rental.items.filter((i) => i.branchId === branchId);
  const rentals = db.rental.bookings.filter((b) => b.branchId === branchId && b.status !== 'completed' && b.status !== 'cancelled');
  const stock = db.stockLevels.filter((s) => wh.has(s.warehouseId) && s.quantity > 0);
  const orders = db.orders.filter((o) => o.branchId === branchId && !o.stockDeducted && o.status !== 'cancelled' && o.status !== 'returned');
  const bookings = db.bookings.filter((b) => b.branchId === branchId && b.status !== 'completed' && b.status !== 'cancelled');
  const purchases = db.purchases.filter((p) => p.branchId === branchId && (p.status === 'draft' || p.status === 'ordered'));
  const users = db.users.filter((u) => u.branchIds.includes(branchId));
  return { items, rentals, stock, orders, bookings, purchases, users, total: items.length + rentals.length + stock.length + orders.length + bookings.length + purchases.length + users.length };
}
