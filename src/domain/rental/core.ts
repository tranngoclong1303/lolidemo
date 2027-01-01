import type { Database } from '../types';
import { addDays, parseDate, toISODateTime } from '../../lib/date';
import type {
  FeeType, Holiday, ItemStatus, JobStatus, MaintenanceJob, RateCard, RentalBooking, RentalData, RentalItem,
  RentalLine, RentalModel, RentalPaymentKind, RentalSettings, RentalStatus, RentalTerms,
} from './types';

export const ITEM_STATUS: Record<ItemStatus, { label: string; badge: string }> = {
  ready: { label: 'Sẵn sàng', badge: 'badge-green' },
  held: { label: 'Giữ chỗ', badge: 'badge-blue' },
  rented: { label: 'Đang thuê', badge: 'badge-ink' },
  overdue: { label: 'Quá hạn', badge: 'badge-red' },
  wait_wash: { label: 'Chờ kiểm tra / giặt', badge: 'badge-amber' },
  washing: { label: 'Đang giặt', badge: 'badge-teal' },
  wait_repair: { label: 'Chờ sửa', badge: 'badge-amber' },
  repairing: { label: 'Đang sửa', badge: 'badge-teal' },
  lost: { label: 'Thất lạc', badge: 'badge-red' },
  retired: { label: 'Thanh lý', badge: 'badge-gray' },
};
export const ITEM_STATUS_ORDER = Object.keys(ITEM_STATUS) as ItemStatus[];

export type DisplayStatus = RentalStatus | 'hold_expired' | 'overdue';
export const RENTAL_STATUS: Record<DisplayStatus, { label: string; badge: string; bar: string }> = {
  waitlist: { label: 'Danh sách chờ', badge: 'badge-gray', bar: '#8593ab' },
  hold: { label: 'Giữ chỗ tạm', badge: 'badge-amber', bar: '#d98a1f' },
  hold_expired: { label: 'Hết hạn giữ', badge: 'badge-gray', bar: '#8593ab' },
  confirmed: { label: 'Đã xác nhận', badge: 'badge-blue', bar: '#1d63d8' },
  picked_up: { label: 'Đang thuê', badge: 'badge-ink', bar: '#10254a' },
  overdue: { label: 'Trễ hạn trả', badge: 'badge-red', bar: '#b93a2e' },
  returned: { label: 'Đã trả, chờ quyết toán', badge: 'badge-teal', bar: '#0b8a78' },
  completed: { label: 'Hoàn tất', badge: 'badge-green', bar: '#0b8a78' },
  cancelled: { label: 'Đã hủy', badge: 'badge-red', bar: '#b9c3d3' },
};

export const FEE_LABEL: Record<FeeType, string> = {
  late: 'Trả trễ', wash: 'Giặt đặc biệt', damage: 'Hư hỏng', accessory: 'Mất phụ kiện', lost: 'Mất món', cancel: 'Phí hủy booking', other: 'Phí khác',
};
export const PAYMENT_LABEL: Record<RentalPaymentKind, string> = {
  hold_deposit: 'Thu cọc giữ chỗ', rental: 'Thu tiền thuê / phí', security: 'Thu cọc bảo đảm',
  apply_security: 'Trừ cọc bảo đảm vào nợ', refund_security: 'Hoàn cọc bảo đảm', refund_rental: 'Hoàn tiền thuê / cọc giữ chỗ',
};
export const JOB_STATUS: Record<JobStatus, { label: string; badge: string }> = {
  todo: { label: 'Chờ làm', badge: 'badge-amber' },
  doing: { label: 'Đang làm', badge: 'badge-teal' },
  done: { label: 'Hoàn thành', badge: 'badge-green' },
  cancelled: { label: 'Đã hủy', badge: 'badge-gray' },
};
export const JOB_LABEL = { wash: 'Giặt / kiểm tra', repair: 'Sửa chữa' } as const;

