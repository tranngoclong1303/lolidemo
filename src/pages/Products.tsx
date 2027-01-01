import { useMemo, useState } from 'react';
import { Plus, Search, Download, Upload, Pencil, Eye, EyeOff, Package, Tags, Trash2 } from 'lucide-react';
import { useStore } from '../app/store';
import { Modal, EmptyState, Pagination, toast, ConfirmDialog } from '../components/ui';
import { formatMoney } from '../lib/format';
import { downloadCsv, pickCsvFile, parseCsv } from '../lib/csv';
import { PRODUCT_STATUS, productStock, variantSummary, categoryName } from '../domain/rules';
import { categoriesFor, industryOf } from '../domain/catalog';
import { can } from '../domain/permissions';
import type { Product } from '../domain/types';
import { Link } from 'react-router-dom';
import { ProductThumb } from '../components/ProductThumb';
import { DeleteProduct } from '../components/DeleteProduct';

const PAGE_SIZE = 12;

interface FormState {
  id?: string;
  sku: string; name: string; categoryId: string; brandId: string; unit: string;
  costPrice: string; price: string; industry: Product['industry']; description: string;
  volume: string; ingredients: string; expiryRequired: boolean; shelfLife: string;
  status: Product['status']; isService: boolean; minStock: string; barcode: string;
}

