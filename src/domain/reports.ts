import type {
  Booking,
  Customer,
  Database,
  Order,
  OrderLine,
  PaymentMethod,
  Purchase,
  Supplier,
  Voucher,
} from './types';
import { calcOrderNet, isRecognized, orderOutstanding, orderCogs, customerDebt, bookingPaid } from './rules';
import { daysInRange, parseDate, toISODate } from '../lib/date';

export interface Period {
  from: string; // YYYY-MM-DD
  to: string;
}

export interface ReportFilter extends Period {
  branchId?: string; // '' = tất cả
  warehouseIds?: Set<string>;
}

function inRange(dt: string, p: Period): boolean {
  const d = dt.slice(0, 10);
  return d >= p.from && d <= p.to;
}

/** Lọc đơn theo chi nhánh/kho (dùng chung cho báo cáo) */
export function filterOrders(db: Database, f: ReportFilter): Order[] {
  return db.orders.filter((o) => {
    if (f.branchId && o.branchId !== f.branchId) return false;
    if (f.branchId && f.warehouseIds && !f.warehouseIds.has(o.warehouseId)) return false;
    return true;
  });
}

/** Nhận diện doanh thu, trả hàng, lợi nhuận đơn trong kỳ theo ngày tạo đơn */
export function orderMetrics(order: Order): {
  gross: number;
  discount: number;
  returns: number;
  netRevenue: number;
  tax: number;
  totalDue: number;
  cogs: number;
  profit: number;
  collected: number;
  outstanding: number;
} {
  const c = calcOrderNet(order);
  const gross = c.gross - c.lineDiscount - c.orderDiscount; // sau giảm giá trước thuế (gồm cả phần trả)
  const returns = c.returnsValue;
  const netBeforeTax = c.netBeforeTax;
  const revenueForProfit = order.taxRate < 0 ? netBeforeTax / (1 - order.taxRate / 100) : netBeforeTax;
  const cogs = orderCogs(order);
  const collected = order.paid - order.refunded;
  return {
    gross,
    discount: c.lineDiscount + c.orderDiscount,
    returns,
    netRevenue: revenueForProfit,
    tax: c.taxAmount,
    totalDue: c.netTotal,
    cogs,
    profit: revenueForProfit - cogs,
    collected,
    outstanding: orderOutstanding(order),
  };
}

export interface Summary {
  grossRevenue: number; // doanh thu gộp sau giảm giá, trước trả hàng, trước thuế
  returnsValue: number; // giá trị trả hàng (trước thuế)
  netRevenue: number; // doanh thu thuần (trước thuế)
  tax: number;
  invoiceTotal: number; // tổng phải thu khách (doanh thu + thuế)
  orderCount: number;
  avgOrderValue: number;
  cogs: number;
  profit: number;
  profitMargin: number;
  cashIn: number; // tiền thực thu từ bán hàng (gồm thu nợ cũ gắn với đơn)
  cashOut: number; // tiền chi tiền mặt/quỹ (phiếu chi, hoàn tiền, trả NCC)
  netCashFlow: number;
  receivables: number; // công nợ khách phát sinh từ đơn trong kỳ (còn lại)
  payables: number; // công nợ NCC phát sinh từ phiếu nhập trong kỳ (còn lại)
  otherIncome: number;
  otherExpense: number;
}