/** Món có booking nhận trong khoảng này được hiển thị là "Giữ chỗ" */
export const HELD_AHEAD_HOURS = 48;
export const FAR_FUTURE = '9999-12-31T00:00';
const FAR_PAST = '0000-01-01T00:00';

/** App demo chạy theo ngày demo; giờ lấy theo đồng hồ thật. */
export function rentalNow(db: Pick<Database, 'settings'>): string {
  return `${db.settings.demoDate}T${toISODateTime(new Date()).slice(11)}`;
}
export function addHours(iso: string, h: number): string {
  if (iso === FAR_FUTURE || iso === FAR_PAST) return iso;
  return toISODateTime(new Date(new Date(iso).getTime() + h * 3_600_000));
}
export function hoursBetween(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
}
export function rentalDays(start: string, end: string): number {
  return Math.max(1, Math.ceil(hoursBetween(start, end) / 24 - 1e-9));
}
export function durationLabel(start: string, end: string): string {
  const h = Math.max(0, hoursBetween(start, end));
  const d = Math.floor(h / 24);
  const rest = Math.round(h - d * 24);
  return [d ? `${d} ngày` : '', rest ? `${rest} giờ` : ''].filter(Boolean).join(' ') || '0 giờ';
}

// ---------- Giá thuê ----------
export function dayType(date: string, weekendDays: number[], holidays: Holiday[]): 'day' | 'weekend' | 'holiday' {
  if (holidays.some((h) => date >= h.from && date <= h.to)) return 'holiday';
  return weekendDays.includes(parseDate(date).getDay()) ? 'weekend' : 'day';
}

/**
 * Tính tiền thuê theo từng ngày (thường / cuối tuần / lễ), rồi so với gói nhiều ngày và lấy mức rẻ hơn.
 * Gói không áp dụng khi khoảng thuê có ngày lễ.
 */
export function priceFor(rates: RateCard, start: string, end: string, cfg: { weekendDays: number[]; holidays: Holiday[] }): { days: number; total: number; detail: string } {
  const days = rentalDays(start, end);
  const kinds = Array.from({ length: days }, (_, i) => dayType(addDays(start.slice(0, 10), i), cfg.weekendDays, cfg.holidays));
  const daily = kinds.map((k) => rates[k]);
  const sum = (list: number[]) => list.reduce((s, n) => s + n, 0);
  let total = sum(daily);
  const count = (k: string) => kinds.filter((x) => x === k).length;
  let detail = [
    count('day') ? `${count('day')} ngày thường` : '',
    count('weekend') ? `${count('weekend')} ngày cuối tuần` : '',
    count('holiday') ? `${count('holiday')} ngày lễ` : '',
  ].filter(Boolean).join(' + ');
  if (!count('holiday')) {
    for (const p of rates.packages) {
      if (p.days < 1 || p.days > days) continue;
      const t = p.price + sum(daily.slice(p.days));
      if (t < total) {
        total = t;
        detail = `Gói ${p.days} ngày${days > p.days ? ` + ${days - p.days} ngày lẻ` : ''}`;
      }
    }
  }
  return { days, total, detail };
}

/** Bảng giá áp dụng cho một món: giá riêng của món (nếu có) thay cho bảng giá của mẫu. */
export function ratesFor(model: RentalModel, item?: RentalItem): RateCard {
  const custom = item?.customDayPrice;
  if (!custom) return structuredClone(model.rates);
  const scale = (n: number) => (model.rates.day ? Math.round((n * custom) / model.rates.day / 1000) * 1000 : custom);
  return { day: custom, weekend: scale(model.rates.weekend), holiday: scale(model.rates.holiday), packages: [] };
}

export function captureTerms(s: RentalSettings, at: string): RentalTerms {
  const { bufferHours: _b, holdHours: _h, ...terms } = s;
  void _b; void _h;
  return { ...structuredClone(terms), capturedAt: at };
}

