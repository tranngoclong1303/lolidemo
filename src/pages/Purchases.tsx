import { useMemo, useState } from 'react';
import { Plus, Truck, Download, Banknote, PackageCheck, RotateCcw } from 'lucide-react';
import { useHome, useStore } from '../app/store';
import { Modal, EmptyState, toast, ConfirmDialog } from '../components/ui';
import { formatMoney } from '../lib/format';
import { formatDateVN } from '../lib/date';
import { downloadCsv } from '../lib/csv';
import { supplierName, warehouseName, branchName } from '../domain/rules';
import { purchaseOutstanding, supplierDebtReport } from '../domain/reports';
import { can } from '../domain/permissions';
import type { PaymentMethod, Purchase } from '../domain/types';

const STATUS: Record<Purchase['status'], { label: string; badge: string }> = {
  draft: { label: 'Nháp', badge: 'badge-gray' },
  ordered: { label: 'Đặt hàng', badge: 'badge-blue' },
  received: { label: 'Đã nhận hàng', badge: 'badge-green' },
  cancelled: { label: 'Đã hủy', badge: 'badge-red' },
};

interface DraftLine { productId: string; variantId: string; quantity: string; unitCost: string; lotCode: string; expiryDate: string }

export default function Purchases() {
  const { db, run, currentUser } = useStore();
  const home = useHome();
  const today = db.settings.demoDate;
  const [tab, setTab] = useState<'purchases' | 'suppliers' | 'debts'>('purchases');
  const [statusFilter, setStatusFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [supplierId, setSupplierId] = useState(db.suppliers[0]?.id ?? '');
  const [warehouseId, setWarehouseId] = useState(home.warehouseId);
  const [dueDate, setDueDate] = useState(today);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ productId: '', variantId: '', quantity: '1', unitCost: '', lotCode: '', expiryDate: '' }]);
  const [payOpen, setPayOpen] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('transfer');
  const [receiveTarget, setReceiveTarget] = useState<Purchase | null>(null);
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState({ name: '', phone: '', address: '', contactName: '', email: '', taxCode: '', note: '' });
  const [returnTarget, setReturnTarget] = useState<Purchase | null>(null);
  const [returnQty, setReturnQty] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');

  const canCreate = can(db, currentUser, 'purchases', 'create');
  const canApprove = can(db, currentUser, 'purchases', 'approve');
  const canExport = can(db, currentUser, 'purchases', 'export');

  const purchases = useMemo(() => db.purchases.filter((p) => !statusFilter || p.status === statusFilter).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [db.purchases, statusFilter]);
  const debts = useMemo(() => supplierDebtReport(db), [db]);

  const draftTotal = lines.reduce((s, l) => s + (parseInt(l.quantity, 10) || 0) * (parseInt(l.unitCost, 10) || 0), 0);

  const openNew = () => {
    setSupplierId(db.suppliers[0]?.id ?? '');
    setWarehouseId(home.warehouseId);
    setDueDate(today);
    setNote('');
    setLines([{ productId: '', variantId: '', quantity: '1', unitCost: '', lotCode: '', expiryDate: '' }]);
    setFormOpen(true);
  };

  const savePurchase = async (receiveNow: boolean) => {
    if (!supplierId) { toast('Chọn nhà cung cấp.', 'err'); return; }
    const valid = lines.filter((l) => l.productId && (parseInt(l.quantity, 10) || 0) > 0 && (parseInt(l.unitCost, 10) || 0) > 0);
    if (!valid.length) { toast('Thêm ít nhất một dòng hàng có số lượng và giá nhập.', 'err'); return; }
    const ok = await run('purchase.create', {
      supplierId, warehouseId, dueDate: dueDate || undefined, note, receiveNow,
      lines: valid.map((l) => ({ productId: l.productId, variantId: l.variantId || undefined, quantity: parseInt(l.quantity, 10), unitCost: parseInt(l.unitCost, 10), lotCode: l.lotCode.trim() || undefined, expiryDate: l.expiryDate || undefined })),
    }, receiveNow ? 'Đã nhập hàng vào kho và ghi công nợ nhà cung cấp.' : 'Đã tạo đơn đặt hàng.');
    if (ok) setFormOpen(false);
  };

  const receivePurchase = (pu: Purchase) => void run('purchase.receive', { id: pu.id }, `Đã nhận hàng ${pu.code} vào kho.`);

  const paySupplier = async () => {
    if (!payOpen) return;
    const remain = purchaseOutstanding(payOpen);
    if (payAmount <= 0 || payAmount > remain) { toast(`Số tiền phải trong khoảng 1 – ${formatMoney(remain)}.`, 'err'); return; }
    if (await run('purchase.pay', { id: payOpen.id, amount: payAmount, method: payMethod }, `Đã ghi phiếu chi ${formatMoney(payAmount)} cho nhà cung cấp.`)) setPayOpen(null);
  };

  const submitReturn = async () => {
    if (!returnTarget) return;
    const items = returnTarget.lines.map((l) => ({ l, qty: returnQty[l.id] ?? 0 })).filter((x) => x.qty > 0);
    if (!items.length) { toast('Chọn số lượng hàng trả.', 'err'); return; }
    if (!returnReason.trim()) { toast('Nhập lý do trả hàng.', 'err'); return; }
    const total = items.reduce((s, x) => s + x.qty * x.l.unitCost, 0);
    if (!await run('purchase.return', { id: returnTarget.id, reason: returnReason, lines: items.map((x) => ({ lineId: x.l.id, quantity: x.qty })) }, `Đã ghi trả hàng nhà cung cấp ${formatMoney(total)} (giảm công nợ).`)) return;
    setReturnTarget(null);
    setReturnQty({});
    setReturnReason('');
  };

  const saveSupplier = async () => {
    if (!supplierForm.name.trim() || !supplierForm.phone.trim()) { toast('Nhập tên và SĐT nhà cung cấp.', 'err'); return; }
    if (!await run('supplier.create', supplierForm, 'Đã thêm nhà cung cấp.')) return;
    setSupplierFormOpen(false);
    setSupplierForm({ name: '', phone: '', address: '', contactName: '', email: '', taxCode: '', note: '' });
  };

  const doExport = () => {
    downloadCsv(`nhap-hang-${today}`, [
      ['Mã phiếu', 'Ngày', 'Nhà cung cấp', 'Kho', 'Trạng thái', 'Tạm tính', 'Phí vận chuyển', 'Tổng', 'Đã trả', 'Còn nợ', 'Ghi chú'],
      ...purchases.map((p) => [p.code, formatDateVN(p.createdAt.slice(0, 10), 'long') + '/' + p.createdAt.slice(0, 4), supplierName(db, p.supplierId), warehouseName(db, p.warehouseId), STATUS[p.status].label, p.subTotal, p.shippingFee, p.total, p.paid, purchaseOutstanding(p), p.note ?? '']),
    ]);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Mua hàng & Nhà cung cấp</h1>
          <p className="text-[13px] text-muted">Nhập hàng, trả hàng NCC, công nợ nhà cung cấp</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && <button className="btn btn-secondary btn-sm" onClick={doExport}><Download size={14} /> Xuất CSV</button>}
          {canCreate && <button className="btn btn-primary btn-sm" onClick={openNew}><Plus size={15} /> Nhập hàng</button>}
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap gap-1 border-b border-line px-3">
          {([['purchases', 'Phiếu nhập hàng'], ['suppliers', 'Nhà cung cấp'], ['debts', 'Công nợ NCC']] as const).map(([k, label]) => (
            <button key={k} className={`tab ${tab === k ? 'tab-active' : ''}`} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>

        {tab === 'purchases' && (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
              <select className="input input-sm w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">Mọi trạng thái</option>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
            {purchases.length === 0 ? <EmptyState icon={<Truck size={22} />} title="Chưa có phiếu nhập hàng" hint="Bấm “Nhập hàng” để tạo phiếu từ nhà cung cấp." /> : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Phiếu</th><th>Nhà cung cấp</th><th>Kho</th><th className="text-right">Tổng</th><th className="text-right">Đã trả</th><th className="text-right">Còn nợ</th><th>Trạng thái</th><th></th></tr></thead>
                  <tbody>
                    {purchases.map((p) => {
                      const remain = purchaseOutstanding(p);
                      return (
                        <tr key={p.id}>
                          <td><div className="font-medium">{p.code}</div><div className="text-[11px] text-muted">{formatDateVN(p.createdAt.slice(0, 10))}{p.dueDate ? ` · hạn ${formatDateVN(p.dueDate, 'long')}` : ''}</div></td>
                          <td className="max-w-[180px] truncate">{supplierName(db, p.supplierId)}</td>
                          <td className="text-[12.5px]">{warehouseName(db, p.warehouseId)}</td>
                          <td className="num font-semibold">{formatMoney(p.total)}</td>
                          <td className="num">{formatMoney(p.paid)}</td>
                          <td className={`num ${remain > 0 ? 'font-semibold text-danger' : ''}`}>{remain > 0 ? formatMoney(remain) : '—'}</td>
                          <td><span className={`badge ${STATUS[p.status].badge}`}>{STATUS[p.status].label}</span></td>
                          <td>
                            <div className="flex justify-end gap-1">
                              {canApprove && p.status === 'ordered' && <button className="btn btn-primary btn-sm" onClick={() => setReceiveTarget(p)}><PackageCheck size={13} /> Nhận hàng</button>}
                              {canApprove && p.status === 'received' && remain > 0 && <button className="btn btn-secondary btn-sm" onClick={() => { setPayOpen(p); setPayAmount(remain); }}><Banknote size={13} /> Trả tiền</button>}
                              {canApprove && p.status === 'received' && <button className="btn-icon h-8 w-8" title="Trả hàng NCC" onClick={() => { setReturnTarget(p); setReturnQty({}); setReturnReason(''); }}><RotateCcw size={14} /></button>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'suppliers' && (
          <>
            <div className="flex justify-end border-b border-line px-3 py-2.5">
              {canCreate && <button className="btn btn-secondary btn-sm" onClick={() => setSupplierFormOpen(true)}><Plus size={14} /> Thêm nhà cung cấp</button>}
            </div>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Nhà cung cấp</th><th>Liên hệ</th><th>Điện thoại</th><th>Địa chỉ</th><th>Ghi chú</th></tr></thead>
                <tbody>
                  {db.suppliers.map((s) => (
                    <tr key={s.id}>
                      <td><div className="font-medium">{s.name}</div><div className="text-[11px] text-muted">{s.code}{s.taxCode ? ` · MST ${s.taxCode}` : ''}</div></td>
                      <td className="text-[12.5px]">{s.contactName ?? '—'}</td>
                      <td className="text-[12.5px]">{s.phone}</td>
                      <td className="max-w-[200px] truncate text-[12.5px] text-muted">{s.address}</td>
                      <td className="max-w-[200px] truncate text-[12px] text-muted">{s.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'debts' && (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Nhà cung cấp</th><th className="text-right">Số phiếu</th><th className="text-right">Tổng mua</th><th className="text-right">Còn nợ</th></tr></thead>
              <tbody>
                {debts.map((d) => (
                  <tr key={d.supplier.id}>
                    <td className="font-medium">{d.supplier.name}</td>
                    <td className="num">{d.purchaseCount}</td>
                    <td className="num">{formatMoney(d.totalPurchases)}</td>
                    <td className={`num font-semibold ${d.outstanding > 0 ? 'text-danger' : 'text-muted'}`}>{d.outstanding > 0 ? formatMoney(d.outstanding) : 'Hết nợ'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal nhập hàng */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Phiếu nhập hàng" wide>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">Nhà cung cấp *</label><select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div><label className="label">Nhập vào kho *</label><select className="input" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>{home.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} — {branchName(db, w.branchId)}</option>)}</select></div>
            <div><label className="label">Hạn thanh toán</label><input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="label mb-0">Hàng nhập *</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setLines([...lines, { productId: '', variantId: '', quantity: '1', unitCost: '', lotCode: '', expiryDate: '' }])}><Plus size={13} /> Thêm dòng</button>
            </div>
            <div className="space-y-2">
              {lines.map((l, i) => {
                const p = db.products.find((x) => x.id === l.productId);
                const vs = p ? db.variants.filter((v) => v.productId === p.id) : [];
                return (
                  <div key={i} className="rounded-lg border border-line p-2">
                    <div className="grid gap-2 sm:grid-cols-[1fr_120px_100px_110px_130px_auto]">
                      <select className="input input-sm" value={l.productId} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, productId: e.target.value, variantId: '' } : x))}>
                        <option value="">— Chọn sản phẩm —</option>
                        {db.products.filter((x) => !x.isService && !x.deletedAt).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.sku})</option>)}
                      </select>
                      <select className="input input-sm" disabled={!vs.length} value={l.variantId} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, variantId: e.target.value } : x))}>
                        <option value="">{vs.length ? 'Biến thể' : '—'}</option>
                        {vs.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                      </select>
                      <input className="input input-sm text-right" placeholder="SL" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, quantity: e.target.value.replace(/[^\d]/g, '') } : x))} inputMode="numeric" />
                      <input className="input input-sm text-right" placeholder="Giá nhập" value={l.unitCost} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, unitCost: e.target.value.replace(/[^\d]/g, '') } : x))} inputMode="numeric" />
                      <input className="input input-sm" placeholder="Số lô" value={l.lotCode} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, lotCode: e.target.value } : x))} />
                      <button className="btn-icon h-8 w-8 text-danger" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Xóa dòng">×</button>
                    </div>
                    {(p?.expiryRequired || l.lotCode) && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-[11.5px] text-muted">Hạn sử dụng:</span>
                        <input type="date" className="input input-sm w-auto" value={l.expiryDate} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, expiryDate: e.target.value } : x))} />
                        {p?.expiryRequired && !l.expiryDate && <span className="text-[11.5px] text-warn">Sản phẩm cần theo dõi hạn dùng</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-mist px-3 py-2 text-[13px]">
            <span className="text-muted">Tạm tính + phí vận chuyển 2%</span>
            <b className="text-[15px]">{formatMoney(draftTotal + Math.round(draftTotal * 0.02))}</b>
          </div>
          <input className="input input-sm" placeholder="Ghi chú phiếu nhập" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => setFormOpen(false)}>Đóng</button>
            <button className="btn btn-secondary" onClick={() => void savePurchase(false)}>Lưu đặt hàng</button>
            {canApprove && <button className="btn btn-primary" onClick={() => void savePurchase(true)}><PackageCheck size={14} /> Nhập kho ngay</button>}
          </div>
        </div>
      </Modal>

      {/* Modal thanh toán NCC */}
      <Modal open={payOpen !== null} onClose={() => setPayOpen(null)} title={`Trả tiền ${payOpen?.code ?? ''}`}>
        <div className="space-y-3">
          <div className="rounded-xl bg-mist p-3 text-center">
            <div className="text-[12px] text-muted">Còn nợ nhà cung cấp</div>
            <div className="font-display text-2xl font-bold">{formatMoney(payOpen ? purchaseOutstanding(payOpen) : 0)}</div>
          </div>
          <div><label className="label">Số tiền trả</label><input className="input" value={payAmount} onChange={(e) => setPayAmount(Math.max(0, parseInt(e.target.value, 10) || 0))} inputMode="numeric" /></div>
          <div><label className="label">Phương thức</label>
            <div className="flex flex-wrap gap-2">{db.paymentMethods.filter((m) => m.active).map((m) => <button key={m.id} className={`chip ${payMethod === m.id ? 'chip-active' : ''}`} onClick={() => setPayMethod(m.id)}>{m.name}</button>)}</div>
          </div>
          <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setPayOpen(null)}>Đóng</button><button className="btn btn-primary" onClick={() => void paySupplier()}>Ghi phiếu chi</button></div>
        </div>
      </Modal>

      {/* Modal trả hàng NCC */}
      <Modal open={returnTarget !== null} onClose={() => setReturnTarget(null)} title={`Trả hàng NCC — ${returnTarget?.code ?? ''}`} wide>
        <div className="space-y-3">
          <table className="tbl">
            <thead><tr><th>Hàng hóa</th><th className="text-right">Đã nhập</th><th className="text-right">Giá nhập</th><th className="text-right">SL trả</th></tr></thead>
            <tbody>
              {returnTarget?.lines.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}{l.label ? ` · ${l.label}` : ''}<div className="text-[11px] text-muted">{l.sku}{l.lotCode ? ` · lô ${l.lotCode}` : ''}</div></td>
                  <td className="num">{l.quantity}</td><td className="num">{formatMoney(l.unitCost)}</td>
                  <td className="num"><input className="input input-sm w-20 text-right" value={returnQty[l.id] ?? ''} placeholder={`0–${l.quantity}`} onChange={(e) => setReturnQty({ ...returnQty, [l.id]: Math.min(l.quantity, Math.max(0, parseInt(e.target.value, 10) || 0)) })} inputMode="numeric" /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div><label className="label">Lý do trả hàng *</label><input className="input" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="VD: Hàng lỗi, giao sai lô…" /></div>
          <p className="text-[12px] text-muted">Trả hàng sẽ trừ tồn kho và giảm công nợ nhà cung cấp tương ứng.</p>
          <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setReturnTarget(null)}>Đóng</button><button className="btn btn-accent" onClick={() => void submitReturn()}>Xác nhận trả hàng</button></div>
        </div>
      </Modal>

      {/* Modal nhà cung cấp */}
      <Modal open={supplierFormOpen} onClose={() => setSupplierFormOpen(false)} title="Thêm nhà cung cấp">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Tên nhà cung cấp *</label><input className="input" value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} /></div>
          <div><label className="label">Người liên hệ</label><input className="input" value={supplierForm.contactName} onChange={(e) => setSupplierForm({ ...supplierForm, contactName: e.target.value })} /></div>
          <div><label className="label">Điện thoại *</label><input className="input" value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} inputMode="tel" /></div>
          <div><label className="label">Email</label><input className="input" value={supplierForm.email} onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })} /></div>
          <div><label className="label">Mã số thuế</label><input className="input" value={supplierForm.taxCode} onChange={(e) => setSupplierForm({ ...supplierForm, taxCode: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Địa chỉ</label><input className="input" value={supplierForm.address} onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Ghi chú</label><input className="input" value={supplierForm.note} onChange={(e) => setSupplierForm({ ...supplierForm, note: e.target.value })} /></div>
          <div className="flex justify-end gap-2 sm:col-span-2"><button className="btn btn-secondary" onClick={() => setSupplierFormOpen(false)}>Đóng</button><button className="btn btn-primary" onClick={() => void saveSupplier()}>Lưu nhà cung cấp</button></div>
        </div>
      </Modal>

      <ConfirmDialog open={receiveTarget !== null} onClose={() => setReceiveTarget(null)} onConfirm={() => receiveTarget && receivePurchase(receiveTarget)} title="Nhận hàng vào kho?" message={`Phiếu ${receiveTarget?.code} sẽ cộng tồn kho, ghi lô/hạn dùng và cập nhật giá vốn theo giá nhập.`} confirmLabel="Nhận hàng" />
    </div>
  );
}