export function summarizeOrders(orders: Order[], db: Database, f: Period): Summary {
  const inPeriod = orders.filter((o) => inRange(o.createdAt, f) && isRecognized(o) && o.status !== 'cancelled');
  const counted = orders.filter((o) => isRecognized(o) && o.status !== 'cancelled');
  let grossRevenue = 0;
  let returnsValue = 0;
  let netRevenue = 0;
  let tax = 0;
  let invoiceTotal = 0;
  let cogs = 0;
  let profit = 0;
  for (const o of counted) {
    const m = orderMetrics(o);
    grossRevenue += m.gross;
    returnsValue += m.returns;
    netRevenue += m.netRevenue;
    tax += m.tax;
    invoiceTotal += m.totalDue;
    cogs += m.cogs;
    profit += m.profit;
  }

  // Tiền thực thu từ bán hàng trong kỳ:
  // - Phần khách trả ngay khi tạo đơn (paid trừ đi các phiếu thu nợ sau này gắn với đơn), trừ hoàn tiền
  // - Cộng các phiếu thu phát sinh trong kỳ (thu nợ khách, thu khác)
  const countedIds = new Set(counted.map((o) => o.id));
  let cashInOrders = 0;
  for (const o of db.orders) {
    if (!countedIds.has(o.id)) continue;
    if (o.createdAt.slice(0, 10) < f.from || o.createdAt.slice(0, 10) > f.to) continue;
    cashInOrders += saleTimePayment(db, o);
  }
  const receiptsInPeriod = db.vouchers.filter((v) => v.kind === 'receipt' && inRange(v.at, f));
  const expenses = db.vouchers.filter((v) => v.kind === 'payment' && inRange(v.at, f)).reduce((s, v) => s + v.amount, 0);
  const refundsOut = db.vouchers.filter((v) => v.kind === 'payment' && inRange(v.at, f) && (v.category === 'Hoàn tiền khách' || v.category === 'Trả hàng hoàn tiền')).reduce((s, v) => s + v.amount, 0);
  const cashIn = cashInOrders + receiptsInPeriod.reduce((s, v) => s + v.amount, 0);
  const cashOut = expenses;
  const netCashFlow = cashIn - cashOut;
  const otherIncome = receiptsInPeriod.filter((v) => v.refType === 'other' || !v.refType).reduce((s, v) => s + v.amount, 0);
  const otherExpense = expenses - refundsOut;

  const receivables = counted.reduce((s, o) => s + orderOutstanding(o), 0);
  const payables = db.purchases
    .filter((p) => inRange(p.createdAt, f) && p.status !== 'draft' && p.status !== 'cancelled')
    .reduce((s, p) => s + Math.max(0, p.total - p.paid), 0);

  const orderCount = inPeriod.length;
  return {
    grossRevenue,
    returnsValue,
    netRevenue,
    tax,
    invoiceTotal,
    orderCount,
    avgOrderValue: orderCount > 0 ? netRevenue / orderCount : 0,
    cogs,
    profit,
    profitMargin: netRevenue > 0 ? (profit / netRevenue) * 100 : 0,
    cashIn,
    cashOut,
    netCashFlow,
    receivables,
    payables,
    otherIncome,
    otherExpense,
  };
}

export type ChartGranularity = 'day' | 'week' | 'month';

export interface TimeSeriesPoint {
  key: string;
  label: string;
  tooltipLabel: string;
  revenue: number;
  profit: number;
  orders: number;
  cashIn: number;
  cashOut: number;
}

function bucketKey(dt: string, g: ChartGranularity): { key: string; label: string; tooltipLabel: string } {
  const d = parseDate(dt.slice(0, 10));
  if (g === 'month') {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { key, label: `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`, tooltipLabel: `Tháng ${d.getMonth() + 1}/${d.getFullYear()}` };
  }
  if (g === 'week') {
    // Tuần bắt đầu thứ Hai
    const dow = d.getDay();
    const off = dow === 0 ? -6 : 1 - dow;
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() + off);
    const key = toISODate(s);
    return { key, label: `${String(s.getDate()).padStart(2, '0')}/${String(s.getMonth() + 1).padStart(2, '0')}`, tooltipLabel: `Tuần ${String(s.getDate()).padStart(2, '0')}/${String(s.getMonth() + 1).padStart(2, '0')} – ${String(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6).getDate()).padStart(2, '0')}/${String(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6).getMonth() + 1).padStart(2, '0')}` };
  }
  return { key: dt.slice(0, 10), label: dt.slice(8, 10) + '/' + dt.slice(5, 7), tooltipLabel: `${dt.slice(8, 10)}/${dt.slice(5, 7)}/${dt.slice(0, 4)}` };
}

export function granularityFor(from: string, to: string, preferred?: ChartGranularity): ChartGranularity {
  if (preferred) return preferred;
  const days = daysInRange(from, to).length;
  if (days <= 14) return 'day';
  if (days <= 90) return 'week';
  return 'month';
}

