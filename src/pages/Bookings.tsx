import { useMemo, useState } from 'react';
import { CalendarDays, Plus, ChevronLeft, ChevronRight, List, Columns3, AlertTriangle, Clock, Banknote } from 'lucide-react';
import { useHome, useStore } from '../app/store';
import { Modal, EmptyState, toast, ConfirmDialog } from '../components/ui';
import { BookingModeBadge, BookingStatusBadge } from '../components/badges';
import { formatMoney } from '../lib/format';
import { addDays, diffDays, formatDateVN, startOfWeek, weekdayShort, addMonths, startOfMonth, endOfMonth } from '../lib/date';
import { BOOKING_MODE, BOOKING_STATUS, BOOKING_STATUS_ORDER, bookingEnd, bookingRemaining, bookingPaid, findBookingConflicts, hmToMin, minToHM } from '../domain/rules';
import { can } from '../domain/permissions';
import type { Booking, BookingMode, BookingStatus } from '../domain/types';

type ViewMode = 'day' | 'week' | 'month' | 'list';

export default function Bookings() {
  const { db, run, currentUser } = useStore();
  const { branchId } = useHome();
  const today = db.settings.demoDate;
  const [view, setView] = useState<ViewMode>('week');
  const [cursor, setCursor] = useState(today);
  const [modeFilter, setModeFilter] = useState<BookingMode | ''>('');
  const [statusFilter, setStatusFilter] = useState<BookingStatus | ''>('');
  const [activeId, setActiveId] = useState('');
  const active = db.bookings.find((b) => b.id === activeId) ?? null;
  const setActive = (b: Booking | null) => setActiveId(b?.id ?? '');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ mode: 'hold' as BookingMode, customerId: '', customerName: '', customerPhone: '', date: today, startTime: '09:00', durationMin: 30, productKey: '', quantity: 1, price: 0, note: '', deposit: 0, dueDate: today });
  const [conflicts, setConflicts] = useState<Booking[]>([]);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);

  const canCreate = can(db, currentUser, 'bookings', 'create');
  const canUpdate = can(db, currentUser, 'bookings', 'update');
  const canApprove = can(db, currentUser, 'bookings', 'approve');

  const filtered = useMemo(() => db.bookings.filter((b) => (!modeFilter || b.mode === modeFilter) && (!statusFilter || b.status === statusFilter)), [db.bookings, modeFilter, statusFilter]);

  const range = useMemo(() => {
    if (view === 'day') return { from: cursor, to: cursor, days: [cursor] };
    if (view === 'week') {
      const s = startOfWeek(cursor);
      const days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
      return { from: days[0], to: days[6], days };
    }
    if (view === 'month') {
      const s = startOfMonth(cursor); const e = endOfMonth(cursor);
      const gridStart = startOfWeek(s);
      const days: string[] = [];
      let cur = gridStart;
      while (cur <= addDays(gridStart, 41)) { days.push(cur); cur = addDays(cur, 1); }
      return { from: s, to: e, days };
    }
    return { from: '', to: '', days: [] };
  }, [view, cursor]);

  const inView = useMemo(() => {
    if (view === 'list') return [...filtered].sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime));
    return filtered.filter((b) => b.date >= range.from && b.date <= range.to);
  }, [filtered, view, range]);

  const overdue = useMemo(() => filtered.filter((b) => b.date < today && !['completed', 'cancelled'].includes(b.status)), [filtered, today]);
  const upcomingToday = useMemo(() => filtered.filter((b) => b.date === today && !['completed', 'cancelled'].includes(b.status)), [filtered, today]);

  const shift = (dir: number) => {
    if (view === 'day') setCursor(addDays(cursor, dir));
    else if (view === 'week') setCursor(addDays(cursor, dir * 7));
    else if (view === 'month') setCursor(addMonths(cursor, dir));
  };

  const openNew = (date = today, time = '09:00') => {
    setForm({ mode: 'hold', customerId: '', customerName: '', customerPhone: '', date, startTime: time, durationMin: 30, productKey: '', quantity: 1, price: 0, note: '', deposit: 0, dueDate: date });
    setConflicts([]);
    setFormOpen(true);
  };

  const productOptions = useMemo(() => {
    const rows: { key: string; label: string; price: number; kind: 'product' | 'service'; productId?: string; variantId?: string; name: string; sku?: string }[] = [];
    for (const p of db.products.filter((x) => x.status === 'active')) {
      const vs = db.variants.filter((v) => v.productId === p.id && v.status === 'active');
      if (vs.length) {
        for (const v of vs) rows.push({ key: `v:${v.id}`, label: `${p.name} — ${v.label}`, price: v.price, kind: p.isService ? 'service' : 'product', productId: p.id, variantId: v.id, name: p.name, sku: v.sku });
      } else rows.push({ key: `p:${p.id}`, label: `${p.name} (${p.sku})${p.isService ? ' · dịch vụ' : ''}`, price: p.price, kind: p.isService ? 'service' : 'product', productId: p.id, name: p.name, sku: p.sku });
    }
    return rows;
  }, [db.products, db.variants]);

  const createBooking = async () => {
    if (!form.customerName.trim() || !form.customerPhone.trim()) { toast('Nhập tên và SĐT khách.', 'err'); return; }
    const opt = productOptions.find((o) => o.key === form.productKey);
    if (!opt) { toast('Chọn sản phẩm / dịch vụ.', 'err'); return; }
    const endTime = minToHM(hmToMin(form.startTime) + form.durationMin);
    const clash = findBookingConflicts(db, { date: form.date, startTime: form.startTime, endTime, branchId });
    if (clash.length && !conflicts.length) {
      setConflicts(clash);
      toast('Có lịch trùng khung giờ. Kiểm tra lại rồi bấm tạo lần nữa nếu vẫn muốn xếp.', 'err');
      return;
    }
    const r = await run('booking.create', {
      mode: form.mode, customerId: form.customerId || undefined, customerName: form.customerName, customerPhone: form.customerPhone, branchId, date: form.date, startTime: form.startTime, durationMin: form.durationMin,
      productId: opt.productId!, variantId: opt.variantId, quantity: form.quantity, note: form.note, deposit: form.deposit, dueDate: form.dueDate || undefined, force: conflicts.length > 0,
    }, 'Đã tạo lịch đặt.');
    if (!r) return;
    setFormOpen(false);
    setConflicts([]);
  };

  const changeStatus = (b: Booking, status: BookingStatus) => void run('booking.status', { id: b.id, status }, `Đã chuyển lịch sang “${BOOKING_STATUS[status].label}”.`);
  const addDeposit = (b: Booking, amount: number) => { if (amount > 0) void run('booking.deposit', { id: b.id, amount }, `Đã thu cọc ${formatMoney(amount)}.`); };
  const cancelBooking = (b: Booking) => changeStatus(b, 'cancelled');
  const convertToOrder = async (b: Booking) => { if (await run('booking.toOrder', { id: b.id }, `Đã tạo đơn từ lịch ${b.code}.`)) setActive(null); };

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const b of filtered) c[b.status] = (c[b.status] ?? 0) + 1;
    return c;
  }, [filtered]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Lịch đặt</h1>
          <p className="text-[13px] text-muted">Giữ hàng · Đặt lịch dịch vụ · Giao nhận hàng</p>
        </div>
        {canCreate && <button className="btn btn-primary btn-sm" onClick={() => openNew()}><Plus size={15} /> Tạo lịch đặt</button>}
      </div>

      {(overdue.length > 0 || upcomingToday.length > 0) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {overdue.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
              <AlertTriangle size={16} /> <b>{overdue.length} lịch quá hạn</b> chưa hoàn tất (sớm nhất {formatDateVN(overdue[overdue.length - 1].date, 'long')}).
            </div>
          )}
          {upcomingToday.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-brand/20 bg-brand-soft px-3 py-2 text-[12.5px] text-brand-dark">
              <Clock size={16} /> <b>{upcomingToday.length} lịch hôm nay</b> — {upcomingToday.map((b) => `${b.startTime} ${b.customerName.split(' ')[0]}`).join(', ')}.
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {BOOKING_STATUS_ORDER.map((s) => (
          <button key={s} className={`chip ${statusFilter === s ? 'chip-active' : ''}`} onClick={() => setStatusFilter(statusFilter === s ? '' : s)}>
            {BOOKING_STATUS[s].label} <span className="opacity-70">{counts[s] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <div className="flex items-center gap-1">
            {(['day', 'week', 'month', 'list'] as ViewMode[]).map((v) => (
              <button key={v} className={`tab ${view === v ? 'tab-active' : ''}`} onClick={() => setView(v)}>
                {v === 'day' ? 'Ngày' : v === 'week' ? 'Tuần' : v === 'month' ? 'Tháng' : <span className="inline-flex items-center gap-1"><List size={14} /> Danh sách</span>}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <select className="input input-sm w-auto" value={modeFilter} onChange={(e) => setModeFilter(e.target.value as BookingMode | '')}>
              <option value="">Mọi loại lịch</option>
              {(Object.keys(BOOKING_MODE) as BookingMode[]).map((m) => <option key={m} value={m}>{BOOKING_MODE[m].label}</option>)}
            </select>
            {view !== 'list' && (
              <div className="flex items-center gap-1">
                <button className="btn-icon h-8 w-8" onClick={() => shift(-1)} aria-label="Lùi"><ChevronLeft size={16} /></button>
                <button className="btn btn-secondary btn-sm" onClick={() => setCursor(today)}>Hôm nay</button>
                <button className="btn-icon h-8 w-8" onClick={() => shift(1)} aria-label="Tới"><ChevronRight size={16} /></button>
              </div>
            )}
            <span className="hidden text-[12.5px] font-medium sm:inline">
              {view === 'month' ? `Tháng ${cursor.slice(5, 7)}/${cursor.slice(0, 4)}` : view === 'day' ? formatDateVN(cursor, 'full') : view === 'week' ? `${formatDateVN(range.from, 'long')} – ${formatDateVN(range.to, 'long')}` : 'Tất cả'}
            </span>
          </div>
        </div>

        {view === 'list' && (
          inView.length === 0 ? <EmptyState icon={<CalendarDays size={22} />} title="Chưa có lịch nào" hint="Tạo lịch giữ hàng, dịch vụ hoặc giao hàng để bắt đầu." /> : (
            <div className="divide-y divide-line">
              {inView.map((b) => (
                <button key={b.id} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-mist" onClick={() => setActive(b)}>
                  <div className="w-28 shrink-0">
                    <div className="text-[13.5px] font-semibold">{formatDateVN(b.date, 'long')} · {b.startTime}</div>
                    <div className="text-[11.5px] text-muted">{b.date === today ? 'Hôm nay' : b.date < today ? 'Đã qua' : `Còn ${diffDays(b.date, today)} ngày`}</div>
                  </div>
                  <BookingModeBadge mode={b.mode} />
                  <div className="min-w-[140px] flex-1">
                    <div className="truncate text-[13.5px] font-medium">{b.customerName}</div>
                    <div className="truncate text-[11.5px] text-muted">{b.items.map((i) => `${i.name}${i.label ? ` (${i.label})` : ''} ×${i.quantity}`).join(', ')}</div>
                  </div>
                  <BookingStatusBadge status={b.status} />
                  <div className="w-28 text-right text-[12.5px] font-medium">{formatMoney(b.totalEstimate)}</div>
                </button>
              ))}
            </div>
          )
        )}

        {view === 'day' && (
          <div className="grid gap-2 p-3" style={{ gridTemplateColumns: '56px 1fr' }}>
            {Array.from({ length: 12 }, (_, i) => 8 * 60 + i * 60).map((mins) => {
              const hm = minToHM(mins);
              const items = inView.filter((b) => hmToMin(b.startTime) >= mins && hmToMin(b.startTime) < mins + 60);
              return (
                <FragmentRow key={hm} hm={hm} items={items} onOpen={setActive} onCreate={() => canCreate && openNew(cursor, hm)} />
              );
            })}
          </div>
        )}

        {view === 'week' && (
          <div className="overflow-x-auto">
            <div className="grid min-w-[760px] grid-cols-7 divide-x divide-line">
              {range.days.map((d) => {
                const items = inView.filter((b) => b.date === d).sort((a, b) => a.startTime.localeCompare(b.startTime));
                return (
                  <div key={d} className={`min-h-[280px] p-2 ${d === today ? 'bg-brand-soft/40' : ''}`}>
                    <div className="mb-2 flex items-baseline justify-between">
                      <div>
                        <div className="text-[11px] font-semibold text-muted">{weekdayShort(d)}</div>
                        <div className={`font-display text-[17px] font-semibold ${d === today ? 'text-brand' : ''}`}>{d.slice(8, 10)}</div>
                      </div>
                      {canCreate && <button className="btn-icon h-7 w-7" onClick={() => openNew(d)} aria-label="Thêm lịch ngày này"><Plus size={14} /></button>}
                    </div>
                    <div className="space-y-1.5">
                      {items.map((b) => (
                        <button key={b.id} className="block w-full rounded-lg border border-line bg-surface p-2 text-left shadow-sm transition hover:border-brand/40" onClick={() => setActive(b)}>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11.5px] font-semibold">{b.startTime}</span>
                            <BookingModeBadge mode={b.mode} />
                          </div>
                          <div className="mt-1 truncate text-[12.5px] font-medium">{b.customerName}</div>
                          <div className="truncate text-[11px] text-muted">{b.items[0]?.name}{b.items.length > 1 ? ` +${b.items.length - 1}` : ''}</div>
                          <div className="mt-1"><BookingStatusBadge status={b.status} /></div>
                        </button>
                      ))}
                      {items.length === 0 && <div className="rounded-lg border border-dashed border-line px-2 py-3 text-center text-[11px] text-muted/70">Trống</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {view === 'month' && (
          <div className="overflow-x-auto">
            <div className="grid min-w-[760px] grid-cols-7">
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <div key={d} className="border-b border-line bg-mist px-2 py-1.5 text-center text-[11px] font-semibold text-muted">{d}</div>)}
              {range.days.map((d) => {
                const items = inView.filter((b) => b.date === d);
                const inMonth = d >= range.from && d <= range.to;
                return (
                  <button key={d} onClick={() => { setCursor(d); setView('day'); }} className={`min-h-[92px] border-b border-r border-line p-1.5 text-left align-top transition hover:bg-mist ${!inMonth ? 'bg-mist/60 opacity-50' : ''} ${d === today ? 'bg-brand-soft/40' : ''}`}>
                    <div className={`text-[12px] font-semibold ${d === today ? 'text-brand' : ''}`}>{d.slice(8, 10)}</div>
                    <div className="mt-0.5 space-y-0.5">
                      {items.slice(0, 2).map((b) => (
                        <div key={b.id} className="truncate rounded px-1 py-0.5 text-[10.5px] font-medium" style={{ background: `${BOOKING_MODE[b.mode].color}18`, color: BOOKING_MODE[b.mode].color }}>
                          {b.startTime} {b.customerName}
                        </div>
                      ))}
                      {items.length > 2 && <div className="text-[10.5px] text-muted">+{items.length - 2} lịch khác</div>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Modal tạo lịch */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Tạo lịch đặt" wide>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Loại lịch</label>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(BOOKING_MODE) as BookingMode[]).map((m) => (
                <button key={m} className={`chip ${form.mode === m ? 'chip-active' : ''}`} onClick={() => setForm({ ...form, mode: m })}>{BOOKING_MODE[m].label}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">Khách hàng có sẵn</label>
            <select className="input" value={form.customerId} onChange={(e) => {
              const c = db.customers.find((x) => x.id === e.target.value);
              setForm({ ...form, customerId: e.target.value, customerName: c?.name ?? '', customerPhone: c?.phone ?? '' });
            }}>
              <option value="">— Khách mới —</option>
              {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Tên khách *</label><input className="input" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></div>
            <div><label className="label">SĐT *</label><input className="input" value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} inputMode="tel" /></div>
          </div>
          <div className="sm:col-span-2">
            <label className="label">Sản phẩm / dịch vụ *</label>
            <select className="input" value={form.productKey} onChange={(e) => {
              const o = productOptions.find((x) => x.key === e.target.value);
              setForm({ ...form, productKey: e.target.value, price: o?.price ?? 0 });
            }}>
              <option value="">— Chọn —</option>
              {productOptions.map((o) => <option key={o.key} value={o.key}>{o.label} · {formatMoney(o.price)}</option>)}
            </select>
          </div>
          <div><label className="label">Số lượng</label><input className="input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })} inputMode="numeric" /></div>
          <div><label className="label">Ngày *</label><input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div><label className="label">Bắt đầu *</label><input type="time" className="input" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></div>
          <div><label className="label">Thời lượng (phút)</label><input className="input" value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: Math.max(15, parseInt(e.target.value, 10) || 30) })} inputMode="numeric" /></div>
          <div><label className="label">Tiền cọc (₫)</label><input className="input" value={form.deposit} onChange={(e) => setForm({ ...form, deposit: Math.max(0, parseInt(e.target.value, 10) || 0) })} inputMode="numeric" /></div>
          <div><label className="label">Hạn thanh toán</label><input type="date" className="input" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Ghi chú</label><input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          {conflicts.length > 0 && (
            <div className="sm:col-span-2 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
              <b>Trùng lịch cùng khung giờ:</b> {conflicts.map((c) => `${c.code} (${c.startTime}–${bookingEnd(c)}) ${c.customerName}`).join('; ')}. Bấm tạo lần nữa để vẫn xếp lịch.
            </div>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button className="btn btn-secondary" onClick={() => setFormOpen(false)}>Đóng</button>
            <button className="btn btn-primary" onClick={() => void createBooking()}>Tạo lịch</button>
          </div>
        </div>
      </Modal>

      {/* Modal chi tiết lịch */}
      {active && (
        <Modal open onClose={() => setActive(null)} title={`Lịch ${active.code}`} wide>
          {(() => {
            const b = db.bookings.find((x) => x.id === active.id) ?? active;
            const paid = bookingPaid(b);
            const remain = bookingRemaining(b);
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <BookingModeBadge mode={b.mode} />
                  <BookingStatusBadge status={b.status} />
                  <span className="text-[12.5px] text-muted">{formatDateVN(b.date, 'full')} · {b.startTime}–{bookingEnd(b)}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-mist p-3">
                    <div className="text-[11.5px] text-muted">Khách</div>
                    <div className="font-medium">{b.customerName}</div>
                    <div className="text-[12.5px] text-muted">{b.customerPhone}</div>
                    {b.note && <p className="mt-1.5 text-[12.5px]">{b.note}</p>}
                  </div>
                  <div className="rounded-xl bg-mist p-3">
                    <div className="text-[11.5px] text-muted">Thanh toán</div>
                    <div className="flex justify-between text-[13px]"><span>Tổng dự kiến</span><b>{formatMoney(b.totalEstimate)}</b></div>
                    <div className="flex justify-between text-[13px]"><span>Đã cọc</span><b>{formatMoney(paid)}</b></div>
                    <div className={`flex justify-between text-[13px] ${remain > 0 ? 'text-danger' : 'text-positive'}`}><span>Còn lại</span><b>{formatMoney(remain)}</b></div>
                    {b.dueDate && <div className="mt-1 text-[11.5px] text-muted">Hạn thanh toán: {formatDateVN(b.dueDate, 'long')}{b.dueDate < today && remain > 0 ? ' (quá hạn)' : ''}</div>}
                  </div>
                </div>
                <div>
                  <div className="label">Hàng hóa / dịch vụ</div>
                  <table className="tbl">
                    <thead><tr><th>Tên</th><th className="text-right">SL</th><th className="text-right">Đơn giá</th><th className="text-right">Thành tiền</th></tr></thead>
                    <tbody>
                      {b.items.map((i) => (
                        <tr key={i.id}><td>{i.name}{i.label ? ` · ${i.label}` : ''}</td><td className="num">{i.quantity}</td><td className="num">{formatMoney(i.price)}</td><td className="num">{formatMoney(i.price * i.quantity)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {([...BOOKING_STATUS_ORDER] as BookingStatus[]).filter((s) => s !== 'completed' && s !== 'cancelled' && canUpdate).map((s) => (
                    <button key={s} className={`chip ${b.status === s ? 'chip-active' : ''}`} onClick={() => changeStatus(b, s)}>{BOOKING_STATUS[s].label}</button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  {canUpdate && remain > 0 && b.status !== 'cancelled' && (
                    <button className="btn btn-secondary btn-sm" onClick={() => addDeposit(b, Math.min(remain, Math.round(b.totalEstimate * 0.3)))}><Banknote size={14} /> Thu cọc 30% ({formatMoney(Math.min(remain, Math.round(b.totalEstimate * 0.3)))})</button>
                  )}
                  {canUpdate && b.status !== 'completed' && b.status !== 'cancelled' && !b.orderId && (
                    <button className="btn btn-primary btn-sm" onClick={() => void convertToOrder(b)}><Columns3 size={14} /> Tạo đơn bán hàng</button>
                  )}
                  {b.orderId && <span className="badge badge-green">Đã tạo đơn: {db.orders.find((o) => o.id === b.orderId)?.code}</span>}
                  {canApprove && b.status !== 'cancelled' && b.status !== 'completed' && (
                    <button className="btn btn-danger btn-sm ml-auto" onClick={() => setCancelTarget(b)}>Hủy lịch</button>
                  )}
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      <ConfirmDialog open={cancelTarget !== null} onClose={() => setCancelTarget(null)} onConfirm={() => cancelTarget && cancelBooking(cancelTarget)} title="Hủy lịch đặt?" message="Lịch sẽ chuyển sang trạng thái Đã hủy và không nhắc lịch nữa." confirmLabel="Hủy lịch" danger />
    </div>
  );
}

function FragmentRow({ hm, items, onOpen, onCreate }: { hm: string; items: Booking[]; onOpen: (b: Booking) => void; onCreate: () => void }) {
  return (
    <>
      <div className="border-t border-line pt-2 text-right text-[11px] text-muted tabular-nums">{hm}</div>
      <div className="min-h-[44px] border-t border-line pt-1.5">
        <div className="flex flex-wrap gap-1.5">
          {items.map((b) => (
            <button key={b.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left text-[12.5px] hover:border-brand/40" onClick={() => onOpen(b)}>
              <BookingModeBadge mode={b.mode} />
              <b>{b.customerName}</b>
              <span className="text-muted">{b.items[0]?.name}</span>
              <BookingStatusBadge status={b.status} />
            </button>
          ))}
          {items.length === 0 && <button className="btn btn-ghost btn-sm text-muted" onClick={onCreate}>+ Thêm</button>}
        </div>
      </div>
    </>
  );
}
