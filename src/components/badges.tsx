import type { OrderStatus, BookingStatus, BookingMode } from '../domain/types';
import { ORDER_STATUS, BOOKING_MODE, BOOKING_STATUS } from '../domain/rules';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const s = ORDER_STATUS[status];
  return <span className={`badge ${s.badge}`}>{s.label}</span>;
}

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const s = BOOKING_STATUS[status];
  return <span className={`badge ${s.badge}`}>{s.label}</span>;
}

export function BookingModeBadge({ mode }: { mode: BookingMode }) {
  const s = BOOKING_MODE[mode];
  return <span className={`badge ${s.badge}`}>{s.short}</span>;
}

export function Delta({ current, previous }: { current: number; previous: number }) {
  if (!previous) {
    return <span className="text-[11px] text-muted">{current > 0 ? 'mới có dữ liệu' : ''}</span>;
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const up = pct >= 0;
  return (
    <span className={`text-[11px] font-medium ${up ? 'text-positive' : 'text-danger'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% kỳ trước
    </span>
  );
}
