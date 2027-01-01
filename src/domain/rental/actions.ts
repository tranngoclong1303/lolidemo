import type { Database, PaymentMethod } from '../types';
import { addAudit } from '../actions';
import { uid } from '../../lib/id';
import { formatMoney } from '../../lib/format';
import { formatDateTimeVN } from '../../lib/date';
import {
  FAR_FUTURE, FEE_LABEL, ITEM_STATUS, JOB_LABEL, PAYMENT_LABEL, addHours, assignItems, bufferOf, captureTerms,
  findConflict, lateDays, moneyOf, nextBooking, openJobs, priceFor, ratesFor,
} from './core';
import type {
  DamageLevel, FeeType, ItemBaseStatus, ItemEventType, JobType, RentalBooking, RentalItem, RentalLine, RentalPaymentKind, RentalStatus,
} from './types';

/**
 * Mọi hàm ở đây sửa trực tiếp trên bản nháp `db` và ném RentalError khi vi phạm nghiệp vụ.
 * Nơi gọi phải truyền vào bản sao (xem useRental().run) để lỗi không để lại dữ liệu dở dang.
 */
export class RentalError extends Error {}
export interface Ctx { userId: string; now: string }

function fail(msg: string): never { throw new RentalError(msg); }
function ensure(ok: unknown, msg: string): asserts ok { if (!ok) fail(msg); }

export function getBooking(db: Database, id: string): RentalBooking {
  return db.rental.bookings.find((b) => b.id === id) ?? fail('Không tìm thấy booking.');
}
export function getItem(db: Database, id?: string): RentalItem {
  return db.rental.items.find((i) => i.id === id) ?? fail('Không tìm thấy món đồ.');
}
function log(b: RentalBooking, c: Ctx, text: string) {
  b.events.unshift({ id: uid('re'), at: c.now, userId: c.userId, text });
}
export function itemLog(db: Database, c: Ctx, itemId: string, type: ItemEventType, text: string, extra: { from?: ItemBaseStatus; to?: ItemBaseStatus; bookingId?: string } = {}) {
  db.rental.events.unshift({ id: uid('ie'), itemId, at: c.now, userId: c.userId, type, text, ...extra });
}
function setItemStatus(db: Database, c: Ctx, item: RentalItem, to: ItemBaseStatus, why: string, bookingId?: string) {
  if (item.status === to) return;
  itemLog(db, c, item.id, 'status', `${ITEM_STATUS[item.status].label} → ${ITEM_STATUS[to].label}. ${why}`, { from: item.status, to, bookingId });
  item.status = to;
}
function code(db: Database, key: string, prefix: string, base: number): string {
  db.counters[key] = (db.counters[key] ?? 0) + 1;
  return `${prefix}${base + db.counters[key]}`;
}
function pushVoucher(db: Database, c: Ctx, v: { kind: 'receipt' | 'payment'; amount: number; method: PaymentMethod; category: string; branchId: string; person: string; note: string; refId: string }): string {
  const next = () => code(db, v.kind === 'receipt' ? 'voucher_receipt' : 'voucher_payment', v.kind === 'receipt' ? 'PT' : 'PC', 300);
  let codeStr = next();
  // Dữ liệu mẫu có sẵn vài mã vượt quá bộ đếm, nên bỏ qua mã đã dùng
  while (db.vouchers.some((x) => x.code === codeStr)) codeStr = next();
  db.vouchers.unshift({ id: uid('vc'), code: codeStr, at: c.now, refType: 'other', createdBy: c.userId, ...v });
  return codeStr;
}

// ---------- Booking ----------
export interface LineInput { id?: string; modelId: string; itemId?: string; size: string; color: string; price?: number; deposit?: number }
export interface BookingInput {
  customerId?: string; customerName: string; customerPhone: string;
  start: string; end: string; branchId: string; staffId: string; note: string;
  discount: number; holdDepositDue?: number; holdHours?: number; lines: LineInput[];
}
export type InitialStatus = Extract<RentalStatus, 'hold' | 'confirmed' | 'waitlist'>;

function validate(input: BookingInput) {
  ensure(input.customerName.trim(), 'Nhập tên khách thuê.');
  ensure(input.customerPhone.trim(), 'Nhập số điện thoại khách.');
  ensure(input.start && input.end, 'Chọn ngày giờ nhận và trả.');
  ensure(input.end > input.start, 'Giờ trả phải sau giờ nhận.');
  ensure(input.lines.length, 'Thêm ít nhất một món.');
  const ids = input.lines.map((l) => l.itemId).filter(Boolean);
  ensure(new Set(ids).size === ids.length, 'Một món bị chọn hai lần trong cùng booking.');
}