export default function Products() {
  const { db, run, currentUser } = useStore();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('');
  const [industry, setIndustry] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmHide, setConfirmHide] = useState<Product | null>(null);
  const [removing, setRemoving] = useState<Product | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{ name: string; sku: string; price: number; cost: number; unit: string; industry: string }[]>([]);

  const canCreate = can(db, currentUser, 'products', 'create');
  const canEdit = can(db, currentUser, 'products', 'update');
  const canCost = can(db, currentUser, 'products', 'view_cost');
  const live = useMemo(() => db.products.filter((p) => !p.deletedAt), [db.products]);
  const canDelete = can(db, currentUser, 'products', 'delete');
  const canIo = can(db, currentUser, 'products', 'export');

  const emptyForm = (): FormState => ({
    sku: '', name: '', categoryId: categoriesFor(db, db.settings.industry)[0]?.id ?? '', brandId: '', unit: industryOf(db, db.settings.industry).defaultUnits[0] ?? 'Cái',
    costPrice: '', price: '', industry: db.settings.industry, description: '', volume: '', ingredients: '',
    expiryRequired: false, shelfLife: '', status: 'active', isService: false, minStock: '10', barcode: '',
  });
  const [form, setForm] = useState<FormState>(emptyForm);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return live
      .filter((p) => (!cat || p.categoryId === cat) && (!industry || p.industry === industry) && (!statusFilter || p.status === statusFilter))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [live, query, cat, industry, statusFilter]);

  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openNew = () => { setForm(emptyForm()); setFormOpen(true); };
  const openEdit = (p: Product) => {
    setForm({
      id: p.id, sku: p.sku, name: p.name, categoryId: p.categoryId, brandId: p.brandId ?? '', unit: p.unit,
      costPrice: String(p.costPrice), price: String(p.price), industry: p.industry, description: p.description,
      volume: p.volume ?? '', ingredients: p.ingredients ?? '', expiryRequired: Boolean(p.expiryRequired),
      shelfLife: p.shelfLife ?? '', status: p.status, isService: Boolean(p.isService), minStock: String(p.minStock ?? 10), barcode: p.barcode,
    });
    setFormOpen(true);
  };

  const saveForm = async () => {
    if (!form.name.trim() || !form.sku.trim()) { toast('Nhập tên và mã SKU.', 'err'); return; }
    if (form.price === '' || form.costPrice === '') { toast('Nhập giá bán và giá vốn.', 'err'); return; }
    const dup = live.find((p) => p.sku.toLowerCase() === form.sku.trim().toLowerCase() && p.id !== form.id);
    if (dup) { toast(`Mã SKU "${form.sku}" đã tồn tại.`, 'err'); return; }
    const ok = await run('product.save', {
      id: form.id, sku: form.sku, name: form.name, categoryId: form.categoryId, brandId: form.brandId || undefined, unit: form.unit, costPrice: parseInt(form.costPrice, 10) || 0, price: parseInt(form.price, 10) || 0,
      industry: form.industry, description: form.description, volume: form.volume, ingredients: form.ingredients, expiryRequired: form.expiryRequired, shelfLife: form.shelfLife, status: form.status, isService: form.isService,
      minStock: parseInt(form.minStock, 10) || 0, barcode: form.barcode,
    }, form.id ? 'Đã cập nhật sản phẩm.' : 'Đã thêm sản phẩm mới.');
    if (ok) setFormOpen(false);
  };

  const hideProduct = (p: Product) => void run('product.toggle', { id: p.id }, p.status === 'active' ? 'Đã ẩn sản phẩm.' : 'Đã mở lại sản phẩm.');

  const doExport = () => {
    downloadCsv(`san-pham-${db.settings.demoDate}`, [
      ['SKU', 'Mã vạch', 'Tên', 'Danh mục', 'Ngành', 'Đơn vị', 'Giá vốn', 'Giá bán', 'Tồn', 'Trạng thái'],
      ...filtered.map((p) => [p.sku, p.barcode, p.name, categoryName(db, p.categoryId), industryOf(db, p.industry).name, p.unit, p.costPrice, p.price, productStock(db, p.id), p.status === 'active' ? 'Đang bán' : 'Đã ẩn']),
    ]);
  };

  const doImportFile = (text: string) => {
    const rows = parseCsv(text);
    if (rows.length < 2) { toast('File trống hoặc thiếu dòng dữ liệu.', 'err'); return; }
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const idx = (keys: string[]) => header.findIndex((h) => keys.some((k) => h.includes(k)));
    const iName = idx(['tên', 'name']);
    const iSku = idx(['sku', 'mã hàng']);
    const iPrice = idx(['giá bán', 'price']);
    const iCost = idx(['giá vốn', 'cost']);
    const iUnit = idx(['đơn vị', 'unit']);
    const iIndustry = idx(['ngành', 'industry']);
    if (iName < 0) { toast('Thiếu cột "Tên" trong file.', 'err'); return; }
    const preview = rows.slice(1).map((r) => ({
      name: r[iName]?.trim() ?? '', sku: iSku >= 0 ? r[iSku]?.trim() ?? '' : '',
      price: iPrice >= 0 ? parseInt(r[iPrice]?.replace(/[^\d]/g, '') ?? '0', 10) || 0 : 0,
      cost: iCost >= 0 ? parseInt(r[iCost]?.replace(/[^\d]/g, '') ?? '0', 10) || 0 : 0,
      unit: iUnit >= 0 ? r[iUnit]?.trim() || 'Cái' : 'Cái',
      industry: iIndustry >= 0 ? r[iIndustry]?.trim() || 'general' : 'general',
    })).filter((x) => x.name);
    if (!preview.length) { toast('Không đọc được dòng dữ liệu hợp lệ.', 'err'); return; }
    setImportPreview(preview);
    setImportOpen(true);
  };

  const commitImport = async () => {
    if (!await run('product.import', { rows: importPreview }, `Đã thêm ${importPreview.length} sản phẩm.`)) return;
    setImportOpen(false);
    setImportPreview([]);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Sản phẩm</h1>
          <p className="text-[13px] text-muted">{live.length} sản phẩm · {db.variants.filter((v) => live.some((p) => p.id === v.productId)).length} biến thể</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(db, currentUser, 'admin', 'update') && <Link className="btn btn-secondary btn-sm" to="/settings?tab=catalog"><Tags size={14} /> Ngành hàng & danh mục</Link>}
          {canIo && <button className="btn btn-secondary btn-sm" onClick={doExport}><Download size={14} /> Xuất CSV</button>}
          {canIo && canCreate && <button className="btn btn-secondary btn-sm" onClick={() => pickCsvFile((t) => doImportFile(t))}><Upload size={14} /> Nhập CSV</button>}
          {canCreate && <button className="btn btn-primary btn-sm" onClick={openNew}><Plus size={15} /> Thêm sản phẩm</button>}
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          <div className="relative min-w-[180px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input input-sm pl-8" placeholder="Tìm tên, SKU, mã vạch…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
          </div>
          <select className="input input-sm w-auto" value={industry} onChange={(e) => { setIndustry(e.target.value); if (cat && !categoriesFor(db, e.target.value).some((c) => c.id === cat)) setCat(''); setPage(1); }}>
            <option value="">Mọi ngành hàng</option>
            {db.industries.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <select className="input input-sm w-auto" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }}>
            <option value="">Mọi danh mục</option>
            {categoriesFor(db, industry).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input input-sm w-auto" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Mọi trạng thái</option>
            <option value="active">Đang bán</option>
            <option value="hidden">Đã ẩn</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={<Package size={22} />} title="Không có sản phẩm khớp bộ lọc" hint="Thử xóa từ khóa hoặc thêm sản phẩm mới." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Sản phẩm</th><th>Danh mục</th><th>Biến thể</th><th className="text-right">Tồn</th>
                    {canCost && <th className="text-right">Giá vốn</th>}<th className="text-right">Giá bán</th><th>Trạng thái</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((p) => {
                    const variants = db.variants.filter((v) => v.productId === p.id);
                    const stock = productStock(db, p.id);
                    const st = PRODUCT_STATUS[p.status];
                    return (
                      <tr key={p.id}>
                        <td>
                          <Link to={`/products/${p.id}`} className="flex items-center gap-3">
                            <ProductThumb product={p} size={44} />
                            <span><span className="font-medium hover:text-brand">{p.name}</span>
                              <span className="block text-[11px] text-muted">{p.sku} · {p.barcode} · {p.unit}</span></span>
                          </Link>
                        </td>
                        <td className="whitespace-nowrap text-[12.5px]">{categoryName(db, p.categoryId)}</td>
                        <td className="whitespace-nowrap text-[12.5px]">{variantSummary(variants) || '—'}</td>
                        <td className={`num font-medium ${stock <= (p.minStock ?? 10) ? 'text-warn' : ''}`}>{stock}</td>
                        {canCost && <td className="num text-muted">{formatMoney(p.costPrice)}</td>}
                        <td className="num font-semibold">{formatMoney(p.price)}</td>
                        <td><span className={`badge ${st.badge}`}>{st.label}</span></td>
                        <td>
                          <div className="flex justify-end gap-0.5">
                            {canEdit && <button className="btn-icon h-8 w-8" onClick={() => openEdit(p)} aria-label={`Sửa ${p.name}`} title="Sửa"><Pencil size={14} /></button>}
                            {canDelete && <>
                              <button className="btn-icon h-8 w-8" onClick={() => setConfirmHide(p)} aria-label={`${p.status === 'active' ? 'Ẩn' : 'Mở lại'} ${p.name}`} title={p.status === 'active' ? 'Ẩn khỏi bán hàng' : 'Mở bán lại'}>{p.status === 'active' ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                              <button className="btn-icon h-8 w-8 text-danger" onClick={() => setRemoving(p)} aria-label={`Xóa ${p.name}`} title="Xóa sản phẩm"><Trash2 size={14} /></button>
                            </>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageCount={pageCount} onChange={setPage} />
          </>
        )}
      </div>

      {/* Form sản phẩm */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={form.id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'} wide>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Tên sản phẩm *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Mã SKU *</label><input className="input" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
          <div><label className="label">Mã vạch</label><input className="input" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="Để trống để sinh tự động" /></div>
          <div>
            <label className="label">Ngành hàng</label>
            <select className="input" value={form.industry} onChange={(e) => { const fit = categoriesFor(db, e.target.value); setForm({ ...form, industry: e.target.value, categoryId: fit.some((c) => c.id === form.categoryId) ? form.categoryId : fit[0]?.id ?? '' }); }}>
              {db.industries.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Danh mục</label>
            <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">Chưa phân loại</option>
              {db.categories.filter((c) => !c.industry || c.industry === form.industry || c.id === form.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Thương hiệu</label>
            <select className="input" value={form.brandId} onChange={(e) => setForm({ ...form, brandId: e.target.value })}>
              <option value="">— Không chọn —</option>
              {db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div><label className="label">Đơn vị tính</label><input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
          <div><label className="label">Giá vốn (₫) *</label><input className="input" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value.replace(/[^\d]/g, '') })} inputMode="numeric" /></div>
          <div><label className="label">Giá bán (₫) *</label><input className="input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d]/g, '') })} inputMode="numeric" /></div>
          <div><label className="label">Tồn tối thiểu (cảnh báo)</label><input className="input" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value.replace(/[^\d]/g, '') })} inputMode="numeric" /></div>
          <div className="sm:col-span-2"><label className="label">Mô tả</label><textarea className="input min-h-16" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          {(industryOf(db, form.industry).fields.volume || industryOf(db, form.industry).fields.ingredients) && (
            <>
              <div><label className="label">{industryOf(db, form.industry).fields.volume ?? 'Dung tích / quy cách'}</label><input className="input" value={form.volume} onChange={(e) => setForm({ ...form, volume: e.target.value })} /></div>
              <div><label className="label">{industryOf(db, form.industry).fields.ingredients ?? 'Thành phần'}</label><input className="input" value={form.ingredients} onChange={(e) => setForm({ ...form, ingredients: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
                <input type="checkbox" checked={form.expiryRequired} onChange={(e) => setForm({ ...form, expiryRequired: e.target.checked })} />
                Theo dõi lô & hạn sử dụng cho sản phẩm này
              </label>
              {form.expiryRequired && <div><label className="label">Hạn sử dụng (ghi trên bao bì)</label><input className="input" value={form.shelfLife} onChange={(e) => setForm({ ...form, shelfLife: e.target.value })} placeholder="VD: 24 tháng" /></div>}
            </>
          )}
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={form.isService} onChange={(e) => setForm({ ...form, isService: e.target.checked })} /> Dịch vụ (không theo dõi tồn kho)
          </label>
          <div>
            <label className="label">Trạng thái</label>
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Product['status'] })}>
              <option value="active">Đang bán</option>
              <option value="hidden">Đã ẩn</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button className="btn btn-secondary" onClick={() => setFormOpen(false)}>Đóng</button>
            <button className="btn btn-primary" onClick={() => void saveForm()}>{form.id ? 'Lưu thay đổi' : 'Thêm sản phẩm'}</button>
          </div>
        </div>
      </Modal>

      {removing && <DeleteProduct product={removing} onClose={() => setRemoving(null)} />}

      {/* Xác nhận ẩn */}
      <ConfirmDialog open={confirmHide !== null} onClose={() => setConfirmHide(null)}
        onConfirm={() => confirmHide && hideProduct(confirmHide)}
        title={confirmHide?.status === 'active' ? 'Ẩn sản phẩm?' : 'Mở lại sản phẩm?'}
        message={confirmHide?.status === 'active'
          ? `Sản phẩm "${confirmHide?.name}" sẽ không hiển thị khi bán nhưng vẫn giữ nguyên dữ liệu tồn kho và lịch sử.`
          : `Sản phẩm "${confirmHide?.name}" sẽ hiển thị lại khi bán.`}
        confirmLabel={confirmHide?.status === 'active' ? 'Ẩn sản phẩm' : 'Mở lại'}
        danger={confirmHide?.status === 'active'} />

      {/* Xác nhận import */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title={`Xem trước import — ${importPreview.length} dòng`} wide>
        <div className="max-h-72 overflow-y-auto">
          <table className="tbl">
            <thead><tr><th>#</th><th>Tên</th><th>SKU</th><th className="text-right">Giá vốn</th><th className="text-right">Giá bán</th><th>Đơn vị</th></tr></thead>
            <tbody>
              {importPreview.slice(0, 50).map((r, i) => (
                <tr key={i}><td>{i + 1}</td><td>{r.name}</td><td>{r.sku || '(tự sinh)'}</td><td className="num">{formatMoney(r.cost)}</td><td className="num">{formatMoney(r.price)}</td><td>{r.unit}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button className="btn btn-secondary" onClick={() => setImportOpen(false)}>Hủy</button>
          <button className="btn btn-primary" onClick={() => void commitImport()}>Thêm {importPreview.length} sản phẩm</button>
        </div>
      </Modal>
    </div>
  );
}
