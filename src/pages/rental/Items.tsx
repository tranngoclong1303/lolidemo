import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Pencil, Plus, Printer, ScanLine, Shirt } from 'lucide-react';
import { EmptyState, Modal, Pagination, toast } from '../../components/ui';
import { formatMoney } from '../../lib/format';
import { formatDateTimeVN } from '../../lib/date';
import { downloadCsv } from '../../lib/csv';
import { ITEM_STATUS, ITEM_STATUS_ORDER, effectiveStatus, nextBooking } from '../../domain/rental/core';
import type { ItemStatus, RentalItem, RentalModel } from '../../domain/rental/types';
import { QuickAdd } from './QuickAdd';
import { Field, ItemBadge, NumInput, Page, PhotoPicker, Thumb, printLabels, useRental } from './shared';

const PAGE = 15;

export default function RentalItems() {
  const { db, r, now, allow, model, branch, branches } = useRental();
  const nav = useNavigate();
  const [tab, setTab] = useState<'items' | 'models'>('items');
  const [f, setF] = useState({ q: '', status: '' as ItemStatus | '', category: '', size: '', branchId: '' });
  const [page, setPage] = useState(1);
  const [editItem, setEditItem] = useState<RentalItem | null>(null);
  const [editModel, setEditModel] = useState<RentalModel | null>(null);
  /** null: đóng. '' : mẫu mới. Còn lại: thêm món cho mẫu đó */
  const [adding, setAdding] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };

  const status = useMemo(() => new Map(r.items.map((i) => [i.id, effectiveStatus(r, i, now)])), [r, now]);
  const counts = useMemo(() => { const c: Partial<Record<ItemStatus, number>> = {}; for (const s of status.values()) c[s] = (c[s] ?? 0) + 1; return c; }, [status]);
  const categories = [...new Set(r.models.map((m) => m.category))].sort();
  const sizes = [...new Set(r.items.map((i) => i.size))].sort();
  const q = f.q.trim().toLowerCase();
  const matchModel = (m?: RentalModel) => !q || [m?.name, m?.code, m?.brand, m?.collection].some((s) => s?.toLowerCase().includes(q));
  const items = r.items.filter((i) => {
    const m = model(i.modelId);
    return (matchModel(m) || i.code.toLowerCase().includes(q) || i.color.toLowerCase().includes(q))
      && (!f.status || status.get(i.id) === f.status) && (!f.category || m?.category === f.category) && (!f.size || i.size === f.size) && (!f.branchId || i.branchId === f.branchId);
  }).sort((a, b) => a.code.localeCompare(b.code));
  const models = r.models.filter((m) => matchModel(m) && (!f.category || m.category === f.category));

  const exportCsv = () => downloadCsv(`mon-do-cho-thue-${db.settings.demoDate}`, [
    ['Mã món', 'Mẫu', 'Loại', 'Bộ sưu tập', 'Thương hiệu', 'Size', 'Màu', 'Số đo', 'Chi nhánh', 'Trạng thái', 'Giá ngày', 'Giá trị thay thế'],
    ...items.map((i) => { const m = model(i.modelId); return [i.code, m?.name, m?.category, m?.collection, m?.brand, i.size, i.color, i.measurements, branch(i.branchId), ITEM_STATUS[status.get(i.id)!].label, i.customDayPrice ?? m?.rates.day, i.replacementValue ?? m?.replacementValue]; }),
  ]);

  return (
    <Page title="Món đồ cho thuê" sub={`${r.items.length} món · ${r.models.length} mẫu. Mỗi món có mã và QR riêng.`} actions={<>
      <button className="btn btn-secondary btn-sm" onClick={exportCsv}><Download size={15} /> Xuất CSV</button>
      <button className="btn btn-secondary btn-sm" onClick={() => void printLabels(items, r.models)}><Printer size={15} /> In tem QR</button>
      {allow('manage') && <button className="btn btn-primary btn-sm" onClick={() => setAdding('')}><Plus size={15} /> Thêm đồ cho thuê</button>}
    </>}>
      <div className="flex flex-wrap gap-1.5">
        {ITEM_STATUS_ORDER.map((s) => <button key={s} className={`chip ${f.status === s ? 'chip-active' : ''}`} onClick={() => { set({ status: f.status === s ? '' : s }); setTab('items'); }}>{ITEM_STATUS[s].label} <span className="opacity-70">{counts[s] ?? 0}</span></button>)}
      </div>
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <button className={`tab ${tab === 'items' ? 'tab-active' : ''}`} onClick={() => setTab('items')}>Từng món</button>
          <button className={`tab ${tab === 'models' ? 'tab-active' : ''}`} onClick={() => setTab('models')}>Mẫu & bảng giá</button>
          <div className="relative min-w-[200px] flex-1">
            <ScanLine size={15} className="absolute left-2.5 top-2.5 text-muted" />
            <input className="input pl-8" placeholder="Quét QR hoặc tìm mã, tên, màu, thương hiệu…" value={f.q} onChange={(e) => set({ q: e.target.value })}
              onKeyDown={(e) => { if (e.key !== 'Enter') return; const hit = r.items.find((i) => i.code.toLowerCase() === q); if (hit) nav(`/rental/items/${hit.id}`); else if (!items.length) toast('Không có món nào khớp mã này.', 'err'); }} />
          </div>
          <select className="input input-sm w-auto" aria-label="Loại trang phục" value={f.category} onChange={(e) => set({ category: e.target.value })}><option value="">Mọi loại</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
          {tab === 'items' && <>
            <select className="input input-sm w-auto" aria-label="Size" value={f.size} onChange={(e) => set({ size: e.target.value })}><option value="">Mọi size</option>{sizes.map((c) => <option key={c}>{c}</option>)}</select>
            <select className="input input-sm w-auto" aria-label="Chi nhánh" value={f.branchId} onChange={(e) => set({ branchId: e.target.value })}><option value="">Mọi chi nhánh</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          </>}
        </div>
        {tab === 'items' ? (items.length === 0 ? <EmptyState icon={<Shirt size={22} />} title={r.items.length ? 'Không có món nào phù hợp' : 'Chưa có đồ cho thuê'} hint={r.items.length ? undefined : 'Nhập tên, giá thuê và chọn size, app tự tạo mã và tem QR cho từng món.'} action={!r.items.length && allow('manage') ? <button className="btn btn-primary btn-sm" onClick={() => setAdding('')}><Plus size={15} /> Thêm đồ cho thuê</button> : undefined} /> : <>
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Món</th><th>Size / màu</th><th>Chi nhánh</th><th>Trạng thái</th><th>Lịch kế tiếp</th><th className="text-right">Giá ngày</th><th></th></tr></thead>
            <tbody>{items.slice((page - 1) * PAGE, page * PAGE).map((i) => {
              const m = model(i.modelId); const n = nextBooking(r, i.id, now);
              return (
                <tr key={i.id}>
                  <td><Link to={`/rental/items/${i.id}`} className="flex items-center gap-2.5"><Thumb model={m} item={i} size={32} /><span><b className="text-brand">{i.code}</b><span className="block text-[12px] text-muted">{m?.name}</span></span></Link></td>
                  <td>{i.size} · {i.color || '—'}</td><td className="text-[12.5px]">{branch(i.branchId)}</td><td><ItemBadge item={i} /></td>
                  <td className="text-[12px]">{n ? <Link className="hover:text-brand" to={`/rental/bookings/${n.id}`}>{n.code} · {formatDateTimeVN(n.start)}</Link> : <span className="text-muted">—</span>}</td>
                  <td className="num font-medium">{formatMoney(i.customDayPrice ?? m?.rates.day ?? 0)}</td>
                  <td className="text-right">{allow('manage') && <button className="btn-icon" aria-label={`Sửa ${i.code}`} onClick={() => setEditItem({ ...i })}><Pencil size={15} /></button>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          <Pagination page={page} pageCount={Math.ceil(items.length / PAGE)} onChange={setPage} />
        </>) : (
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Mẫu</th><th>Loại / BST</th><th className="text-right">Ngày thường</th><th className="text-right">Cuối tuần</th><th className="text-right">Ngày lễ</th><th>Gói</th><th className="text-right">Cọc bảo đảm</th><th className="text-right">Giá trị thay thế</th><th className="text-right">Số món</th><th></th></tr></thead>
            <tbody>{models.map((m) => (
              <tr key={m.id} className={m.active ? '' : 'opacity-50'}>
                <td><div className="flex items-center gap-2.5"><Thumb model={m} size={32} /><span><b>{m.name}</b><span className="block text-[12px] text-muted">{m.code} · {m.brand} · {m.material}</span></span></div></td>
                <td>{m.category}<span className="block text-[12px] text-muted">{m.collection}</span></td>
                <td className="num">{formatMoney(m.rates.day)}</td><td className="num">{formatMoney(m.rates.weekend)}</td><td className="num">{formatMoney(m.rates.holiday)}</td>
                <td className="whitespace-nowrap text-[12px]">{m.rates.packages.map((p) => <div key={p.days}>{p.days} ngày: {formatMoney(p.price)}</div>)}</td>
                <td className="num">{formatMoney(m.securityDeposit)}</td><td className="num">{formatMoney(m.replacementValue)}</td>
                <td className="num">{r.items.filter((i) => i.modelId === m.id && i.status !== 'retired').length}</td>
                <td className="whitespace-nowrap text-right">{allow('manage') && <><button className="btn btn-secondary btn-sm" onClick={() => setAdding(m.id)}><Plus size={14} /> Thêm món</button><button className="btn-icon ml-1" aria-label={`Sửa ${m.code}`} onClick={() => setEditModel(structuredClone(m))}><Pencil size={15} /></button></>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      {adding !== null && <QuickAdd modelId={adding} onClose={() => setAdding(null)} />}
      {editItem && <ItemForm initial={editItem} onClose={() => setEditItem(null)} />}
      {editModel && <ModelForm initial={editModel} onClose={() => setEditModel(null)} />}
    </Page>
  );
}

export function ItemForm({ initial, onClose }: { initial: RentalItem; onClose: () => void }) {
  const { r, run, model, branches } = useRental();
  const [v, setV] = useState(initial);
  const set = (p: Partial<RentalItem>) => setV({ ...v, ...p });
  const suggest = () => {
    const m = model(v.modelId); if (!m) return;
    let n = 1; let code = '';
    do { code = `${m.code}-${v.size}-${String(n++).padStart(2, '0')}`; } while (r.items.some((i) => i.code === code && i.id !== v.id));
    set({ code });
  };
  return (
    <Modal open wide onClose={onClose} title={`Sửa món ${initial.code}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mẫu trang phục"><select className="input" value={v.modelId} onChange={(e) => set({ modelId: e.target.value })}>{r.models.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}</select></Field>
        <div><span className="label">Mã món (cũng là nội dung QR)</span><div className="flex gap-2"><input className="input" aria-label="Mã món" value={v.code} onChange={(e) => set({ code: e.target.value })} /><button className="btn btn-secondary btn-sm" onClick={suggest}>Tạo mã</button></div></div>
        <Field label="Size"><input className="input" value={v.size} onChange={(e) => set({ size: e.target.value })} /></Field>
        <Field label="Màu"><input className="input" value={v.color} onChange={(e) => set({ color: e.target.value })} /></Field>
        <Field label="Số đo"><input className="input" placeholder="Ngực 86, eo 68, mông 92" value={v.measurements} onChange={(e) => set({ measurements: e.target.value })} /></Field>
        <Field label="Chi nhánh"><select className="input" value={v.branchId} onChange={(e) => set({ branchId: e.target.value })}>{branches.filter((b) => b.active || b.id === v.branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
        <Field label="Giá thuê ngày riêng (0 = theo bảng giá mẫu)"><NumInput value={v.customDayPrice ?? 0} onChange={(n) => set({ customDayPrice: n || undefined })} /></Field>
        <Field label="Giá trị thay thế riêng (0 = theo mẫu)"><NumInput value={v.replacementValue ?? 0} onChange={(n) => set({ replacementValue: n || undefined })} /></Field>
        <Field label="Giá mua"><NumInput value={v.purchaseCost} onChange={(n) => set({ purchaseCost: n })} /></Field>
        <Field label="Ngày mua"><input type="date" className="input" value={v.purchaseDate} onChange={(e) => set({ purchaseDate: e.target.value })} /></Field>
        <Field label="Tình trạng hiện tại"><input className="input" value={v.condition} onChange={(e) => set({ condition: e.target.value })} /></Field>
        <Field label="Ghi chú"><input className="input" value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <div className="sm:col-span-2"><span className="label">Ảnh riêng của món (để trống thì dùng ảnh mẫu)</span><PhotoPicker max={1} photos={v.photo ? [v.photo] : []} onChange={(p) => set({ photo: p[0] })} /></div>
      </div>
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Đóng</button><button className="btn btn-primary" onClick={async () => { if (await run('rental.saveItem', v, 'Đã lưu món.')) onClose(); }}>Lưu món</button></div>
    </Modal>
  );
}

function ModelForm({ initial, onClose }: { initial: RentalModel; onClose: () => void }) {
  const { r, run } = useRental();
  const [v, setV] = useState(initial);
  const [acc, setAcc] = useState(initial.accessories.join(', '));
  const set = (p: Partial<RentalModel>) => setV({ ...v, ...p });
  const rate = (p: Partial<RentalModel['rates']>) => set({ rates: { ...v.rates, ...p } });
  const pkg = (i: number, p: Partial<{ days: number; price: number }>) => rate({ packages: v.rates.packages.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const save = async () => {
    const next: RentalModel = { ...v, code: v.code.trim().toUpperCase(), name: v.name.trim(), category: v.category.trim(), accessories: acc.split(',').map((s) => s.trim()).filter(Boolean), rates: { ...v.rates, packages: v.rates.packages.filter((p) => p.days > 0 && p.price > 0).sort((a, b) => a.days - b.days) } };
    if (await run('rental.saveModel', next, 'Đã lưu mẫu và bảng giá.')) onClose();
  };
  return (
    <Modal open wide onClose={onClose} title={`Sửa mẫu ${initial.code}`}>
      <datalist id="rental-cats">{[...new Set(r.models.map((m) => m.category))].map((c) => <option key={c} value={c} />)}</datalist>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mã mẫu"><input className="input" value={v.code} onChange={(e) => set({ code: e.target.value })} /></Field>
        <Field label="Tên mẫu"><input className="input" value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Loại trang phục"><input className="input" list="rental-cats" value={v.category} onChange={(e) => set({ category: e.target.value })} /></Field>
        <Field label="Bộ sưu tập"><input className="input" value={v.collection} onChange={(e) => set({ collection: e.target.value })} /></Field>
        <Field label="Thương hiệu"><input className="input" value={v.brand} onChange={(e) => set({ brand: e.target.value })} /></Field>
        <Field label="Chất liệu"><input className="input" value={v.material} onChange={(e) => set({ material: e.target.value })} /></Field>
        <Field label="Phụ kiện đi kèm (cách nhau bằng dấu phẩy)" span><input className="input" value={acc} onChange={(e) => setAcc(e.target.value)} /></Field>
      </div>
      <h4 className="mt-4 mb-2 text-sm font-semibold">Bảng giá thuê</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Ngày thường"><NumInput value={v.rates.day} onChange={(n) => rate({ day: n })} /></Field>
        <Field label="Cuối tuần"><NumInput value={v.rates.weekend} onChange={(n) => rate({ weekend: n })} /></Field>
        <Field label="Ngày lễ"><NumInput value={v.rates.holiday} onChange={(n) => rate({ holiday: n })} /></Field>
        <Field label="Cọc bảo đảm / món"><NumInput value={v.securityDeposit} onChange={(n) => set({ securityDeposit: n })} /></Field>
        <Field label="Giá trị thay thế"><NumInput value={v.replacementValue} onChange={(n) => set({ replacementValue: n })} /></Field>
        <Field label="Giờ giặt & chuẩn bị (0 = mặc định)"><NumInput value={v.bufferHours ?? 0} onChange={(n) => set({ bufferHours: n || undefined })} /></Field>
      </div>
      <div className="mt-3 space-y-2">
        {v.rates.packages.map((p, i) => (
          <div key={i} className="flex items-center gap-2 text-[13px]">Gói <NumInput label="Số ngày gói" className="w-20" value={p.days} onChange={(n) => pkg(i, { days: n })} /> ngày, giá <NumInput label="Giá gói" className="w-36" value={p.price} onChange={(n) => pkg(i, { price: n })} /><button className="btn btn-ghost btn-sm" onClick={() => rate({ packages: v.rates.packages.filter((_, k) => k !== i) })}>Bỏ</button></div>
        ))}
        <button className="btn btn-secondary btn-sm" onClick={() => rate({ packages: [...v.rates.packages, { days: 3, price: 0 }] })}><Plus size={14} /> Thêm gói nhiều ngày</button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div><span className="label">Ảnh mẫu</span><PhotoPicker max={1} photos={v.photo ? [v.photo] : []} onChange={(p) => set({ photo: p[0] })} /></div>
        <Field label="Ghi chú"><textarea className="input" rows={2} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} /> Đang cho thuê mẫu này</label>
      </div>
      <p className="mt-3 text-[12px] text-muted">Giá mới chỉ áp dụng cho booking tạo sau khi lưu. Booking cũ giữ nguyên bảng giá lúc tạo.</p>
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Đóng</button><button className="btn btn-primary" onClick={() => void save()}>Lưu mẫu</button></div>
    </Modal>
  );
}