function buildLine(db: Database, input: LineInput, start: string, end: string, terms: RentalBooking['terms'], old?: RentalLine): RentalLine {
  const r = db.rental;
  const model = r.models.find((m) => m.id === input.modelId) ?? fail('Không tìm thấy mẫu trang phục.');
  const item = input.itemId ? getItem(db, input.itemId) : undefined;
  // Giữ bảng giá đã chụp nếu vẫn là món/mẫu cũ; đổi sang món khác thì lấy giá của món mới
  const keep = old && old.modelId === input.modelId && (old.itemId === input.itemId || !old.itemId || !input.itemId);
  const rates = keep ? old.rates : ratesFor(model, item);
  const p = priceFor(rates, start, end, terms);
  const edited = input.price !== undefined && input.price !== p.total;
  return {
    id: old?.id ?? uid('rl'), modelId: model.id, itemId: item?.id, size: item?.size ?? input.size, color: item?.color ?? input.color,
    price: Math.max(0, input.price ?? p.total), priceDetail: edited ? `Giá tùy chỉnh (bảng giá ${formatMoney(p.total)})` : p.detail, priceEdited: edited,
    deposit: Math.max(0, input.deposit ?? model.securityDeposit), rates,
    replacementValue: keep ? old.replacementValue : item?.replacementValue ?? model.replacementValue,
    accessories: keep ? old.accessories : model.accessories.map((name) => ({ name, given: 1 })),
  };
}

/** Xếp món và ném lỗi nếu bất kỳ món nào không trống trong toàn bộ thời gian thuê + chuẩn bị. */
function requireAvailable(db: Database, b: RentalBooking, now: string) {
  const r = db.rental;
  for (const l of b.lines) {
    if (!l.itemId) continue;
    const item = getItem(db, l.itemId);
    const c = findConflict(r, item, b.start, b.end, now, b.id);
    if (c) fail(`${item.code} không trống: ${c.reason}${c.to !== FAR_FUTURE ? ` (đến ${formatDateTimeVN(c.to)}, gồm giặt & chuẩn bị)` : ''}.`);
  }
  const map = assignItems(r, b, now) ?? fail('Không còn đủ món phù hợp trong khoảng thời gian này. Có thể đưa vào danh sách chờ.');
  for (const l of b.lines) {
    const item = getItem(db, map.get(l.id));
    if (l.itemId !== item.id) { l.itemId = item.id; l.size = item.size; l.color = item.color; }
  }
}
function logItems(db: Database, c: Ctx, b: RentalBooking, text: string) {
  for (const l of b.lines) if (l.itemId) itemLog(db, c, l.itemId, 'booking', `${b.code}: ${text}`, { bookingId: b.id });
}

export function createBooking(db: Database, c: Ctx, input: BookingInput, status: InitialStatus): RentalBooking {
  validate(input);
  ensure(input.end > c.now, 'Thời gian thuê đã qua.');
  const terms = captureTerms(db.rental.settings, c.now);
  const lines = input.lines.map((l) => buildLine(db, l, input.start, input.end, terms));
  const net = Math.max(0, lines.reduce((s, l) => s + l.price, 0) - input.discount);
  const b: RentalBooking = {
    id: uid('rb'), code: code(db, 'rental_booking', 'TH', 1000), status,
    customerId: input.customerId || undefined, customerName: input.customerName.trim(), customerPhone: input.customerPhone.trim(),
    start: input.start, end: input.end, branchId: input.branchId, staffId: input.staffId, note: input.note.trim(),
    holdUntil: status === 'hold' ? addHours(c.now, input.holdHours ?? db.rental.settings.holdHours) : undefined,
    lines, discount: Math.max(0, input.discount), terms,
    holdDepositDue: input.holdDepositDue ?? Math.round((net * terms.holdDepositPercent) / 100 / 1000) * 1000,
    payments: [], fees: [], events: [], createdAt: c.now, createdBy: c.userId,
  };
  if (status === 'waitlist') for (const l of b.lines) l.itemId = undefined;
  else requireAvailable(db, b, c.now);
  db.rental.bookings.unshift(b);
  const label = { hold: `Giữ chỗ tạm đến ${b.holdUntil ? formatDateTimeVN(b.holdUntil) : ''}`, confirmed: 'Tạo và xác nhận booking', waitlist: 'Đưa vào danh sách chờ' }[status];
  log(b, c, label);
  logItems(db, c, b, `${label} (${formatDateTimeVN(b.start)} → ${formatDateTimeVN(b.end)})`);
  addAudit(db, { userId: c.userId, action: 'create', entity: 'booking', entityId: b.id, summary: `Booking thuê ${b.code} — ${b.customerName}`, branchId: b.branchId, at: c.now });
  return b;
}

