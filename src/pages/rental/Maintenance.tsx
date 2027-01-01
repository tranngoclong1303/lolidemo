import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Plus, WashingMachine } from 'lucide-react';
import { EmptyState, Modal, useConfirm } from '../../components/ui';
import { formatMoney } from '../../lib/format';
import { formatDateTimeVN } from '../../lib/date';
import type { PaymentMethod } from '../../domain/types';
import { JOB_LABEL, JOB_STATUS, addHours, bufferOf, nextBooking, notReadyForNext } from '../../domain/rental/core';
import type { JobStatus, JobType, MaintenanceJob } from '../../domain/rental/types';
import { Field, NumInput, Page, Thumb, useRental } from './shared';

export default function RentalMaintenance() {
  const { r, now, run, allow, item, model } = useRental();
  const [type, setType] = useState<JobType | ''>('');
  const [status, setStatus] = useState<JobStatus | 'open'>('open');
  const [form, setForm] = useState<MaintenanceJob | 'new' | null>(null);
  const [finish, setFinish] = useState<MaintenanceJob | null>(null);
  const { confirm, confirmNode } = useConfirm();
  const isOpen = (j: MaintenanceJob) => j.status === 'todo' || j.status === 'doing';
  const jobs = r.jobs.filter((j) => (!type || j.type === type) && (status === 'open' ? isOpen(j) : j.status === status))
    .sort((a, b) => (status === 'open' ? a.dueAt.localeCompare(b.dueAt) : (b.doneAt ?? b.createdAt).localeCompare(a.doneAt ?? a.createdAt)));
  const risky = notReadyForNext(r, now);
  const orphan = r.items.filter((i) => (i.status === 'wait_wash' || i.status === 'wait_repair') && !r.jobs.some((j) => j.itemId === i.id && isOpen(j)));
  return (
    <Page title="Giặt là & sửa chữa" sub="Món chỉ về trạng thái sẵn sàng khi việc cuối cùng của món được hoàn thành." actions={allow('update') && <button className="btn btn-primary btn-sm" onClick={() => setForm('new')}><Plus size={15} /> Tạo việc</button>}>
      {risky.length > 0 && <div className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2.5 text-[13px] text-danger"><div className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> {risky.length} món chưa sẵn sàng cho lịch tiếp theo</div><ul className="mt-1 space-y-0.5">{risky.map((x) => <li key={x.item.id}><Link className="font-semibold underline" to={`/rental/items/${x.item.id}`}>{x.item.code}</Link>: {x.reason}. <Link className="underline" to={`/rental/bookings/${x.booking.id}`}>{x.booking.code}</Link> nhận lúc {formatDateTimeVN(x.booking.start)}.</li>)}</ul></div>}
      {orphan.length > 0 && <div className="rounded-xl border border-line bg-surface px-3 py-2.5 text-[13px]">Món đang chờ xử lý nhưng chưa có việc: {orphan.map((i) => <Link key={i.id} className="mr-2 font-semibold text-brand" to={`/rental/items/${i.id}`}>{i.code}</Link>)}</div>}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          {(['open', 'todo', 'doing', 'done', 'cancelled'] as const).map((s) => <button key={s} className={`chip ${status === s ? 'chip-active' : ''}`} onClick={() => setStatus(s)}>{s === 'open' ? 'Đang mở' : JOB_STATUS[s].label} <span className="opacity-70">{r.jobs.filter((j) => (s === 'open' ? isOpen(j) : j.status === s)).length}</span></button>)}
          <select className="input input-sm ml-auto w-auto" aria-label="Loại việc" value={type} onChange={(e) => setType(e.target.value as JobType | '')}><option value="">Giặt và sửa</option><option value="wash">Giặt / kiểm tra</option><option value="repair">Sửa chữa</option></select>
        </div>
        {jobs.length === 0 ? <EmptyState icon={<WashingMachine size={22} />} title="Không có việc nào" /> : <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Việc</th><th>Món</th><th>Phụ trách</th><th>Hạn / xong</th><th>Lịch kế tiếp</th><th className="text-right">Chi phí</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>{jobs.map((j) => {
            const it = item(j.itemId); const n = nextBooking(r, j.itemId, now); const src = r.bookings.find((b) => b.id === j.bookingId);
            return (
              <tr key={j.id}>
                <td><b>{j.code}</b> · {JOB_LABEL[j.type]}<span className="block max-w-[260px] text-[12px] text-muted">{j.note}{src && <> · <Link className="text-brand" to={`/rental/bookings/${src.id}`}>{src.code}</Link></>}</span></td>
                <td>{it && <Link to={`/rental/items/${it.id}`} className="flex items-center gap-2"><Thumb model={model(it.modelId)} item={it} size={28} /><b className="text-brand">{it.code}</b></Link>}</td>
                <td>{j.assignee || <span className="text-muted">Chưa giao</span>}</td>
                <td className={isOpen(j) && j.dueAt < now ? 'font-semibold text-danger' : ''}>{formatDateTimeVN(j.doneAt ?? j.dueAt)}{isOpen(j) && j.dueAt < now && ' (trễ)'}</td>
                <td className="text-[12.5px]">{n ? `${n.code} · ${formatDateTimeVN(n.start)}` : '—'}</td>
                <td className="num">{formatMoney(j.cost)}</td>
                <td><span className={`badge ${JOB_STATUS[j.status].badge}`}>{JOB_STATUS[j.status].label}</span></td>
                <td className="whitespace-nowrap text-right">{allow('update') && isOpen(j) && <>
                  {j.status === 'todo' && <button className="btn btn-primary btn-sm" onClick={() => void run('rental.startJob', { id: j.id }, `Bắt đầu ${j.code}.`)}>Bắt đầu</button>}
                  {j.status === 'doing' && <button className="btn btn-primary btn-sm" onClick={() => setFinish(j)}>Hoàn thành</button>}
                  <button className="btn btn-ghost btn-sm" onClick={() => setForm(j)}>Sửa</button>
                  <button className="btn btn-ghost btn-sm text-danger" onClick={() => confirm({ title: `Hủy ${j.code}?`, message: 'Món sẽ không tự về sẵn sàng, cần hoàn thành một việc giặt / kiểm tra khác.', confirmLabel: 'Hủy việc', danger: true, onOk: () => void run('rental.cancelJob', { id: j.id }, 'Đã hủy việc.') })}>Hủy</button>
                </>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>}
      </div>
      {form && <JobForm job={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {finish && <FinishForm job={finish} onClose={() => setFinish(null)} />}
      {confirmNode}
    </Page>
  );
}

export function JobForm({ job, itemId, onClose }: { job?: MaintenanceJob; itemId?: string; onClose: () => void }) {
  const { r, now, run, model, item } = useRental();
  const choices = r.items.filter((i) => !['rented', 'lost', 'retired'].includes(i.status));
  const first = itemId ?? choices[0]?.id ?? '';
  const [v, setV] = useState({ type: job?.type ?? 'wash' as JobType, itemId: job?.itemId ?? first, assignee: job?.assignee ?? '', cost: job?.cost ?? 0, dueAt: job?.dueAt ?? addHours(now, bufferOf(r, item(first)?.modelId ?? '')), note: job?.note ?? '' });
  const n = nextBooking(r, v.itemId, now);
  const save = async () => {
    const edit = { assignee: v.assignee, cost: v.cost, dueAt: v.dueAt, note: v.note };
    const ok = job ? await run('rental.updateJob', { id: job.id, job: edit }, 'Đã cập nhật việc.') : await run('rental.createJob', { ...edit, type: v.type, itemId: v.itemId }, 'Đã tạo việc.');
    if (ok) onClose();
  };
  return (
    <Modal open onClose={onClose} title={job ? `Sửa ${job.code}` : 'Tạo việc giặt / sửa'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Loại việc"><select className="input" disabled={Boolean(job)} value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as JobType })}><option value="wash">Giặt / kiểm tra</option><option value="repair">Sửa chữa</option></select></Field>
        <Field label="Món"><select className="input" disabled={Boolean(job || itemId)} value={v.itemId} onChange={(e) => setV({ ...v, itemId: e.target.value })}>{(job || itemId ? r.items.filter((i) => i.id === v.itemId) : choices).map((i) => <option key={i.id} value={i.id}>{i.code} · {model(i.modelId)?.name}</option>)}</select></Field>
        <Field label="Người / đơn vị phụ trách"><input className="input" value={v.assignee} onChange={(e) => setV({ ...v, assignee: e.target.value })} /></Field>
        <Field label="Hạn hoàn thành"><input type="datetime-local" className="input" value={v.dueAt} onChange={(e) => setV({ ...v, dueAt: e.target.value })} /></Field>
        <Field label="Chi phí dự kiến"><NumInput value={v.cost} onChange={(cost) => setV({ ...v, cost })} /></Field>
        <Field label="Ghi chú"><input className="input" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
      </div>
      {n && <p className={`mt-3 text-[12.5px] ${v.dueAt > n.start ? 'font-semibold text-danger' : 'text-muted'}`}>{v.dueAt > n.start ? 'Hạn này trễ hơn giờ nhận của ' : 'Lịch kế tiếp của món: '}{n.code}, {formatDateTimeVN(n.start)}.</p>}
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Đóng</button><button className="btn btn-primary" onClick={() => void save()}>Lưu việc</button></div>
    </Modal>
  );
}

function FinishForm({ job, onClose }: { job: MaintenanceJob; onClose: () => void }) {
  const { db, r, run, item } = useRental();
  const [v, setV] = useState({ cost: job.cost, condition: 'Đã kiểm tra, sạch và nguyên vẹn', method: 'cash' as PaymentMethod });
  const more = r.jobs.some((j) => j.itemId === job.itemId && j.id !== job.id && (j.status === 'todo' || j.status === 'doing'));
  return (
    <Modal open onClose={onClose} title={`Hoàn thành ${job.code} · ${item(job.itemId)?.code}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Chi phí thực tế"><NumInput value={v.cost} onChange={(cost) => setV({ ...v, cost })} /></Field>
        <Field label="Trả bằng"><select className="input" value={v.method} onChange={(e) => setV({ ...v, method: e.target.value as PaymentMethod })}>{db.paymentMethods.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
        <Field label="Kết quả kiểm tra" span><input className="input" value={v.condition} onChange={(e) => setV({ ...v, condition: e.target.value })} /></Field>
      </div>
      <p className="mt-3 text-[12.5px] text-muted">{more ? 'Món còn việc khác đang mở nên chưa về sẵn sàng.' : 'Đây là việc cuối, món sẽ về trạng thái sẵn sàng.'}{v.cost > 0 && ' Chi phí được ghi thành phiếu chi.'}</p>
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Đóng</button><button className="btn btn-primary" onClick={async () => { if (await run('rental.finishJob', { id: job.id, ...v }, `Đã hoàn thành ${job.code}.`)) onClose(); }}>Xác nhận hoàn thành</button></div>
    </Modal>
  );
}
