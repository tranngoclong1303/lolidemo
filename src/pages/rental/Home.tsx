import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { formatMoney } from '../../lib/format';
import { formatDateTimeVN, formatDateVN, monthLabel, startOfMonth } from '../../lib/date';
import { useStore } from '../../app/store';
import { can } from '../../domain/permissions';
import { addHours, assignItems, displayStatus, effectiveStatus, isHoldActive, notReadyForNext, rentalSummary } from '../../domain/rental/core';
import type { ItemStatus, RentalBooking } from '../../domain/rental/types';
import { Page, RentalBadge, useRental } from './shared';
import { BookingForm } from './BookingForm';

export default function RentalHome() {
  const { db, r, now, allow, item, model } = useRental();
  const canMoney = allow('view_cost') || can(db, useStore().currentUser, 'reports', 'view');
  const nav = useNavigate();
  const [form, setForm] = useState(false);
  const today = db.settings.demoDate;
  const st = new Map<ItemStatus, number>();
  for (const i of r.items) { const s = effectiveStatus(r, i, now); st.set(s, (st.get(s) ?? 0) + 1); }
  const n = (...s: ItemStatus[]) => s.reduce((a, k) => a + (st.get(k) ?? 0), 0);
  const sum = rentalSummary(r, startOfMonth(today), today);
  const soon = addHours(now, 72);
  const late = r.bookings.filter((b) => displayStatus(b, now) === 'overdue').sort((a, b) => a.end.localeCompare(b.end));
  const out = r.bookings.filter((b) => b.status === 'confirmed' && b.start <= soon).sort((a, b) => a.start.localeCompare(b.start));
  const back = r.bookings.filter((b) => b.status === 'picked_up' && b.end >= now && b.end <= soon).sort((a, b) => a.end.localeCompare(b.end));
  const risky = notReadyForNext(r, now);
  const todo = [
    ...r.bookings.filter((b) => b.status === 'returned').map((b) => ({ b, text: 'Chờ quyết toán cọc và phí' })),
    ...r.bookings.filter((b) => isHoldActive(b, now)).map((b) => ({ b, text: `Giữ chỗ đến ${formatDateTimeVN(b.holdUntil!)}` })),
    ...r.bookings.filter((b) => b.status === 'waitlist' && b.end > now).map((b) => ({ b, text: assignItems(r, b, now) ? 'Danh sách chờ: đã có món, liên hệ khách' : 'Danh sách chờ: chưa có món phù hợp' })),
  ];
  const kpi = (label: string, value: string | number, to: string, tone = '', hint = '') => <Link to={to} className="card card-pad block hover:border-brand/40"><div className="kpi-label">{label}</div><div className={`kpi-value mt-1 ${tone}`}>{value}</div>{hint && <div className="mt-0.5 text-[11.5px] text-muted">{hint}</div>}</Link>;
  const names = (b: RentalBooking) => b.lines.map((l) => item(l.itemId)?.code ?? model(l.modelId)?.code).join(', ');
  const row = (b: RentalBooking, main: ReactNode, badge = true) => <Link key={b.id} to={`/rental/bookings/${b.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-[13px] hover:bg-mist"><span className="min-w-0"><b className="text-brand">{b.code}</b> · {b.customerName} · {b.customerPhone}<span className="block truncate text-[12px] text-muted">{main} · {names(b)}</span></span>{badge && <RentalBadge booking={b} />}</Link>;
  const box = (title: string, rows: ReactNode[], empty: string) => <div className="card"><h2 className="section-title px-4 pt-3">{title}{rows.length > 0 && <span className="ml-1.5 text-muted">{rows.length}</span>}</h2><div className="mt-2 divide-y divide-line pb-1">{rows.length ? rows : <p className="px-4 pb-4 text-[13px] text-muted">{empty}</p>}</div></div>;
  return (
    <Page title={canMoney ? 'Tổng quan cho thuê' : 'Việc hôm nay'} sub={`Hôm nay ${formatDateVN(today, 'full')}`} actions={allow('create') && <button className="btn btn-primary btn-sm" onClick={() => setForm(true)}><Plus size={15} /> Tạo booking</button>}>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {kpi('Món sẵn sàng', n('ready', 'held'), '/rental/items', 'text-positive', `${n('held')} món đang giữ chỗ cho 48 giờ tới`)}
        {kpi('Đang thuê', n('rented', 'overdue'), '/rental/bookings?view=list&status=picked_up', '', `${n('overdue')} món quá hạn`)}
        {kpi('Đang giặt / sửa', n('wait_wash', 'washing', 'wait_repair', 'repairing'), '/rental/maintenance', '', `${n('washing', 'repairing')} món đang làm`)}
        {kpi('Booking trễ hạn', late.length, '/rental/bookings?view=list&status=overdue', late.length ? 'text-danger' : '')}
        {canMoney && <>{kpi(`Doanh thu thuê ${monthLabel(today)}`, formatMoney(sum.revenue), '/rental/reports', '', 'Tiền thuê đã giao đồ và phí')}
        {kpi('Cọc bảo đảm đang giữ', formatMoney(sum.held), '/rental/reports')}
        {kpi('Cần hoàn khách', formatMoney(sum.refund), '/rental/bookings?view=list&status=returned', 'text-brand')}
        {kpi('Công nợ thuê', formatMoney(sum.debt), '/rental/reports', sum.debt ? 'text-danger' : '')}</>}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {box('Trễ hạn, cần gọi khách', late.map((b) => row(b, `Hẹn trả ${formatDateTimeVN(b.end)}`)), 'Không có booking nào trễ hạn.')}
        {box('Món chưa sẵn sàng cho lịch tiếp theo', risky.map((x) => <Link key={x.item.id} to={`/rental/items/${x.item.id}`} className="block px-4 py-2.5 text-[13px] hover:bg-mist"><b className="text-danger">{x.item.code}</b> · {x.reason}<span className="block text-[12px] text-muted">{x.booking.code} · {x.booking.customerName} nhận lúc {formatDateTimeVN(x.booking.start)}</span></Link>), 'Mọi món đều kịp cho booking kế tiếp.')}
        {box('Sắp nhận đồ trong 3 ngày', out.map((b) => row(b, `Nhận ${formatDateTimeVN(b.start)}`)), 'Không có booking nào sắp nhận.')}
        {box('Sắp trả đồ trong 3 ngày', back.map((b) => row(b, `Trả ${formatDateTimeVN(b.end)}`)), 'Không có booking nào sắp trả.')}
      </div>
      {box('Cần xử lý', todo.map(({ b, text }) => row(b, text)), 'Không có việc nào đang chờ.')}
      {form && <BookingForm onClose={() => setForm(false)} onSaved={(id) => nav(`/rental/bookings/${id}`)} />}
    </Page>
  );
}
