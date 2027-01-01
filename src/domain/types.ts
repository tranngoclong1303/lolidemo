import type { RentalData } from './rental/types';

export type ID = string;

/** Mã ngành hàng trong db.industries; người dùng tự thêm được */
export type Industry = string;

export interface IndustryConfig {
  id: Industry;
  name: string;
  description: string;
  /** Các trường thuộc tính biến thể gợi ý */
  variantAxes: string[];
  /** Thuật ngữ cho biến thể */
  variantLabel: string;
  /** Nhãn cho các trường bổ sung */
  fields: {
    volume?: string;
    ingredients?: string;
    batch?: string;
    expiry?: string;
    expiryRequiredBatch?: boolean;
  };
  defaultCategories: string[];
  defaultUnits: string[];
}

export interface Settings {
  storeName: string;
  storeLegalName: string;
  taxCode: string;
  phone: string;
  address: string;
  industry: Industry;
  currency: string;
  /** VND không dùng số lẻ; vẫn giữ cấu hình để mở rộng */
  priceDecimals: number;
  taxEnabled: boolean;
  taxRate: number;
  /** Thuế tính cộng thêm vào giá bán (true) hay đã bao gồm trong giá (false) */
  taxExclusive: boolean;
  enableLoyalty: boolean;
  enableExpiryTracking: boolean;
  requireBatchForExpiry: boolean;
  lowStockThreshold: number;
  expiryWarningDays: number;
  bookingModes: { hold: boolean; service: boolean; delivery: boolean };
  invoiceFooter: string;
  invoicePaper: 'a5' | '80';
  demoDate: string;
  dataVersion: number;
  /** Nhận diện riêng của shop, dùng ở trang đăng nhập và thanh menu */
  logo?: string;
  brandColor?: string;
  tagline?: string;
  contactEmail?: string;
}

export interface Branch {
  id: ID;
  code: string;
  name: string;
  address: string;
  phone: string;
  managerId?: ID;
  active: boolean;
  /** Đã xóa nhưng còn đứng tên trong đơn và phiếu cũ */
  deleted?: boolean;
}

export interface Warehouse {
  id: ID;
  branchId: ID;
  name: string;
  code: string;
  isDefault: boolean;
  deleted?: boolean;
}

export type PermissionAction = 'view' | 'create' | 'update' | 'delete' | 'approve' | 'export';

export interface Role {
  id: ID;
  name: string;
  description: string;
  builtIn: boolean;
  permissions: Record<string, string[]>;
}

export interface User {
  id: ID;
  name: string;
  email: string;
  phone: string;
  roleId: ID;
  branchIds: ID[];
  active: boolean;
  initials: string;
  color: string;
  /** Chỉ có khi người xem được vào phần Quản trị */
  lastLoginAt?: string;
  hasPassword?: boolean;
}

export type PriceTier = 'retail' | 'agent' | 'vip';

export interface Category {
  id: ID;
  name: string;
  parentId?: ID;
  industry?: Industry;
  description?: string;
}

export interface Brand {
  id: ID;
  name: string;
  country?: string;
}

export interface AttributeDef {
  id: ID;
  name: string;
  values: string[];
}

export interface Product {
  id: ID;
  sku: string;
  barcode: string;
  name: string;
  /** Ảnh đại diện */
  image?: string;
  /** Toàn bộ ảnh; ảnh đại diện luôn nằm trong danh sách này */
  images?: string[];
  description: string;
  categoryId: ID;
  brandId?: ID;
  /** Ngành của sản phẩm; quyết định các trường bổ sung hiển thị */
  industry: Industry;
  unit: string;
  costPrice: number;
  price: number;
  agentPrice?: number;
  vipPrice?: number;
  taxRate?: number;
  status: 'active' | 'hidden';
  /** Đã xóa nhưng còn nằm trong đơn cũ; luôn kèm status 'hidden' */
  deletedAt?: string;
  hasVariants: boolean;
  isService?: boolean;
  minStock?: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  createdBy: ID;
  // Trường bổ sung theo ngành
  volume?: string;
  ingredients?: string;
  usageNotes?: string;
  expiryRequired?: boolean;
  shelfLife?: string;
}

export interface Variant {
  id: ID;
  productId: ID;
  sku: string;
  barcode: string;
  /** Nhãn hiển thị, vd "Đỏ / M" */
  label: string;
  attributes: Record<string, string>;
  costPrice: number;
  price: number;
  agentPrice?: number;
  vipPrice?: number;
  status: 'active' | 'hidden';
  sortOrder: number;
  image?: string;
}

/** Tồn theo lô (dùng cho ngành có hạn dùng) */
export interface StockLot {
  id: ID;
  productId: ID;
  variantId?: ID;
  warehouseId: ID;
  lotCode: string;
  expiryDate?: string;
  quantity: number;
}

/** Tồn tổng theo SKU/kho (không phân lô) */
export interface StockLevel {
  productId: ID;
  variantId?: ID;
  warehouseId: ID;
  quantity: number;
  minStock?: number;
  updatedAt: string;
}