// ---------- Khả dụng ----------
export function isHoldActive(b: RentalBooking, now: string): boolean {
  return b.status === 'hold' && (b.holdUntil ?? FAR_FUTURE) > now;
}
export function displayStatus(b: RentalBooking, now: string): DisplayStatus {
  if (b.status === 'hold' && !isHoldActive(b, now)) return 'hold_expired';
  if (b.status === 'picked_up' && b.end < now) return 'overdue';
  return b.status;
}
/** Booking đang chiếm món trên lịch */
export function occupies(b: RentalBooking, now: string): boolean {
  return b.status === 'confirmed' || b.status === 'picked_up' || isHoldActive(b, now);
}
export function bufferOf(r: RentalData, modelId: string): number {
  return r.models.find((m) => m.id === modelId)?.bufferHours ?? r.settings.bufferHours;
}
export function openJobs(r: RentalData, itemId: string): MaintenanceJob[] {
  return r.jobs.filter((j) => j.itemId === itemId && (j.status === 'todo' || j.status === 'doing'));
}

export interface Block { from: string; to: string; reason: string; bookingId?: string }

/** Các khoảng thời gian món không thể cho thuê. `to` đã gồm thời gian giặt & chuẩn bị. */
export function itemBlocks(r: RentalData, item: RentalItem, now: string, excludeBookingId?: string): Block[] {
  const always = (reason: string): Block[] => [{ from: FAR_PAST, to: FAR_FUTURE, reason }];
  if (item.locked) return always(`Đang bị khóa${item.lockReason ? `: ${item.lockReason}` : ''}`);
  if (item.status === 'lost' || item.status === 'retired') return always(ITEM_STATUS[item.status].label);
  const buf = bufferOf(r, item.modelId);
  const blocks: Block[] = [];
  for (const b of r.bookings) {
    if (b.id === excludeBookingId || !occupies(b, now)) continue;
    const line = b.lines.find((l) => l.itemId === item.id);
    if (!line || line.returned) continue;
    const late = b.status === 'picked_up' && b.end < now;
    blocks.push({
      from: line.handover ? (b.start < line.handover.at ? b.start : line.handover.at) : b.start,
      to: late ? FAR_FUTURE : addHours(b.end, buf),
      reason: late ? `${b.code} trễ hạn, chưa trả` : `${b.code} · ${b.customerName}`,
      bookingId: b.id,
    });
  }
  const jobs = openJobs(r, item.id);
  if (jobs.length) {
    const due = jobs.map((j) => j.dueAt).sort().at(-1)!;
    blocks.push({ from: FAR_PAST, to: due > now ? due : addHours(now, buf), reason: jobs.some((j) => j.type === 'repair') ? 'Đang chờ / đang sửa' : 'Đang chờ / đang giặt' });
  } else if (item.status !== 'ready' && item.status !== 'rented') {
    blocks.push({ from: FAR_PAST, to: addHours(now, buf), reason: ITEM_STATUS[item.status].label });
  }
  return blocks;
}

/** Trả về lý do không thuê được, hoặc null nếu món trống suốt thời gian thuê + chuẩn bị. */
export function findConflict(r: RentalData, item: RentalItem, start: string, end: string, now: string, excludeBookingId?: string): Block | null {
  const until = addHours(end, bufferOf(r, item.modelId));
  return itemBlocks(r, item, now, excludeBookingId).find((b) => b.from < until && start < b.to) ?? null;
}

export function freeItems(r: RentalData, q: { modelId: string; size?: string; color?: string; branchId?: string; start: string; end: string; now: string; excludeBookingId?: string; skip?: string[] }): RentalItem[] {
  return r.items.filter((i) => i.modelId === q.modelId
    && (!q.size || i.size === q.size) && (!q.color || i.color === q.color) && (!q.branchId || i.branchId === q.branchId)
    && !q.skip?.includes(i.id)
    && !findConflict(r, i, q.start, q.end, q.now, q.excludeBookingId));
}

