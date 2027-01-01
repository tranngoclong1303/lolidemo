import type {
  Booking,
  BookingMode,
  BookingStatus,
  Customer,
  Database,
  IndustryConfig,
  Order,
  OrderStatus,
  Product,
  StockLot,
  Variant,
} from './types';

/** Ngành mặc định khi tạo dữ liệu mới. Khi chạy, đọc từ db.industries. */
export const INDUSTRIES: Record<'pharmacy' | 'cosmetics' | 'fashion' | 'accessories' | 'general', IndustryConfig> = {
  pharmacy: {
    id: 'pharmacy',
    name: 'Dược / Sức khoẻ',
    description: 'Thuốc không kê đơn, thực phẩm bổ sung, sản phẩm chăm sóc sức khoẻ. Bật lô & hạn dùng.',
    variantAxes: ['Quy cách', 'Hương vị'],
    variantLabel: 'Quy cách',
    fields: { volume: 'Quy cách đóng gói', ingredients: 'Thành phần chính', batch: 'Số lô', expiry: 'Hạn sử dụng', expiryRequiredBatch: true },
    defaultCategories: ['Vitamin & khoáng chất', 'Thực phẩm bổ sung', 'Sản phẩm y tế', 'Dược mỹ phẩm', 'Sức khoẻ gia đình'],
    defaultUnits: ['Hộp', 'Chai', 'Tuýp', 'Gói', 'Viên', 'Miếng'],
  },
  cosmetics: {
    id: 'cosmetics',
    name: 'Mỹ phẩm',
    description: 'Skincare, trang điểm, chăm sóc cá nhân. Theo dõi dung tích, lô, hạn dùng.',
    variantAxes: ['Dung tích', 'Loại', 'Mùi hương'],
    variantLabel: 'Phân loại',
    fields: { volume: 'Dung tích', ingredients: 'Thành phần / ghi chú', batch: 'Số lô', expiry: 'Hạn sử dụng', expiryRequiredBatch: true },
    defaultCategories: ['Chăm sóc da', 'Trang điểm', 'Chăm sóc tóc', 'Chăm sóc cơ thể', 'Nước hoa'],
    defaultUnits: ['Chai', 'Hũ', 'Tuýp', 'Lọ', 'Thỏi', 'Hộp'],
  },
  fashion: {
    id: 'fashion',
    name: 'Thời trang',
    description: 'Quần áo, giày dép. Biến thể theo màu sắc và kích cỡ.',
    variantAxes: ['Màu sắc', 'Kích cỡ'],
    variantLabel: 'Màu / Size',
    fields: {},
    defaultCategories: ['Áo nữ', 'Áo nam', 'Quần', 'Váy & đầm', 'Áo khoác', 'Giày dép'],
    defaultUnits: ['Cái', 'Chiếc', 'Đôi', 'Bộ'],
  },
  accessories: {
    id: 'accessories',
    name: 'Phụ kiện',
    description: 'Túi, ví, trang sức, phụ kiện thời trang.',
    variantAxes: ['Màu sắc', 'Mẫu mã', 'Kích cỡ'],
    variantLabel: 'Mẫu / Màu',
    fields: {},
    defaultCategories: ['Túi xách', 'Ví & bóp', 'Trang sức', 'Mũ & nón', 'Phụ kiện tóc', 'Kính mắt'],
    defaultUnits: ['Cái', 'Chiếc', 'Đôi', 'Bộ', 'Chiếc'],
  },
  general: {
    id: 'general',
    name: 'Tổng hợp / Khác',
    description: 'Hàng hoá đa ngành, văn phòng phẩm, đồ gia dụng.',
    variantAxes: ['Phân loại', 'Kích cỡ', 'Màu sắc'],
    variantLabel: 'Phân loại',
    fields: {},
    defaultCategories: ['Hàng tổng hợp', 'Đồ gia dụng', 'Văn phòng phẩm'],
    defaultUnits: ['Cái', 'Hộp', 'Bộ', 'Chiếc'],
  },
};