/** Sửa booking chưa giao đồ, hoặc chỉ đổi giờ trả khi khách đang thuê (gia hạn). */
export function updateBooking(db: Database, c: Ctx, id: string, input: BookingInput) {
  const b = getBooking(db, id);
  ensure(['waitlist', 'hold', 'confirmed', 'picked_up'].includes(b.status), 'Booking đã kết thúc, không sửa được.');
  if (b.status === 'picked_up') { extendBooking(db, c, id, input.end); return; }
  validate(input);
  const before = { start: b.start, end: b.end, items: b.lines.map((l) => l.itemId ?? '').join() };
  const oldItems = new Set(b.lines.map((l) => l.itemId).filter(Boolean) as string[]);
  const lines = input.lines.map((l) => buildLine(db, l, input.start, input.end, b.terms, b.lines.find((x) => x.id === l.id)));
  Object.assign(b, {
    customerId: input.customerId || undefined, customerName: input.customerName.trim(), customerPhone: input.customerPhone.trim(),
    start: input.start, end: input.end, branchId: input.branchId, staffId: input.staffId, note: input.note.trim(), discount: Math.max(0, input.discount), lines,
  });
  if (input.holdDepositDue !== undefined) b.holdDepositDue = Math.max(0, input.holdDepositDue);
  if (b.status !== 'waitlist') requireAvailable(db, b, c.now);
  const changes = [
    before.start !== b.start || before.end !== b.end ? `đổi lịch thành ${formatDateTimeVN(b.start)} → ${formatDateTimeVN(b.end)}` : '',
    before.items !== b.lines.map((l) => l.itemId ?? '').join() ? `đổi món: ${b.lines.map((l) => (l.itemId ? getItem(db, l.itemId).code : 'chưa xếp')).join(', ')}` : '',
  ].filter(Boolean).join('; ') || 'cập nhật thông tin';
  log(b, c, `Sửa booking: ${changes}`);
  logItems(db, c, b, changes);
  for (const old of oldItems) if (!b.lines.some((l) => l.itemId === old)) itemLog(db, c, old, 'booking', `${b.code}: bỏ khỏi booking`, { bookingId: b.id });
  addAudit(db, { userId: c.userId, action: 'update', entity: 'booking', entityId: b.id, summary: `${b.code}: ${changes}`, branchId: b.branchId, at: c.now });
}

/** Đổi giờ trả khi đang thuê. Tính lại giá theo bảng giá đã chụp, trừ các dòng có giá tùy chỉnh. */
export function extendBooking(db: Database, c: Ctx, id: string, end: string) {
  const b = getBooking(db, id);
  ensure(b.status === 'picked_up', 'Chỉ gia hạn khi khách đang thuê.');
  ensure(end > b.start && end > c.now, 'Giờ trả mới phải ở tương lai.');
  for (const l of b.lines) {
    if (l.returned) continue;
    const item = getItem(db, l.itemId);
    const conflict = findConflict(db.rental, item, b.start, end, c.now, b.id);
    if (conflict) fail(`${item.code} vướng lịch: ${conflict.reason}.`);
  }
  const old = b.end;
  for (const l of b.lines) {
    if (l.returned) continue;
    const was = priceFor(l.rates, b.start, old, b.terms).total;
    const p = priceFor(l.rates, b.start, end, b.terms);
    if (l.priceEdited) l.price = Math.max(0, l.price + p.total - was);
    else { l.price = p.total; l.priceDetail = p.detail; }
  }
  b.end = end;
  log(b, c, `Đổi giờ trả từ ${formatDateTimeVN(old)} thành ${formatDateTimeVN(end)}`);
  logItems(db, c, b, `đổi giờ trả thành ${formatDateTimeVN(end)}`);
}