/** Xếp món cho mọi dòng của booking; null nếu thiếu. Giữ món đã chọn nếu còn trống. */
export function assignItems(r: RentalData, b: RentalBooking, now: string): Map<string, string> | null {
  const out = new Map<string, string>();
  const used: string[] = [];
  const pending: RentalLine[] = [];
  for (const l of b.lines) {
    const item = r.items.find((i) => i.id === l.itemId);
    if (item && !used.includes(item.id) && !findConflict(r, item, b.start, b.end, now, b.id)) { out.set(l.id, item.id); used.push(item.id); } else pending.push(l);
  }
  // Dòng yêu cầu chặt hơn (có màu) được xếp trước
  pending.sort((a, c) => Number(Boolean(c.color)) - Number(Boolean(a.color)));
  for (const l of pending) {
    const [pick] = freeItems(r, { modelId: l.modelId, size: l.size, color: l.color, branchId: b.branchId, start: b.start, end: b.end, now, excludeBookingId: b.id, skip: used });
    if (!pick) return null;
    out.set(l.id, pick.id); used.push(pick.id);
  }
  return out;
}

export function nextBooking(r: RentalData, itemId: string, now: string, excludeId?: string): RentalBooking | undefined {
  return r.bookings
    .filter((b) => b.id !== excludeId && (b.status === 'confirmed' || isHoldActive(b, now)) && b.lines.some((l) => l.itemId === itemId))
    .sort((a, b) => a.start.localeCompare(b.start))[0];
}

export function effectiveStatus(r: RentalData, item: RentalItem, now: string): ItemStatus {
  if (item.status === 'rented') {
    const b = r.bookings.find((x) => x.status === 'picked_up' && x.lines.some((l) => l.itemId === item.id && l.handover && !l.returned));
    return b && b.end < now ? 'overdue' : 'rented';
  }
  if (item.status === 'ready') {
    const n = nextBooking(r, item.id, now);
    if (n && n.start <= addHours(now, HELD_AHEAD_HOURS)) return 'held';
  }
  return item.status;
}

/** Món có booking kế tiếp nhưng khó kịp sẵn sàng */
export function notReadyForNext(r: RentalData, now: string): { item: RentalItem; booking: RentalBooking; reason: string }[] {
  const out: { item: RentalItem; booking: RentalBooking; reason: string }[] = [];
  for (const item of r.items) {
    const booking = nextBooking(r, item.id, now);
    if (!booking) continue;
    const c = findConflict(r, item, booking.start, booking.end, now, booking.id);
    if (c) out.push({ item, booking, reason: c.reason });
    else if (item.status !== 'ready' && item.status !== 'rented' && booking.start <= addHours(now, HELD_AHEAD_HOURS)) {
      out.push({ item, booking, reason: `${ITEM_STATUS[item.status].label}, cần xong trước giờ nhận` });
    }
  }
  return out.sort((a, b) => a.booking.start.localeCompare(b.booking.start));
}

// ---------- Tiền ----------
export interface Money {
  rental: number;
  fees: number;
  charges: number;
  /** Đã thu vào tiền thuê/phí: gồm cọc giữ chỗ và phần cấn trừ cọc bảo đảm */
  paid: number;
  holdDepositPaid: number;
  /** Còn phải thu */
  due: number;
  /** Thu thừa tiền thuê/cọc giữ chỗ, cần hoàn */
  overpaid: number;
  securityDue: number;
  securityIn: number;
  securityHeld: number;
  /** Số cần hoàn cho khách nếu quyết toán ngay */
  refundable: number;
}

export function lineTotal(b: RentalBooking): number {
  return b.lines.reduce((s, l) => s + l.price, 0);
}