export const ORDER_STATUS: Record<OrderStatus, { label: string; badge: string; desc: string }> = {
  draft: { label: 'Nháp', badge: 'badge-gray', desc: 'Chưa xác nhận, chưa trừ tồn kho, chưa tính doanh thu.' },
  pending_payment: { label: 'Chờ thanh toán', badge: 'badge-amber', desc: 'Đã giữ hàng nhưng chưa xác nhận, chưa trừ tồn kho.' },
  paid: { label: 'Đã thanh toán', badge: 'badge-blue', desc: 'Khách đã trả đủ, chờ xử lý/giao. Đã trừ tồn, đã tính doanh thu.' },
  processing: { label: 'Đang xử lý', badge: 'badge-blue', desc: 'Đã xác nhận và trừ tồn, đang soạn/giao. Đã tính doanh thu.' },
  completed: { label: 'Hoàn tất', badge: 'badge-green', desc: 'Đơn đã hoàn thành. Đã trừ tồn, đã tính doanh thu (có thể còn nợ).' },
  cancelled: { label: 'Đã hủy', badge: 'badge-red', desc: 'Không tính doanh thu; tồn kho được hoàn lại nếu đã trừ.' },
  returned: { label: 'Đã trả hàng', badge: 'badge-amber', desc: 'Đã trả toàn bộ hàng. Không tính doanh thu ròng.' },
};

export const RECOGNIZED_STATUSES: OrderStatus[] = ['paid', 'processing', 'completed', 'returned'];
export const STOCK_DEDUCTED_STATUSES: OrderStatus[] = ['paid', 'processing', 'completed', 'returned'];

export function isRecognized(order: Order): boolean {
  return RECOGNIZED_STATUSES.includes(order.status);
}

export const BOOKING_MODE: Record<BookingMode, { label: string; short: string; badge: string; color: string }> = {
  hold: { label: 'Giữ hàng', short: 'Giữ hàng', badge: 'badge-blue', color: '#1D63D8' },
  service: { label: 'Đặt lịch dịch vụ', short: 'Dịch vụ', badge: 'badge-teal', color: '#0B8A78' },
  delivery: { label: 'Giao / nhận hàng', short: 'Giao hàng', badge: 'badge-amber', color: '#B0690E' },
};

export const BOOKING_STATUS: Record<BookingStatus, { label: string; badge: string }> = {
  new: { label: 'Mới', badge: 'badge-gray' },
  confirmed: { label: 'Đã xác nhận', badge: 'badge-blue' },
  deposited: { label: 'Đã cọc', badge: 'badge-blue' },
  ready: { label: 'Sẵn sàng', badge: 'badge-teal' },
  in_progress: { label: 'Đang thực hiện / giao', badge: 'badge-teal' },
  completed: { label: 'Hoàn tất', badge: 'badge-green' },
  cancelled: { label: 'Đã hủy', badge: 'badge-red' },
};

export const BOOKING_STATUS_ORDER: BookingStatus[] = ['new', 'confirmed', 'deposited', 'ready', 'in_progress', 'completed', 'cancelled'];

export const PRODUCT_STATUS = {
  active: { label: 'Đang bán', badge: 'badge-green' },
  hidden: { label: 'Đã ẩn', badge: 'badge-gray' },
} as const;

export function productById(db: Pick<Database, 'products'>, id: string): Product | undefined {
  return db.products.find((p) => p.id === id);
}

export function variantById(db: Pick<Database, 'variants'>, id: string): Variant | undefined {
  return db.variants.find((v) => v.id === id);
}

export function categoryName(db: Pick<Database, 'categories'>, id?: string): string {
  return db.categories.find((c) => c.id === id)?.name ?? 'Chưa phân loại';
}

export function brandName(db: Pick<Database, 'brands'>, id?: string): string {
  return db.brands.find((b) => b.id === id)?.name ?? '';
}

export function branchName(db: Pick<Database, 'branches'>, id?: string): string {
  return db.branches.find((b) => b.id === id)?.name ?? '—';
}

export function warehouseName(db: Pick<Database, 'warehouses'>, id?: string): string {
  return db.warehouses.find((w) => w.id === id)?.name ?? '—';
}

