import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { EmptyState } from '../../components/ui';
import { formatMoney } from '../../lib/format';
import { addDays, addMonths, daysInRange, endOfMonth, formatDateTimeVN, formatDateVN, formatTimeHM, startOfMonth, startOfWeek, weekdayShort } from '../../lib/date';
import { RENTAL_STATUS, addHours, assignItems, bufferOf, displayStatus, moneyOf, occupies, openJobs, type DisplayStatus } from '../../domain/rental/core';
import type { RentalBooking } from '../../domain/rental/types';
import { Page, RentalBadge, useRental } from './shared';
import { BookingForm } from './BookingForm';

type View = 'day' | 'week' | 'month' | 'items' | 'list';
const VIEWS: [View, string][] = [['day', 'Ngày'], ['week', 'Tuần'], ['month', 'Tháng'], ['items', 'Theo món'], ['list', 'Danh sách']];

export default function RentalBookings() {
  const { db, r, now, allow, model, item, branch } = useRental();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = (params.get('view') as View) || 'week';
  const status = (params.get('status') as DisplayStatus | '') || '';
  const today = db.settings.demoDate;
  const [cursor, setCursor] = useState(today);
  const [f, setF] = useState({ q: '', modelId: '', size: '', branchId: '' });
  const [form, setForm] = useState<{ start?: string; itemId?: string } | null>(null);
  const param = (k: string, val: string) => { const p = new URLSearchParams(params); if (val) p.set(k, val); else p.delete(k); setParams(p, { replace: true }); };

  const q = f.q.trim().toLowerCase();
  const base = useMemo(() => r.bookings.filter((b) => (!f.branchId || b.branchId === f.branchId)
    && (!q || [b.code, b.customerName, b.customerPhone, ...b.lines.map((l) => item(l.itemId)?.code)].some((s) => s?.toLowerCase().includes(q)))
    && ((!f.modelId && !f.size) || b.lines.some((l) => (!f.modelId || l.modelId === f.modelId) && (!f.size || l.size === f.size)))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [r, f, q]);
  const counts: Partial<Record<DisplayStatus, number>> = {};
  for (const b of base) { const s = displayStatus(b, now); counts[s] = (counts[s] ?? 0) + 1; }
  const list = base.filter((b) => !status || displayStatus(b, now) === status);
  // Lịch chỉ hiện đơn đã hủy / hết hạn giữ khi lọc đúng trạng thái đó
  const shown = status ? list : list.filter((b) => !['cancelled', 'hold_expired'].includes(displayStatus(b, now)));

  const range = view === 'day' ? { from: cursor, to: cursor } : view === 'week' ? { from: startOfWeek(cursor), to: addDays(startOfWeek(cursor), 6) }
    : view === 'items' ? { from: startOfWeek(cursor), to: addDays(startOfWeek(cursor), 13) } : { from: startOfWeek(startOfMonth(cursor)), to: addDays(startOfWeek(endOfMonth(cursor)), 6) };
  const days = daysInRange(range.from, range.to);
  const shift = (n: number) => setCursor(view === 'day' ? addDays(cursor, n) : view === 'month' ? addMonths(cursor, n) : addDays(cursor, n * (view === 'items' ? 14 : 7)));
  const endDay = (b: RentalBooking) => (displayStatus(b, now) === 'overdue' ? today : b.end.slice(0, 10));
  const on = (d: string) => shown.filter((b) => b.start.slice(0, 10) <= d && d <= endDay(b)).sort((a, b) => a.start.localeCompare(b.start));
  const phase = (b: RentalBooking, d: string) => (b.start.slice(0, 10) === d ? `Nhận ${formatTimeHM(b.start)}` : b.end.slice(0, 10) === d ? `Trả ${formatTimeHM(b.end)}` : displayStatus(b, now) === 'overdue' && d > b.end.slice(0, 10) ? 'Trễ hạn' : 'Đang thuê');
  const names = (b: RentalBooking) => b.lines.map((l) => item(l.itemId)?.code ?? `${model(l.modelId)?.code} size ${l.size || '?'}`).join(', ');
  const create = (d: string) => allow('create') && setForm({ start: d === today ? addHours(`${now.slice(0, 13)}:00`, 1) : `${d}T09:00` });
  const sizes = [...new Set(r.items.map((i) => i.size))].sort();

  const card = (b: RentalBooking, d: string, compact = false) => (
    <Link key={b.id} to={`/rental/bookings/${b.id}`} onClick={(e) => e.stopPropagation()} style={{ borderLeftColor: RENTAL_STATUS[displayStatus(b, now)].bar }} className={`block w-full rounded-md border border-l-[3px] border-line bg-surface text-left hover:border-brand/50 ${compact ? 'px-1.5 py-0.5' : 'p-2 shadow-sm'}`}>
      {compact ? <span className="block truncate text-[11px]"><b>{phase(b, d)}</b> {b.customerName}</span> : <>
        <div className="text-[11.5px] font-semibold">{phase(b, d)}</div><div className="truncate text-[12.5px] font-medium">{b.customerName}</div><div className="truncate text-[11px] text-muted" title={names(b)}>{names(b)}</div><div className="mt-1"><RentalBadge booking={b} /></div></>}
    </Link>
  );

  return (
    <Page title="Booking thuê đồ" sub="Lịch nhận, trả và giữ chỗ theo từng món" actions={allow('create') && <button className="btn btn-primary btn-sm" onClick={() => setForm({})}><Plus size={15} /> Tạo booking</button>}>
      <div className="flex flex-wrap gap-1.5">{(Object.keys(RENTAL_STATUS) as DisplayStatus[]).map((s) => <button key={s} className={`chip ${status === s ? 'chip-active' : ''}`} onClick={() => param('status', status === s ? '' : s)}>{RENTAL_STATUS[s].label} <span className="opacity-70">{counts[s] ?? 0}</span></button>)}</div>
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <div className="flex flex-wrap">{VIEWS.map(([k, label]) => <button key={k} className={`tab ${view === k ? 'tab-active' : ''}`} onClick={() => param('view', k)}>{label}</button>)}</div>
          {view !== 'list' && <div className="ml-auto flex items-center gap-1"><span className="mr-1 text-[12.5px] font-medium">{view === 'month' ? `Tháng ${cursor.slice(5, 7)}/${cursor.slice(0, 4)}` : view === 'day' ? formatDateVN(cursor, 'full') : `${formatDateVN(range.from, 'long')} – ${formatDateVN(range.to, 'long')}`}</span>
            <button className="btn-icon h-8 w-8" onClick={() => shift(-1)} aria-label="Lùi"><ChevronLeft size={16} /></button><button className="btn btn-secondary btn-sm" onClick={() => setCursor(today)}>Hôm nay</button><button className="btn-icon h-8 w-8" onClick={() => shift(1)} aria-label="Tới"><ChevronRight size={16} /></button></div>}
        </div>
        <div className="flex flex-wrap gap-2 border-b border-line px-3 py-2">
          <input className="input input-sm min-w-[180px] flex-1" placeholder="Tìm khách, SĐT, mã booking, mã món…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <select className="input input-sm w-auto max-w-[220px]" aria-label="Mẫu" value={f.modelId} onChange={(e) => setF({ ...f, modelId: e.target.value })}><option value="">Mọi mẫu</option>{r.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          <select className="input input-sm w-auto" aria-label="Size" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })}><option value="">Mọi size</option>{sizes.map((s) => <option key={s}>{s}</option>)}</select>
          <select className="input input-sm w-auto" aria-label="Chi nhánh" value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}><option value="">Mọi chi nhánh</option>{db.branches.filter((b) => !b.deleted).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </div>

        {view === 'day' && (on(cursor).length === 0 ? <EmptyState icon={<CalendarDays size={22} />} title="Không có booking trong ngày" action={allow('create') && <button className="btn btn-primary btn-sm" onClick={() => create(cursor)}>Tạo booking ngày này</button>} /> : (
          <div className="grid gap-4 p-3 md:grid-cols-3">{([['Nhận đồ', (b: RentalBooking) => b.start.slice(0, 10) === cursor], ['Trả đồ', (b: RentalBooking) => b.end.slice(0, 10) === cursor && b.start.slice(0, 10) !== cursor], ['Đang trong thời gian thuê', (b: RentalBooking) => b.start.slice(0, 10) !== cursor && b.end.slice(0, 10) !== cursor]] as const).map(([label, fn]) => {
            const xs = on(cursor).filter(fn);
            return <div key={label}><h3 className="mb-2 text-[13px] font-semibold">{label} · {xs.length}</h3><div className="space-y-2">{xs.map((b) => card(b, cursor))}{!xs.length && <p className="rounded-lg border border-dashed border-line py-4 text-center text-[12px] text-muted">Không có</p>}</div></div>;
          })}</div>
        ))}
        {view === 'week' && <div className="overflow-x-auto"><div className="grid min-w-[840px] grid-cols-7 divide-x divide-line">{days.map((d) => (
          <div key={d} className={`min-h-[320px] min-w-0 p-2 ${d === today ? 'bg-brand-soft/50' : ''}`}>
            <div className="mb-2 flex items-center justify-between"><button onClick={() => { setCursor(d); param('view', 'day'); }} className={`text-left text-[17px] font-semibold ${d === today ? 'text-brand' : ''}`}><span className="block text-[11px] text-muted">{weekdayShort(d)}</span>{d.slice(8)}</button>{allow('create') && d >= today && <button className="btn-icon h-7 w-7" onClick={() => create(d)} aria-label={`Tạo booking ngày ${formatDateVN(d)}`}><Plus size={14} /></button>}</div>
            <div className="space-y-1.5">{on(d).map((b) => card(b, d))}</div>
          </div>))}</div></div>}
        {view === 'month' && <div className="overflow-x-auto"><div className="grid min-w-[840px] grid-cols-7">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <div key={d} className="border-b border-line bg-mist py-1.5 text-center text-[11px] font-semibold text-muted">{d}</div>)}{days.map((d) => { const xs = on(d); return (
          <div key={d} onClick={() => { setCursor(d); param('view', 'day'); }} className={`min-h-[104px] min-w-0 cursor-pointer border-b border-r border-line p-1 hover:bg-mist ${d.slice(0, 7) !== cursor.slice(0, 7) ? 'opacity-45' : ''} ${d === today ? 'bg-brand-soft/50' : ''}`}><div className={`mb-0.5 text-[12px] font-semibold ${d === today ? 'text-brand' : ''}`}>{d.slice(8)}</div><div className="space-y-0.5">{xs.slice(0, 3).map((b) => card(b, d, true))}{xs.length > 3 && <div className="px-1 text-[11px] text-muted">+{xs.length - 3} booking</div>}</div></div>); })}</div></div>}
        {view === 'items' && <ItemTimeline days={days} filter={f} bookings={shown} onPick={(itemId, d) => allow('create') && setForm({ itemId, start: `${d}T09:00` })} />}
        {view === 'list' && (list.length === 0 ? <EmptyState icon={<CalendarDays size={22} />} title="Không có booking phù hợp" /> : <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Booking</th><th>Khách</th><th>Nhận → trả</th><th>Món</th><th>Chi nhánh</th><th className="text-right">Tiền thuê</th><th className="text-right">Còn thu</th><th>Trạng thái</th></tr></thead>
          <tbody>{[...list].sort((a, b) => b.start.localeCompare(a.start)).map((b) => { const m = moneyOf(b); return (
            <tr key={b.id} className="cursor-pointer" onClick={() => nav(`/rental/bookings/${b.id}`)}>
              <td><Link to={`/rental/bookings/${b.id}`} className="font-semibold text-brand">{b.code}</Link></td><td>{b.customerName}<span className="block text-[12px] text-muted">{b.customerPhone}</span></td>
              <td className="whitespace-nowrap">{formatDateTimeVN(b.start)}<span className="block text-muted">{formatDateTimeVN(b.end)}</span></td><td className="max-w-[230px] text-[12.5px]">{names(b)}</td><td className="text-[12.5px]">{branch(b.branchId)}</td>
              <td className="num">{formatMoney(m.rental)}</td><td className={`num ${m.due ? 'font-semibold text-danger' : ''}`}>{m.due ? formatMoney(m.due) : '—'}</td>
              <td><RentalBadge booking={b} />{b.status === 'waitlist' && b.end > now && assignItems(r, b, now) && <span className="badge badge-green ml-1">Đã có món</span>}</td>
            </tr>); })}</tbody></table></div>)}
      </div>
      {form && <BookingForm start={form.start} itemId={form.itemId} onClose={() => setForm(null)} onSaved={(id) => nav(`/rental/bookings/${id}`)} />}
    </Page>
  );
}