export function moneyOf(b: RentalBooking): Money {
  const sum = (...kinds: RentalPaymentKind[]) => b.payments.filter((p) => kinds.includes(p.kind)).reduce((s, p) => s + p.amount, 0);
  const rental = b.status === 'cancelled' ? 0 : Math.max(0, lineTotal(b) - b.discount);
  const fees = b.fees.reduce((s, f) => s + f.amount, 0);
  const charges = rental + fees;
  const paid = sum('hold_deposit', 'rental', 'apply_security') - sum('refund_rental');
  const due = Math.max(0, charges - paid);
  const overpaid = Math.max(0, paid - charges);
  const securityIn = sum('security');
  const securityHeld = securityIn - sum('refund_security', 'apply_security');
  const closing = b.status === 'returned' || b.status === 'completed' || b.status === 'cancelled';
  return {
    rental, fees, charges, paid, due, overpaid, securityIn, securityHeld,
    holdDepositPaid: sum('hold_deposit'),
    securityDue: b.status === 'cancelled' ? 0 : b.lines.reduce((s, l) => s + l.deposit, 0),
    refundable: closing ? overpaid + Math.max(0, securityHeld - due) : 0,
  };
}

/** Công nợ thật: chỉ tính khi khách đã nhận đồ hoặc đơn đã hủy có phí */
export function debtOf(b: RentalBooking): number {
  return ['picked_up', 'returned', 'completed', 'cancelled'].includes(b.status) ? moneyOf(b).due : 0;
}

// ---------- Phí khi trả ----------
export function lateDays(end: string, at: string, graceHours: number): number {
  const h = hoursBetween(end, at);
  return h <= graceHours ? 0 : Math.ceil(h / 24 - 1e-9);
}

export function suggestFees(b: RentalBooking, line: RentalLine, r: { at: string; lost: boolean; dirty: boolean; damage: 'none' | 'light' | 'heavy'; accessories: { name: string; given: number; returned: number }[] }): { type: FeeType; amount: number; reason: string }[] {
  const t = b.terms;
  const out: { type: FeeType; amount: number; reason: string }[] = [];
  const late = lateDays(b.end, r.at, t.lateGraceHours);
  if (late > 0 && t.latePercentPerDay > 0) out.push({ type: 'late', amount: Math.round((line.rates.day * t.latePercentPerDay * late) / 100), reason: `Trễ ${late} ngày × ${t.latePercentPerDay}% giá ngày` });
  if (r.lost) {
    out.push({ type: 'lost', amount: Math.round((line.replacementValue * t.lostItemPercent) / 100), reason: `${t.lostItemPercent}% giá trị thay thế` });
    return out;
  }
  if (r.dirty && t.specialWashFee > 0) out.push({ type: 'wash', amount: t.specialWashFee, reason: 'Vết bẩn cần giặt đặc biệt' });
  if (r.damage !== 'none') {
    const pct = r.damage === 'light' ? t.damageLightPercent : t.damageHeavyPercent;
    out.push({ type: 'damage', amount: Math.round((line.replacementValue * pct) / 100), reason: `Hư hỏng ${r.damage === 'light' ? 'nhẹ' : 'nặng'}: ${pct}% giá trị thay thế` });
  }
  const missing = r.accessories.map((a) => ({ name: a.name, n: Math.max(0, a.given - a.returned) })).filter((a) => a.n > 0);
  const n = missing.reduce((s, a) => s + a.n, 0);
  if (n) out.push({ type: 'accessory', amount: n * t.lostAccessoryFee, reason: `Thiếu ${missing.map((a) => `${a.name} ×${a.n}`).join(', ')}` });
  return out;
}

// ---------- Báo cáo ----------
export interface ItemStat {
  item: RentalItem; model: RentalModel;
  rentals: number; days: number; utilization: number;
  revenue: number; cost: number; profit: number;
  totalRentals: number; washes: number; repairs: number;
  /** % vốn đã thu hồi tính từ lúc mua */
  payback: number;
}