export function customerName(db: Pick<Database, 'customers'>, id?: string): string {
  return db.customers.find((c) => c.id === id)?.name ?? 'Khách lẻ';
}

export function supplierName(db: Pick<Database, 'suppliers'>, id?: string): string {
  return db.suppliers.find((s) => s.id === id)?.name ?? '—';
}

export function tracksExpiry(product: Product | undefined, db?: Pick<Database, 'settings'>): boolean {
  if (!product) return false;
  if (!db || db.settings.enableExpiryTracking) return Boolean(product.expiryRequired);
  return false;
}

export function variantLabel(v: { label?: string } | undefined): string {
  return v?.label ?? '';
}

export function lineDisplayName(item: { name: string; label?: string }): string {
  return item.label ? `${item.name} (${item.label})` : item.name;
}

// ---------- Pricing & order math ----------
export interface OrderCalcLine {
  quantity: number;
  returnedQty: number;
  listPrice: number;
  unitPrice: number;
  costPrice: number;
}

export function lineGross(qty: number, listPrice: number): number {
  return qty * listPrice;
}

/**
 * Giá trị thuần trước thuế của đơn sau khi trừ hàng trả và phân bổ giảm giá đơn.
 * Giảm giá đơn được phân bổ theo tỷ trọng giá trị từng dòng; phần hàng trả cũng được
 * hoàn lại phần giảm giá đơn tương ứng theo tỷ lệ số lượng.
 */
export function calcOrderNet(order: Pick<Order, 'lines' | 'orderDiscount' | 'taxRate'>): {
  gross: number;
  lineDiscount: number;
  orderDiscount: number;
  returnsValue: number;
  netBeforeTax: number;
  taxAmount: number;
  netTotal: number;
} {
  const gross = order.lines.reduce((s, l) => s + l.quantity * l.listPrice, 0);
  const lineDiscount = order.lines.reduce((s, l) => s + l.quantity * (l.listPrice - l.unitPrice), 0);
  const totalLineValue = order.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const remainValue = order.lines.reduce((s, l) => s + (l.quantity - l.returnedQty) * l.unitPrice, 0);
  const returnedValue = order.lines.reduce((s, l) => s + l.returnedQty * l.unitPrice, 0);
  const remainRatio = totalLineValue > 0 ? remainValue / totalLineValue : 1;
  const orderDiscountRemaining = order.orderDiscount * remainRatio;
  const orderDiscountReturned = order.orderDiscount - orderDiscountRemaining;
  const netBeforeTax = remainValue - orderDiscountRemaining;
  // Phần trả hàng (trước thuế) dùng cho báo cáo doanh thu gộp trừ đi
  const returnsValueOut = Math.max(0, returnedValue - orderDiscountReturned);
  let taxAmount = 0;
  let netTotal = netBeforeTax;
  if (order.taxRate > 0) {
    // Ở cấp đơn, taxRate lưu theo cấu hình: >0 là thuế suất %; dấu âm biểu thị giá đã gồm thuế
    if (order.taxRate < 0) {
      taxAmount = netBeforeTax - netBeforeTax / (1 - order.taxRate / 100);
      netTotal = netBeforeTax;
    } else {
      taxAmount = netBeforeTax * (order.taxRate / 100);
      netTotal = netBeforeTax + taxAmount;
    }
  }
  return {
    gross,
    lineDiscount,
    orderDiscount: order.orderDiscount,
    returnsValue: returnsValueOut,
    netBeforeTax,
    taxAmount,
    netTotal,
  };
}

export function orderNetPaid(order: Pick<Order, 'paid' | 'refunded'>): number {
  return order.paid - order.refunded;
}

export function orderOutstanding(order: Pick<Order, 'lines' | 'orderDiscount' | 'taxRate' | 'paid' | 'refunded' | 'status' | 'total'>): number {
  if (order.status === 'draft' || order.status === 'pending_payment' || order.status === 'cancelled') return 0;
  const c = calcOrderNet(order);
  const due = c.netTotal;
  return Math.max(0, Math.round(due - (order.paid - order.refunded)));
}

