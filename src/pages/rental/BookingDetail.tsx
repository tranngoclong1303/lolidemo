import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Check, PackageCheck, PackageOpen, Pencil, Printer, X } from 'lucide-react';
import { Modal } from '../../components/ui';
import { formatMoney } from '../../lib/format';
import { formatDateTimeVN } from '../../lib/date';
import type { PaymentMethod } from '../../domain/types';
import type { HandoverInput, ReturnInput } from '../../domain/rental/actions';
import { FEE_LABEL, ITEM_STATUS, PAYMENT_LABEL, assignItems, displayStatus, durationLabel, isHoldActive, lateDays, moneyOf, suggestFees } from '../../domain/rental/core';
import type { FeeType, RentalBooking, RentalLine, RentalPaymentKind } from '../../domain/rental/types';
import { Field, ItemBadge, NumInput, Page, PhotoPicker, RentalBadge, Thumb, esc, printHtml, useRental } from './shared';
import { BookingForm } from './BookingForm';

type Dialog = { t: 'edit' | 'handover' | 'return' | 'cancel' | 'extend' | 'hold' | 'fee' } | { t: 'pay'; kind: RentalPaymentKind } | { t: 'unfee'; id: string };

export default function RentalBookingDetail() {
  const { id = '' } = useParams();
  const { r, db, now, run, allow, model, item, branch, user } = useRental();
  const [dlg, setDlg] = useState<Dialog | null>(null);
  const b = r.bookings.find((x) => x.id === id);
  if (!b) return <Page title="Không tìm thấy booking"><Link className="btn btn-secondary btn-sm" to="/rental/bookings"><ArrowLeft size={14} /> Danh sách booking</Link></Page>;
  const m = moneyOf(b);
  const st = displayStatus(b, now);
  const open = ['waitlist', 'hold', 'confirmed'].includes(b.status);
  const up = allow('update');
  const close = () => setDlg(null);
  const late = b.status === 'picked_up' ? lateDays(b.end, now, b.terms.lateGraceHours) : 0;
  const fit = b.status === 'waitlist' && b.end > now ? assignItems(r, b, now) : null;

  const print = () => {
    const s = db.settings;
    const cell = 'border:1px solid #999;padding:4px;vertical-align:top';
    const rows = b.lines.map((l, i) => `<tr><td style="${cell}">${i + 1}</td><td style="${cell}"><b>${esc(item(l.itemId)?.code ?? 'Chưa xếp')}</b><br>${esc(model(l.modelId)?.name)}<br>Size ${esc(l.size)} · ${esc(l.color)}</td>
      <td style="${cell}">${l.accessories.map((a) => `${esc(a.name)}: giao ${a.given}${a.returned !== undefined ? `, trả ${a.returned}` : ''}`).join('<br>') || '—'}</td>
      <td style="${cell}">${esc(l.handover?.condition ?? '')}${l.handover?.stains ? `<br>Lưu ý: ${esc(l.handover.stains)}` : ''}</td><td style="${cell}">${l.returned ? (l.returned.result === 'lost' ? 'Mất món' : esc(l.returned.condition)) : ''}</td><td style="${cell};text-align:right">${esc(formatMoney(l.price))}</td></tr>`).join('');
    const money: [string, number][] = [['Tiền thuê', m.rental], ['Phí phát sinh', m.fees], ['Đã thu (gồm cọc giữ chỗ)', m.paid], ['Còn phải thu', m.due], ['Cọc bảo đảm đã thu', m.securityIn], ['Cọc bảo đảm đang giữ', m.securityHeld]];
    printHtml(`<div class="receipt receipt-a5"><div style="text-align:center"><h2 style="margin:0">${esc(s.storeName)}</h2><div style="font-size:12px">${esc(s.address)} · ĐT ${esc(s.phone)}</div><h3 style="margin:8px 0">PHIẾU BÀN GIAO ĐỒ THUÊ ${esc(b.code)}</h3></div>
      <div style="font-size:12px">Khách: <b>${esc(b.customerName)}</b> · ${esc(b.customerPhone)}<br>Nhận: ${esc(formatDateTimeVN(b.start, true))} · Trả: ${esc(formatDateTimeVN(b.end, true))}<br>Giao thực tế: ${b.pickedUpAt ? esc(formatDateTimeVN(b.pickedUpAt, true)) : '................'} · Nhận lại: ${b.returnedAt ? esc(formatDateTimeVN(b.returnedAt, true)) : '................'}</div>
      <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:8px"><tr>${['#', 'Món', 'Phụ kiện', 'Khi giao', 'Khi trả', 'Tiền thuê'].map((h) => `<th style="${cell};text-align:left">${h}</th>`).join('')}</tr>${rows}</table>
      <table style="width:100%;font-size:12px;margin-top:8px">${money.map(([k, v]) => `<tr><td>${k}</td><td style="text-align:right"><b>${esc(formatMoney(v))}</b></td></tr>`).join('')}</table>
      <div style="font-size:10px;margin-top:8px;white-space:pre-line"><b>Điều khoản</b>\n${esc(b.terms.text)}</div>
      <table style="width:100%;text-align:center;font-size:12px;margin-top:16px"><tr><td>Nhân viên<br><br><br>${esc(user(b.lines[0]?.handover?.staffId ?? b.staffId))}</td><td>Khách xác nhận<br><br><br>${esc(b.lines[0]?.handover?.confirmedBy ?? '')}</td></tr></table></div>`);
  };

  return (
    <Page title={<span className="inline-flex flex-wrap items-center gap-2">Booking {b.code} <RentalBadge booking={b} /></span>} sub={`Tạo ${formatDateTimeVN(b.createdAt, true)} bởi ${user(b.createdBy)}`} actions={<>
      <Link className="btn btn-ghost btn-sm" to="/rental/bookings"><ArrowLeft size={14} /> Lịch</Link>
      <button className="btn btn-secondary btn-sm" onClick={print}><Printer size={14} /> In phiếu bàn giao</button>
      {open && allow('approve') && <button className="btn btn-secondary btn-sm text-danger" onClick={() => setDlg({ t: 'cancel' })}><X size={14} /> Hủy</button>}
      {open && up && <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'edit' })}><Pencil size={14} /> Đổi ngày / món</button>}
      {(b.status === 'hold' || b.status === 'waitlist') && up && <><button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'hold' })}><CalendarClock size={14} /> {b.status === 'hold' ? 'Gia hạn giữ chỗ' : 'Giữ chỗ tạm'}</button><button className="btn btn-primary btn-sm" onClick={() => void run('rental.confirm', { id: b.id }, 'Đã xác nhận booking.')}><Check size={14} /> Xác nhận</button></>}
      {b.status === 'confirmed' && up && <button className="btn btn-primary btn-sm" onClick={() => setDlg({ t: 'handover' })}><PackageOpen size={14} /> Giao đồ</button>}
      {b.status === 'picked_up' && up && <><button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'extend' })}><CalendarClock size={14} /> Đổi giờ trả</button><button className="btn btn-primary btn-sm" onClick={() => setDlg({ t: 'return' })}><PackageCheck size={14} /> Nhận trả đồ</button></>}
      {b.status === 'returned' && up && <button className="btn btn-primary btn-sm" onClick={() => void run('rental.complete', { id: b.id }, 'Đã hoàn tất đơn.')}><Check size={14} /> Hoàn tất đơn</button>}
    </>}>
      {st === 'overdue' && <Note tone="red">Khách trễ hạn trả {durationLabel(b.end, now)}.{late > 0 && ` Phí trễ tạm tính: ${formatMoney(b.lines.filter((l) => !l.returned).reduce((s, l) => s + Math.round((l.rates.day * b.terms.latePercentPerDay * late) / 100), 0))}.`} Gọi {b.customerPhone}.</Note>}
      {b.status === 'hold' && <Note tone={isHoldActive(b, now) ? 'blue' : 'red'}>{isHoldActive(b, now) ? `Giữ chỗ đến ${formatDateTimeVN(b.holdUntil!, true)}. Quá giờ này món được nhả cho khách khác.` : 'Đã hết hạn giữ chỗ, món không còn được giữ. Xác nhận hoặc gia hạn sẽ kiểm tra lại lịch trống.'}</Note>}
      {b.status === 'waitlist' && <Note tone={fit ? 'blue' : 'red'}>{fit ? 'Đã có đủ món trống cho booking này, có thể xác nhận ngay.' : 'Chưa đủ món phù hợp trong khoảng thời gian này.'}</Note>}
      {b.status === 'returned' && <Note tone="blue">Khách đã trả đủ. {m.due > 0 ? `Còn thiếu ${formatMoney(m.due)}, có thể trừ vào cọc bảo đảm. ` : ''}{m.refundable > 0 ? `Cần hoàn khách ${formatMoney(m.refundable)}.` : m.due > 0 ? 'Hoàn tất đơn lúc này sẽ ghi phần còn thiếu thành công nợ.' : 'Có thể hoàn tất đơn.'}</Note>}
      {b.status === 'cancelled' && <Note tone="red">Đã hủy lúc {formatDateTimeVN(b.cancelledAt!)}: {b.cancelReason}.{m.refundable > 0 && ` Còn cần hoàn khách ${formatMoney(m.refundable)}.`}</Note>}

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="card card-pad"><dl className="grid gap-3 text-[13px] sm:grid-cols-3">{([['Khách thuê', <>{b.customerId ? <Link className="text-brand" to={`/customers/${b.customerId}`}>{b.customerName}</Link> : b.customerName} · {b.customerPhone}</>], ['Nhận đồ', formatDateTimeVN(b.start, true)], ['Trả đồ', formatDateTimeVN(b.end, true)], ['Thời lượng', durationLabel(b.start, b.end)], ['Chi nhánh', branch(b.branchId)], ['Phụ trách', user(b.staffId)], ['Ghi chú', b.note || '—']] as [string, ReactNode][]).map(([k, v]) => <div key={k}><dt className="text-[11.5px] text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl></div>
          <div className="card"><h2 className="section-title px-4 pt-3">Món thuê · {b.lines.length}</h2><div className="mt-2 divide-y divide-line">{b.lines.map((l) => { const it = item(l.itemId); return (
            <div key={l.id} className="flex flex-wrap gap-3 px-4 py-3"><Thumb model={model(l.modelId)} item={it} size={44} /><div className="min-w-[200px] flex-1 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">{it ? <Link className="font-semibold text-brand" to={`/rental/items/${it.id}`}>{it.code}</Link> : <span className="font-semibold text-warn">Chưa xếp món</span>}{it && ['confirmed', 'hold'].includes(b.status) && <ItemBadge item={it} />}{l.returned && <><span className={`badge ${l.returned.result === 'lost' ? 'badge-red' : 'badge-green'}`}>{l.returned.result === 'lost' ? 'Mất món' : l.returned.missingAccessories ? 'Trả thiếu phụ kiện' : 'Trả đủ'}</span>{l.returned.late && <span className="badge badge-amber">Trễ</span>}{l.returned.dirty && <span className="badge badge-amber">Bẩn</span>}{l.returned.damage !== 'none' && <span className="badge badge-red">Hư hỏng {l.returned.damage === 'light' ? 'nhẹ' : 'nặng'}</span>}</>}</div>
              <div>{model(l.modelId)?.name} · size {l.size || 'bất kỳ'}{l.color && ` · ${l.color}`}</div>
              {l.accessories.length > 0 && <div className="text-[12px] text-muted">Phụ kiện: {l.accessories.map((a) => `${a.name} ×${a.given}${a.returned !== undefined ? ` (trả ${a.returned})` : ''}`).join(', ')}</div>}
              {l.handover && <Record label="Giao" at={l.handover.at} by={user(l.handover.staffId)} who={l.handover.confirmedBy} text={[l.handover.condition, l.handover.stains].filter(Boolean).join('; ')} photos={l.handover.photos} />}
              {l.returned && <Record label="Nhận lại" at={l.returned.at} by={user(l.returned.staffId)} who={l.returned.confirmedBy} text={l.returned.condition || 'Khách báo mất'} photos={l.returned.photos} />}
            </div><div className="text-right text-[13px]"><b>{formatMoney(l.price)}</b><div className="text-[12px] text-muted">{l.priceDetail}</div><div className="text-[12px] text-muted">Cọc bảo đảm {formatMoney(l.deposit)}</div></div></div>); })}</div></div>
          <div className="card card-pad"><h2 className="section-title">Phí phát sinh</h2>{b.fees.length === 0 ? <p className="mt-1 text-[13px] text-muted">Chưa có khoản phí nào.</p> : <div className="mt-2 divide-y divide-line">{b.fees.map((f) => <div key={f.id} className="flex items-center justify-between gap-2 py-2 text-[13px]"><span><b>{FEE_LABEL[f.type]}</b>{f.lineId && ` · ${item(b.lines.find((l) => l.id === f.lineId)?.itemId)?.code}`}<span className="block text-[12px] text-muted">{f.reason} · {user(f.userId)}, {formatDateTimeVN(f.at)}</span></span><span className="flex items-center gap-1 font-semibold">{formatMoney(f.amount)}{allow('approve') && ['picked_up', 'returned'].includes(b.status) && <button className="btn-icon h-7 w-7 text-danger" aria-label="Bỏ phí" onClick={() => setDlg({ t: 'unfee', id: f.id })}><X size={14} /></button>}</span></div>)}</div>}{up && ['picked_up', 'returned'].includes(b.status) && <button className="btn btn-secondary btn-sm mt-2" onClick={() => setDlg({ t: 'fee' })}>Ghi thêm phí</button>}</div>
        </div>
        <div className="space-y-3">
          <div className="card card-pad"><h2 className="section-title">Thanh toán</h2>
            <dl className="mt-2 space-y-1.5 text-[13px]"><Row k="Tiền thuê" v={m.rental} />{b.discount > 0 && b.status !== 'cancelled' && <p className="text-right text-[12px] text-muted">Đã giảm {formatMoney(b.discount)}</p>}<Row k="Phí phát sinh" v={m.fees} /><Row k="Đã thu" v={m.paid} hint={`Gồm cọc giữ chỗ ${formatMoney(m.holdDepositPaid)}`} /><Row k="Còn phải thu" v={m.due} strong tone={m.due ? 'text-danger' : 'text-positive'} /></dl>
            <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-[13px]"><Row k="Cọc giữ chỗ cần thu" v={open ? Math.max(0, b.holdDepositDue - m.holdDepositPaid) : 0} /><Row k="Cọc bảo đảm cần thu" v={m.securityDue} /><Row k="Cọc bảo đảm đang giữ" v={m.securityHeld} strong /><Row k="Số cần hoàn khách" v={m.refundable} strong tone="text-brand" /></dl>
            {up && <div className="mt-3 flex flex-wrap gap-2">
              {open && m.holdDepositPaid < b.holdDepositDue && m.due > 0 && <button className="btn btn-primary btn-sm" onClick={() => setDlg({ t: 'pay', kind: 'hold_deposit' })}>Thu cọc giữ chỗ</button>}
              {m.due > 0 && <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'pay', kind: 'rental' })}>Thu tiền thuê / phí</button>}
              {['hold', 'confirmed', 'picked_up'].includes(b.status) && m.securityHeld < m.securityDue && <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'pay', kind: 'security' })}>Thu cọc bảo đảm</button>}
              {b.status === 'returned' && m.due > 0 && m.securityHeld > 0 && <button className="btn btn-primary btn-sm" onClick={() => setDlg({ t: 'pay', kind: 'apply_security' })}>Trừ vào cọc bảo đảm</button>}
              {allow('approve') && m.securityHeld > 0 && b.status !== 'picked_up' && <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'pay', kind: 'refund_security' })}>Hoàn cọc bảo đảm</button>}
              {allow('approve') && m.overpaid > 0 && <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'pay', kind: 'refund_rental' })}>Hoàn tiền thừa</button>}
            </div>}
            {b.payments.length > 0 && <div className="mt-3 border-t border-line pt-2">{b.payments.map((p) => <div key={p.id} className="flex justify-between gap-2 py-1 text-[12.5px]"><span>{PAYMENT_LABEL[p.kind]}<span className="block text-[11.5px] text-muted">{formatDateTimeVN(p.at)} · {user(p.userId)}{p.voucherCode && ` · ${p.voucherCode}`}{p.note && ` · ${p.note}`}</span></span><b>{p.kind.startsWith('refund') ? '−' : ''}{formatMoney(p.amount)}</b></div>)}</div>}
          </div>
          <details className="card card-pad"><summary className="cursor-pointer text-sm font-semibold">Điều khoản lúc tạo đơn</summary><p className="mt-2 text-[12.5px] whitespace-pre-line text-muted">{b.terms.text}</p><ul className="mt-2 space-y-0.5 text-[12.5px]"><li>Trả trễ: {b.terms.latePercentPerDay}% giá ngày, cho trễ {b.terms.lateGraceHours} giờ</li><li>Giặt đặc biệt: {formatMoney(b.terms.specialWashFee)}</li><li>Hư hỏng nhẹ / nặng: {b.terms.damageLightPercent}% / {b.terms.damageHeavyPercent}% giá trị thay thế</li><li>Mất phụ kiện: {formatMoney(b.terms.lostAccessoryFee)} / món</li><li>Mất món: {b.terms.lostItemPercent}% giá trị thay thế</li></ul><p className="mt-2 text-[11.5px] text-muted">Lưu lúc {formatDateTimeVN(b.terms.capturedAt, true)}. Sửa bảng giá sau đó không làm đổi đơn này.</p></details>
          <div className="card card-pad"><h2 className="section-title">Lịch sử</h2><ol className="mt-2 max-h-72 space-y-2 overflow-y-auto">{b.events.map((e) => <li key={e.id} className="border-l-2 border-brand/30 pl-2.5 text-[12.5px]">{e.text}<span className="block text-[11px] text-muted">{formatDateTimeVN(e.at, true)} · {user(e.userId)}</span></li>)}</ol></div>
        </div>
      </div>

      {dlg?.t === 'edit' && <BookingForm booking={b} onClose={close} />}
      {dlg?.t === 'handover' && <HandoverForm b={b} onClose={close} />}
      {dlg?.t === 'return' && <ReturnForm b={b} onClose={close} />}
      {dlg?.t === 'pay' && <PayForm b={b} kind={dlg.kind} onClose={close} />}
      {dlg && ['cancel', 'extend', 'hold', 'fee', 'unfee'].includes(dlg.t) && <SmallForm b={b} dlg={dlg} onClose={close} />}
    </Page>
  );
}