/** Lịch từng món: thanh màu là thời gian thuê, phần gạch chéo là thời gian giặt & chuẩn bị. */
function ItemTimeline({ days, filter, bookings, onPick }: { days: string[]; filter: { q: string; modelId: string; size: string; branchId: string }; bookings: RentalBooking[]; onPick: (itemId: string, day: string) => void }) {
  const { r, now, model, db } = useRental();
  const t0 = new Date(`${days[0]}T00:00`).getTime();
  const span = days.length * 86_400_000;
  const pct = (iso: string) => Math.max(0, Math.min(100, ((new Date(iso).getTime() - t0) / span) * 100));
  const q = filter.q.trim().toLowerCase();
  const items = r.items.filter((i) => i.status !== 'retired' && i.status !== 'lost' && (!filter.modelId || i.modelId === filter.modelId) && (!filter.size || i.size === filter.size) && (!filter.branchId || i.branchId === filter.branchId)
    && (!q || i.code.toLowerCase().includes(q) || bookings.some((b) => b.lines.some((l) => l.itemId === i.id)))).sort((a, b) => a.code.localeCompare(b.code));
  const stripe = 'repeating-linear-gradient(45deg,#b3c8e6 0 4px,#e3eefd 4px 8px)';
  return (
    <div className="overflow-x-auto"><div className="min-w-[980px]">
      <div className="flex border-b border-line bg-mist text-[11px] font-semibold text-muted"><div className="w-44 shrink-0 px-3 py-2">Món</div><div className="flex flex-1">{days.map((d) => <div key={d} className={`flex-1 border-l border-line py-1 text-center ${d === db.settings.demoDate ? 'bg-brand-soft text-brand' : ''}`}>{weekdayShort(d)}<br />{d.slice(8)}/{d.slice(5, 7)}</div>)}</div></div>
      {items.map((i) => { const jobs = openJobs(r, i.id); return (
        <div key={i.id} className="flex border-b border-line/70"><Link to={`/rental/items/${i.id}`} className="w-44 shrink-0 px-3 py-1.5 leading-tight hover:bg-mist"><b className="text-[12.5px] text-brand">{i.code}</b><span className="block truncate text-[11px] text-muted">{i.locked ? 'Đang khóa' : model(i.modelId)?.name}</span></Link>
          <div className="relative flex flex-1">{days.map((d) => <button key={d} disabled={i.locked || d < db.settings.demoDate} onClick={() => onPick(i.id, d)} aria-label={`Đặt ${i.code} ngày ${formatDateVN(d)}`} className={`flex-1 border-l border-line/70 ${i.locked ? 'bg-ink/5' : 'enabled:hover:bg-brand-soft'} ${d === db.settings.demoDate ? 'bg-brand-soft/50' : ''}`} />)}
            {jobs.length > 0 && (() => { const a = pct(now); const b = pct(jobs.map((j) => j.dueAt).sort().at(-1)!); return b > a && <span title="Đang giặt / sửa" className="pointer-events-none absolute inset-y-2 rounded" style={{ left: `${a}%`, width: `${b - a}%`, background: stripe }} />; })()}
            {bookings.filter((b) => b.lines.some((l) => l.itemId === i.id)).map((b) => {
              const line = b.lines.find((l) => l.itemId === i.id)!; const late = displayStatus(b, now) === 'overdue';
              const end = line.returned?.at ?? (late ? now : b.end); const x1 = pct(b.start); const x2 = pct(end); const x3 = occupies(b, now) && !line.returned ? pct(addHours(end, bufferOf(r, i.modelId))) : x2;
              return x3 > x1 && <span key={b.id}>{x3 > x2 && <span className="pointer-events-none absolute inset-y-2 rounded-r" style={{ left: `${x2}%`, width: `${x3 - x2}%`, background: stripe }} title="Giặt & chuẩn bị" />}{x2 > x1 && <Link to={`/rental/bookings/${b.id}`} title={`${b.code} · ${b.customerName}`} className="absolute inset-y-1.5 overflow-hidden rounded px-1.5 text-[11px] leading-6 font-medium whitespace-nowrap text-white" style={{ left: `${x1}%`, width: `${x2 - x1}%`, background: RENTAL_STATUS[displayStatus(b, now)].bar }}>{b.customerName}</Link>}</span>;
            })}</div></div>); })}
      <div className="flex flex-wrap gap-4 px-3 py-2 text-[12px] text-muted">{(['hold', 'confirmed', 'picked_up', 'overdue', 'returned'] as const).map((s) => <span key={s} className="flex items-center gap-1.5"><i className="h-3 w-4 rounded" style={{ background: RENTAL_STATUS[s].bar }} />{RENTAL_STATUS[s].label}</span>)}<span className="flex items-center gap-1.5"><i className="h-3 w-4 rounded" style={{ background: stripe }} />Giặt, sửa, chuẩn bị</span></div>
    </div></div>
  );
}