export function orderCogs(order: Pick<Order, 'lines' | 'returns'>): number {
  const lineMap = new Map(order.lines.map((l) => [l.id, l]));
  let cogs = 0;
  for (const l of order.lines) {
    const remain = l.quantity - l.returnedQty;
    cogs += remain * l.costPrice;
  }
  // Hàng trả không nhập lại kho thì giá vốn vẫn tính
  for (const r of order.returns) {
    if (!r.restock) {
      for (const rl of r.lines) {
        const l = lineMap.get(rl.lineId);
        cogs += rl.quantity * (l?.costPrice ?? rl.costPrice);
      }
    }
  }
  return cogs;
}

export function orderProfit(order: Order, taxExclusiveRate: number, taxInclusiveRate: number): { revenue: number; cogs: number; profit: number } {
  const c = calcOrderNet(order);
  let revenue = c.netBeforeTax;
  if (order.taxRate < 0) revenue = c.netBeforeTax / (1 - order.taxRate / 100);
  void taxExclusiveRate;
  void taxInclusiveRate;
  const cogs = orderCogs(order);
  return { revenue, cogs, profit: revenue - cogs };
}

// ---------- Stock helpers (read-only) ----------
export function stockAt(db: Pick<Database, 'stockLevels'>, productId: string, variantId: string | undefined, warehouseId: string): number {
  return db.stockLevels.find((s) => s.productId === productId && (s.variantId ?? '') === (variantId ?? '') && s.warehouseId === warehouseId)?.quantity ?? 0;
}

export function totalStock(db: Pick<Database, 'stockLevels'>, productId: string, variantId: string | undefined, branchId?: string, warehouses?: Database['warehouses']): number {
  let sum = 0;
  for (const s of db.stockLevels) {
    if (s.productId !== productId || (s.variantId ?? '') !== (variantId ?? '')) continue;
    if (branchId) {
      const wh = warehouses?.find((w) => w.id === s.warehouseId);
      if (!wh || wh.branchId !== branchId) continue;
    }
    sum += s.quantity;
  }
  return sum;
}

/** Tồn của sản phẩm, gộp mọi biến thể và mọi kho */
export function productStock(db: Pick<Database, 'stockLevels'>, productId: string): number {
  return db.stockLevels.filter((s) => s.productId === productId).reduce((sum, s) => sum + s.quantity, 0);
}

/** Tóm tắt biến thể theo từng thuộc tính, ví dụ "4 size · 3 màu". Bỏ qua biến thể đã ẩn. */
export function variantSummary(variants: Variant[]): string {
  const active = variants.filter((v) => v.status === 'active');
  const list = active.length ? active : variants;
  const SHORT: Record<string, string> = { 'Kích cỡ': 'size', 'Màu sắc': 'màu' };
  const rank = (k: string) => (k === 'Kích cỡ' ? 0 : k === 'Màu sắc' ? 1 : 2);
  const names = [...new Set(list.flatMap((v) => Object.keys(v.attributes)))].sort((a, b) => rank(a) - rank(b));
  const parts = names.map((k) => `${new Set(list.map((v) => v.attributes[k]?.trim().toLowerCase()).filter(Boolean)).size} ${SHORT[k] ?? k.toLowerCase()}`);
  return parts.join(' · ') || (list.length ? `${list.length} biến thể` : '');
}

export type StockStatus = 'out' | 'low' | 'ok';

export function stockStatus(product: Product, qty: number, threshold: number): StockStatus {
  if (product.isService) return 'ok';
  if (qty <= 0) return 'out';
  const min = product.minStock ?? threshold;
  if (qty <= min) return 'low';
  return 'ok';
}

export interface ExpiryInfo {
  daysLeft: number;
  status: 'expired' | 'soon' | 'ok' | 'none';
}