export type StockMoveType =
  | 'purchase'
  | 'purchase_return'
  | 'sale'
  | 'sale_return'
  | 'transfer_out'
  | 'transfer_in'
  | 'adjust'
  | 'recount'
  | 'opening';

export interface StockMovement {
  id: ID;
  type: StockMoveType;
  warehouseId: ID;
  productId: ID;
  variantId?: ID;
  lotId?: ID;
  /** Dương: nhập; Âm: xuất */
  quantity: number;
  unitCost?: number;
  refType?: 'order' | 'purchase' | 'return' | 'transfer' | 'adjust' | 'recount' | 'opening';
  refId?: string;
  reason?: string;
  userId: ID;
  createdAt: string;
  balanceAfter?: number;
}

export interface CustomerGroup {
  id: ID;
  name: string;
  color: string;
  discountPercent?: number;
}

export interface Customer {
  id: ID;
  code: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  groupId?: ID;
  note?: string;
  createdAt: string;
  points: number;
  tier: 'Bạc' | 'Vàng' | 'Kim cương';
  /** Hạn mức công nợ */
  creditLimit: number;
  active: boolean;
}

export interface Supplier {
  id: ID;
  code: string;
  name: string;
  contactName?: string;
  phone: string;
  email?: string;
  address: string;
  taxCode?: string;
  note?: string;
  active: boolean;
}

export type PaymentMethod = 'cash' | 'transfer' | 'card' | 'wallet' | 'custom';

export interface PaymentMethodConfig {
  id: PaymentMethod;
  name: string;
  code: string;
  active: boolean;
  isDefault?: boolean;
  note?: string;
}

export type OrderStatus = 'draft' | 'pending_payment' | 'paid' | 'processing' | 'completed' | 'cancelled' | 'returned';

export interface OrderLine {
  id: ID;
  productId: ID;
  variantId?: ID;
  sku: string;
  name: string;
  label?: string;
  unit: string;
  quantity: number;
  /** Giá bán tại thời điểm bán, trước giảm giá */
  listPrice: number;
  /** Đơn giá sau giảm giá dòng */
  unitPrice: number;
  costPrice: number;
  discount: number;
  /** Số lượng đã trả */
  returnableQty: number;
  returnedQty: number;
  note?: string;
  lotId?: string;
}

export type PaymentKind = 'payment' | 'refund';

export interface Payment {
  id: ID;
  at: string;
  amount: number;
  method: PaymentMethod;
  kind: PaymentKind;
  note?: string;
  userId: ID;
  /** reference tới orders.id hoặc anything */
  refType: 'order' | 'invoice' | 'deposit';
  refId: ID;
}

export interface ReturnRecord {
  id: ID;
  at: string;
  userId: ID;
  reason: string;
  lines: { lineId: ID; productId: ID; variantId?: ID; sku: string; name: string; label?: string; quantity: number; unitPrice: number; costPrice: number }[];
  refundMethod: PaymentMethod;
  refundAmount: number;
  /** Phí giữ lại khi trả hàng (kiểm tra chất lượng,...) */
  fee?: number;
  restock: boolean;
  warehouseId: ID;
  note?: string;
}

export interface OrderEvent {
  id: ID;
  at: string;
  userId: ID;
  type: 'created' | 'updated' | 'status' | 'payment' | 'stock' | 'note' | 'return' | 'printed' | 'whatsapp';
  text: string;
}

export interface Order {
  id: ID;
  code: string;
  branchId: ID;
  warehouseId: ID;
  customerId?: ID;
  customerName?: string;
  customerPhone?: string;
  status: OrderStatus;
  lines: OrderLine[];
  /** Giảm giá trên toàn đơn (số tiền) */
  orderDiscount: number;
  discountType: 'amount' | 'percent';
  discountValue: number;
  subTotal: number;
  taxAmount: number;
  taxRate: number;
  total: number;
  paid: number;
  refunded: number;
  createdAt: string;
  updatedAt: string;
  createdBy: ID;
  sellerId?: ID;
  note?: string;
  returns: ReturnRecord[];
  events: OrderEvent[];
  bookingId?: ID;
  /** Đã xuất kho hay chưa (tránh trừ tồn 2 lần) */
  stockDeducted: boolean;
  /** Doanh thu đã được ghi nhận (tính báo cáo) khi trạng thái completed/paid */
  channel?: 'counter' | 'phone' | 'online' | 'booking';
}

export type BookingMode = 'hold' | 'service' | 'delivery';

export type BookingStatus = 'new' | 'confirmed' | 'deposited' | 'ready' | 'in_progress' | 'completed' | 'cancelled';

