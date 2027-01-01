import { z } from 'zod';
import type { Booking, Customer, Database, Order, OrderEvent, OrderLine, Purchase, PurchaseLine, Supplier, Voucher } from '../types';
import { adjustStock } from '../actions';
import { formatMoney } from '../../lib/format';
import { uid } from '../../lib/id';
import {
  BOOKING_MODE, BOOKING_STATUS, bookingPaid, bookingRemaining, calcOrderNet, customerName, findBookingConflicts, hmToMin, minToHM, orderOutstanding, stockAt, supplierName, warehouseName,
} from '../rules';
import { purchaseOutstanding } from '../reports';
import { audit, cmd, day, ensure, fail, find, hm, id, method, money, nextFree, optDay, optId, optTxt, pos, qty, txt, type CmdCtx } from './core';

const ev = (c: CmdCtx, type: OrderEvent['type'], text: string): OrderEvent => ({ id: uid('ev'), at: c.now, userId: c.userId, type, text });
const methodName = (db: Database, m: string) => db.paymentMethods.find((x) => x.id === m)?.name ?? m;
const orderCode = (db: Database) => nextFree(db, 'order', (n) => `HD${1000 + n}`, db.orders);

function newCustomer(db: Database, c: CmdCtx, v: { name: string; phone: string; email?: string; address?: string; groupId?: string; note?: string; creditLimit?: number }, from = ''): Customer {
  ensure(v.name.trim() && v.phone.trim(), 'Nhập tên và số điện thoại khách.');
  ensure(!db.customers.some((x) => x.phone === v.phone.trim()), 'Số điện thoại này đã có trong danh sách khách.');
  if (v.groupId) find(db.customerGroups, v.groupId, 'nhóm khách');
  const x: Customer = {
    id: uid('c'), code: nextFree(db, 'customer_code', (n) => `KH${String(n).padStart(3, '0')}`, db.customers), name: v.name.trim(), phone: v.phone.trim(), email: v.email, address: v.address, groupId: v.groupId, note: v.note,
    createdAt: c.now, points: 0, tier: 'Bạc', creditLimit: v.creditLimit ?? 5_000_000, active: true,
  };
  db.customers.push(x);
  audit(db, c, 'create', 'customer', x.id, `Tạo khách hàng ${x.name}${from}`);
  return x;
}

function deduct(db: Database, c: CmdCtx, o: Order) {
  for (const l of o.lines) {
    if (db.products.find((p) => p.id === l.productId)?.isService) continue;
    ensure(stockAt(db, l.productId, l.variantId, o.warehouseId) >= l.quantity, `Tồn kho không đủ cho ${l.name}${l.label ? ` (${l.label})` : ''}.`);
    adjustStock(db, { productId: l.productId, variantId: l.variantId, warehouseId: o.warehouseId, delta: -l.quantity, type: 'sale', refType: 'order', refId: o.id, userId: c.userId, reason: `Xuất bán ${o.code}`, at: c.now });
  }
  o.stockDeducted = true;
}
const orderAudit = (db: Database, c: CmdCtx, o: Order, action: string, text: string) => audit(db, c, action, 'order', o.id, `${text} (${o.code})`, o.branchId);

function voucher(db: Database, c: CmdCtx, v: Omit<Voucher, 'id' | 'code' | 'at' | 'createdBy'>): Voucher {
  const receipt = v.kind === 'receipt';
  const x: Voucher = { id: uid('vc'), code: nextFree(db, receipt ? 'voucher_receipt' : 'voucher_payment', (n) => `${receipt ? 'PT' : 'PC'}${300 + n}`, db.vouchers), at: c.now, createdBy: c.userId, ...v };
  db.vouchers.unshift(x);
  return x;
}
/** Biến thể phải thuộc đúng sản phẩm đã chọn. */
function pickProduct(db: Database, productId: string, variantId?: string) {
  const p = find(db.products, productId, 'sản phẩm');
  const v = variantId ? find(db.variants, variantId, 'biến thể') : undefined;
  ensure(!v || v.productId === p.id, 'Biến thể không thuộc sản phẩm này.');
  return { p, v };
}
function receive(db: Database, c: CmdCtx, pu: Purchase) {
  for (const l of pu.lines) {
    l.receivedQty = l.quantity;
    const { p, v } = pickProduct(db, l.productId, l.variantId);
    (v ?? p).costPrice = l.unitCost; // giá vốn theo lần nhập mới nhất
    adjustStock(db, { productId: p.id, variantId: v?.id, warehouseId: pu.warehouseId, delta: l.quantity, type: 'purchase', refType: 'purchase', refId: pu.id, userId: c.userId, reason: `Nhập hàng ${pu.code}`, unitCost: l.unitCost, at: c.now });
    if (l.lotCode && l.expiryDate) db.stockLots.push({ id: uid('lot'), productId: p.id, variantId: v?.id, warehouseId: pu.warehouseId, lotCode: l.lotCode, expiryDate: l.expiryDate, quantity: l.quantity });
  }
  pu.status = 'received';
  pu.receivedAt = c.now;
}
const mainWarehouse = (db: Database, branchId: string) => db.warehouses.find((w) => w.branchId === branchId && w.isDefault) ?? db.warehouses.find((w) => w.branchId === branchId) ?? fail('Chi nhánh này chưa có kho.');