function Note({ tone, children }: { tone: 'red' | 'blue'; children: ReactNode }) {
  return <div className={`rounded-xl border px-3 py-2.5 text-[13px] ${tone === 'red' ? 'border-danger/20 bg-danger-soft text-danger' : 'border-brand/20 bg-brand-soft text-brand-dark'}`}>{children}</div>;
}
function Row({ k, v, strong, tone = '', hint }: { k: string; v: number; strong?: boolean; tone?: string; hint?: string }) {
  return <div className="flex justify-between gap-2"><dt className={strong ? 'font-semibold' : 'text-muted'}>{k}{hint && <span className="block text-[11.5px] font-normal">{hint}</span>}</dt><dd className={`${strong ? 'text-[15px] font-bold' : 'font-medium'} ${tone}`}>{formatMoney(v)}</dd></div>;
}
function Record({ label, at, by, who, text, photos }: { label: string; at: string; by: string; who: string; text: string; photos: string[] }) {
  return <div className="mt-1.5 rounded-lg bg-mist px-2.5 py-1.5 text-[12px]"><b>{label}</b> {formatDateTimeVN(at)} · {by} · khách xác nhận: {who}<div className="text-muted">{text}</div>{photos.length > 0 && <div className="mt-1 flex gap-1.5">{photos.map((p, i) => <a key={i} href={p} target="_blank" rel="noreferrer"><img src={p} alt={`Ảnh ${label.toLowerCase()} ${i + 1}`} className="h-14 w-12 rounded border border-line object-cover" /></a>)}</div>}</div>;
}
function Actions({ onClose, onOk, label, disabled }: { onClose: () => void; onOk: () => void; label: string; disabled?: boolean }) {
  return <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Đóng</button><button className="btn btn-primary" disabled={disabled} onClick={onOk}>{label}</button></div>;
}
function StaffSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { db } = useRental();
  return <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>{db.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>;
}

