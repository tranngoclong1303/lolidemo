import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useStore } from '../app/store';
import { ProductThumb } from '../components/ProductThumb';
import { EmptyState, Modal, toast, useConfirm } from '../components/ui';
import { DeleteProduct } from '../components/DeleteProduct';
import { industryOf } from '../domain/catalog';
import { can } from '../domain/permissions';
import { PRODUCT_STATUS, categoryName, productStock, totalStock, variantSummary } from '../domain/rules';
import type { Product, Variant } from '../domain/types';
import { formatMoney } from '../lib/format';
import { shrinkImage } from '../lib/image';

const SIZE = 'Kích cỡ';
const COLOR = 'Màu sắc';
const MAX_IMAGES = 8;
const SWATCH: Record<string, string> = { trắng: '#ffffff', đen: '#1b1b1b', be: '#e3d2b4', đỏ: '#c0322b', hồng: '#ef9bb5', vàng: '#e8b93a', cam: '#e6842a', nâu: '#7b5236', xám: '#9aa3af', tím: '#7d55b0', 'xanh dương': '#2563c9', 'xanh lá': '#2f9254', 'xanh than': '#1f2d4d' };

export default function ProductDetail() {
  const { id = '' } = useParams();
  const { db, run, currentUser } = useStore();
  const nav = useNavigate();
  const [removing, setRemoving] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<string>();
  const [edit, setEdit] = useState<Variant | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, confirmNode } = useConfirm();
  const p = db.products.find((x) => x.id === id && !x.deletedAt);
  if (!p) return <div className="p-6"><EmptyState title="Không tìm thấy sản phẩm" action={<Link className="btn btn-secondary btn-sm" to="/products">Danh sách sản phẩm</Link>} /></div>;

  const canEdit = can(db, currentUser, 'products', 'update');
  const canCost = can(db, currentUser, 'products', 'view_cost');
  const all = db.variants.filter((v) => v.productId === p.id).sort((a, b) => a.sortOrder - b.sortOrder);
  const active = all.filter((v) => v.status === 'active');
  const order = (k: string) => (k === SIZE ? 0 : k === COLOR ? 1 : 2);
  const axes = [...new Set(active.flatMap((v) => Object.keys(v.attributes)))].sort((a, b) => order(a) - order(b));
  const matches = (v: Variant, sel: Record<string, string>) => Object.entries(sel).every(([k, x]) => v.attributes[k] === x);
  const variant = axes.length && axes.every((a) => picked[a]) ? active.find((v) => matches(v, picked)) : undefined;
  const images = p.images ?? (p.image ? [p.image] : []);
  const main = shown && (images.includes(shown) || all.some((v) => v.image === shown)) ? shown : variant?.image ?? p.image;
  const stock = variant ? totalStock(db, p.id, variant.id) : productStock(db, p.id);
  const prices = active.map((v) => v.price);
  const range = prices.length && Math.min(...prices) !== Math.max(...prices) ? `${formatMoney(Math.min(...prices))} – ${formatMoney(Math.max(...prices))}` : formatMoney(prices[0] ?? p.price);

  const setImages = (images: string[], main: string | undefined, ok: string) => run('product.images', { id: p.id, images, main }, ok);
  const upload = async (files: FileList | null) => {
    const list = [...(files ?? [])];
    if (!list.length) return;
    const room = MAX_IMAGES - images.length;
    if (list.length > room) toast(`Mỗi sản phẩm tối đa ${MAX_IMAGES} ảnh, chỉ thêm ${room} ảnh đầu.`, 'err');
    setBusy(true);
    try {
      const added = await Promise.all(list.slice(0, room).map((f) => shrinkImage(f, 720)));
      if (added.length) {
        if (await setImages([...images, ...added], p.image ?? added[0], `Đã thêm ${added.length} ảnh.`)) setShown(added[0]);
      }
    } catch { toast('Không đọc được ảnh. Hãy dùng ảnh JPG, PNG hoặc WebP.', 'err'); } finally { setBusy(false); }
  };
  const pick = (axis: string, value: string) => {
    setShown(undefined);
    if (picked[axis] === value) { const { [axis]: _drop, ...rest } = picked; void _drop; setPicked(rest); return; }
    // Bỏ các lựa chọn khác không đi cùng giá trị mới
    let next: Record<string, string> = { ...picked, [axis]: value };
    if (!active.some((v) => matches(v, next))) next = { [axis]: value };
    setPicked(next);
  };
  const info: [string, string][] = [['Danh mục', categoryName(db, p.categoryId)], ['Thương hiệu', db.brands.find((b) => b.id === p.brandId)?.name ?? '—'], ['Ngành hàng', industryOf(db, p.industry).name], ['Đơn vị', p.unit], ['Mã SKU', variant?.sku ?? p.sku], ['Mã vạch', variant?.barcode ?? p.barcode], ...(canCost ? [['Giá vốn', formatMoney(variant?.costPrice ?? p.costPrice)] as [string, string]] : []), ...(p.volume ? [['Quy cách', p.volume] as [string, string]] : [])];

  return (
    <div className="mx-auto max-w-[1200px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex items-center justify-between"><Link className="btn btn-ghost btn-sm" to="/products"><ArrowLeft size={14} /> Danh sách sản phẩm</Link>{can(db, currentUser, 'products', 'delete') && <button className="btn btn-ghost btn-sm text-danger" onClick={() => setRemoving(true)}><Trash2 size={14} /> Xóa sản phẩm</button>}</div>
      <div className="card card-pad grid gap-6 md:grid-cols-[minmax(0,400px)_1fr]">
        <div>
          <ProductThumb product={p} src={main} />
          <div className="mt-2 flex flex-wrap gap-2">
            {images.map((src, i) => <div key={i} className="relative"><button onClick={() => setShown(src)} aria-label={`Xem ảnh ${i + 1}`} className={`block rounded-lg ${main === src ? 'ring-2 ring-brand' : ''}`}><ProductThumb product={p} src={src} size={64} /></button>{p.image === src && <span className="absolute bottom-0.5 left-0.5 rounded bg-brand px-1 text-[9.5px] font-semibold text-white">Đại diện</span>}</div>)}
            {canEdit && images.length < MAX_IMAGES && <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-line-strong text-[10.5px] text-muted focus-within:border-brand hover:border-brand hover:text-brand"><ImagePlus size={18} />{busy ? 'Đang tải…' : 'Tải ảnh'}<input type="file" accept="image/*" multiple disabled={busy} aria-label="Tải ảnh sản phẩm" className="sr-only" onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} /></label>}
          </div>
          {canEdit && main && images.includes(main) && <div className="mt-2 flex gap-2">
            {p.image !== main && <button className="btn btn-secondary btn-sm" onClick={() => void setImages(images, main, 'Đã đổi ảnh đại diện.')}><Star size={14} /> Đặt làm đại diện</button>}
            <button className="btn btn-ghost btn-sm text-danger" onClick={() => confirm({ title: 'Xóa ảnh này?', message: 'Ảnh sẽ bị gỡ khỏi sản phẩm.', confirmLabel: 'Xóa ảnh', danger: true, onOk: () => { const rest = images.filter((s) => s !== main); void setImages(rest, p.image === main ? rest[0] : p.image, 'Đã xóa ảnh.'); setShown(undefined); } })}><Trash2 size={14} /> Xóa ảnh</button>
          </div>}
          {!canEdit && <p className="mt-2 text-[12px] text-muted">Tài khoản của bạn không có quyền sửa ảnh sản phẩm.</p>}
        </div>
        <div>
          <span className={`badge ${PRODUCT_STATUS[p.status].badge}`}>{PRODUCT_STATUS[p.status].label}</span>
          <h1 className="mt-1.5 text-xl font-semibold sm:text-2xl">{p.name}</h1>
          <div className="mt-1 text-2xl font-bold text-brand">{variant ? formatMoney(variant.price) : range}</div>
          {axes.map((axis) => { const values = [...new Set(active.map((v) => v.attributes[axis]).filter(Boolean))]; return (
            <div key={axis} className="mt-4"><div className="mb-1.5 text-[13px]"><span className="text-muted">{axis === SIZE ? 'Size' : axis}:</span> <b>{picked[axis] ?? 'chưa chọn'}</b></div>
              <div className="flex flex-wrap gap-2">{values.map((x) => { const rest = Object.fromEntries(Object.entries(picked).filter(([k]) => k !== axis)); const fits = active.some((v) => v.attributes[axis] === x && matches(v, rest)); const on = picked[axis] === x; return (
                <button key={x} aria-pressed={on} title={fits ? undefined : 'Không có với lựa chọn hiện tại, bấm để chọn lại'} onClick={() => pick(axis, x)} className={`flex min-w-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium ${on ? 'border-brand bg-brand-soft text-brand-dark ring-1 ring-brand' : 'border-line-strong hover:border-brand'} ${fits ? '' : 'border-dashed text-muted line-through opacity-60'}`}>{axis === COLOR && SWATCH[x.toLowerCase()] && <i className="h-4 w-4 rounded-full border border-line-strong" style={{ background: SWATCH[x.toLowerCase()] }} />}{x}</button>); })}</div></div>); })}
          <div className="mt-4 rounded-xl bg-mist p-3 text-[13px]">{p.isService ? 'Dịch vụ, không theo dõi tồn kho.' : <><b className={stock ? 'text-positive' : 'text-danger'}>{stock ? `Còn ${stock} ${p.unit.toLowerCase()}` : 'Hết hàng'}</b>{axes.length > 0 && <span className="text-muted"> · {variant ? variant.label : 'tổng mọi biến thể, chọn đủ thuộc tính để xem từng loại'}</span>}<div className="mt-1 flex flex-wrap gap-x-4 text-[12.5px] text-muted">{db.warehouses.filter((w) => !w.deleted).map((w) => <span key={w.id}>{w.name}: {db.stockLevels.filter((s) => s.productId === p.id && s.warehouseId === w.id && (!variant || s.variantId === variant.id)).reduce((a, s) => a + s.quantity, 0)}</span>)}</div></>}</div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3">{info.map(([k, v]) => <div key={k}><dt className="text-[11.5px] text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
          {p.description && <p className="mt-4 text-[13px] text-ink-2">{p.description}</p>}
        </div>
      </div>
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3"><h2 className="section-title">Biến thể{all.length > 0 && ` · ${variantSummary(all)}`}</h2>{canEdit && !p.isService && <button className="btn btn-secondary btn-sm" onClick={() => setEdit('new')}><Plus size={14} /> Thêm biến thể</button>}</div>
        {all.length === 0 ? <p className="px-4 pb-4 text-[13px] text-muted">Sản phẩm chưa có biến thể size, màu.</p> : <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Biến thể</th><th>SKU</th><th className="text-right">Tồn</th>{canCost && <th className="text-right">Giá vốn</th>}<th className="text-right">Giá bán</th><th>Trạng thái</th><th></th></tr></thead><tbody>{all.map((v) => <tr key={v.id} className={variant?.id === v.id ? 'bg-brand-soft/60' : ''}><td><button className="flex items-center gap-2.5 text-left" disabled={v.status !== 'active'} onClick={() => { setPicked(v.attributes); setShown(undefined); }}><ProductThumb product={p} variant={v} size={36} /><b>{v.label}</b></button></td><td>{v.sku}</td><td className="num">{totalStock(db, p.id, v.id)}</td>{canCost && <td className="num">{formatMoney(v.costPrice)}</td>}<td className="num font-semibold">{formatMoney(v.price)}</td><td><span className={`badge ${PRODUCT_STATUS[v.status].badge}`}>{PRODUCT_STATUS[v.status].label}</span></td><td className="text-right">{canEdit && <button className="btn-icon" aria-label={`Sửa ${v.label}`} onClick={() => setEdit(v)}><Pencil size={14} /></button>}</td></tr>)}</tbody></table></div>}
      </div>
      {edit && <VariantForm product={p} initial={edit === 'new' ? undefined : edit} count={all.length} onClose={() => setEdit(null)} />}
      {removing && <DeleteProduct product={p} onClose={() => setRemoving(false)} onDeleted={() => nav('/products')} />}
      {confirmNode}
    </div>
  );
}

function VariantForm({ product: p, initial, count, onClose }: { product: Product; initial?: Variant; count: number; onClose: () => void }) {
  const { db, run } = useStore();
  const [v, setV] = useState({ size: initial?.attributes[SIZE] ?? '', color: initial?.attributes[COLOR] ?? '', sku: initial?.sku ?? `${p.sku}-${String(count + 1).padStart(2, '0')}`, price: initial?.price ?? p.price, costPrice: initial?.costPrice ?? p.costPrice, status: initial?.status ?? 'active' as Variant['status'], image: initial?.image });
  const others = Object.entries(initial?.attributes ?? {}).filter(([k]) => k !== SIZE && k !== COLOR);
  const baseStock = initial || count ? 0 : productStock(db, p.id);
  const opts = (name: string) => db.attributes.find((a) => a.name === name)?.values ?? [];
  const money = (s: string) => parseInt(s.replace(/\D/g, ''), 10) || 0;
  const save = async () => {
    const attributes: Record<string, string> = { ...(v.size.trim() ? { [SIZE]: v.size.trim() } : {}), ...(v.color.trim() ? { [COLOR]: v.color.trim() } : {}), ...Object.fromEntries(others) };
    const key = (a: Record<string, string>) => JSON.stringify(Object.entries(a).map(([k, x]) => [k, x.toLowerCase()]).sort());
    if (!Object.keys(attributes).length) { toast('Nhập size hoặc màu.', 'err'); return; }
    if (!v.sku.trim()) { toast('Nhập mã SKU.', 'err'); return; }
    if (db.variants.some((x) => x.productId === p.id && x.id !== initial?.id && key(x.attributes) === key(attributes))) { toast('Biến thể size, màu này đã có.', 'err'); return; }
    if (await run('variant.save', { id: initial?.id, productId: p.id, size: v.size, color: v.color, sku: v.sku, price: v.price, costPrice: v.costPrice, status: v.status, image: v.image }, 'Đã lưu biến thể.')) onClose();
  };
  return <Modal open onClose={onClose} title={initial ? `Sửa ${initial.label}` : 'Thêm biến thể'}>
    <datalist id="sizes">{opts(SIZE).map((x) => <option key={x} value={x} />)}</datalist><datalist id="colors">{opts(COLOR).map((x) => <option key={x} value={x} />)}</datalist>
    <div className="grid gap-3 sm:grid-cols-2">
      <label><span className="label">Size</span><input className="input" list="sizes" value={v.size} onChange={(e) => setV({ ...v, size: e.target.value })} /></label><label><span className="label">Màu sắc</span><input className="input" list="colors" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} /></label>
      <label><span className="label">Giá bán</span><input className="input" inputMode="numeric" value={v.price.toLocaleString('vi-VN')} onChange={(e) => setV({ ...v, price: money(e.target.value) })} /></label><label><span className="label">Giá vốn</span><input className="input" inputMode="numeric" value={v.costPrice.toLocaleString('vi-VN')} onChange={(e) => setV({ ...v, costPrice: money(e.target.value) })} /></label>
      <label><span className="label">Mã SKU</span><input className="input" value={v.sku} onChange={(e) => setV({ ...v, sku: e.target.value })} /></label><label><span className="label">Trạng thái</span><select className="input" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Variant['status'] })}><option value="active">Đang bán</option><option value="hidden">Đã ẩn</option></select></label>
      <div className="flex items-center gap-3 sm:col-span-2"><ProductThumb product={p} src={v.image} size={56} /><label className="btn btn-secondary btn-sm"><ImagePlus size={14} /> Ảnh riêng của biến thể<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) shrinkImage(f, 720).then((image) => setV((x) => ({ ...x, image }))).catch(() => toast('Không đọc được ảnh.', 'err')); e.target.value = ''; }} /></label>{v.image && <button className="btn btn-ghost btn-sm" onClick={() => setV({ ...v, image: undefined })}>Bỏ ảnh</button>}</div>
    </div>
    {baseStock > 0 && <p className="mt-3 text-[12.5px] text-muted">{baseStock} {p.unit.toLowerCase()} đang tồn sẽ được chuyển sang biến thể đầu tiên này.</p>}
    <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Đóng</button><button className="btn btn-primary" onClick={() => void save()}>Lưu biến thể</button></div>
  </Modal>;
}