export function expiryInfo(expiry: string | undefined, today: string, warnDays: number): ExpiryInfo {
  if (!expiry) return { daysLeft: 9999, status: 'none' };
  const d = new Date(`${expiry}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime();
  const daysLeft = Math.round(d / 86_400_000);
  if (daysLeft < 0) return { daysLeft, status: 'expired' };
  if (daysLeft <= warnDays) return { daysLeft, status: 'soon' };
  return { daysLeft, status: 'ok' };
}

export function expiringLots(db: Pick<Database, 'stockLots' | 'products'>, today: string, warnDays: number, branchId?: string, warehouseIds?: Set<string>): (StockLot & { product: Product | undefined; daysLeft: number; status: 'expired' | 'soon' })[] {
  const out: (StockLot & { product: Product | undefined; daysLeft: number; status: 'expired' | 'soon' })[] = [];
  for (const lot of db.stockLots) {
    if (lot.quantity <= 0 || !lot.expiryDate) continue;
    if (branchId && warehouseIds && !warehouseIds.has(lot.warehouseId)) continue;
    const info = expiryInfo(lot.expiryDate, today, warnDays);
    if (info.status === 'expired' || info.status === 'soon') {
      out.push({ ...lot, product: db.products.find((p) => p.id === lot.productId), daysLeft: info.daysLeft, status: info.status });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

export interface LowStockRow {
  product: Product;
  variant?: Variant;
  warehouseId: string;
  quantity: number;
  minStock: number;
}

export function lowStockRows(db: Pick<Database, 'stockLevels' | 'products' | 'variants'>, branchId?: string, warehouseIds?: Set<string>): LowStockRow[] {
  const rows: LowStockRow[] = [];
  const threshold = db.products.length ? 0 : 0;
  void threshold;
  for (const s of db.stockLevels) {
    const p = db.products.find((x) => x.id === s.productId);
    if (!p || p.isService || p.status !== 'active') continue;
    if (branchId && warehouseIds && !warehouseIds.has(s.warehouseId)) continue;
    const v = s.variantId ? db.variants.find((x) => x.id === s.variantId) : undefined;
    const min = s.minStock ?? p.minStock ?? 10;
    if (s.quantity <= min) {
      rows.push({ product: p, variant: v, warehouseId: s.warehouseId, quantity: s.quantity, minStock: min });
    }
  }
  return rows.sort((a, b) => a.quantity - b.quantity);
}

// ---------- Booking helpers ----------
export function minToHM(mins: number): string {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
export function hmToMin(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function bookingEnd(b: Pick<Booking, 'startTime' | 'endTime'>): string {
  if (b.endTime) return b.endTime;
  return minToHM(hmToMin(b.startTime) + 30);
}

export function findBookingConflicts(
  db: Pick<Database, 'bookings'>,
  input: { date: string; startTime: string; endTime?: string; branchId: string; excludeId?: string; staffId?: string },
): Booking[] {
  const s = hmToMin(input.startTime);
  const e = hmToMin(input.endTime || minToHM(s + 30));
  return db.bookings.filter((b) => {
    if (b.id === input.excludeId) return false;
    if (b.status === 'cancelled' || b.status === 'completed') return false;
    if (b.date !== input.date || b.branchId !== input.branchId) return false;
    const bs = hmToMin(b.startTime);
    const be = hmToMin(bookingEnd(b));
    const overlap = s < be && bs < e;
    if (!overlap) return false;
    // Trùng nhân sự (cùng người thực hiện) luôn là xung đột; khác nhân sự chỉ cảnh báo cùng chi nhánh
    return true;
  });
}

export function bookingPaid(b: Pick<Booking, 'payments'>): number {
  return b.payments.reduce((s, p) => s + p.amount, 0);
}

export function bookingRemaining(b: Pick<Booking, 'totalEstimate' | 'payments'>): number {
  return Math.max(0, b.totalEstimate - bookingPaid(b));
}

// ---------- Customer helpers ----------
export function customerDebt(db: Pick<Database, 'orders'>, customerId: string): { outstanding: number; orders: Order[] } {
  const orders = db.orders.filter((o) => o.customerId === customerId && orderOutstanding(o) > 0);
  return { outstanding: orders.reduce((s, o) => s + orderOutstanding(o), 0), orders };
}

export function customerTier(points: number): Customer['tier'] {
  if (points >= 1500) return 'Kim cương';
  if (points >= 500) return 'Vàng';
  return 'Bạc';
}

export function formatPoints(points: number): string {
  return `${Math.round(points).toLocaleString('vi-VN')} điểm`;
}
