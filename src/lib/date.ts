export type ISODate = string; // 'YYYY-MM-DD'
export type ISODateTime = string; // 'YYYY-MM-DDTHH:mm'

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toISODateTime(d: Date): ISODateTime {
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseDate(iso: string): Date {
  if (iso.includes('T')) return new Date(iso);
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function nowISO(now: Date = new Date()): ISODateTime {
  return toISODateTime(now);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseDate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function addMinutes(isoDateTime: string, mins: number): string {
  const d = new Date(isoDateTime);
  d.setMinutes(d.getMinutes() + mins);
  return toISODateTime(d);
}

export function diffDays(a: ISODate, b: ISODate): number {
  const ms = parseDate(a).getTime() - parseDate(b).getTime();
  return Math.round(ms / 86_400_000);
}

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEKDAYS_LONG = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

export function weekdayShort(iso: ISODate): string {
  return WEEKDAYS[parseDate(iso).getDay()];
}
export function weekdayLong(iso: ISODate): string {
  return WEEKDAYS_LONG[parseDate(iso).getDay()];
}

export function formatDateVN(iso: ISODate | ISODateTime, style: 'short' | 'long' | 'full' = 'short'): string {
  const d = iso.includes('T') ? new Date(iso) : parseDate(iso);
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();
  if (style === 'short') return `${day}/${month}/${year}`;
  if (style === 'long') return `${day}/${month}`;
  return `${WEEKDAYS_LONG[d.getDay()]}, ${day}/${month}/${year}`;
}

export function formatDateTimeVN(iso: ISODateTime, withYear = false): string {
  const d = new Date(iso);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const date = withYear ? formatDateVN(toISODate(d)) : formatDateVN(toISODate(d), 'long');
  return `${time} · ${date}`;
}

export function formatTimeHM(iso: ISODateTime): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function relativeDate(iso: ISODate, today: ISODate): string {
  const diff = diffDays(iso, today);
  if (diff === 0) return 'Hôm nay';
  if (diff === 1) return 'Ngày mai';
  if (diff === -1) return 'Hôm qua';
  if (diff > 1 && diff < 7) return `${diff} ngày tới`;
  if (diff < -1 && diff > -7) return `${-diff} ngày trước`;
  return formatDateVN(iso);
}

/** Mốc đầu tuần (Thứ hai) */
export function startOfWeek(iso: ISODate): ISODate {
  const d = parseDate(iso);
  const dow = d.getDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + offset);
  return toISODate(d);
}

export function startOfMonth(iso: ISODate): ISODate {
  const d = parseDate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function endOfMonth(iso: ISODate): ISODate {
  const d = parseDate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function addMonths(iso: ISODate, n: number): ISODate {
  const d = parseDate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

export function daysInRange(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < 400) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

export function firstDayOfQuarter(iso: ISODate): ISODate {
  const d = parseDate(iso);
  const q = Math.floor(d.getMonth() / 3) * 3;
  return toISODate(new Date(d.getFullYear(), q, 1));
}

export function startOfYear(iso: ISODate): ISODate {
  return `${iso.slice(0, 4)}-01-01`;
}

export function monthLabel(iso: ISODate): string {
  const d = parseDate(iso);
  return `T${d.getMonth() + 1}/${d.getFullYear()}`;
}

export function rangePreset(preset: string, anchor: ISODate): { from: ISODate; to: ISODate; label: string } {
  switch (preset) {
    case 'today':
      return { from: anchor, to: anchor, label: 'Hôm nay' };
    case 'yesterday': {
      const y = addDays(anchor, -1);
      return { from: y, to: y, label: 'Hôm qua' };
    }
    case '7d':
      return { from: addDays(anchor, -6), to: anchor, label: '7 ngày qua' };
    case '30d':
      return { from: addDays(anchor, -29), to: anchor, label: '30 ngày qua' };
    case 'thisWeek': {
      const s = startOfWeek(anchor);
      return { from: s, to: addDays(s, 6), label: 'Tuần này' };
    }
    case 'lastWeek': {
      const s = addDays(startOfWeek(anchor), -7);
      return { from: s, to: addDays(s, 6), label: 'Tuần trước' };
    }
    case 'thisMonth':
      return { from: startOfMonth(anchor), to: endOfMonth(anchor), label: 'Tháng này' };
    case 'lastMonth': {
      const s = addMonths(startOfMonth(anchor), -1);
      return { from: s, to: endOfMonth(s), label: 'Tháng trước' };
    }
    case 'thisQuarter':
      return { from: firstDayOfQuarter(anchor), to: anchor, label: 'Quý này' };
    case 'thisYear':
      return { from: startOfYear(anchor), to: anchor, label: 'Năm nay' };
    default:
      return { from: addDays(anchor, -29), to: anchor, label: '30 ngày qua' };
  }
}