function PayForm({ b, kind, onClose }: { b: RentalBooking; kind: RentalPaymentKind; onClose: () => void }) {
  const { db, run } = useRental();
  const m = moneyOf(b);
  const initial = { hold_deposit: Math.min(m.due, b.holdDepositDue - m.holdDepositPaid), rental: m.due, security: m.securityDue - m.securityHeld, apply_security: Math.min(m.due, m.securityHeld), refund_security: Math.max(0, m.securityHeld - (b.status === 'returned' ? m.due : 0)), refund_rental: m.overpaid }[kind];
  const [v, setV] = useState({ amount: initial, method: 'cash' as PaymentMethod, note: '' });
  return <Modal open onClose={onClose} title={PAYMENT_LABEL[kind]}>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Số tiền"><NumInput value={v.amount} onChange={(amount) => setV({ ...v, amount })} /></Field>{kind !== 'apply_security' && <Field label="Phương thức"><select className="input" value={v.method} onChange={(e) => setV({ ...v, method: e.target.value as PaymentMethod })}>{db.paymentMethods.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}<Field label="Ghi chú" span><input className="input" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field></div>
    {kind === 'refund_security' && <p className="mt-3 text-[12.5px] text-muted">Đang giữ {formatMoney(m.securityHeld)}{m.due > 0 && `, khách còn thiếu ${formatMoney(m.due)}`}. Có thể hoàn một phần.</p>}
    <Actions onClose={onClose} label="Ghi nhận" onOk={async () => { if (await run('rental.pay', { id: b.id, kind, ...v, note: v.note.trim() }, 'Đã ghi nhận.')) onClose(); }} />
  </Modal>;
}

