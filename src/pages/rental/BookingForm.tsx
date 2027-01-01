import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Plus, Trash2 } from 'lucide-react';
import { Modal, toast } from '../../components/ui';
import { formatMoney } from '../../lib/format';
import { formatDateTimeVN } from '../../lib/date';
import { uid } from '../../lib/id';
import type { BookingInput, InitialStatus } from '../../domain/rental/actions';
import { FAR_FUTURE, addHours, durationLabel, findConflict, freeItems, priceFor, ratesFor, rentalDays } from '../../domain/rental/core';
import type { RentalBooking } from '../../domain/rental/types';
import { Field, NumInput, Thumb, useRental } from './shared';

/** price/deposit để trống nghĩa là lấy theo bảng giá */
interface Row { id: string; isNew: boolean; modelId: string; itemId?: string; size: string; color: string; price?: number; deposit?: number }

export function BookingForm({ booking, start: s0, itemId, onClose, onSaved }: { booking?: RentalBooking; start?: string; itemId?: string; onClose: () => void; onSaved?: (id: string) => void }) {
  const { db, r, now, run, branches, model, item, currentUser } = useRental();
  const defaultStart = s0 ?? addHours(`${now.slice(0, 10)}T09:00`, 24);
  const preset = item(itemId);
  const [v, setV] = useState({
    customerId: booking?.customerId ?? '', customerName: booking?.customerName ?? '', customerPhone: booking?.customerPhone ?? '',
    start: booking?.start ?? defaultStart, end: booking?.end ?? `${addHours(defaultStart, 48).slice(0, 10)}T18:00`,
    branchId: booking?.branchId ?? preset?.branchId ?? branches.find((b) => b.active && currentUser.branchIds.includes(b.id))?.id ?? branches.find((b) => b.active)?.id ?? '', staffId: booking?.staffId ?? currentUser.id,
    note: booking?.note ?? '', discount: booking?.discount ?? 0, holdHours: r.settings.holdHours,
  });
  const [holdDeposit, setHoldDeposit] = useState<number | undefined>(booking?.holdDepositDue);
  const [rows, setRows] = useState<Row[]>(booking
    ? booking.lines.map((l) => ({ id: l.id, isNew: false, modelId: l.modelId, itemId: l.itemId, size: l.size, color: l.color, price: l.priceEdited ? l.price : undefined, deposit: l.deposit }))
    : preset ? [{ id: uid('tmp'), isNew: true, modelId: preset.modelId, itemId: preset.id, size: preset.size, color: preset.color }] : []);
  const [add, setAdd] = useState({ modelId: preset?.modelId ?? r.models.find((m) => m.active)?.id ?? '', size: '', color: '', qty: 1 });
  const [scan, setScan] = useState('');
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const patch = (id: string, p: Partial<Row>) => setRows(rows.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const valid = Boolean(v.start && v.end && v.end > v.start);
  const query = { start: v.start, end: v.end, now, branchId: v.branchId, excludeBookingId: booking?.id };
  const used = rows.map((x) => x.itemId).filter(Boolean) as string[];
  const cfg = booking?.terms ?? r.settings;

  const calc = useMemo(() => rows.map((x) => {
    const m = model(x.modelId)!; const it = item(x.itemId);
    const old = booking?.lines.find((l) => l.id === x.id);
    const keep = old && old.modelId === x.modelId && (old.itemId === x.itemId || !old.itemId || !x.itemId);
    const p = valid ? priceFor(keep ? old.rates : ratesFor(m, it), v.start, v.end, cfg) : { total: 0, detail: '', days: 0 };
    const conflict = it && valid ? findConflict(r, it, v.start, v.end, now, booking?.id) : null;
    return { price: x.price ?? p.total, list: p.total, detail: p.detail, deposit: x.deposit ?? m.securityDeposit, conflict };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, v.start, v.end, r]);

  const rent = Math.max(0, calc.reduce((s, x) => s + x.price, 0) - v.discount);
  const security = calc.reduce((s, x) => s + x.deposit, 0);
  const suggested = Math.round((rent * cfg.holdDepositPercent) / 100 / 1000) * 1000;
  const blocked = calc.some((x) => x.conflict);
  const unassigned = rows.some((x) => !x.itemId);

  const addRows = () => {
    if (!valid) { toast('Chọn ngày giờ nhận và trả trước.', 'err'); return; }
    const free = freeItems(r, { ...query, modelId: add.modelId, size: add.size, color: add.color, skip: used });
    const picks = free.slice(0, add.qty);
    const missing = add.qty - picks.length;
    if (missing) {
      if (!add.size) { toast(`Chỉ còn ${free.length} món trống. Chọn size nếu muốn thêm vào danh sách chờ.`, 'err'); return; }
      toast(`Chỉ còn ${picks.length} món trống, ${missing} món chưa xếp được.`, 'err');
    }
    setRows([...rows,
      ...picks.map((i) => ({ id: uid('tmp'), isNew: true, modelId: i.modelId, itemId: i.id, size: i.size, color: i.color })),
      ...Array.from({ length: missing }, () => ({ id: uid('tmp'), isNew: true, modelId: add.modelId, size: add.size, color: add.color })),
    ]);
  };
  const addScan = () => {
    const it = r.items.find((i) => i.code.toLowerCase() === scan.trim().toLowerCase());
    if (!it) { toast('Không có món nào mang mã này.', 'err'); return; }
    if (used.includes(it.id)) { toast('Món đã có trong booking.', 'err'); return; }
    setRows([...rows, { id: uid('tmp'), isNew: true, modelId: it.modelId, itemId: it.id, size: it.size, color: it.color }]); setScan('');
  };

  const save = async (status?: InitialStatus) => {
    const input: BookingInput = { ...v, holdDepositDue: holdDeposit ?? suggested, lines: rows.map((x) => ({ id: x.isNew ? undefined : x.id, modelId: x.modelId, itemId: x.itemId, size: x.size, color: x.color, price: x.price, deposit: x.deposit })) };
    const done = booking
      ? await run('rental.updateBooking', { id: booking.id, booking: input }, 'Đã cập nhật booking.') && booking.id
      : (await run('rental.createBooking', { booking: input, status: status! }, status === 'waitlist' ? 'Đã đưa vào danh sách chờ.' : status === 'hold' ? 'Đã giữ chỗ tạm.' : 'Đã xác nhận booking.'))?.result.id;
    if (done) { onClose(); onSaved?.(done); }
  };
  const itemsOf = (modelId: string) => r.items.filter((i) => i.modelId === modelId && i.status !== 'retired' && i.status !== 'lost');
  const uniq = (list: string[]) => [...new Set(list.filter(Boolean))].sort();
  const freeCount = valid && add.modelId ? freeItems(r, { ...query, modelId: add.modelId, size: add.size, color: add.color, skip: used }).length : 0;

  return (
    <Modal open wide onClose={onClose} title={booking ? `Sửa booking ${booking.code}` : 'Tạo booking thuê'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Khách có sẵn"><select className="input" value={v.customerId} onChange={(e) => { const c = db.customers.find((x) => x.id === e.target.value); set({ customerId: e.target.value, ...(c ? { customerName: c.name, customerPhone: c.phone } : {}) }); }}><option value="">Khách mới / nhập tay</option>{db.customers.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="Tên khách thuê"><input className="input" value={v.customerName} onChange={(e) => set({ customerName: e.target.value })} /></Field><Field label="Số điện thoại"><input className="input" inputMode="tel" value={v.customerPhone} onChange={(e) => set({ customerPhone: e.target.value })} /></Field></div>
        <Field label="Nhận đồ"><input type="datetime-local" className="input" value={v.start} onChange={(e) => set({ start: e.target.value })} /></Field>
        <Field label={`Trả đồ${valid ? ` · thuê ${durationLabel(v.start, v.end)}, tính ${rentalDays(v.start, v.end)} ngày` : ''}`}><input type="datetime-local" className="input" value={v.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        <Field label="Chi nhánh"><select className="input" value={v.branchId} onChange={(e) => set({ branchId: e.target.value })}>{branches.filter((b) => b.active || b.id === v.branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
        <Field label="Nhân viên phụ trách"><select className="input" value={v.staffId} onChange={(e) => set({ staffId: e.target.value })}>{db.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
      </div>
      {!valid && <p className="mt-2 text-[12.5px] text-danger">Giờ trả phải sau giờ nhận.</p>}

      <div className="mt-4 rounded-xl border border-line bg-mist p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[190px] flex-1"><Field label="Mẫu trang phục"><select className="input" value={add.modelId} onChange={(e) => setAdd({ ...add, modelId: e.target.value, size: '', color: '' })}>{r.models.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field></div>
          <Field label="Size"><select className="input w-24" value={add.size} onChange={(e) => setAdd({ ...add, size: e.target.value })}><option value="">Bất kỳ</option>{uniq(itemsOf(add.modelId).map((i) => i.size)).map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Màu"><select className="input w-28" value={add.color} onChange={(e) => setAdd({ ...add, color: e.target.value })}><option value="">Bất kỳ</option>{uniq(itemsOf(add.modelId).map((i) => i.color)).map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Số lượng"><NumInput className="w-20" value={add.qty} onChange={(n) => setAdd({ ...add, qty: Math.min(20, Math.max(1, n)) })} /></Field>
          <button className="btn btn-primary" onClick={addRows}><Plus size={15} /> Thêm</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px]"><span className={freeCount ? 'text-positive' : 'text-danger'}>{freeCount ? `Còn ${freeCount} món trống trong toàn bộ thời gian thuê và chuẩn bị` : 'Không còn món trống phù hợp'}</span><input className="input input-sm w-52" placeholder="Hoặc quét / gõ mã món, Enter" value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addScan(); } }} /></div>
      </div>

      <div className="mt-3 space-y-2">{rows.map((x, i) => {
        const m = model(x.modelId); const k = calc[i];
        const options = r.items.filter((it) => it.modelId === x.modelId && (it.id === x.itemId || (valid && !used.includes(it.id) && !findConflict(r, it, v.start, v.end, now, booking?.id))));
        return (
          <div key={x.id} className={`rounded-xl border p-2.5 ${k.conflict ? 'border-danger/40 bg-danger-soft/40' : 'border-line'}`}>
            <div className="flex flex-wrap items-center gap-2.5">
              <Thumb model={m} item={item(x.itemId)} size={34} />
              <div className="min-w-[180px] flex-1"><div className="text-[13px] font-medium">{m?.name}</div>
                <select className="input input-sm mt-1" aria-label="Chọn món cụ thể" value={x.itemId ?? ''} onChange={(e) => { const it = item(e.target.value); patch(x.id, it ? { itemId: it.id, size: it.size, color: it.color } : { itemId: undefined }); }}><option value="">Chưa xếp · size {x.size || 'bất kỳ'}</option>{options.map((it) => <option key={it.id} value={it.id}>{it.code} · {it.size} · {it.color}</option>)}</select></div>
              <div className="w-32"><span className="label">Tiền thuê</span><NumInput label="Tiền thuê" value={k.price} onChange={(n) => patch(x.id, { price: n === k.list ? undefined : n })} /></div>
              <div className="w-32"><span className="label">Cọc bảo đảm</span><NumInput label="Cọc bảo đảm" value={k.deposit} onChange={(n) => patch(x.id, { deposit: n })} /></div>
              <button className="btn-icon text-danger" onClick={() => setRows(rows.filter((y) => y.id !== x.id))} aria-label="Bỏ món"><Trash2 size={15} /></button>
            </div>
            <div className="mt-1 flex flex-wrap gap-2 text-[12px]">{k.conflict
              ? <span className="font-medium text-danger"><AlertTriangle size={12} className="inline" /> Không trống: {k.conflict.reason}{k.conflict.to !== FAR_FUTURE && `, bận đến ${formatDateTimeVN(k.conflict.to)} (gồm giặt & chuẩn bị)`}</span>
              : x.itemId ? <span className="text-positive"><Check size={12} className="inline" /> Trống</span> : <span className="text-warn">Chưa xếp được món cụ thể</span>}
              <span className="text-muted">{x.price !== undefined ? `Giá tùy chỉnh, bảng giá ${formatMoney(k.list)}` : k.detail}</span>
              {x.price !== undefined && <button className="text-brand underline" onClick={() => patch(x.id, { price: undefined })}>Dùng bảng giá</button>}</div>
          </div>
        );
      })}{rows.length === 0 && <p className="rounded-xl border border-dashed border-line py-5 text-center text-[13px] text-muted">Chưa có món nào trong booking.</p>}</div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Ghi chú"><textarea className="input" rows={4} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <div className="space-y-2 rounded-xl border border-line p-3 text-[13px]">
          <div className="flex items-center justify-between gap-3">Giảm giá <NumInput label="Giảm giá" className="w-32" value={v.discount} onChange={(discount) => set({ discount })} /></div>
          <div className="flex justify-between text-sm font-semibold"><span>Tiền thuê</span><span>{formatMoney(rent)}</span></div>
          <div className="flex items-center justify-between gap-3"><span>Cọc giữ chỗ<span className="block text-[11.5px] text-muted">Trừ vào tiền thuê</span></span><NumInput label="Cọc giữ chỗ" className="w-32" value={holdDeposit ?? suggested} onChange={setHoldDeposit} /></div>
          <div className="flex justify-between"><span>Cọc bảo đảm<span className="block text-[11.5px] text-muted">Hoàn lại khi trả đồ</span></span><b>{formatMoney(security)}</b></div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button className="btn btn-secondary" onClick={onClose}>Đóng</button>
        {booking ? <button className="btn btn-primary" disabled={!valid || !rows.length || (booking.status !== 'waitlist' && blocked)} onClick={() => save()}>Lưu thay đổi</button> : <>
          <button className="btn btn-secondary" disabled={!valid || !rows.length} onClick={() => save('waitlist')}>Vào danh sách chờ</button>
          <span className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-[12.5px]"><NumInput label="Số giờ giữ chỗ" className="input-sm w-14" value={v.holdHours} onChange={(holdHours) => set({ holdHours: Math.max(1, holdHours) })} /> giờ <button className="btn btn-secondary btn-sm" disabled={!valid || !rows.length || blocked || unassigned} onClick={() => save('hold')}>Giữ chỗ tạm</button></span>
          <button className="btn btn-primary" disabled={!valid || !rows.length || blocked || unassigned} onClick={() => save('confirmed')}>Xác nhận booking</button>
        </>}
      </div>
    </Modal>
  );
}