export function confirmBooking(db: Database, c: Ctx, id: string) {
  const b = getBooking(db, id);
  ensure(b.status === 'hold' || b.status === 'waitlist', 'Booking không ở trạng thái chờ xác nhận.');
  ensure(b.end > c.now, 'Thời gian thuê đã qua, hãy đổi ngày trước.');
  requireAvailable(db, b, c.now);
  b.status = 'confirmed'; b.holdUntil = undefined;
  log(b, c, 'Xác nhận booking');
  logItems(db, c, b, 'xác nhận booking');
}

/** Gia hạn giữ chỗ, hoặc chuyển từ danh sách chờ sang giữ chỗ. */
export function holdBooking(db: Database, c: Ctx, id: string, hours: number) {
  const b = getBooking(db, id);
  ensure(b.status === 'hold' || b.status === 'waitlist', 'Booking không giữ chỗ được.');
  ensure(hours > 0, 'Số giờ giữ chỗ phải lớn hơn 0.');
  requireAvailable(db, b, c.now);
  b.status = 'hold'; b.holdUntil = addHours(c.now, hours);
  log(b, c, `Giữ chỗ đến ${formatDateTimeVN(b.holdUntil)}`);
  logItems(db, c, b, `giữ chỗ đến ${formatDateTimeVN(b.holdUntil)}`);
}

export function cancelBooking(db: Database, c: Ctx, id: string, reason: string, retain: number) {
  const b = getBooking(db, id);
  ensure(['waitlist', 'hold', 'confirmed'].includes(b.status), 'Chỉ hủy được booking chưa giao đồ.');
  ensure(reason.trim(), 'Nhập lý do hủy.');
  const paid = moneyOf(b).paid;
  ensure(retain >= 0 && retain <= paid, `Phần cọc giữ lại phải từ 0 đến ${formatMoney(paid)}.`);
  b.status = 'cancelled'; b.cancelledAt = c.now; b.cancelReason = reason.trim();
  if (retain > 0) b.fees.push({ id: uid('rf'), type: 'cancel', amount: retain, reason: 'Giữ lại cọc giữ chỗ khi hủy', at: c.now, userId: c.userId });
  log(b, c, `Hủy booking: ${reason.trim()}`);
  logItems(db, c, b, `hủy booking (${reason.trim()})`);
  addAudit(db, { userId: c.userId, action: 'cancel', entity: 'booking', entityId: b.id, summary: `Hủy ${b.code}: ${reason.trim()}`, branchId: b.branchId, at: c.now });
}

// ---------- Thu / hoàn tiền ----------
export function addPayment(db: Database, c: Ctx, id: string, p: { kind: RentalPaymentKind; amount: number; method: PaymentMethod; note?: string }) {
  const b = getBooking(db, id);
  const m = moneyOf(b);
  ensure(p.amount > 0, 'Nhập số tiền lớn hơn 0.');
  const max: Partial<Record<RentalPaymentKind, [number, string]>> = {
    refund_security: [m.securityHeld, 'Số cọc bảo đảm đang giữ'],
    refund_rental: [m.overpaid, 'Số tiền thu thừa'],
    apply_security: [Math.min(m.securityHeld, m.due), 'Số có thể cấn trừ'],
    rental: [m.due, 'Số còn phải thu'],
    hold_deposit: [m.due, 'Số còn phải thu'],
  };
  const lim = max[p.kind];
  if (lim) ensure(p.amount <= lim[0], `${lim[1]} chỉ còn ${formatMoney(lim[0])}.`);
  if (p.kind === 'hold_deposit') ensure(['waitlist', 'hold', 'confirmed'].includes(b.status), 'Cọc giữ chỗ chỉ thu trước khi giao đồ.');
  if (p.kind === 'security') ensure(['hold', 'confirmed', 'picked_up'].includes(b.status), 'Không thu cọc bảo đảm ở trạng thái này.');
  if (p.kind === 'refund_security') ensure(b.status !== 'picked_up', 'Khách chưa trả hết đồ, chưa hoàn cọc bảo đảm được.');
  let voucherCode: string | undefined;
  if (p.kind !== 'apply_security') {
    const out = p.kind === 'refund_security' || p.kind === 'refund_rental';
    const category = { hold_deposit: 'Thuê đồ: cọc giữ chỗ', rental: 'Thuê đồ: tiền thuê & phí', security: 'Thuê đồ: cọc bảo đảm', refund_security: 'Thuê đồ: hoàn cọc bảo đảm', refund_rental: 'Thuê đồ: hoàn tiền' }[p.kind];
    voucherCode = pushVoucher(db, c, { kind: out ? 'payment' : 'receipt', amount: p.amount, method: p.method, category, branchId: b.branchId, person: b.customerName, note: `${b.code}${p.note ? ` — ${p.note}` : ''}`, refId: b.id });
  }
  b.payments.push({ id: uid('rp'), at: c.now, userId: c.userId, voucherCode, ...p });
  log(b, c, `${PAYMENT_LABEL[p.kind]} ${formatMoney(p.amount)}${voucherCode ? ` (${voucherCode})` : ''}`);
}

