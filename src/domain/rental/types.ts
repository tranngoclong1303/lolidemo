import type { ID, PaymentMethod } from '../types';

/** Trạng thái lưu của từng món. "Giữ chỗ" và "Quá hạn" được suy ra từ booking, xem effectiveStatus(). */
export type ItemBaseStatus = 'ready' | 'rented' | 'wait_wash' | 'washing' | 'wait_repair' | 'repairing' | 'lost' | 'retired';
export type ItemStatus = ItemBaseStatus | 'held' | 'overdue';

export interface PackagePrice { days: number; price: number }

export interface RateCard {
  day: number;
  weekend: number;
  holiday: number;
  packages: PackagePrice[];
}

/** Mẫu trang phục: thông tin chung và bảng giá. */
export interface RentalModel {
  id: ID;
  code: string;
  name: string;
  category: string;
  collection: string;
  brand: string;
  material: string;
  photo?: string;
  rates: RateCard;
  securityDeposit: number;
  replacementValue: number;
  accessories: string[];
  /** Ghi đè thời gian giặt & chuẩn bị (giờ) nếu khác cấu hình chung */
  bufferHours?: number;
  note: string;
  active: boolean;
}

/** Từng chiếc cụ thể, có mã/QR riêng. */
export interface RentalItem {
  id: ID;
  code: string;
  modelId: ID;
  size: string;
  color: string;
  measurements: string;
  branchId: ID;
  status: ItemBaseStatus;
  locked: boolean;
  lockReason?: string;
  condition: string;
  /** Giá thuê ngày riêng của món; để trống thì dùng bảng giá của mẫu */
  customDayPrice?: number;
  replacementValue?: number;
  purchaseCost: number;
  purchaseDate: string;
  photo?: string;
  note: string;
}

export type ItemEventType = 'status' | 'booking' | 'condition' | 'wash' | 'repair' | 'info';
export interface ItemEvent {
  id: ID;
  itemId: ID;
  at: string;
  userId: ID;
  type: ItemEventType;
  text: string;
  from?: ItemStatus;
  to?: ItemStatus;
  bookingId?: ID;
}

export type RentalStatus = 'waitlist' | 'hold' | 'confirmed' | 'picked_up' | 'returned' | 'completed' | 'cancelled';

export interface AccessoryCount { name: string; given: number; returned?: number }

export interface HandoverRecord {
  at: string;
  staffId: ID;
  confirmedBy: string;
  condition: string;
  stains: string;
  photos: string[];
}

export type ReturnResult = 'ok' | 'lost';
export interface ReturnRecordLine {
  at: string;
  staffId: ID;
  confirmedBy: string;
  result: ReturnResult;
  missingAccessories: boolean;
  late: boolean;
  dirty: boolean;
  damage: DamageLevel;
  condition: string;
  photos: string[];
}
export type DamageLevel = 'none' | 'light' | 'heavy';

export interface RentalLine {
  id: ID;
  modelId: ID;
  /** Trống khi booking đang ở danh sách chờ và chưa xếp được món */
  itemId?: ID;
  size: string;
  color: string;
  price: number;
  priceDetail: string;
  priceEdited: boolean;
  deposit: number;
  /** Ảnh chụp bảng giá lúc tạo, dùng lại khi đổi ngày */
  rates: RateCard;
  replacementValue: number;
  accessories: AccessoryCount[];
  handover?: HandoverRecord;
  returned?: ReturnRecordLine;
}

export type RentalPaymentKind =
  | 'hold_deposit' // cọc giữ chỗ, được trừ vào tiền thuê
  | 'rental' // tiền thuê và phí
  | 'security' // cọc bảo đảm
  | 'apply_security' // trừ cọc bảo đảm vào khoản còn thiếu (không phát sinh tiền mặt)
  | 'refund_security'
  | 'refund_rental';

export interface RentalPayment {
  id: ID;
  at: string;
  userId: ID;
  kind: RentalPaymentKind;
  amount: number;
  method: PaymentMethod;
  note?: string;
  voucherCode?: string;
}

export type FeeType = 'late' | 'wash' | 'damage' | 'accessory' | 'lost' | 'cancel' | 'other';
export interface RentalFee {
  id: ID;
  type: FeeType;
  lineId?: ID;
  amount: number;
  reason: string;
  at: string;
  userId: ID;
}

export interface Holiday { id: ID; name: string; from: string; to: string }

/** Điều khoản chụp lại lúc tạo booking. Sửa cấu hình sau đó không làm đổi đơn cũ. */
export interface RentalTerms {
  capturedAt: string;
  text: string;
  weekendDays: number[];
  holidays: Holiday[];
  lateGraceHours: number;
  latePercentPerDay: number;
  specialWashFee: number;
  damageLightPercent: number;
  damageHeavyPercent: number;
  lostAccessoryFee: number;
  lostItemPercent: number;
  holdDepositPercent: number;
}

export interface RentalBooking {
  id: ID;
  code: string;
  status: RentalStatus;
  customerId?: ID;
  customerName: string;
  customerPhone: string;
  start: string;
  end: string;
  branchId: ID;
  staffId: ID;
  note: string;
  holdUntil?: string;
  lines: RentalLine[];
  discount: number;
  /** Mức cọc giữ chỗ cần thu */
  holdDepositDue: number;
  terms: RentalTerms;
  payments: RentalPayment[];
  fees: RentalFee[];
  createdAt: string;
  createdBy: ID;
  pickedUpAt?: string;
  returnedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  events: { id: ID; at: string; userId: ID; text: string }[];
}

export type JobType = 'wash' | 'repair';
export type JobStatus = 'todo' | 'doing' | 'done' | 'cancelled';
export interface MaintenanceJob {
  id: ID;
  code: string;
  type: JobType;
  itemId: ID;
  bookingId?: ID;
  assignee: string;
  cost: number;
  dueAt: string;
  status: JobStatus;
  note: string;
  createdAt: string;
  createdBy: ID;
  startedAt?: string;
  doneAt?: string;
}

export interface RentalSettings extends Omit<RentalTerms, 'capturedAt'> {
  bufferHours: number;
  holdHours: number;
}

export interface RentalData {
  version: 1;
  settings: RentalSettings;
  models: RentalModel[];
  items: RentalItem[];
  bookings: RentalBooking[];
  jobs: MaintenanceJob[];
  events: ItemEvent[];
}
