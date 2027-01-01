import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../app/store';
import { Modal } from '../components/ui';
import { industryOf, type CategoryInput, type IndustryInput } from '../domain/catalog';
import type { Category, IndustryConfig } from '../domain/types';

type Dialog = { t: 'industry'; v: IndustryInput } | { t: 'category'; v: CategoryInput } | { t: 'delIndustry'; x: IndustryConfig } | { t: 'delCategory'; x: Category } | null;

export function CatalogSettings({ canEdit }: { canEdit: boolean }) {
  const { db, run } = useStore();
  const live = db.products.filter((p) => !p.deletedAt);
  const [dlg, setDlg] = useState<Dialog>(null);
  const [picked, setPicked] = useState('');
  const [moveTo, setMoveTo] = useState('');
  const filter = db.industries.some((i) => i.id === picked) || picked === 'shared' ? picked : '';
  const inIndustry = (id: string) => live.filter((p) => p.industry === id).length;
  const inCategory = (id: string) => live.filter((p) => p.categoryId === id).length;
  const catsOf = (id: string) => db.categories.filter((c) => c.industry === id).length;
  const cats = db.categories.filter((c) => !filter || (filter === 'shared' ? !c.industry : c.industry === filter));
  const unsorted = live.filter((p) => !db.categories.some((c) => c.id === p.categoryId)).length;

  const done = (r: unknown) => { if (r) setDlg(null); };
  const editIndustry = (i?: IndustryConfig) => setDlg({ t: 'industry', v: { id: i?.id, name: i?.name ?? '', description: i?.description ?? '', unit: i?.defaultUnits[0] ?? 'Cái', trackBatch: Boolean(i?.fields.volume || i?.fields.ingredients) } });
  const editCategory = (c?: Category) => setDlg({ t: 'category', v: { id: c?.id, name: c?.name ?? '', industry: c ? c.industry : filter && filter !== 'shared' ? filter : db.settings.industry, description: c?.description ?? '' } });
  const buttons = (name: string, onEdit: () => void, onDelete: () => void) => canEdit && <span className="flex shrink-0 gap-1"><button className="btn-icon" aria-label={`Sửa ${name}`} onClick={onEdit}><Pencil size={15} /></button><button className="btn-icon text-danger" aria-label={`Xóa ${name}`} onClick={onDelete}><Trash2 size={15} /></button></span>;
  const footer = (label: string, onOk: () => Promise<unknown>, danger = false) => <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setDlg(null)}>Đóng</button><button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => void onOk().then(done)}>{label}</button></div>;

  return (
    <div className="p-4">
      {!canEdit && <p className="mb-3 text-[12.5px] text-warn">Tài khoản của bạn chỉ xem được phần này.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-2"><h2 className="section-title">Ngành hàng · {db.industries.length}</h2>{canEdit && <button className="btn btn-primary btn-sm" onClick={() => editIndustry()}><Plus size={14} /> Thêm ngành hàng</button>}</div>
          <div className="divide-y divide-line rounded-xl border border-line">{db.industries.map((i) => (
            <div key={i.id} className="flex items-center gap-3 px-3.5 py-3">
              <button className="min-w-0 flex-1 text-left" onClick={() => setPicked(i.id)}><span className="font-medium">{i.name}</span>{db.settings.industry === i.id && <span className="badge badge-blue ml-2">Ngành chính</span>}<span className="block text-[12px] text-muted">{i.description}</span><span className="mt-0.5 block text-[12px] text-muted">{catsOf(i.id)} danh mục · {inIndustry(i.id)} sản phẩm</span></button>
              {buttons(i.name, () => editIndustry(i), () => { setMoveTo(''); setDlg({ t: 'delIndustry', x: i }); })}
            </div>))}</div>
        </section>
        <section className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-2"><h2 className="section-title">Danh mục · {cats.length}</h2>{canEdit && <button className="btn btn-primary btn-sm" onClick={() => editCategory()}><Plus size={14} /> Thêm danh mục</button>}</div>
          <select className="input input-sm mb-2" aria-label="Lọc theo ngành hàng" value={filter} onChange={(e) => setPicked(e.target.value)}><option value="">Mọi ngành hàng</option>{db.industries.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}<option value="shared">Dùng chung mọi ngành</option></select>
          <div className="divide-y divide-line rounded-xl border border-line">{cats.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-3.5 py-2.5">
              <div className="min-w-0 flex-1"><span className="font-medium">{c.name}</span><span className="block text-[12px] text-muted">{c.industry ? industryOf(db, c.industry).name : 'Dùng chung mọi ngành'} · {inCategory(c.id)} sản phẩm</span>{c.description && <span className="block text-[12px] text-muted">{c.description}</span>}</div>
              {buttons(c.name, () => editCategory(c), () => { setMoveTo(''); setDlg({ t: 'delCategory', x: c }); })}
            </div>))}{cats.length === 0 && <p className="px-3.5 py-5 text-center text-[13px] text-muted">Ngành này chưa có danh mục.</p>}</div>
          {unsorted > 0 && <p className="mt-2 text-[12.5px] text-warn">{unsorted} sản phẩm chưa phân loại. <Link className="font-semibold text-brand" to="/products">Mở Sản phẩm</Link></p>}
        </section>
      </div>

      {dlg?.t === 'industry' && (() => { const { v } = dlg; const set = (p: Partial<IndustryInput>) => setDlg({ t: 'industry', v: { ...v, ...p } }); return <Modal open onClose={() => setDlg(null)} title={v.id ? 'Sửa ngành hàng' : 'Thêm ngành hàng'}><div className="space-y-3">
        <label className="block"><span className="label">Tên ngành hàng *</span><input className="input" autoFocus value={v.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="block"><span className="label">Mô tả</span><textarea className="input min-h-16" value={v.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <label className="block"><span className="label">Đơn vị tính mặc định</span><input className="input" value={v.unit} onChange={(e) => set({ unit: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={v.trackBatch} onChange={(e) => set({ trackBatch: e.target.checked })} /> Sản phẩm có quy cách, thành phần, hạn sử dụng</label>
      </div>{footer(v.id ? 'Lưu thay đổi' : 'Thêm ngành hàng', () => run('industry.save', v, `Đã ${v.id ? 'sửa' : 'thêm'} ngành hàng ${v.name.trim()}.`))}</Modal>; })()}

      {dlg?.t === 'category' && (() => { const { v } = dlg; const set = (p: Partial<CategoryInput>) => setDlg({ t: 'category', v: { ...v, ...p } }); return <Modal open onClose={() => setDlg(null)} title={v.id ? 'Sửa danh mục' : 'Thêm danh mục'}><div className="space-y-3">
        <label className="block"><span className="label">Tên danh mục *</span><input className="input" autoFocus value={v.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="block"><span className="label">Thuộc ngành hàng</span><select className="input" value={v.industry ?? ''} onChange={(e) => set({ industry: e.target.value || undefined })}>{db.industries.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}<option value="">Dùng chung mọi ngành</option></select></label>
        <label className="block"><span className="label">Mô tả</span><input className="input" value={v.description} onChange={(e) => set({ description: e.target.value })} /></label>
        {v.id && v.industry && inCategory(v.id) > 0 && db.categories.find((c) => c.id === v.id)?.industry !== v.industry && <p className="text-[12.5px] text-muted">Sản phẩm trong danh mục đang theo ngành cũ sẽ chuyển sang ngành mới.</p>}
      </div>{footer(v.id ? 'Lưu thay đổi' : 'Thêm danh mục', () => run('category.save', v, `Đã ${v.id ? 'sửa' : 'thêm'} danh mục ${v.name.trim()}.`))}</Modal>; })()}

      {dlg?.t === 'delIndustry' && (() => { const { x } = dlg; const n = inIndustry(x.id); const k = catsOf(x.id); const main = db.settings.industry === x.id; const last = db.industries.length === 1; const used = n > 0 || k > 0 || main; return <Modal open onClose={() => setDlg(null)} title={`Xóa ngành hàng ${x.name}?`}>
        {last ? <p className="text-[13px]">Đây là ngành hàng cuối cùng nên không xóa được. Bạn có thể đổi tên ngành này.</p> : used ? <><p className="text-[13px]">Ngành này đang có <b>{n} sản phẩm</b> và <b>{k} danh mục</b>{main && ', và là ngành chính của cửa hàng'}. Chọn ngành nhận trước khi xóa, không sản phẩm nào bị mất.</p>
          <label className="mt-3 block"><span className="label">Chuyển sang ngành</span><select className="input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}><option value="">Chọn ngành hàng</option>{db.industries.filter((i) => i.id !== x.id).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label></> : <p className="text-[13px]">Ngành này chưa có sản phẩm hay danh mục nào.</p>}
        {!last && footer(used ? 'Chuyển và xóa' : 'Xóa ngành hàng', () => run('industry.delete', { id: x.id, moveTo: moveTo || undefined }, `Đã xóa ngành hàng ${x.name}.`), true)}</Modal>; })()}

      {dlg?.t === 'delCategory' && (() => { const { x } = dlg; const n = inCategory(x.id); return <Modal open onClose={() => setDlg(null)} title={`Xóa danh mục ${x.name}?`}>
        {n > 0 ? <><p className="text-[13px]">Danh mục đang có <b>{n} sản phẩm</b>. Sản phẩm không bị xóa, chỉ chuyển sang mục bạn chọn.</p>
          <label className="mt-3 block"><span className="label">Chuyển sản phẩm sang</span><select className="input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}><option value="">Chưa phân loại</option>{db.categories.filter((c) => c.id !== x.id).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.industry ? industryOf(db, c.industry).name : 'dùng chung'}</option>)}</select></label></> : <p className="text-[13px]">Danh mục này chưa có sản phẩm nào.</p>}
        {footer(n > 0 ? 'Chuyển và xóa' : 'Xóa danh mục', () => run('category.delete', { id: x.id, moveTo }, `Đã xóa danh mục ${x.name}.`), true)}</Modal>; })()}
    </div>
  );
}