export function addFee(db: Database, c: Ctx, id: string, f: { type: FeeType; amount: number; reason: string; lineId?: string }) {
  const b = getBooking(db, id);
  ensure(b.status === 'picked_up' || b.status === 'returned', 'Chỉ ghi phí khi khách đang thuê hoặc đã trả đồ.');
  ensure(f.amount > 0, 'Nhập số tiền phí.');
  ensure(f.reason.trim(), 'Nhập lý do thu phí.');
  b.fees.push({ id: uid('rf'), at: c.now, userId: c.userId, ...f, reason: f.reason.trim() });
  log(b, c, `Ghi phí ${FEE_LABEL[f.type].toLowerCase()} ${formatMoney(f.amount)}: ${f.reason.trim()}`);
}
export function removeFee(db: Database, c: Ctx, id: string, feeId: string, reason: string) {
  const b = getBooking(db, id);
  ensure(b.status === 'returned' || b.status === 'picked_up', 'Đơn đã chốt, không sửa phí được.');
  ensure(reason.trim(), 'Nhập lý do bỏ phí.');
  const f = b.fees.find((x) => x.id === feeId) ?? fail('Không tìm thấy khoản phí.');
  b.fees = b.fees.filter((x) => x.id !== feeId);
  log(b, c, `Bỏ phí ${FEE_LABEL[f.type].toLowerCase()} ${formatMoney(f.amount)}: ${reason.trim()}`);
}

// ---------- Giao / nhận ----------
export interface HandoverInput {
  confirmedBy: string; staffId: string;
  lines: { lineId: string; condition: string; stains: string; photos: string[]; accessories: { name: string; given: number }[] }[];
}
export function handover(db: Database, c: Ctx, id: string, input: HandoverInput) {
  const b = getBooking(db, id);
  ensure(b.status === 'confirmed', 'Cần xác nhận booking trước khi giao đồ.');
  ensure(input.confirmedBy.trim(), 'Nhập tên khách xác nhận đã nhận đồ.');
  ensure(b.end > c.now, 'Đã quá giờ trả, hãy đổi ngày trước khi giao.');
  for (const l of b.lines) {
    const item = getItem(db, l.itemId);
    ensure(item.status === 'ready', `${item.code} đang ${ITEM_STATUS[item.status].label.toLowerCase()}, chưa giao được.`);
    const conflict = findConflict(db.rental, item, c.now < b.start ? c.now : b.start, b.end, c.now, b.id);
    if (conflict) fail(`${item.code} chưa giao được: ${conflict.reason}.`);
    const rec = input.lines.find((x) => x.lineId === l.id) ?? fail(`Thiếu checklist của ${item.code}.`);
    ensure(rec.condition.trim(), `Ghi tình trạng của ${item.code}.`);
    l.accessories = rec.accessories.map((a) => ({ name: a.name, given: Math.max(0, a.given) }));
    l.handover = { at: c.now, staffId: input.staffId, confirmedBy: input.confirmedBy.trim(), condition: rec.condition.trim(), stains: rec.stains.trim(), photos: rec.photos };
    setItemStatus(db, c, item, 'rented', `Giao cho ${b.customerName} (${b.code})`, b.id);
    itemLog(db, c, item.id, 'condition', `Khi giao: ${rec.condition.trim()}${rec.stains.trim() ? `; vết bẩn/hư hỏng: ${rec.stains.trim()}` : ''}`, { bookingId: b.id });
  }
  b.status = 'picked_up'; b.pickedUpAt = c.now;
  log(b, c, `Giao đồ, khách xác nhận: ${input.confirmedBy.trim()}`);
  addAudit(db, { userId: c.userId, action: 'handover', entity: 'booking', entityId: b.id, summary: `Giao đồ ${b.code}`, branchId: b.branchId, at: c.now });
}

