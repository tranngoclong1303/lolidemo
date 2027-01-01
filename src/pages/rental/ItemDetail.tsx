import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, Pencil, Printer, Unlock, WashingMachine } from 'lucide-react';
import { Modal, toast } from '../../components/ui';
import { formatMoney, formatPercent } from '../../lib/format';
import { formatDateTimeVN, formatDateVN } from '../../lib/date';
import { JOB_LABEL, JOB_STATUS, itemStats } from '../../domain/rental/core';
import type { ItemEventType } from '../../domain/rental/types';
import { Field, ItemBadge, Page, RentalBadge, Thumb, printLabels, useQr, useRental } from './shared';
import { ItemForm } from './Items';
import { JobForm } from './Maintenance';

const TABS: { key: string; label: string; types?: ItemEventType[] }[] = [
  { key: 'all', label: 'Tất cả' }, { key: 'status', label: 'Trạng thái', types: ['status'] }, { key: 'condition', label: 'Tình trạng', types: ['condition'] },
  { key: 'jobs', label: 'Vệ sinh & sửa chữa', types: ['wash', 'repair'] }, { key: 'booking', label: 'Booking', types: ['booking'] },
];

export default function RentalItemDetail() {
  const { id = '' } = useParams();
  const { r, now, item: find, model, branch, user, allow, run, db } = useRental();
  const [tab, setTab] = useState('all');
  const [edit, setEdit] = useState(false);
  const [job, setJob] = useState(false);
  const [ask, setAsk] = useState<{ title: string; hint?: string; go: (reason: string) => Promise<unknown> } | null>(null);
  const [reason, setReason] = useState('');
  const item = find(id);
  const qr = useQr(item?.code ?? '-');
  if (!item) return <Page title="Không tìm thấy món"><Link className="btn btn-secondary btn-sm" to="/rental/items"><ArrowLeft size={14} /> Danh sách món</Link></Page>;
  const m = model(item.modelId);
  const s = itemStats(r, item.purchaseDate < '2000' ? '2000-01-01' : item.purchaseDate, db.settings.demoDate, now).find((x) => x.item.id === item.id);
  const types = TABS.find((t) => t.key === tab)?.types;
  const events = r.events.filter((e) => e.itemId === item.id && (!types || types.includes(e.type)));
  const bookings = r.bookings.filter((b) => b.lines.some((l) => l.itemId === item.id)).sort((a, b) => b.start.localeCompare(a.start));
  const jobs = r.jobs.filter((j) => j.itemId === item.id);
  const open = (a: NonNullable<typeof ask>) => { setReason(''); setAsk(a); };
  const canJob = item.status !== 'rented' && item.status !== 'lost' && item.status !== 'retired';
  const info: [string, string][] = [
    ['Mẫu', m ? `${m.code} · ${m.name}` : '—'], ['Loại / bộ sưu tập', `${m?.category} · ${m?.collection || '—'}`], ['Thương hiệu', m?.brand || '—'], ['Chất liệu', m?.material || '—'],
    ['Size / màu', `${item.size} · ${item.color || '—'}`], ['Số đo', item.measurements || '—'], ['Chi nhánh', branch(item.branchId)], ['Tình trạng', item.condition || '—'],
    ['Giá ngày', formatMoney(item.customDayPrice ?? m?.rates.day ?? 0)], ['Giá trị thay thế', formatMoney(item.replacementValue ?? m?.replacementValue ?? 0)], ['Ngày mua', formatDateVN(item.purchaseDate)], ['Ghi chú', item.note || '—'],
  ];
  return (
    <Page title={<span className="inline-flex flex-wrap items-center gap-2">{item.code} <ItemBadge item={item} /></span>} sub={m?.name} actions={<>
      <Link className="btn btn-ghost btn-sm" to="/rental/items"><ArrowLeft size={14} /> Danh sách</Link>
      <button className="btn btn-secondary btn-sm" onClick={() => void printLabels([item], r.models)}><Printer size={14} /> In tem QR</button>
      {allow('update') && canJob && <button className="btn btn-secondary btn-sm" onClick={() => setJob(true)}><WashingMachine size={14} /> Giặt / sửa</button>}
      {allow('manage') && <>
        <button className="btn btn-secondary btn-sm" onClick={() => (item.locked ? void run('rental.lockItem', { id: item.id, locked: false, reason: '' }, 'Đã mở khóa món.') : open({ title: `Khóa ${item.code}`, hint: 'Món bị khóa sẽ không đặt được cho tới khi mở khóa.', go: (x) => run('rental.lockItem', { id: item.id, locked: true, reason: x }, 'Đã khóa món.') }))}>{item.locked ? <><Unlock size={14} /> Mở khóa</> : <><Lock size={14} /> Khóa</>}</button>
        <button className="btn btn-secondary btn-sm" onClick={() => setEdit(true)}><Pencil size={14} /> Sửa</button>
      </>}
    </>}>
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="card card-pad lg:col-span-2">
          <div className="flex flex-wrap gap-4">
            <Thumb model={m} item={item} size={120} />
            <dl className="grid min-w-[240px] flex-1 gap-x-4 gap-y-2 sm:grid-cols-2">{info.map(([k, v]) => <div key={k}><dt className="text-[11.5px] text-muted">{k}</dt><dd className="text-[13px] font-medium">{v}</dd></div>)}</dl>
          </div>
          {allow('manage') && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
              {canJob && (['lost', 'retired'] as const).map((to) => <button key={to} className="btn btn-ghost btn-sm text-danger" onClick={() => open({ title: to === 'lost' ? 'Đánh dấu thất lạc' : 'Thanh lý món', go: (x) => run('rental.markItem', { id: item.id, to, reason: x }, 'Đã cập nhật trạng thái.') })}>{to === 'lost' ? 'Đánh dấu thất lạc' : 'Thanh lý'}</button>)}
              {(item.status === 'lost' || item.status === 'retired') && <button className="btn btn-secondary btn-sm" onClick={() => open({ title: 'Đưa món trở lại', hint: 'Món sẽ về "Chờ kiểm tra / giặt", cần hoàn thành một việc giặt / kiểm tra để sẵn sàng.', go: (x) => run('rental.markItem', { id: item.id, to: 'wait_wash', reason: x }, 'Đã đưa món trở lại quy trình.') })}>Đưa trở lại quy trình</button>}
            </div>
          )}
        </div>
        <div className="card card-pad flex gap-4">
          <div className="text-center">{qr && <img src={qr} alt={`QR ${item.code}`} className="h-28 w-28 rounded border border-line" />}<div className="mt-1 text-[12px] font-semibold">{item.code}</div></div>
          {s && <dl className="flex-1 space-y-1.5 text-[13px]">
            {([['Số lần thuê', s.totalRentals], ['Số lần giặt', s.washes], ['Số lần sửa', s.repairs], ...(allow('view_cost') ? [['Doanh thu', formatMoney(s.revenue)], ['Chi phí giặt / sửa', formatMoney(s.cost)], ['Đã thu hồi vốn', formatPercent(s.payback)]] : [])] as [string, string | number][]).map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
          </dl>}
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="card">
          <h2 className="section-title px-4 pt-3">Lịch booking của món</h2>
          <div className="mt-2 divide-y divide-line">{bookings.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-muted">Chưa có booking nào.</p>}{bookings.map((b) => (
            <Link key={b.id} to={`/rental/bookings/${b.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-mist"><span><b className="text-brand">{b.code}</b> · {b.customerName}<span className="block text-[12px] text-muted">{formatDateTimeVN(b.start)} → {formatDateTimeVN(b.end)}</span></span><RentalBadge booking={b} /></Link>
          ))}</div>
          {jobs.length > 0 && <><h2 className="section-title border-t border-line px-4 pt-3">Việc giặt & sửa</h2><div className="mt-2 divide-y divide-line">{jobs.map((j) => <div key={j.id} className="flex justify-between gap-2 px-4 py-2 text-[13px]"><span>{j.code} · {JOB_LABEL[j.type]}<span className="block text-[12px] text-muted">{j.assignee || 'Chưa giao'} · {formatDateTimeVN(j.doneAt ?? j.dueAt)}</span></span><span className="text-right"><span className={`badge ${JOB_STATUS[j.status].badge}`}>{JOB_STATUS[j.status].label}</span><span className="block text-[12px]">{formatMoney(j.cost)}</span></span></div>)}</div></>}
        </div>
        <div className="card">
          <div className="flex flex-wrap border-b border-line px-2">{TABS.map((t) => <button key={t.key} className={`tab ${tab === t.key ? 'tab-active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}</div>
          <ol className="max-h-[520px] space-y-3 overflow-y-auto p-4">{events.length === 0 && <li className="text-[13px] text-muted">Chưa có lịch sử.</li>}{events.map((e) => <li key={e.id} className="border-l-2 border-brand/30 pl-3 text-[13px]"><div>{e.text}</div><div className="text-[11.5px] text-muted">{formatDateTimeVN(e.at, true)} · {user(e.userId)}</div></li>)}</ol>
        </div>
      </div>
      {edit && <ItemForm initial={{ ...item }} onClose={() => setEdit(false)} />}
      {job && <JobForm itemId={item.id} onClose={() => setJob(false)} />}
      <Modal open={Boolean(ask)} onClose={() => setAsk(null)} title={ask?.title ?? ''}>
        {ask?.hint && <p className="mb-3 text-[13px] text-muted">{ask.hint}</p>}
        <Field label="Lý do"><input className="input" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setAsk(null)}>Đóng</button><button className="btn btn-primary" onClick={async () => { if (!reason.trim()) { toast('Nhập lý do.', 'err'); return; } if (await ask?.go(reason)) setAsk(null); }}>Xác nhận</button></div>
      </Modal>
    </Page>
  );
}
