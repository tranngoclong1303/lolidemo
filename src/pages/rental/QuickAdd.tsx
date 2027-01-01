import { useState } from 'react';
import { Camera, Check, ChevronDown, Minus, Plus, Printer, X } from 'lucide-react';
import { useHome } from '../../app/store';
import { Modal, toast } from '../../components/ui';
import { shrinkImage } from '../../lib/image';
import { formatMoney } from '../../lib/format';
import { modelCode, nextItemCode } from '../../domain/rental/codes';
import { Field, NumInput, Thumb, printLabels, useRental } from './shared';

const SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'Freesize'];
const COLORS = ['Trắng', 'Đen', 'Đỏ', 'Hồng', 'Xanh', 'Vàng', 'Be'];
const PRICES = [100_000, 200_000, 300_000, 500_000];

/** Một màn hình duy nhất cho cả mẫu mới lẫn thêm món vào mẫu có sẵn. Mã mẫu, mã từng món và QR do server tự tạo. */
export function QuickAdd({ modelId, onClose }: { modelId: string; onClose: () => void }) {
  const { r, run, model } = useRental();
  const home = useHome();
  const cats = [...new Set(r.models.map((m) => m.category))].slice(0, 8);
  const blank = { modelId, name: '', category: cats[0] ?? '', photo: undefined as string | undefined, dayPrice: 0, securityDeposit: 0, replacementValue: 0, purchaseCost: 0, accessories: '', color: '', branchId: home.branchId };
  const lastColor = (id: string) => [...r.items].reverse().find((i) => i.modelId === id)?.color ?? '';
  const [v, setV] = useState({ ...blank, color: modelId ? lastColor(modelId) : '' });
  const [mode, setMode] = useState<'new' | 'old'>(modelId ? 'old' : 'new');
  const [find, setFind] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [custom, setCustom] = useState('');
  const [more, setMore] = useState(false);
  const [newCat, setNewCat] = useState(cats.length === 0);
  const [done, setDone] = useState<{ modelId: string; codes: string[] } | null>(null);
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const m = mode === 'old' ? model(v.modelId) : undefined;
  const have = (size: string) => (m ? r.items.filter((i) => i.modelId === m.id && i.size === size && i.status !== 'retired' && i.status !== 'lost').length : 0);
  const sizes = [...new Set([...SIZES, ...(m ? r.items.filter((i) => i.modelId === m.id).map((i) => i.size) : []), ...Object.keys(qty)])];
  const rows = Object.entries(qty).filter(([, n]) => n > 0);
  const total = rows.reduce((s, [, n]) => s + n, 0);
  const step = (size: string, d: number) => setQty({ ...qty, [size]: Math.max(0, Math.min(50, (qty[size] ?? 0) + d)) });
  const addCustom = () => { const s = custom.trim(); if (!s) return; setQty({ ...qty, [s]: (qty[s] ?? 0) + 1 }); setCustom(''); };
  // Xem trước mã, dùng đúng cách đánh số của server
  const base = m?.code ?? (v.name.trim() ? modelCode(v.name, r.models) : '');
  const sample = base && rows.length ? nextItemCode(base, rows[0][0], new Set(r.items.map((i) => i.code))) : '';

  const photo = (f?: File) => { if (f) shrinkImage(f).then((p) => setV((x) => ({ ...x, photo: p }))).catch(() => toast('Không đọc được ảnh này.', 'err')); };
  const save = async () => {
    if (mode === 'new' && !v.name.trim()) { toast('Nhập tên trang phục.', 'err'); return; }
    if (mode === 'new' && !v.dayPrice) { toast('Nhập giá thuê một ngày.', 'err'); return; }
    if (mode === 'old' && !m) { toast('Chọn mẫu cần thêm món.', 'err'); return; }
    if (!total) { toast('Chọn ít nhất một size.', 'err'); return; }
    const res = await run('rental.quickAdd', { ...v, modelId: m?.id, accessories: v.accessories.split(',').map((s) => s.trim()).filter(Boolean), sizes: rows.map(([size, quantity]) => ({ size, quantity })) }, `Đã thêm ${total} món.`);
    if (res) setDone(res.result);
  };
  const again = () => { setV({ ...blank, modelId: '', category: v.category, branchId: v.branchId }); setQty({}); setMode('new'); setMore(false); setDone(null); };

  if (done) {
    const saved = model(done.modelId); const items = r.items.filter((i) => done.codes.includes(i.code));
    return (
      <Modal open onClose={onClose} title="Đã thêm xong">
        <div className="flex items-center gap-3">
          <Thumb model={saved} size={56} />
          <div className="min-w-0"><div className="font-semibold">{saved?.name}</div><div className="text-[13px] text-muted">{done.codes.length} món, đã sẵn sàng cho thuê</div></div>
        </div>
        <div className="mt-3 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">{done.codes.map((c) => <span key={c} className="badge badge-blue">{c}</span>)}</div>
        <p className="mt-3 text-[12.5px] text-muted">Dán tem QR lên từng món để quét khi giao và nhận đồ. Gói nhiều ngày, giá cuối tuần, số đo sửa thêm được ở bút chì bên cạnh mỗi mẫu, mỗi món.</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button className="btn btn-secondary" onClick={() => void printLabels(items, r.models)}><Printer size={15} /> In tem QR</button>
          <button className="btn btn-secondary" onClick={again}><Plus size={15} /> Thêm mẫu khác</button>
          <button className="btn btn-primary" onClick={onClose}><Check size={15} /> Xong</button>
        </div>
      </Modal>
    );
  }

  const q = find.trim().toLowerCase();
  const list = r.models.filter((x) => x.active && (!q || x.name.toLowerCase().includes(q) || x.code.toLowerCase().includes(q))).slice(0, 30);
  return (
    <Modal open wide onClose={onClose} title="Thêm đồ cho thuê">
      {r.models.length > 0 && !modelId && (
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-mist p-1" role="group" aria-label="Kiểu thêm">
          {(['new', 'old'] as const).map((k) => <button key={k} aria-pressed={mode === k} className={`rounded-md px-3 py-2 text-[13px] font-medium ${mode === k ? 'bg-surface text-brand shadow-sm' : 'text-muted'}`} onClick={() => setMode(k)}>{k === 'new' ? 'Mẫu mới' : 'Thêm món vào mẫu có sẵn'}</button>)}
        </div>
      )}
      <div className="space-y-4">
        {mode === 'new' ? (
          <div className="flex gap-4">
            <div className="shrink-0">
              {v.photo ? (
                <div className="relative"><img src={v.photo} alt="Ảnh trang phục" className="h-[130px] w-[104px] rounded-lg border border-line object-cover" /><button className="absolute -right-2 -top-2 rounded-full bg-danger p-1 text-white" aria-label="Bỏ ảnh" onClick={() => set({ photo: undefined })}><X size={12} /></button></div>
              ) : (
                <label className="flex h-[130px] w-[104px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong text-center text-[12px] text-muted focus-within:border-brand hover:border-brand hover:text-brand"><Camera size={22} /> Chụp hoặc chọn ảnh<input type="file" accept="image/*" className="sr-only" aria-label="Ảnh trang phục" onChange={(e) => { photo(e.target.files?.[0]); e.target.value = ''; }} /></label>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              <Field label="Tên trang phục"><input className="input" autoFocus placeholder="VD: Áo dài gấm đỏ" value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
              <div>
                <Field label="Giá thuê một ngày (₫)"><NumInput value={v.dayPrice} onChange={(dayPrice) => set({ dayPrice })} /></Field>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{PRICES.map((p) => <button key={p} className={`chip ${v.dayPrice === p ? 'chip-active' : ''}`} onClick={() => set({ dayPrice: p })}>{formatMoney(p)}</button>)}</div>
              </div>
            </div>
          </div>
        ) : modelId ? m && (
          <div className="flex items-center gap-3 rounded-lg bg-mist p-3"><Thumb model={m} size={40} /><div><b>{m.name}</b><div className="text-[12.5px] text-muted">{m.code} · {formatMoney(m.rates.day)} / ngày</div></div></div>
        ) : (
          <div>
            <input className="input" aria-label="Tìm mẫu" placeholder="Tìm mẫu theo tên hoặc mã…" value={find} onChange={(e) => setFind(e.target.value)} />
            <div className="mt-2 max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line">{list.map((x) => <button key={x.id} aria-pressed={v.modelId === x.id} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] ${v.modelId === x.id ? 'bg-brand-soft' : 'hover:bg-mist'}`} onClick={() => set({ modelId: x.id, color: lastColor(x.id) })}><Thumb model={x} size={28} /><span className="min-w-0 flex-1"><b>{x.name}</b><span className="block text-[12px] text-muted">{x.code} · {formatMoney(x.rates.day)} / ngày</span></span>{v.modelId === x.id && <Check size={16} className="text-brand" />}</button>)}{!list.length && <p className="px-3 py-4 text-center text-[13px] text-muted">Không có mẫu nào khớp.</p>}</div>
          </div>
        )}

        {mode === 'new' && (
          <div>
            <span className="label">Loại</span>
            <div className="flex flex-wrap gap-1.5">
              {cats.map((c) => <button key={c} className={`chip ${!newCat && v.category === c ? 'chip-active' : ''}`} onClick={() => { setNewCat(false); set({ category: c }); }}>{c}</button>)}
              {cats.length > 0 && <button className={`chip ${newCat ? 'chip-active' : ''}`} onClick={() => { setNewCat(true); set({ category: '' }); }}><Plus size={13} /> Loại khác</button>}
              {newCat && <input className="input input-sm w-44" aria-label="Tên loại" placeholder="VD: Áo dài" value={v.category} onChange={(e) => set({ category: e.target.value })} />}
            </div>
          </div>
        )}

        <div>
          <span className="label">Size và số lượng</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {sizes.map((s) => { const n = qty[s] ?? 0; return (
              <div key={s} className={`flex items-center justify-between rounded-lg border px-2 py-1.5 ${n ? 'border-brand bg-brand-soft' : 'border-line-strong'}`}>
                <button className="min-w-0 flex-1 truncate py-1 text-left text-[13.5px] font-semibold" aria-label={`Thêm size ${s}`} onClick={() => step(s, 1)}>{s}{have(s) > 0 && <span className="ml-1 text-[11.5px] font-normal text-muted">đang có {have(s)}</span>}</button>
                <div className="flex items-center">{n > 0 && <><button className="btn-icon h-8 w-8" aria-label={`Bớt size ${s}`} onClick={() => step(s, -1)}><Minus size={14} /></button><b className="w-6 text-center tabular-nums">{n}</b></>}<button className="btn-icon h-8 w-8 text-brand" aria-label={`Tăng size ${s}`} onClick={() => step(s, 1)}><Plus size={14} /></button></div>
              </div>); })}
            <div className="flex items-center gap-1"><input className="input" aria-label="Size khác" placeholder="Size khác" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addCustom(); }} /><button className="btn-icon shrink-0" aria-label="Thêm size khác" onClick={addCustom}><Plus size={16} /></button></div>
          </div>
        </div>

        <div className={home.branches.length > 1 ? 'grid gap-3 sm:grid-cols-2' : ''}>
          <div>
            <Field label="Màu"><input className="input" placeholder="Có thể để trống" value={v.color} onChange={(e) => set({ color: e.target.value })} /></Field>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{COLORS.map((c) => <button key={c} className={`chip ${v.color === c ? 'chip-active' : ''}`} onClick={() => set({ color: v.color === c ? '' : c })}>{c}</button>)}</div>
          </div>
          {home.branches.length > 1 && <Field label="Để tại chi nhánh"><select className="input" value={v.branchId} onChange={(e) => set({ branchId: e.target.value })}>{home.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
        </div>

        <div className="border-t border-line pt-3">
          <button className="flex items-center gap-1.5 text-[13px] font-medium text-brand" aria-expanded={more} onClick={() => setMore(!more)}><ChevronDown size={15} className={more ? 'rotate-180' : ''} /> Thêm chi tiết: {mode === 'new' ? 'tiền cọc, giá trị món, giá mua, phụ kiện' : 'giá mua'}</button>
          {more && <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {mode === 'new' && <><Field label="Cọc bảo đảm mỗi món"><NumInput value={v.securityDeposit} onChange={(securityDeposit) => set({ securityDeposit })} /></Field><Field label="Giá đền nếu mất"><NumInput value={v.replacementValue} onChange={(replacementValue) => set({ replacementValue })} /></Field></>}
            <Field label="Giá mua mỗi món"><NumInput value={v.purchaseCost} onChange={(purchaseCost) => set({ purchaseCost })} /></Field>
            {mode === 'new' && <div className="sm:col-span-3"><Field label="Phụ kiện đi kèm, cách nhau bằng dấu phẩy"><input className="input" placeholder="VD: Mấn, quần lụa" value={v.accessories} onChange={(e) => set({ accessories: e.target.value })} /></Field></div>}
          </div>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
        <span className="mr-auto text-[12.5px] text-muted">{sample ? <>Mã tự tạo, bắt đầu từ <b className="text-ink">{sample}</b></> : 'Mã món và tem QR được tạo tự động.'}</span>
        <button className="btn btn-secondary" onClick={onClose}>Đóng</button>
        <button className="btn btn-primary" onClick={() => void save()}><Check size={15} /> {total ? `Thêm ${total} món` : 'Thêm món'}</button>
      </div>
    </Modal>
  );
}