export interface Booking {
  id: ID;
  code: string;
  mode: BookingMode;
  branchId: ID;
  customerId?: ID;
  customerName: string;
  customerPhone: string;
  /** Ngày ISO, giờ HH:mm */
  date: string;
  startTime: string;
  endTime?: string;
  items: {
    id: ID;
    kind: 'product' | 'service';
    productId?: ID;
    variantId?: ID;
    name: string;
    sku?: string;
    label?: string;
    quantity: number;
    price: number;
  }[];
  note?: string;
  status: BookingStatus;
  deposit: number;
  totalEstimate: number;
  dueDate?: string;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  payments: { id: ID; at: string; amount: number; method: PaymentMethod; userId: ID }[];
  orderId?: ID;
  createdAt: string;
  createdBy: ID;
  staffId?: ID;
  address?: string;
}

export interface PurchaseLine {
  id: ID;
  productId: ID;
  variantId?: ID;
  sku: string;
  name: string;
  label?: string;
  quantity: number;
  unitCost: number;
  lotCode?: string;
  expiryDate?: string;
  receivedQty: number;
}

export interface Purchase {
  id: ID;
  code: string;
  supplierId: ID;
  branchId: ID;
  warehouseId: ID;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  lines: PurchaseLine[];
  subTotal: number;
  discount: number;
  shippingFee: number;
  otherFee: number;
  total: number;
  paid: number;
  createdAt: string;
  receivedAt?: string;
  dueDate?: string;
  note?: string;
  createdBy: ID;
  payments: { id: ID; at: string; amount: number; method: PaymentMethod; userId: ID; note?: string }[];
}

export interface SupplierReturn {
  id: ID;
  code: string;
  supplierId: ID;
  warehouseId: ID;
  purchaseId?: ID;
  at: string;
  lines: { productId: ID; variantId?: ID; sku: string; name: string; label?: string; quantity: number; unitCost: number; lotCode?: string }[];
  total: number;
  reason: string;
  userId: ID;
  refundMethod: 'cash' | 'bank' | 'credit';
  /** Giảm công nợ NCC hay thu tiền về */
  settlement: 'payable_reduction' | 'cash_received';
}

export interface Transfer {
  id: ID;
  code: string;
  fromWarehouseId: ID;
  toWarehouseId: ID;
  at: string;
  status: 'draft' | 'in_transit' | 'completed' | 'cancelled';
  lines: { id: ID; productId: ID; variantId?: ID; sku: string; name: string; label?: string; quantity: number }[];
  note?: string;
  createdBy: ID;
  completedAt?: string;
}

export interface Adjustment {
  id: ID;
  code: string;
  type: 'adjust' | 'recount';
  warehouseId: ID;
  at: string;
  lines: {
    id: ID;
    productId: ID;
    variantId?: ID;
    sku: string;
    name: string;
    label?: string;
    systemQty: number;
    countedQty: number;
    diff: number;
    reason: string;
    lotCode?: string;
    expiryDate?: string;
  }[];
  note?: string;
  userId: ID;
  status: 'posted';
}

export type VoucherKind = 'receipt' | 'payment';

export interface Voucher {
  id: ID;
  code: string;
  kind: VoucherKind;
  at: string;
  amount: number;
  method: PaymentMethod;
  category: string;
  branchId: ID;
  person: string;
  note?: string;
  refType?: 'customer' | 'supplier' | 'order' | 'purchase' | 'other';
  refId?: string;
  createdBy: ID;
  /** Bút toán đã phát sinh (dùng để tránh tính trùng khi chốt công nợ) */
  posted?: boolean;
}

export interface AuditLog {
  id: ID;
  at: string;
  userId: ID;
  action: string;
  entity: 'order' | 'product' | 'stock' | 'voucher' | 'role' | 'settings' | 'customer' | 'supplier' | 'booking' | 'purchase' | 'price' | 'data' | 'user';
  entityId?: ID;
  summary: string;
  detail?: string;
  branchId?: ID;
}

export interface IntegrationConfig {
  id: string;
  name: string;
  description: string;
  category: 'notification' | 'shipping' | 'accounting' | 'payment' | 'messaging';
  status: 'not_configured' | 'configured' | 'disabled';
  fields: { key: string; label: string; placeholder: string; secret?: boolean }[];
  note?: string;
}

export interface Database {
  meta: {
    version: number;
    seededAt: string;
    demoDate: string;
    lastAction?: string;
  };
  settings: Settings;
  branches: Branch[];
  warehouses: Warehouse[];
  roles: Role[];
  users: User[];
  industries: IndustryConfig[];
  categories: Category[];
  brands: Brand[];
  attributes: AttributeDef[];
  products: Product[];
  variants: Variant[];
  stockLevels: StockLevel[];
  stockLots: StockLot[];
  movements: StockMovement[];
  customers: Customer[];
  customerGroups: CustomerGroup[];
  suppliers: Supplier[];
  paymentMethods: PaymentMethodConfig[];
  orders: Order[];
  bookings: Booking[];
  purchases: Purchase[];
  supplierReturns: SupplierReturn[];
  transfers: Transfer[];
  adjustments: Adjustment[];
  vouchers: Voucher[];
  /** Nghiệp vụ cho thuê trang phục */
  rental: RentalData;
  auditLogs: AuditLog[];
  integrations: IntegrationConfig[];
  counters: Record<string, number>;
}