export const salesCommands = {
  'customer.create': cmd('customers.create|pos.create', z.object({ name: txt(120), phone: txt(30), email: optTxt(200), address: optTxt(300), groupId: optId, note: optTxt(1000), creditLimit: money.optional() }), (db, c, a) => ({ id: newCustomer(db, c, a).id })),

  // ---------- Đơn bán ----------
  'order.create': cmd('pos.create', z.object({
    warehouseId: id, customerId: optId, note: optTxt(1000), orderDiscount: money, payNow: z.boolean(), payAmount: money, payMethod: method,
    lines: z.array(z.object({ productId: id, variantId: optId, quantity: pos, unitPrice: money })).min(1, 'giỏ hàng đang trống').max(300),
  }), (db, c, a) => {
    const wh = find(db.warehouses.filter((w) => !w.deleted), a.warehouseId, 'kho');
    const customer = a.customerId ? find(db.customers, a.customerId, 'khách hàng') : undefined;
    const code = orderCode(db);
    // Giá niêm yết và giá vốn luôn lấy từ dữ liệu trên server
    const lines: OrderLine[] = a.lines.map((l, i) => {
      const { p, v } = pickProduct(db, l.productId, l.variantId);
      const listPrice = (v ?? p).price;
      return { id: `ol_${code}_${i + 1}`, productId: p.id, variantId: v?.id, sku: (v ?? p).sku, name: p.name, label: v?.label, unit: p.unit, quantity: l.quantity, listPrice, unitPrice: l.unitPrice, costPrice: (v ?? p).costPrice, discount: (listPrice - l.unitPrice) * l.quantity, returnedQty: 0, returnableQty: l.quantity };
    });
    const subTotal = lines.reduce((s, l) => s + l.listPrice * l.quantity, 0);
    const after = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    const orderDiscount = Math.min(a.orderDiscount, after);
    const taxRate = db.settings.taxEnabled ? db.settings.taxRate : 0;
    const taxAmount = Math.round(((after - orderDiscount) * taxRate) / 100);
    const total = after - orderDiscount + taxAmount;
    const paid = a.payNow ? Math.min(a.payAmount, total) : 0;
    const status: Order['status'] = !a.payNow ? 'pending_payment' : paid >= total ? 'paid' : 'processing';
    const o: Order = {
      id: uid('o'), code, branchId: wh.branchId, warehouseId: wh.id, customerId: customer?.id, customerName: customer?.name, customerPhone: customer?.phone, status, lines,
      orderDiscount, discountType: 'amount', discountValue: a.orderDiscount, subTotal, taxAmount, taxRate, total, paid, refunded: 0, createdAt: c.now, updatedAt: c.now, createdBy: c.userId, sellerId: c.userId,
      note: a.note, returns: [], stockDeducted: false, channel: 'counter',
      events: [ev(c, 'created', `Tạo đơn ${code} tại POS`), ...(paid > 0 ? [ev(c, 'payment', `Thanh toán ${formatMoney(paid)} qua ${methodName(db, a.payMethod)}`)] : [])],
    };
    db.orders.unshift(o);
    if (status !== 'pending_payment') deduct(db, c, o);
    audit(db, c, 'create', 'order', o.id, `Tạo đơn ${code} — ${formatMoney(total)}`, o.branchId);
    return { id: o.id };
  }),
  'order.pay': cmd('orders.update', z.object({ id, amount: money, method }), (db, c, a) => {
    const o = find(db.orders, a.id, 'đơn hàng');
    ensure(a.amount > 0, 'Nhập số tiền thu.');
    ensure(o.status !== 'cancelled' && o.status !== 'returned', 'Đơn đã đóng, không thu thêm được.');
    const net = calcOrderNet(o).netTotal;
    const left = Math.max(0, Math.round(net - (o.paid - o.refunded)));
    ensure(a.amount <= left, `Đơn chỉ còn phải thu ${formatMoney(left)}.`);
    o.paid += a.amount;
    if (o.paid - o.refunded >= net && (o.status === 'processing' || o.status === 'pending_payment')) o.status = 'paid';
    o.updatedAt = c.now;
    o.events.push(ev(c, 'payment', `Thu thêm ${formatMoney(a.amount)} qua ${methodName(db, a.method)}`));
    if (o.status === 'paid' && !o.stockDeducted) { deduct(db, c, o); o.events.push(ev(c, 'stock', 'Đã trừ tồn kho theo đơn')); }
    orderAudit(db, c, o, 'update', `Thu thêm tiền ${formatMoney(a.amount)}`);
  }),
  'order.confirmStock': cmd('orders.update', z.object({ id }), (db, c, a) => {
    const o = find(db.orders, a.id, 'đơn hàng');
    ensure(!o.stockDeducted, 'Đơn này đã trừ tồn kho.');
    ensure(o.status !== 'cancelled' && o.status !== 'returned', 'Đơn đã đóng.');
    deduct(db, c, o);
    if (o.status === 'pending_payment') o.status = o.paid - o.refunded >= calcOrderNet(o).netTotal ? 'paid' : 'processing';
    o.updatedAt = c.now;
    o.events.push(ev(c, 'stock', 'Đã trừ tồn kho theo đơn'));
    orderAudit(db, c, o, 'update', 'Xác nhận đơn và trừ tồn kho');
  }),
  'order.complete': cmd('orders.update', z.object({ id }), (db, c, a) => {
    const o = find(db.orders, a.id, 'đơn hàng');
    ensure(o.stockDeducted && (o.status === 'paid' || o.status === 'processing'), 'Cần xác nhận và trừ tồn kho trước khi hoàn tất đơn.');
    o.status = 'completed'; o.updatedAt = c.now;
    o.events.push(ev(c, 'status', 'Chuyển sang hoàn tất'));
    orderAudit(db, c, o, 'update', 'Hoàn tất đơn');
  }),
  'order.cancel': cmd('orders.approve', z.object({ id }), (db, c, a) => {
    const o = find(db.orders, a.id, 'đơn hàng');
    ensure(o.status !== 'cancelled' && o.status !== 'returned', 'Đơn đã đóng.');
    if (o.stockDeducted) for (const l of o.lines) {
      const left = l.quantity - l.returnedQty;
      if (left > 0 && !db.products.find((p) => p.id === l.productId)?.isService) adjustStock(db, { productId: l.productId, variantId: l.variantId, warehouseId: o.warehouseId, delta: left, type: 'sale_return', refType: 'order', refId: o.id, userId: c.userId, reason: `Hủy đơn ${o.code} — hoàn tồn`, at: c.now });
    }
    o.status = 'cancelled'; o.stockDeducted = false; o.updatedAt = c.now;
    o.events.push(ev(c, 'status', 'Hủy đơn'));
    orderAudit(db, c, o, 'cancel', 'Hủy đơn và hoàn tồn');
  }),
  'order.return': cmd('orders.approve', z.object({ id, reason: txt(500), restock: z.boolean(), method, lines: z.array(z.object({ lineId: id, quantity: qty })).max(300) }), (db, c, a) => {
    const o = find(db.orders, a.id, 'đơn hàng');
    ensure(o.stockDeducted && o.status !== 'cancelled' && o.status !== 'returned', 'Đơn này không trả hàng được.');
    const picked = a.lines.filter((x) => x.quantity > 0);
    ensure(picked.length, 'Nhập số lượng cần trả cho ít nhất một dòng hàng.');
    ensure(new Set(picked.map((x) => x.lineId)).size === picked.length, 'Một dòng hàng bị nhập hai lần.');
    ensure(a.reason.trim(), 'Ghi lý do trả hàng.');
    const rows = picked.map((x) => {
      const l = find(o.lines, x.lineId, 'dòng hàng');
      ensure(x.quantity <= l.quantity - l.returnedQty, `${l.name} chỉ còn ${l.quantity - l.returnedQty} để trả.`);
      return { l, n: x.quantity };
    });
    const refund = rows.reduce((s, x) => s + x.n * x.l.unitPrice, 0);
    o.returns.push({
      id: uid('ret'), at: c.now, userId: c.userId, reason: a.reason.trim(), refundMethod: a.method, refundAmount: refund, restock: a.restock, warehouseId: o.warehouseId,
      lines: rows.map(({ l, n }) => ({ lineId: l.id, productId: l.productId, variantId: l.variantId, sku: l.sku, name: l.name, label: l.label, quantity: n, unitPrice: l.unitPrice, costPrice: l.costPrice })),
    });
    for (const { l, n } of rows) {
      l.returnedQty += n;
      if (a.restock) adjustStock(db, { productId: l.productId, variantId: l.variantId, warehouseId: o.warehouseId, delta: n, type: 'sale_return', refType: 'order', refId: o.id, userId: c.userId, reason: `Trả hàng ${o.code}`, at: c.now });
    }
    o.refunded += refund;
    if (o.lines.every((l) => l.returnedQty >= l.quantity)) o.status = 'returned';
    o.updatedAt = c.now;
    o.events.push(ev(c, 'return', `Trả ${rows.length} dòng hàng — hoàn ${formatMoney(refund)} (${a.reason.trim()})`));
    orderAudit(db, c, o, 'refund', `Trả hàng ${formatMoney(refund)}`);
  }),
  'order.printed': cmd('orders.view', z.object({ id }), (db, c, a) => { find(db.orders, a.id, 'đơn hàng').events.push(ev(c, 'printed', 'In hóa đơn')); }),

  // ---------- Lịch đặt bán lẻ ----------
  'booking.create': cmd('bookings.create', z.object({
    mode: z.enum(['hold', 'service', 'delivery']), customerId: optId, customerName: txt(120), customerPhone: txt(30), branchId: id, date: day, startTime: hm, durationMin: z.number().int().min(5).max(1440),
    productId: id, variantId: optId, quantity: pos, note: optTxt(1000), deposit: money, dueDate: optDay, force: z.boolean(),
  }), (db, c, a) => {
    ensure(a.customerName.trim() && a.customerPhone.trim(), 'Nhập tên và SĐT khách.');
    find(db.branches.filter((b) => !b.deleted), a.branchId, 'chi nhánh');
    if (a.customerId) find(db.customers, a.customerId, 'khách hàng');
    const { p, v } = pickProduct(db, a.productId, a.variantId);
    const endTime = minToHM(hmToMin(a.startTime) + a.durationMin);
    ensure(a.force || !findBookingConflicts(db, { date: a.date, startTime: a.startTime, endTime, branchId: a.branchId }).length, 'Có lịch trùng khung giờ. Kiểm tra lại rồi tạo lần nữa nếu vẫn muốn xếp.');
    const price = (v ?? p).price;
    const total = price * a.quantity;
    const b: Booking = {
      id: uid('bk'), code: nextFree(db, 'booking', (n) => `LD${200 + n}`, db.bookings), mode: a.mode, branchId: a.branchId, customerId: a.customerId, customerName: a.customerName.trim(), customerPhone: a.customerPhone.trim(),
      date: a.date, startTime: a.startTime, endTime, items: [{ id: uid('bi'), kind: p.isService ? 'service' : 'product', productId: p.id, variantId: v?.id, name: p.name, sku: (v ?? p).sku, label: v?.label, quantity: a.quantity, price }],
      note: a.note, status: a.deposit > 0 ? 'deposited' : 'new', deposit: a.deposit, totalEstimate: total, dueDate: a.dueDate, paymentStatus: a.deposit > 0 ? (a.deposit >= total ? 'paid' : 'partial') : 'unpaid',
      payments: a.deposit > 0 ? [{ id: uid('bkp'), at: c.now, amount: a.deposit, method: 'cash', userId: c.userId }] : [], createdAt: c.now, createdBy: c.userId,
    };
    db.bookings.push(b);
    audit(db, c, 'create', 'booking', b.id, `Tạo lịch ${b.code} — ${BOOKING_MODE[b.mode].label} cho ${b.customerName}`, b.branchId);
  }),
  'booking.status': cmd((a) => (a.status === 'cancelled' ? 'bookings.approve' : 'bookings.update'), z.object({ id, status: z.enum(['new', 'confirmed', 'deposited', 'ready', 'in_progress', 'completed', 'cancelled']) }), (db, c, a) => {
    const b = find(db.bookings, a.id, 'lịch đặt');
    const old = b.status;
    b.status = a.status;
    if (a.status === 'completed' && bookingRemaining(b) === 0) b.paymentStatus = 'paid';
    audit(db, c, 'update', 'booking', b.id, `Đổi trạng thái lịch ${b.code}: ${BOOKING_STATUS[old].label} → ${BOOKING_STATUS[a.status].label}`, b.branchId);
  }),
  'booking.deposit': cmd('bookings.update', z.object({ id, amount: money }), (db, c, a) => {
    const b = find(db.bookings, a.id, 'lịch đặt');
    ensure(a.amount > 0, 'Nhập số tiền cọc.');
    ensure(b.status !== 'cancelled' && b.status !== 'completed', 'Lịch đã đóng.');
    b.deposit += a.amount;
    b.payments.push({ id: uid('bkp'), at: c.now, amount: a.amount, method: 'cash', userId: c.userId });
    if (b.status === 'new') b.status = 'deposited';
    b.paymentStatus = bookingPaid(b) >= b.totalEstimate ? 'paid' : 'partial';
    audit(db, c, 'update', 'booking', b.id, `Thu cọc ${formatMoney(a.amount)} cho lịch ${b.code}`, b.branchId);
  }),
  'booking.toOrder': cmd(['bookings.update', 'orders.create'], z.object({ id }), (db, c, a) => {
    const b = find(db.bookings, a.id, 'lịch đặt');
    ensure(!b.orderId, 'Lịch này đã được tạo đơn rồi.');
    ensure(b.status !== 'cancelled', 'Lịch đã hủy.');
    const code = orderCode(db);
    const lines: OrderLine[] = b.items.filter((i) => i.productId).map((i, n) => {
      const p = db.products.find((x) => x.id === i.productId);
      const v = db.variants.find((x) => x.id === i.variantId);
      return { id: `ol_${code}_${n + 1}`, productId: i.productId!, variantId: i.variantId, sku: i.sku ?? p?.sku ?? '', name: i.name, label: i.label, unit: p?.unit ?? 'Cái', quantity: i.quantity, listPrice: i.price, unitPrice: i.price, costPrice: v?.costPrice ?? p?.costPrice ?? 0, discount: 0, returnedQty: 0, returnableQty: i.quantity };
    });
    ensure(lines.length, 'Lịch này không có sản phẩm để tạo đơn.');
    const taxRate = db.settings.taxEnabled ? db.settings.taxRate : 0;
    const subTotal = lines.reduce((s, l) => s + l.listPrice * l.quantity, 0);
    const taxAmount = Math.round((subTotal * taxRate) / 100);
    const total = subTotal + taxAmount;
    const paid = Math.min(bookingPaid(b), total);
    const o: Order = {
      id: uid('o'), code, branchId: b.branchId, warehouseId: mainWarehouse(db, b.branchId).id, customerId: b.customerId, customerName: b.customerName, customerPhone: b.customerPhone, status: 'pending_payment', lines, orderDiscount: 0, discountType: 'amount', discountValue: 0,
      subTotal, taxAmount, taxRate, total, paid, refunded: 0, createdAt: c.now, updatedAt: c.now, createdBy: c.userId, sellerId: c.userId, note: `Tạo từ lịch ${b.code}${b.note ? ` — ${b.note}` : ''}`, returns: [], stockDeducted: false, bookingId: b.id, channel: 'booking',
      events: [ev(c, 'created', `Tạo đơn từ lịch đặt ${b.code}`)],
    };
    db.orders.unshift(o);
    b.orderId = o.id; b.status = 'completed';
    audit(db, c, 'create', 'order', o.id, `Tạo đơn ${code} từ lịch ${b.code}`, o.branchId);
    return { id: o.id };
  }),

  // ---------- Thu chi ----------
  'voucher.create': cmd('finance.create', z.object({ kind: z.enum(['receipt', 'payment']), amount: money, method, category: txt(120), branchId: id, person: txt(120), note: optTxt(1000), refType: z.enum(['order', 'purchase', 'customer', 'supplier', 'other']).optional(), refId: optTxt(120) }), (db, c, a) => {
    ensure(a.amount > 0, 'Nhập số tiền.');
    ensure(a.person.trim(), 'Nhập người giao dịch / đối tượng.');
    find(db.branches.filter((b) => !b.deleted), a.branchId, 'chi nhánh');
    const v = voucher(db, c, { ...a, person: a.person.trim() });
    audit(db, c, 'create', 'voucher', v.id, `${v.kind === 'receipt' ? 'Phiếu thu' : 'Phiếu chi'} ${v.code} — ${formatMoney(v.amount)} (${v.category})`, v.branchId);
  }),
  'debt.collect': cmd('finance.update', z.object({ customerId: id }), (db, c, a) => {
    const who = find(db.customers, a.customerId, 'khách hàng');
    const open = db.orders.filter((o) => o.customerId === who.id && orderOutstanding(o) > 0).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
    const amount = open.reduce((s, o) => s + orderOutstanding(o), 0);
    ensure(amount > 0, 'Khách này không còn nợ.');
    const v = voucher(db, c, { kind: 'receipt', amount, method: 'cash', category: 'Thu nợ khách hàng', branchId: open[0].branchId, person: customerName(db, who.id), refType: 'customer', refId: who.id, note: '' });
    const parts = open.map((o) => {
      const take = orderOutstanding(o);
      o.paid += take; o.updatedAt = c.now;
      o.events.push(ev(c, 'payment', `Thu nợ ${formatMoney(take)} qua phiếu ${v.code}`));
      return `${o.code} ${formatMoney(take)}`;
    });
    v.note = `Thu nợ ${who.name} (${parts.join(', ')})`;
    audit(db, c, 'create', 'voucher', v.id, `Thu nợ ${formatMoney(amount)} từ ${who.name} (${open.length} đơn)`, v.branchId);
  }),

  // ---------- Mua hàng ----------
  'supplier.create': cmd('purchases.create', z.object({ name: txt(160), phone: txt(30), address: txt(300), contactName: optTxt(120), email: optTxt(200), taxCode: optTxt(40), note: optTxt(1000) }), (db, c, a) => {
    ensure(a.name.trim() && a.phone.trim(), 'Nhập tên và SĐT nhà cung cấp.');
    const s: Supplier = { ...a, id: uid('s'), code: nextFree(db, 'supplier_code', (n) => `NCC${String(n).padStart(3, '0')}`, db.suppliers), name: a.name.trim(), active: true };
    db.suppliers.push(s);
    audit(db, c, 'create', 'supplier', s.id, `Tạo nhà cung cấp ${s.name}`);
  }),
  'purchase.create': cmd((a) => (a.receiveNow ? ['purchases.create', 'purchases.approve'] : 'purchases.create'), z.object({
    supplierId: id, warehouseId: id, dueDate: optDay, note: optTxt(1000), receiveNow: z.boolean(),
    lines: z.array(z.object({ productId: id, variantId: optId, quantity: pos, unitCost: money, lotCode: optTxt(60), expiryDate: optDay })).min(1, 'chưa có dòng hàng').max(300),
  }), (db, c, a) => {
    find(db.suppliers, a.supplierId, 'nhà cung cấp');
    const wh = find(db.warehouses.filter((w) => !w.deleted), a.warehouseId, 'kho');
    const lines: PurchaseLine[] = a.lines.map((l) => { const { p, v } = pickProduct(db, l.productId, l.variantId); return { ...l, id: uid('pl'), sku: (v ?? p).sku, name: p.name, label: v?.label, receivedQty: 0 }; });
    const subTotal = lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);
    const shippingFee = Math.round(subTotal * 0.02);
    const pu: Purchase = { id: uid('po'), code: nextFree(db, 'purchase', (n) => `PN${String(n).padStart(4, '0')}`, db.purchases), supplierId: a.supplierId, branchId: wh.branchId, warehouseId: wh.id, status: 'ordered', lines, subTotal, discount: 0, shippingFee, otherFee: 0, total: subTotal + shippingFee, paid: 0, createdAt: c.now, dueDate: a.dueDate, note: a.note, createdBy: c.userId, payments: [] };
    db.purchases.unshift(pu);
    if (a.receiveNow) receive(db, c, pu);
    audit(db, c, 'create', 'purchase', pu.id, `${a.receiveNow ? 'Nhập hàng' : 'Đặt hàng'} ${pu.code} từ ${supplierName(db, pu.supplierId)} — ${formatMoney(pu.total)}`, pu.branchId);
  }),
  'purchase.receive': cmd('purchases.approve', z.object({ id }), (db, c, a) => {
    const pu = find(db.purchases, a.id, 'phiếu nhập');
    ensure(pu.status === 'ordered' || pu.status === 'draft', 'Phiếu này đã nhận hàng hoặc đã hủy.');
    receive(db, c, pu);
    audit(db, c, 'approve', 'purchase', pu.id, `Nhận hàng ${pu.code}`, pu.branchId);
  }),
  'purchase.pay': cmd('purchases.approve', z.object({ id, amount: money, method }), (db, c, a) => {
    const pu = find(db.purchases, a.id, 'phiếu nhập');
    const left = purchaseOutstanding(pu);
    ensure(a.amount > 0 && a.amount <= left, `Số tiền phải trong khoảng 1 – ${formatMoney(left)}.`);
    const v = voucher(db, c, { kind: 'payment', amount: a.amount, method: a.method, category: 'Thanh toán nhà cung cấp', branchId: pu.branchId, person: supplierName(db, pu.supplierId), note: `Trả tiền phiếu nhập ${pu.code}`, refType: 'purchase', refId: pu.id });
    pu.paid += a.amount;
    pu.payments.push({ id: uid('pp'), at: c.now, amount: a.amount, method: a.method, userId: c.userId, note: v.note });
    audit(db, c, 'create', 'voucher', v.id, `Chi trả NCC ${formatMoney(a.amount)} cho ${pu.code}`, pu.branchId);
  }),
  'purchase.return': cmd('purchases.approve', z.object({ id, reason: txt(500), lines: z.array(z.object({ lineId: id, quantity: qty })).max(300) }), (db, c, a) => {
    const pu = find(db.purchases, a.id, 'phiếu nhập');
    ensure(pu.status === 'received', 'Chỉ trả hàng từ phiếu đã nhận.');
    ensure(a.reason.trim(), 'Nhập lý do trả hàng.');
    const rows = a.lines.filter((x) => x.quantity > 0).map((x) => ({ l: find(pu.lines, x.lineId, 'dòng hàng'), n: x.quantity }));
    ensure(rows.length, 'Chọn số lượng hàng trả.');
    const before = db.supplierReturns.filter((r) => r.purchaseId === pu.id).flatMap((r) => r.lines);
    for (const { l, n } of rows) {
      const gone = before.filter((x) => x.productId === l.productId && x.variantId === l.variantId && x.lotCode === l.lotCode).reduce((s, x) => s + x.quantity, 0);
      ensure(n <= l.quantity - gone, `${l.name} chỉ còn trả được ${l.quantity - gone}.`);
      ensure(stockAt(db, l.productId, l.variantId, pu.warehouseId) >= n, `Tồn kho không đủ để trả ${l.name}.`);
      adjustStock(db, { productId: l.productId, variantId: l.variantId, warehouseId: pu.warehouseId, delta: -n, type: 'purchase_return', refType: 'return', refId: pu.id, userId: c.userId, reason: `Trả NCC ${a.reason.trim()}`, at: c.now });
    }
    const total = rows.reduce((s, x) => s + x.n * x.l.unitCost, 0);
    db.supplierReturns.unshift({
      id: uid('sr'), code: nextFree(db, 'supplier_return', (n) => `TN${String(n).padStart(4, '0')}`, db.supplierReturns), supplierId: pu.supplierId, warehouseId: pu.warehouseId, purchaseId: pu.id, at: c.now, total, reason: a.reason.trim(), userId: c.userId, refundMethod: 'credit', settlement: 'payable_reduction',
      lines: rows.map(({ l, n }) => ({ productId: l.productId, variantId: l.variantId, sku: l.sku, name: l.name, label: l.label, quantity: n, unitCost: l.unitCost, lotCode: l.lotCode })),
    });
    audit(db, c, 'create', 'purchase', pu.id, `Trả NCC ${formatMoney(total)} — ${a.reason.trim()}`, pu.branchId);
  }),

  // ---------- Kho ----------
  'stock.transfer': cmd('inventory.create', z.object({ from: id, to: id, productId: id, variantId: optId, quantity: pos, note: optTxt(500) }), (db, c, a) => {
    ensure(a.from !== a.to, 'Kho đi và kho đến phải khác nhau.');
    const from = find(db.warehouses.filter((w) => !w.deleted), a.from, 'kho đi'); const to = find(db.warehouses.filter((w) => !w.deleted), a.to, 'kho đến');
    const { p, v } = pickProduct(db, a.productId, a.variantId);
    const avail = stockAt(db, p.id, v?.id, from.id);
    ensure(avail >= a.quantity, `Kho nguồn chỉ còn ${avail}.`);
    const t = { id: uid('tr'), code: nextFree(db, 'transfer', (n) => `DC${String(n).padStart(4, '0')}`, db.transfers), fromWarehouseId: from.id, toWarehouseId: to.id, at: c.now, status: 'completed' as const, createdBy: c.userId, note: a.note, completedAt: c.now, lines: [{ id: uid('trl'), productId: p.id, variantId: v?.id, sku: (v ?? p).sku, name: p.name, label: v?.label, quantity: a.quantity }] };
    db.transfers.unshift(t);
    const move = { productId: p.id, variantId: v?.id, refType: 'transfer' as const, refId: t.id, userId: c.userId, reason: `Điều chuyển ${t.code}`, at: c.now };
    adjustStock(db, { ...move, warehouseId: from.id, delta: -a.quantity, type: 'transfer_out' });
    adjustStock(db, { ...move, warehouseId: to.id, delta: a.quantity, type: 'transfer_in' });
    audit(db, c, 'create', 'stock', t.id, `Điều chuyển ${t.code}: ${p.name} ×${a.quantity} (${from.name} → ${to.name})`);
  }),
  'stock.recount': cmd('inventory.update', z.object({ warehouseId: id, lines: z.array(z.object({ productId: id, variantId: optId, systemQty: qty, countedQty: qty, reason: txt(300) })).max(2000) }), (db, c, a) => {
    const wh = find(db.warehouses.filter((w) => !w.deleted), a.warehouseId, 'kho');
    const rows = a.lines.map((l) => ({ ...l, ...pickProduct(db, l.productId, l.variantId), now: stockAt(db, l.productId, l.variantId, wh.id) }));
    // Đơn bán có thể vừa làm đổi tồn trong lúc đang đếm
    const moved = rows.find((l) => l.countedQty !== l.systemQty && l.now !== l.systemQty);
    if (moved) fail(`Tồn của ${moved.p.name} vừa đổi thành ${moved.now} trong lúc kiểm kê. Mở lại phiếu kiểm kê để đếm tiếp.`);
    const diff = rows.filter((l) => l.countedQty !== l.systemQty);
    ensure(diff.length, 'Không có dòng nào lệch tồn.');
    ensure(diff.every((l) => l.reason.trim()), 'Nhập lý do cho các dòng có chênh lệch.');
    const rec = {
      id: uid('adj'), code: nextFree(db, 'adjust', (n) => `KK${String(n).padStart(4, '0')}`, db.adjustments), type: 'recount' as const, warehouseId: wh.id, at: c.now, userId: c.userId, status: 'posted' as const, note: `Kiểm kê kho ${warehouseName(db, wh.id)}`,
      lines: diff.map((l) => ({ id: uid('al'), productId: l.p.id, variantId: l.v?.id, sku: (l.v ?? l.p).sku, name: l.p.name, label: l.v?.label, systemQty: l.systemQty, countedQty: l.countedQty, diff: l.countedQty - l.systemQty, reason: l.reason.trim() })),
    };
    db.adjustments.unshift(rec);
    for (const l of rec.lines) adjustStock(db, { productId: l.productId, variantId: l.variantId, warehouseId: wh.id, delta: l.diff, type: 'recount', refType: 'recount', refId: rec.id, userId: c.userId, reason: l.reason, at: c.now });
    audit(db, c, 'update', 'stock', rec.id, `Kiểm kê ${rec.code}: điều chỉnh ${rec.lines.length} dòng`, wh.branchId);
  }),
};