function SmallForm({ b, dlg, onClose }: { b: RentalBooking; dlg: Dialog; onClose: () => void }) {
  const { r, run } = useRental();
  const paid = moneyOf(b).paid;
  const [reason, setReason] = useState('');
  const [num, setNum] = useState(dlg.t === 'cancel' ? paid : dlg.t === 'hold' ? r.settings.holdHours : 0);
  const [end, setEnd] = useState(b.end);
  const [type, setType] = useState<FeeType>('other');
  const cfg = {
    cancel: { title: `Hủy booking ${b.code}`, ok: 'Hủy booking', go: () => run('rental.cancel', { id: b.id, reason, retain: num }, 'Đã hủy booking.') },
    extend: { title: 'Đổi giờ trả', ok: 'Đổi giờ trả', go: () => run('rental.extend', { id: b.id, end }, 'Đã đổi giờ trả và tính lại tiền thuê.') },
    hold: { title: 'Giữ chỗ tạm', ok: 'Giữ chỗ', go: () => run('rental.hold', { id: b.id, hours: num }, 'Đã giữ chỗ.') },
    fee: { title: 'Ghi thêm phí', ok: 'Ghi phí', go: () => run('rental.addFee', { id: b.id, type, amount: num, reason }, 'Đã ghi phí.') },
    unfee: { title: 'Bỏ khoản phí', ok: 'Bỏ phí', go: () => run('rental.removeFee', { id: b.id, feeId: dlg.t === 'unfee' ? dlg.id : '', reason }, 'Đã bỏ phí.') },
  }[dlg.t as 'cancel' | 'extend' | 'hold' | 'fee' | 'unfee'];
  return <Modal open onClose={onClose} title={cfg.title}><div className="space-y-3">
    {dlg.t === 'fee' && <Field label="Loại phí"><select className="input" value={type} onChange={(e) => setType(e.target.value as FeeType)}>{(Object.keys(FEE_LABEL) as FeeType[]).filter((k) => k !== 'cancel').map((k) => <option key={k} value={k}>{FEE_LABEL[k]}</option>)}</select></Field>}
    {dlg.t === 'extend' && <Field label="Giờ trả mới"><input type="datetime-local" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>}
    {dlg.t === 'hold' && <Field label="Giữ thêm bao nhiêu giờ, tính từ bây giờ"><NumInput value={num} onChange={setNum} /></Field>}
    {dlg.t === 'fee' && <Field label="Số tiền"><NumInput value={num} onChange={setNum} /></Field>}
    {dlg.t === 'cancel' && <Field label={`Giữ lại bao nhiêu trong ${formatMoney(paid)} đã thu`}><NumInput value={num} onChange={setNum} /><span className="mt-1 block text-[12px] text-muted">Phần còn lại {formatMoney(Math.max(0, paid - num))} sẽ nằm ở mục cần hoàn khách.</span></Field>}
    {['cancel', 'fee', 'unfee'].includes(dlg.t) && <Field label="Lý do"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
  </div><Actions onClose={onClose} label={cfg.ok} onOk={async () => { if (await cfg.go()) onClose(); }} /></Modal>;
}

function HandoverForm({ b, onClose }: { b: RentalBooking; onClose: () => void }) {
  const { run, item, model, currentUser } = useRental();
  const m = moneyOf(b);
  const [who, setWho] = useState(b.customerName);
  const [agree, setAgree] = useState(false);
  const [staffId, setStaff] = useState(currentUser.id);
  const [lines, setLines] = useState<HandoverInput['lines']>(b.lines.map((l) => ({ lineId: l.id, condition: item(l.itemId)?.condition ?? '', stains: '', photos: [], accessories: l.accessories.map((a) => ({ name: a.name, given: a.given })) })));
  const patch = (i: number, p: Partial<HandoverInput['lines'][number]>) => setLines(lines.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const missingMoney = m.due + Math.max(0, m.securityDue - m.securityHeld);
  return <Modal open wide onClose={onClose} title={`Giao đồ ${b.code}`}>
    {missingMoney > 0 && <Note tone="red">Khách còn thiếu {m.due > 0 && `${formatMoney(m.due)} tiền thuê`}{m.due > 0 && m.securityDue > m.securityHeld && ' và '}{m.securityDue > m.securityHeld && `${formatMoney(m.securityDue - m.securityHeld)} cọc bảo đảm`}. Vẫn giao được, khoản thiếu sẽ tính là công nợ.</Note>}
    <div className="mt-3 space-y-3">{b.lines.map((l, i) => { const it = item(l.itemId); return <div key={l.id} className="rounded-xl border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]"><Thumb model={model(l.modelId)} item={it} size={28} /><b>{it?.code}</b> {model(l.modelId)?.name} · size {l.size}{it && it.status !== 'ready' && <span className="badge badge-red">{ITEM_STATUS[it.status].label}, chưa giao được</span>}</div>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Tình trạng khi giao"><input className="input" value={lines[i].condition} onChange={(e) => patch(i, { condition: e.target.value })} /></Field><Field label="Vết bẩn / hư hỏng có sẵn"><input className="input" placeholder="Không có" value={lines[i].stains} onChange={(e) => patch(i, { stains: e.target.value })} /></Field>
        <div><span className="label">Phụ kiện giao kèm</span>{lines[i].accessories.map((a, k) => <div key={a.name} className="mb-1 flex items-center justify-between gap-2 text-[13px]">{a.name}<NumInput label={`Số lượng ${a.name}`} className="input-sm w-16" value={a.given} onChange={(given) => patch(i, { accessories: lines[i].accessories.map((x, n) => (n === k ? { ...x, given } : x)) })} /></div>)}{!lines[i].accessories.length && <span className="text-[13px] text-muted">Không có</span>}</div>
        <div><span className="label">Ảnh trước khi giao</span><PhotoPicker photos={lines[i].photos} onChange={(photos) => patch(i, { photos })} /></div></div></div>; })}</div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="Nhân viên giao"><StaffSelect value={staffId} onChange={setStaff} /></Field><Field label="Người nhận đồ"><input className="input" value={who} onChange={(e) => setWho(e.target.value)} /></Field></div>
    <label className="mt-3 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> Khách đã kiểm tra và xác nhận đúng tình trạng, phụ kiện ở trên</label>
    <Actions onClose={onClose} label="Xác nhận giao đồ" disabled={!agree} onOk={async () => { if (await run('rental.handover', { id: b.id, confirmedBy: who, staffId, lines }, 'Đã giao đồ cho khách.')) onClose(); }} />
  </Modal>;
}

type RLine = Omit<ReturnInput['lines'][number], 'fees' | 'result'> & { result: 'ok' | 'lost' | 'keep'; over: Partial<Record<FeeType, { amount?: number; reason?: string }>>; extra: { amount: number; reason: string } };
function ReturnForm({ b, onClose }: { b: RentalBooking; onClose: () => void }) {
  const { run, item, model, now, currentUser } = useRental();
  const [at] = useState(now);
  const pending = b.lines.filter((l) => !l.returned);
  const [who, setWho] = useState(b.customerName);
  const [agree, setAgree] = useState(false);
  const [staff, setStaff] = useState({ staffId: currentUser.id, washAssignee: 'Nội bộ', repairAssignee: '' });
  const [lines, setLines] = useState<RLine[]>(pending.map((l) => ({ lineId: l.id, result: 'ok', dirty: false, damage: 'none', condition: 'Bình thường, cần giặt', photos: [], accessories: l.accessories.map((a) => ({ name: a.name, given: a.given, returned: a.given })), over: {}, extra: { amount: 0, reason: '' } })));
  const patch = (i: number, p: Partial<RLine>) => { setAgree(false); setLines(lines.map((x, k) => (k === i ? { ...x, ...p } : x))); };
  const feesOf = (x: RLine, l: RentalLine) => (x.result === 'keep' ? [] : [
    ...suggestFees(b, l, { at, lost: x.result === 'lost', dirty: x.dirty, damage: x.damage, accessories: x.accessories }).map((f) => ({ ...f, amount: x.over[f.type]?.amount ?? f.amount, reason: x.over[f.type]?.reason ?? f.reason })),
    ...(x.extra.amount > 0 ? [{ type: 'other' as const, ...x.extra }] : []),
  ]);
  const total = lines.reduce((s, x, i) => s + feesOf(x, pending[i]).reduce((a, f) => a + f.amount, 0), 0);
  const taken = lines.filter((x) => x.result !== 'keep');
  const m = moneyOf(b);
  const dueAfter = m.due + Math.max(0, total - m.overpaid);
  const save = async () => {
    const input: ReturnInput = { confirmedBy: who, ...staff, lines: lines.flatMap((x, i) => (x.result === 'keep' ? [] : [{ lineId: x.lineId, result: x.result, dirty: x.dirty, damage: x.damage, condition: x.condition, photos: x.photos, accessories: x.accessories, fees: feesOf(x, pending[i]) }])) };
    if (await run('rental.return', { id: b.id, ...input }, 'Đã nhận trả đồ và tạo việc giặt / sửa.')) onClose();
  };
  return <Modal open wide onClose={onClose} title={`Nhận trả đồ ${b.code}`}>
    <p className="text-[13px] text-muted">Hẹn trả {formatDateTimeVN(b.end)} · nhận lúc {formatDateTimeVN(at)}{lateDays(b.end, at, b.terms.lateGraceHours) > 0 && <b className="text-danger"> · trễ {durationLabel(b.end, at)}</b>}</p>
    <div className="mt-3 space-y-3">{pending.map((l, i) => { const x = lines[i]; const fees = feesOf(x, l); return <div key={l.id} className="rounded-xl border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]"><Thumb model={model(l.modelId)} item={item(l.itemId)} size={28} /><b>{item(l.itemId)?.code}</b> {model(l.modelId)?.name}<span className="ml-auto flex gap-1">{([['ok', 'Đã trả'], ['keep', 'Chưa trả'], ['lost', 'Mất món']] as const).map(([k, label]) => <button key={k} className={`chip ${x.result === k ? 'chip-active' : ''}`} onClick={() => patch(i, { result: k })}>{label}</button>)}</span></div>
      {l.handover && <p className="mb-2 text-[12px] text-muted">Khi giao: {l.handover.condition}{l.handover.stains && `; ${l.handover.stains}`}</p>}
      {x.result === 'ok' && <div className="grid gap-3 sm:grid-cols-2"><Field label="Tình trạng khi nhận lại"><input className="input" value={x.condition} onChange={(e) => patch(i, { condition: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="Độ sạch"><select className="input" value={x.dirty ? '1' : ''} onChange={(e) => patch(i, { dirty: Boolean(e.target.value) })}><option value="">Bình thường</option><option value="1">Bẩn, giặt đặc biệt</option></select></Field><Field label="Hư hỏng"><select className="input" value={x.damage} onChange={(e) => patch(i, { damage: e.target.value as RLine['damage'] })}><option value="none">Không</option><option value="light">Nhẹ</option><option value="heavy">Nặng</option></select></Field></div>
        <div><span className="label">Phụ kiện trả lại</span>{x.accessories.map((a, k) => <div key={a.name} className="mb-1 flex items-center justify-between gap-2 text-[13px]"><span>{a.name} <span className="text-muted">(giao {a.given})</span></span><NumInput label={`Trả lại ${a.name}`} className="input-sm w-16" value={a.returned} onChange={(n) => patch(i, { accessories: x.accessories.map((y, z) => (z === k ? { ...y, returned: Math.min(y.given, n) } : y)) })} /></div>)}{!x.accessories.length && <span className="text-[13px] text-muted">Không có</span>}</div>
        <div><span className="label">Ảnh sau khi nhận lại</span><PhotoPicker photos={x.photos} onChange={(photos) => patch(i, { photos })} /></div></div>}
      {x.result !== 'keep' && <div className="mt-3 space-y-1.5 border-t border-line pt-2"><span className="label">Phí tính theo điều khoản của đơn, có thể sửa</span>{fees.filter((f) => f.type !== 'other').map((f) => <div key={f.type} className="flex flex-wrap items-center gap-2 text-[13px]"><b className="w-28">{FEE_LABEL[f.type]}</b><input className="input input-sm min-w-[160px] flex-1" aria-label={`Lý do ${FEE_LABEL[f.type]}`} value={f.reason} onChange={(e) => patch(i, { over: { ...x.over, [f.type]: { ...x.over[f.type], reason: e.target.value } } })} /><NumInput label={`Phí ${FEE_LABEL[f.type]}`} className="input-sm w-32" value={f.amount} onChange={(amount) => patch(i, { over: { ...x.over, [f.type]: { ...x.over[f.type], amount } } })} /></div>)}
        <div className="flex flex-wrap items-center gap-2 text-[13px]"><span className="w-28 text-muted">Phí khác</span><input className="input input-sm min-w-[160px] flex-1" placeholder="Lý do" aria-label="Lý do phí khác" value={x.extra.reason} onChange={(e) => patch(i, { extra: { ...x.extra, reason: e.target.value } })} /><NumInput label="Phí khác" className="input-sm w-32" value={x.extra.amount} onChange={(amount) => patch(i, { extra: { ...x.extra, amount } })} /></div></div>}
    </div>; })}</div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="Nhân viên nhận"><StaffSelect value={staff.staffId} onChange={(staffId) => setStaff({ ...staff, staffId })} /></Field><Field label="Người trả đồ"><input className="input" value={who} onChange={(e) => setWho(e.target.value)} /></Field><Field label="Giao giặt / kiểm tra cho"><input className="input" value={staff.washAssignee} onChange={(e) => setStaff({ ...staff, washAssignee: e.target.value })} /></Field>{lines.some((x) => x.result === 'ok' && x.damage !== 'none') && <Field label="Giao sửa chữa cho"><input className="input" value={staff.repairAssignee} onChange={(e) => setStaff({ ...staff, repairAssignee: e.target.value })} /></Field>}</div>
    <div className="mt-3 rounded-xl bg-mist p-3 text-[13px]"><Row k="Tổng phí lần này" v={total} strong /><Row k="Khách còn thiếu sau khi tính phí" v={dueAfter} /><Row k="Cọc bảo đảm đang giữ" v={m.securityHeld} /></div>
    <label className="mt-3 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> Khách đã xác nhận tình trạng món và các khoản phí ở trên</label>
    <Actions onClose={onClose} label={`Xác nhận nhận trả ${taken.length} món`} disabled={!agree || !taken.length} onOk={() => void save()} />
  </Modal>;
}