export interface ReturnInput {
  confirmedBy: string; staffId: string; washAssignee: string; repairAssignee: string;
  lines: {
    lineId: string; result: 'ok' | 'lost'; dirty: boolean; damage: DamageLevel; condition: string; photos: string[];
    accessories: { name: string; given: number; returned: number }[];
    fees: { type: FeeType; amount: number; reason: string }[];
  }[];
}
/** Nhận trả một phần hoặc toàn bộ. Món không có trong `lines` được coi là khách chưa trả. */
export function returnItems(db: Database, c: Ctx, id: string, input: ReturnInput) {
  const b = getBooking(db, id);
  ensure(b.status === 'picked_up', 'Booking không ở trạng thái đang thuê.');
  ensure(input.lines.length, 'Chọn ít nhất một món khách trả.');
  ensure(input.confirmedBy.trim(), 'Nhập tên khách xác nhận trả đồ.');
  for (const rec of input.lines) {
    const l = b.lines.find((x) => x.id === rec.lineId && !x.returned) ?? fail('Món này đã được nhận trả.');
    const item = getItem(db, l.itemId);
    const lost = rec.result === 'lost';
    ensure(lost || rec.condition.trim(), `Ghi tình trạng của ${item.code} khi nhận lại.`);
    for (const f of rec.fees) { ensure(f.amount >= 0, 'Phí không được âm.'); ensure(f.amount === 0 || f.reason.trim(), 'Mỗi khoản phí cần có lý do.'); }
    l.accessories = rec.accessories.map((a) => ({ ...a, returned: lost ? 0 : Math.min(a.given, Math.max(0, a.returned)) }));
    const missing = !lost && l.accessories.some((a) => (a.returned ?? 0) < a.given);
    l.returned = {
      at: c.now, staffId: input.staffId, confirmedBy: input.confirmedBy.trim(), result: rec.result, missingAccessories: missing,
      late: lateDays(b.end, c.now, b.terms.lateGraceHours) > 0, dirty: !lost && rec.dirty, damage: lost ? 'none' : rec.damage, condition: rec.condition.trim(), photos: rec.photos,
    };
    for (const f of rec.fees) if (f.amount > 0) b.fees.push({ id: uid('rf'), lineId: l.id, at: c.now, userId: c.userId, type: f.type, amount: f.amount, reason: f.reason.trim() });
    if (lost) { setItemStatus(db, c, item, 'lost', `Khách báo mất (${b.code})`, b.id); continue; }
    itemLog(db, c, item.id, 'condition', `Khi nhận lại: ${rec.condition.trim()}${rec.dirty ? '; bẩn' : ''}${rec.damage !== 'none' ? `; hư hỏng ${rec.damage === 'light' ? 'nhẹ' : 'nặng'}` : ''}${missing ? '; thiếu phụ kiện' : ''}`, { bookingId: b.id });
    item.condition = rec.condition.trim();
    const due = addHours(c.now, bufferOf(db.rental, item.modelId));
    if (rec.damage !== 'none') newJob(db, c, { type: 'repair', itemId: item.id, bookingId: b.id, assignee: input.repairAssignee, cost: 0, dueAt: due, note: `Hư hỏng khi trả ${b.code}: ${rec.condition.trim()}` });
    newJob(db, c, { type: 'wash', itemId: item.id, bookingId: b.id, assignee: input.washAssignee, cost: 0, dueAt: due, note: rec.dirty ? `Giặt đặc biệt: ${rec.condition.trim()}` : 'Kiểm tra và giặt sau khi thuê' });
    syncItemWithJobs(db, c, item, `Nhận lại từ ${b.code}`, b.id);
  }
  const left = b.lines.filter((l) => !l.returned).length;
  if (!left) { b.status = 'returned'; b.returnedAt = c.now; }
  log(b, c, left ? `Nhận trả ${input.lines.length} món, còn ${left} món chưa trả` : `Nhận trả đủ, khách xác nhận: ${input.confirmedBy.trim()}`);
  addAudit(db, { userId: c.userId, action: 'return', entity: 'booking', entityId: b.id, summary: `Nhận trả ${b.code}`, branchId: b.branchId, at: c.now });
}