export function buildTimeSeries(orders: Order[], db: Database, f: ReportFilter, g: ChartGranularity): TimeSeriesPoint[] {
  const recognized = orders.filter((o) => isRecognized(o) && o.status !== 'cancelled' && o.createdAt.slice(0, 10) >= f.from && o.createdAt.slice(0, 10) <= f.to);
  const map = new Map<string, TimeSeriesPoint>();
  const empty = (key: string, label: string, tooltipLabel: string): TimeSeriesPoint => ({ key, label, tooltipLabel, revenue: 0, profit: 0, orders: 0, cashIn: 0, cashOut: 0 });

  // Khởi tạo tất cả các mốc (kể cả mốc 0) để trục thời gian liên tục
  const days = daysInRange(f.from, f.to);
  for (const d of days) {
    const b = bucketKey(d, g);
    if (!map.has(b.key)) map.set(b.key, empty(b.key, b.label, b.tooltipLabel));
  }
  for (const o of recognized) {
    const b = bucketKey(o.createdAt, g);
    const p = map.get(b.key) ?? empty(b.key, b.label, b.tooltipLabel);
    const m = orderMetrics(o);
    p.revenue += m.netRevenue;
    p.profit += m.profit;
    p.orders += 1;
    map.set(b.key, p);
  }
  for (const o of db.orders) {
    if (!isRecognized(o) || o.status === 'cancelled') continue;
    if (f.branchId && o.branchId !== f.branchId) continue;
    const createdInRange = o.createdAt.slice(0, 10) >= f.from && o.createdAt.slice(0, 10) <= f.to;
    if (!createdInRange) continue;
    const amount = saleTimePayment(db, o);
    if (amount === 0) continue;
    const b = bucketKey(o.createdAt, g);
    const p = map.get(b.key);
    if (p) p.cashIn += amount;
  }
  for (const v of db.vouchers) {
    const d = v.at.slice(0, 10);
    if (d < f.from || d > f.to) continue;
    if (f.branchId && v.branchId !== f.branchId) continue;
    const b = bucketKey(v.at, g);
    const p = map.get(b.key);
    if (!p) continue;
    if (v.kind === 'receipt') p.cashIn += v.amount;
    if (v.kind === 'payment') p.cashOut += v.amount;
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * Tiền khách trả ngay tại thời điểm lập đơn (không gồm các phiếu thu nợ phát sinh sau),
 * đã trừ phần hoàn tiền.
 */
export function saleTimePayment(db: Pick<Database, 'vouchers'>, order: Order): number {
  const collections = db.vouchers
    .filter((v) => v.kind === 'receipt' && v.refType === 'order' && v.refId === order.id)
    .reduce((s, v) => s + v.amount, 0);
  return Math.max(0, order.paid - collections - order.refunded);
}

export interface ProductSalesRow {
  productId: string;
  variantId?: string;
  sku: string;
  name: string;
  label?: string;
  quantity: number;
  returnedQty: number;
  netQuantity: number;
  revenue: number;
  cogs: number;
  profit: number;
  orders: number;
}

export function productSales(_db: Database, orders: Order[], f: ReportFilter): ProductSalesRow[] {
  const map = new Map<string, ProductSalesRow>();
  for (const o of orders) {
    if (!isRecognized(o) || o.status === 'cancelled') continue;
    if (o.createdAt.slice(0, 10) < f.from || o.createdAt.slice(0, 10) > f.to) continue;
    const c = calcOrderNet(o);
    const lineTotal = o.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
    const discountRatio = lineTotal > 0 ? c.netBeforeTax / lineTotal : 1;
    for (const l of o.lines) {
      const key = `${l.productId}::${l.variantId ?? ''}`;
      const p = map.get(key) ?? { productId: l.productId, variantId: l.variantId, sku: l.sku, name: l.name, label: l.label, quantity: 0, returnedQty: 0, netQuantity: 0, revenue: 0, cogs: 0, profit: 0, orders: 0 };
      const qty = l.quantity;
      const ret = l.returnedQty;
      const net = qty - ret;
      const rev = net * l.unitPrice * discountRatio;
      const cogsVal = net * l.costPrice;
      p.quantity += qty;
      p.returnedQty += ret;
      p.netQuantity += net;
      p.revenue += rev;
      p.cogs += cogsVal;
      p.profit += rev - cogsVal;
      p.orders += 1;
      map.set(key, p);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

export interface StockValuationRow {
  productId: string;
  variantId?: string;
  sku: string;
  name: string;
  label?: string;
  warehouseId: string;
  quantity: number;
  costPrice: number;
  value: number;
}

export function stockValuation(db: Database, branchId?: string, warehouseIds?: Set<string>): StockValuationRow[] {
  const rows: StockValuationRow[] = [];
  for (const s of db.stockLevels) {
    if (s.quantity === 0) continue;
    if (branchId && warehouseIds && !warehouseIds.has(s.warehouseId)) continue;
    const p = db.products.find((x) => x.id === s.productId);
    if (!p) continue;
    const v = s.variantId ? db.variants.find((x) => x.id === s.variantId) : undefined;
    const cost = v?.costPrice ?? p.costPrice;
    rows.push({ productId: p.id, variantId: v?.id, sku: v?.sku ?? p.sku, name: p.name, label: v?.label, warehouseId: s.warehouseId, quantity: s.quantity, costPrice: cost, value: s.quantity * cost });
  }
  return rows;
}

export interface CustomerDebtRow {
  customer: Customer;
  totalSales: number;
  outstanding: number;
  orderCount: number;
  lastOrderAt?: string;
}

export function customerDebtReport(db: Database, f?: Period, branchId?: string): CustomerDebtRow[] {
  const rows: CustomerDebtRow[] = [];
  for (const c of db.customers) {
    const orders = db.orders.filter((o) => o.customerId === c.id && (!branchId || o.branchId === branchId));
    const salesOrders = orders.filter((o) => isRecognized(o) && o.status !== 'cancelled');
    const totalSales = salesOrders.reduce((s, o) => s + calcOrderNet(o).netTotal, 0);
    const outstanding = orders.reduce((s, o) => s + orderOutstanding(o), 0);
    const lastOrderAt = salesOrders.map((o) => o.createdAt).sort().pop();
    if (f) {
      const periodOrders = salesOrders.filter((o) => inRange(o.createdAt, f));
      if (!periodOrders.length && outstanding <= 0) continue;
    }
    if (outstanding > 0 || totalSales > 0) {
      rows.push({ customer: c, totalSales, outstanding, orderCount: salesOrders.length, lastOrderAt });
    }
  }
  return rows.sort((a, b) => b.outstanding - a.outstanding || b.totalSales - a.totalSales);
}

export interface SupplierDebtRow {
  supplier: Supplier;
  totalPurchases: number;
  outstanding: number;
  purchaseCount: number;
}

export function supplierDebtReport(db: Database): SupplierDebtRow[] {
  const rows: SupplierDebtRow[] = [];
  for (const s of db.suppliers) {
    const purchases = db.purchases.filter((p) => p.supplierId === s.id && p.status !== 'draft' && p.status !== 'cancelled');
    const totalPurchases = purchases.reduce((sum, p) => sum + p.total, 0);
    const returnsCredit = db.supplierReturns
      .filter((r) => r.supplierId === s.id && r.settlement === 'payable_reduction')
      .reduce((sum, r) => sum + r.total, 0);
    const outstanding = Math.max(0, purchases.reduce((sum, p) => sum + Math.max(0, p.total - p.paid), 0) - returnsCredit);
    rows.push({ supplier: s, totalPurchases, outstanding, purchaseCount: purchases.length });
  }
  return rows.sort((a, b) => b.outstanding - a.outstanding);
}

export function purchaseOutstanding(p: Purchase): number {
  return p.status === 'draft' || p.status === 'cancelled' ? 0 : Math.max(0, p.total - p.paid);
}

export interface UpcomingBooking {
  booking: Booking;
  daysUntil: number;
  overdue: boolean;
}

export function bookingsAgenda(db: Database, today: string, branchId?: string): { upcoming: UpcomingBooking[]; overdue: UpcomingBooking[] } {
  const active = db.bookings.filter((b) => b.status !== 'cancelled' && b.status !== 'completed' && (!branchId || b.branchId === branchId));
  const upcoming: UpcomingBooking[] = [];
  const overdue: UpcomingBooking[] = [];
  const t = parseDate(today).getTime();
  for (const b of active) {
    const daysUntil = Math.round((parseDate(b.date).getTime() - t) / 86_400_000);
    if (daysUntil < 0) overdue.push({ booking: b, daysUntil, overdue: true });
    else if (daysUntil <= 7) upcoming.push({ booking: b, daysUntil, overdue: false });
  }
  upcoming.sort((a, b) => (a.booking.date + a.booking.startTime).localeCompare(b.booking.date + b.booking.startTime));
  overdue.sort((a, b) => b.booking.date.localeCompare(a.booking.date));
  return { upcoming, overdue };
}

export interface VoucherSummary {
  receipts: number;
  payments: number;
  byCategory: { category: string; kind: string; amount: number; count: number }[];
}

export function voucherSummary(db: Database, f: Period & { branchId?: string }): VoucherSummary {
  const list = db.vouchers.filter((v) => v.at.slice(0, 10) >= f.from && v.at.slice(0, 10) <= f.to && (!f.branchId || v.branchId === f.branchId));
  const map = new Map<string, { category: string; kind: string; amount: number; count: number }>();
  for (const v of list) {
    const key = `${v.kind}::${v.category}`;
    const row = map.get(key) ?? { category: v.category, kind: v.kind, amount: 0, count: 0 };
    row.amount += v.amount;
    row.count += 1;
    map.set(key, row);
  }
  return {
    receipts: list.filter((v) => v.kind === 'receipt').reduce((s, v) => s + v.amount, 0),
    payments: list.filter((v) => v.kind === 'payment').reduce((s, v) => s + v.amount, 0),
    byCategory: [...map.values()].sort((a, b) => b.amount - a.amount),
  };
}

export function methodLabel(methods: { id: PaymentMethod; name: string; code: string }[], id: PaymentMethod): string {
  return methods.find((m) => m.id === id)?.name ?? id;
}

export function receiptTotal(vouchers: Voucher[]): number {
  return vouchers.filter((v) => v.kind === 'receipt').reduce((s, v) => s + v.amount, 0);
}

export function sampleLedger(db: Database, customerId: string): { orderCode: string; at: string; total: number; paid: number; outstanding: number; event: string }[] {
  return db.orders
    .filter((o) => o.customerId === customerId)
    .flatMap((o) => {
      const lines = [{ orderCode: o.code, at: o.createdAt, total: calcOrderNet(o).netTotal, paid: o.paid - o.refunded, outstanding: orderOutstanding(o), event: 'Tạo đơn' }];
      for (const e of o.events.filter((x) => x.type === 'payment')) {
        lines.push({ orderCode: o.code, at: e.at, total: 0, paid: 0, outstanding: 0, event: e.text });
      }
      return lines;
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function bookingStats(db: Database, f: PeriodRange): { total: number; byStatus: Record<string, number>; depositCollected: number } {
  const list = db.bookings.filter((b) => b.date >= f.from && b.date <= f.to);
  const byStatus: Record<string, number> = {};
  for (const b of list) byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;
  return {
    total: list.length,
    byStatus,
    depositCollected: list.reduce((s, b) => s + bookingPaid(b), 0),
  };
}

export interface PeriodRange extends Period {}

export function debtAging(db: Database, customerId: string, today: string): { current: number; d1_30: number; d31_60: number; d61plus: number } {
  const out = { current: 0, d1_30: 0, d31_60: 0, d61plus: 0 };
  const { orders } = customerDebt(db, customerId);
  for (const o of orders) {
    const amt = orderOutstanding(o);
    const age = Math.round((parseDate(today).getTime() - parseDate(o.createdAt.slice(0, 10)).getTime()) / 86_400_000);
    if (age <= 0) out.current += amt;
    else if (age <= 30) out.d1_30 += amt;
    else if (age <= 60) out.d31_60 += amt;
    else out.d61plus += amt;
  }
  return out;
}

export function linesSummary(lines: OrderLine[]): { qty: number; amount: number } {
  return lines.reduce((s, l) => ({ qty: s.qty + l.quantity, amount: s.amount + l.quantity * l.unitPrice }), { qty: 0, amount: 0 });
}