/** Doanh thu thuê ghi nhận vào ngày giao đồ; phí ghi nhận vào ngày phát sinh. */
export function itemStats(r: RentalData, from: string, to: string, now: string, branchId?: string): ItemStat[] {
  const rangeStart = `${from}T00:00`;
  const rangeEnd = `${addDays(to, 1)}T00:00`;
  const inR = (at?: string) => Boolean(at && at >= rangeStart && at < rangeEnd);
  const totalDays = Math.max(1, hoursBetween(rangeStart, rangeEnd) / 24);
  return r.items.filter((i) => !branchId || i.branchId === branchId).flatMap((item) => {
    const model = r.models.find((m) => m.id === item.modelId);
    if (!model) return [];
    let rentals = 0; let hours = 0; let revenue = 0; let lifeRevenue = 0; let totalRentals = 0;
    for (const b of r.bookings) {
      const total = lineTotal(b);
      for (const l of b.lines) {
        if (l.itemId !== item.id) continue;
        if (l.handover) {
          const net = l.price - (total ? (b.discount * l.price) / total : 0);
          totalRentals += 1; lifeRevenue += net;
          if (inR(l.handover.at)) { rentals += 1; revenue += net; }
          const s = l.handover.at > rangeStart ? l.handover.at : rangeStart;
          const endAt = l.returned?.at ?? now;
          const e = endAt < rangeEnd ? endAt : rangeEnd;
          if (e > s) hours += hoursBetween(s, e);
        }
        for (const f of b.fees) if (f.lineId === l.id) { lifeRevenue += f.amount; if (inR(f.at)) revenue += f.amount; }
      }
    }
    const jobs = r.jobs.filter((j) => j.itemId === item.id && j.status === 'done');
    const cost = jobs.filter((j) => inR(j.doneAt)).reduce((s, j) => s + j.cost, 0);
    const lifeCost = jobs.reduce((s, j) => s + j.cost, 0);
    const days = hours / 24;
    return [{
      item, model, rentals, days, utilization: Math.min(100, (days / totalDays) * 100), revenue: Math.round(revenue), cost, profit: Math.round(revenue) - cost, totalRentals,
      washes: jobs.filter((j) => j.type === 'wash').length, repairs: jobs.filter((j) => j.type === 'repair').length,
      payback: item.purchaseCost ? ((lifeRevenue - lifeCost) / item.purchaseCost) * 100 : 0,
    }];
  });
}

export function rentalSummary(r: RentalData, from: string, to: string, branchId?: string) {
  const inR = (at?: string) => Boolean(at && at.slice(0, 10) >= from && at.slice(0, 10) <= to);
  const list = r.bookings.filter((b) => !branchId || b.branchId === branchId);
  let rental = 0; let fees = 0; let held = 0; let refund = 0; let debt = 0; let holdDeposits = 0;
  const feeByType: Partial<Record<FeeType, number>> = {};
  for (const b of list) {
    const m = moneyOf(b);
    if (inR(b.pickedUpAt)) rental += m.rental;
    for (const f of b.fees) if (inR(f.at)) { fees += f.amount; feeByType[f.type] = (feeByType[f.type] ?? 0) + f.amount; }
    held += m.securityHeld; refund += m.refundable; debt += debtOf(b);
    if (['hold', 'confirmed', 'waitlist'].includes(b.status)) holdDeposits += m.paid;
  }
  const itemIds = new Set(r.items.filter((i) => !branchId || i.branchId === branchId).map((i) => i.id));
  const jobs = r.jobs.filter((j) => j.status === 'done' && inR(j.doneAt) && itemIds.has(j.itemId));
  const costOf = (t: string) => jobs.filter((j) => j.type === t).reduce((s, j) => s + j.cost, 0);
  return { rental, fees, revenue: rental + fees, feeByType, held, refund, debt, holdDeposits, washCost: costOf('wash'), repairCost: costOf('repair') };
}