/** Chốt đơn: không còn giữ cọc hay tiền thừa. Khoản còn thiếu được ghi thành công nợ. */
export function completeBooking(db: Database, c: Ctx, id: string) {
  const b = getBooking(db, id);
  ensure(b.status === 'returned', 'Cần nhận trả đủ đồ trước khi hoàn tất.');
  const m = moneyOf(b);
  ensure(m.securityHeld === 0, `Còn giữ ${formatMoney(m.securityHeld)} cọc bảo đảm, hãy cấn trừ hoặc hoàn trước.`);
  ensure(m.overpaid === 0, `Còn ${formatMoney(m.overpaid)} thu thừa cần hoàn khách.`);
  b.status = 'completed'; b.completedAt = c.now;
  log(b, c, m.due > 0 ? `Hoàn tất đơn, ghi công nợ ${formatMoney(m.due)}` : 'Hoàn tất đơn');
}

// ---------- Giặt / sửa ----------
export interface JobInput { type: JobType; itemId: string; bookingId?: string; assignee: string; cost: number; dueAt: string; note: string }
function newJob(db: Database, c: Ctx, j: JobInput) {
  ensure(j.dueAt, 'Chọn hạn hoàn thành.');
  const job = { id: uid('mj'), code: code(db, 'rental_job', 'GS', 100), status: 'todo' as const, createdAt: c.now, createdBy: c.userId, ...j, cost: Math.max(0, j.cost) };
  db.rental.jobs.unshift(job);
  itemLog(db, c, j.itemId, j.type, `${job.code} — tạo việc ${JOB_LABEL[j.type].toLowerCase()}${j.assignee ? `, giao ${j.assignee}` : ''}, hạn ${formatDateTimeVN(j.dueAt)}. ${j.note}`.trim(), { bookingId: j.bookingId });
  return job;
}
/** Trạng thái món đi theo việc đang mở. Món chỉ về "Sẵn sàng" khi việc cuối cùng được hoàn thành. */
function syncItemWithJobs(db: Database, c: Ctx, item: RentalItem, why: string, bookingId?: string, finished = false) {
  const jobs = openJobs(db.rental, item.id);
  const doing = jobs.find((j) => j.status === 'doing');
  const next = doing ?? jobs.find((j) => j.type === 'repair') ?? jobs[0];
  let to: ItemBaseStatus;
  if (!next) to = finished ? 'ready' : 'wait_wash';
  else if (next.status === 'doing') to = next.type === 'wash' ? 'washing' : 'repairing';
  else to = next.type === 'wash' ? 'wait_wash' : 'wait_repair';
  setItemStatus(db, c, item, to, why, bookingId);
}
export function createJob(db: Database, c: Ctx, j: JobInput) {
  const item = getItem(db, j.itemId);
  ensure(item.status !== 'rented', `${item.code} đang ở chỗ khách, chưa tạo việc được.`);
  ensure(item.status !== 'lost' && item.status !== 'retired', `${item.code} đã ${ITEM_STATUS[item.status].label.toLowerCase()}.`);
  const job = newJob(db, c, j);
  syncItemWithJobs(db, c, item, job.code, j.bookingId);
  return job;
}
export function updateJob(db: Database, c: Ctx, id: string, patch: { assignee: string; cost: number; dueAt: string; note: string }) {
  const j = db.rental.jobs.find((x) => x.id === id) ?? fail('Không tìm thấy việc.');
  ensure(j.status === 'todo' || j.status === 'doing', 'Việc đã đóng.');
  ensure(patch.dueAt, 'Chọn hạn hoàn thành.');
  Object.assign(j, patch, { cost: Math.max(0, patch.cost) });
  itemLog(db, c, j.itemId, j.type, `${j.code}: cập nhật, giao ${j.assignee || 'chưa rõ'}, hạn ${formatDateTimeVN(j.dueAt)}`);
}
export function startJob(db: Database, c: Ctx, id: string) {
  const j = db.rental.jobs.find((x) => x.id === id) ?? fail('Không tìm thấy việc.');
  ensure(j.status === 'todo', 'Việc không ở trạng thái chờ.');
  const other = openJobs(db.rental, j.itemId).find((x) => x.status === 'doing');
  ensure(!other, `Món đang được xử lý ở ${other?.code}, cần xong việc đó trước.`);
  j.status = 'doing'; j.startedAt = c.now;
  syncItemWithJobs(db, c, getItem(db, j.itemId), `Bắt đầu ${j.code}`, j.bookingId);
}
export function finishJob(db: Database, c: Ctx, id: string, r: { cost: number; condition: string; method: PaymentMethod }) {
  const j = db.rental.jobs.find((x) => x.id === id) ?? fail('Không tìm thấy việc.');
  ensure(j.status === 'doing', 'Cần bắt đầu việc trước khi hoàn thành.');
  ensure(r.cost >= 0, 'Chi phí không hợp lệ.');
  ensure(r.condition.trim(), 'Ghi kết quả kiểm tra món.');
  const item = getItem(db, j.itemId);
  j.status = 'done'; j.doneAt = c.now; j.cost = r.cost;
  item.condition = r.condition.trim();
  if (r.cost > 0) pushVoucher(db, c, { kind: 'payment', amount: r.cost, method: r.method, category: 'Giặt là & sửa đồ thuê', branchId: item.branchId, person: j.assignee || 'Giặt / sửa', note: `${j.code} — ${item.code}`, refId: j.id });
  itemLog(db, c, item.id, j.type, `${j.code}: xong ${JOB_LABEL[j.type].toLowerCase()}, chi phí ${formatMoney(r.cost)}. ${r.condition.trim()}`, { bookingId: j.bookingId });
  syncItemWithJobs(db, c, item, `Hoàn thành ${j.code}`, j.bookingId, true);
}
export function cancelJob(db: Database, c: Ctx, id: string) {
  const j = db.rental.jobs.find((x) => x.id === id) ?? fail('Không tìm thấy việc.');
  ensure(j.status === 'todo' || j.status === 'doing', 'Việc đã đóng.');
  j.status = 'cancelled';
  itemLog(db, c, j.itemId, j.type, `${j.code}: hủy việc`);
  syncItemWithJobs(db, c, getItem(db, j.itemId), `Hủy ${j.code}, cần kiểm tra lại`, j.bookingId);
}

// ---------- Món đồ ----------
export function setLock(db: Database, c: Ctx, itemId: string, locked: boolean, reason: string) {
  const item = getItem(db, itemId);
  if (locked) ensure(reason.trim(), 'Nhập lý do khóa món.');
  item.locked = locked; item.lockReason = locked ? reason.trim() : undefined;
  itemLog(db, c, itemId, 'status', locked ? `Khóa món: ${reason.trim()}` : 'Mở khóa món');
}
/** Thất lạc, thanh lý, hoặc đưa món thất lạc trở lại quy trình kiểm tra. */
export function markItem(db: Database, c: Ctx, itemId: string, to: 'lost' | 'retired' | 'wait_wash', reason: string) {
  const item = getItem(db, itemId);
  ensure(reason.trim(), 'Nhập lý do.');
  ensure(item.status !== 'rented', 'Món đang ở chỗ khách, hãy xử lý qua phiếu trả đồ.');
  if (to === 'wait_wash') ensure(item.status === 'lost' || item.status === 'retired', 'Món không ở trạng thái thất lạc / thanh lý.');
  else {
    const n = nextBooking(db.rental, itemId, c.now);
    ensure(!n, `Món đang có booking ${n?.code}, hãy đổi món cho booking đó trước.`);
    for (const j of openJobs(db.rental, itemId)) j.status = 'cancelled';
  }
  setItemStatus(db, c, item, to, reason.trim());
}

export function saveItem(db: Database, c: Ctx, item: RentalItem) {
  item.code = item.code.trim().toUpperCase();
  ensure(item.code, 'Nhập mã món.');
  ensure(item.size.trim(), 'Nhập size.');
  ensure(db.rental.models.some((m) => m.id === item.modelId), 'Chọn mẫu trang phục.');
  ensure(!db.rental.items.some((i) => i.code === item.code && i.id !== item.id), `Mã ${item.code} đã được dùng cho món khác.`);
  const idx = db.rental.items.findIndex((i) => i.id === item.id);
  if (idx >= 0) { db.rental.items[idx] = { ...item, status: db.rental.items[idx].status, locked: db.rental.items[idx].locked }; itemLog(db, c, item.id, 'info', 'Cập nhật thông tin món'); }
  else { db.rental.items.push(item); itemLog(db, c, item.id, 'info', `Thêm món ${item.code}`); }
}
