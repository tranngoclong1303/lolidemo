import { useMemo, useState } from 'react';
import { Search, ArrowLeftRight, ClipboardCheck, Download, Warehouse as WhIcon } from 'lucide-react';
import { useHome, useStore } from '../app/store';
import { Modal, EmptyState, toast } from '../components/ui';
import { formatMoney } from '../lib/format';
import { formatDateTimeVN } from '../lib/date';
import { downloadCsv } from '../lib/csv';
import { warehouseName, branchName, expiryInfo, productById } from '../domain/rules';
import { can } from '../domain/permissions';
import type { StockMoveType } from '../domain/types';

const MOVE_LABEL: Record<StockMoveType, string> = {
  purchase: 'Nhập mua hàng', purchase_return: 'Trả NCC', sale: 'Xuất bán', sale_return: 'Khách trả hàng',
  transfer_out: 'Chuyển kho đi', transfer_in: 'Chuyển kho đến', adjust: 'Điều chỉnh', recount: 'Kiểm kê', opening: 'Tồn đầu kỳ',
};

export default function Inventory() {
  const { db, run, currentUser } = useStore();
  const home = useHome();
  const otherWh = home.warehouses.find((w) => w.id !== home.warehouseId)?.id ?? '';
  const today = db.settings.demoDate;
  const [tab, setTab] = useState<'stock' | 'lots' | 'history' | 'transfer' | 'recount'>('stock');
  const [wh, setWh] = useState(home.warehouseId);
  const [query, setQuery] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({ from: home.warehouseId, to: otherWh, productId: '', variantId: '', quantity: 1, note: '' });
  const [recountOpen, setRecountOpen] = useState(false);
  const [recountRows, setRecountRows] = useState<{ productId: string; variantId?: string; sku: string; name: string; label?: string; systemQty: number; counted: string; reason: string }[]>([]);

  const canAdjust = can(db, currentUser, 'inventory', 'update');
  const canTransfer = can(db, currentUser, 'inventory', 'create');

  const stockRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return db.stockLevels
      .filter((s) => s.warehouseId === wh)
      .map((s) => {
        const p = productById(db, s.productId);
        const v = s.variantId ? db.variants.find((x) => x.id === s.variantId) : undefined;
        return { s, p, v };
      })
      .filter((x) => x.p)
      .filter((x) => !onlyLow || x.s.quantity <= (x.s.minStock ?? x.p!.minStock ?? db.settings.lowStockThreshold))
      .filter((x) => !q || x.p!.name.toLowerCase().includes(q) || (x.v?.sku ?? x.p!.sku).toLowerCase().includes(q))
      .sort((a, b) => a.p!.name.localeCompare(b.p!.name, 'vi'));
  }, [db, wh, query, onlyLow]);

  const lots = useMemo(() => db.stockLots.filter((l) => l.quantity > 0).map((l) => ({ ...l, product: productById(db, l.productId), info: expiryInfo(l.expiryDate, today, db.settings.expiryWarningDays) })).sort((a, b) => (a.expiryDate ?? '').localeCompare(b.expiryDate ?? '')), [db, today]);

  const moves = useMemo(() => [...db.movements].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 80), [db.movements]);

  const doExportStock = () => {
    downloadCsv(`ton-kho-${wh}-${today}`, [
      ['SKU', 'Tên', 'Biến thể', 'Kho', 'Tồn', 'Tối thiểu', 'Giá vốn', 'Giá trị tồn'],
      ...stockRows.map(({ s, p, v }) => [v?.sku ?? p!.sku, p!.name, v?.label ?? '', warehouseName(db, s.warehouseId), s.quantity, s.minStock ?? p!.minStock ?? '', v?.costPrice ?? p!.costPrice, s.quantity * (v?.costPrice ?? p!.costPrice)]),
    ]);
  };

  const openRecount = () => {
    setRecountRows(stockRows.map(({ s, p, v }) => ({ productId: s.productId, variantId: s.variantId, sku: v?.sku ?? p!.sku, name: p!.name, label: v?.label, systemQty: s.quantity, counted: String(s.quantity), reason: '' })));
    setRecountOpen(true);
  };

  const saveRecount = async () => {
    const lines = recountRows.filter((r) => parseInt(r.counted, 10) !== r.systemQty).map((r) => ({ ...r, countedQty: parseInt(r.counted, 10) || 0, diff: (parseInt(r.counted, 10) || 0) - r.systemQty }));
    if (!lines.length) { toast('Không có dòng nào lệch tồn.', 'err'); return; }
    if (lines.some((l) => !l.reason.trim())) { toast('Nhập lý do cho các dòng có chênh lệch.', 'err'); return; }
    if (await run('stock.recount', { warehouseId: wh, lines: lines.map(({ productId, variantId, systemQty, countedQty, reason }) => ({ productId, variantId, systemQty, countedQty, reason })) }, `Đã ghi nhận kiểm kê, điều chỉnh ${lines.length} dòng.`)) setRecountOpen(false);
  };

  const saveTransfer = async () => {
    if (transferForm.from === transferForm.to) { toast('Kho đi và kho đến phải khác nhau.', 'err'); return; }
    if (!transferForm.productId || transferForm.quantity <= 0) { toast('Chọn hàng hóa và số lượng.', 'err'); return; }
    const avail = db.stockLevels.find((s) => s.productId === transferForm.productId && (s.variantId ?? '') === (transferForm.variantId ?? '') && s.warehouseId === transferForm.from)?.quantity ?? 0;
    if (avail < transferForm.quantity) { toast(`Kho nguồn chỉ còn ${avail}.`, 'err'); return; }
    if (!await run('stock.transfer', { ...transferForm, variantId: transferForm.variantId || undefined }, 'Đã tạo phiếu điều chuyển và cập nhật tồn 2 kho.')) return;
    setTransferOpen(false);
    setTransferForm({ ...transferForm, productId: '', variantId: '', quantity: 1, note: '' });
  };

  const selectableProducts = db.products.filter((p) => !p.isService && p.status === 'active');

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Kho</h1>
          <p className="text-[13px] text-muted">{home.warehouses.length} kho · {home.branches.length} chi nhánh</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canTransfer && home.warehouses.length > 1 && <button className="btn btn-secondary btn-sm" onClick={() => setTransferOpen(true)}><ArrowLeftRight size={14} /> Điều chuyển kho</button>}
          {canAdjust && <button className="btn btn-primary btn-sm" onClick={openRecount}><ClipboardCheck size={14} /> Kiểm kê</button>}
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3">
          <div className="flex flex-wrap gap-1">
            {([['stock', 'Tồn kho'], ['lots', 'Lô & hạn dùng'], ['history', 'Lịch sử giao dịch'], ['transfer', 'Điều chuyển'], ['recount', 'Kiểm kê']] as const).map(([k, label]) => (
              <button key={k} className={`tab ${tab === k ? 'tab-active' : ''}`} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>
          {tab === 'stock' && <button className="btn btn-ghost btn-sm" onClick={doExportStock}><Download size={14} /> Xuất CSV</button>}
        </div>

        {tab === 'stock' && (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
              <select className="input input-sm w-auto" value={wh} onChange={(e) => setWh(e.target.value)}>
                {home.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} — {branchName(db, w.branchId)}</option>)}
              </select>
              <div className="relative min-w-[160px] flex-1">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input className="input input-sm pl-8" placeholder="Tìm sản phẩm / SKU…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <label className="flex items-center gap-1.5 text-[12.5px]"><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Chỉ dòng sắp hết</label>
            </div>
            {stockRows.length === 0 ? <EmptyState icon={<WhIcon size={22} />} title="Không có dòng tồn kho" hint="Chọn kho khác hoặc nhập hàng để bắt đầu." /> : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Sản phẩm</th><th>Kho</th><th className="text-right">Tồn</th><th className="text-right">Tối thiểu</th><th className="text-right">Giá trị tồn</th><th>Trạng thái</th></tr></thead>
                  <tbody>
                    {stockRows.map(({ s, p, v }) => {
                      const min = s.minStock ?? p!.minStock ?? db.settings.lowStockThreshold;
                      const st = s.quantity <= 0 ? 'out' : s.quantity <= min ? 'low' : 'ok';
                      return (
                        <tr key={`${s.productId}-${s.variantId ?? ''}`}>
                          <td><div className="font-medium">{p!.name}{v ? <span className="text-muted"> · {v.label}</span> : ''}</div><div className="text-[11px] text-muted">{v?.sku ?? p!.sku}</div></td>
                          <td className="text-[12.5px]">{warehouseName(db, s.warehouseId)}</td>
                          <td className="num font-semibold">{s.quantity}</td>
                          <td className="num text-muted">{min}</td>
                          <td className="num">{formatMoney(s.quantity * (v?.costPrice ?? p!.costPrice))}</td>
                          <td>{st === 'ok' ? <span className="badge badge-green">Đủ hàng</span> : st === 'low' ? <span className="badge badge-amber">Sắp hết</span> : <span className="badge badge-red">Hết hàng</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'lots' && (
          <div className="overflow-x-auto">
            {lots.length === 0 ? <EmptyState title="Chưa có lô hàng nào" hint="Lô và hạn dùng được ghi khi nhập hàng cho sản phẩm có theo dõi hạn." /> : (
              <table className="tbl">
                <thead><tr><th>Sản phẩm</th><th>Lô</th><th>Kho</th><th className="text-right">Tồn lô</th><th>Hạn sử dụng</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  {lots.map((l) => (
                    <tr key={l.id}>
                      <td><div className="font-medium">{l.product?.name}</div><div className="text-[11px] text-muted">{l.product?.sku}</div></td>
                      <td className="font-mono text-[12px]">{l.lotCode}</td>
                      <td className="text-[12.5px]">{warehouseName(db, l.warehouseId)}</td>
                      <td className="num font-semibold">{l.quantity}</td>
                      <td>{l.expiryDate ? `${l.expiryDate.slice(8, 10)}/${l.expiryDate.slice(5, 7)}/${l.expiryDate.slice(0, 4)}` : '—'}</td>
                      <td>
                        {l.info.status === 'expired' ? <span className="badge badge-red">Quá hạn {-l.info.daysLeft} ngày</span>
                          : l.info.status === 'soon' ? <span className="badge badge-amber">Còn {l.info.daysLeft} ngày</span>
                            : l.info.status === 'ok' ? <span className="badge badge-green">Còn {l.info.daysLeft} ngày</span> : <span className="badge badge-gray">Không hạn</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Thời gian</th><th>Loại</th><th>Sản phẩm</th><th>Kho</th><th className="text-right">SL</th><th>Người thực hiện</th><th>Ghi chú</th></tr></thead>
              <tbody>
                {moves.map((m) => {
                  const p = productById(db, m.productId);
                  const v = m.variantId ? db.variants.find((x) => x.id === m.variantId) : undefined;
                  return (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap text-[12px] text-muted">{formatDateTimeVN(m.createdAt)}</td>
                      <td><span className="badge badge-gray">{MOVE_LABEL[m.type]}</span></td>
                      <td>{p?.name ?? '—'}{v ? ` · ${v.label}` : ''}</td>
                      <td className="text-[12px]">{warehouseName(db, m.warehouseId)}</td>
                      <td className={`num font-semibold ${m.quantity >= 0 ? 'text-positive' : 'text-danger'}`}>{m.quantity > 0 ? '+' : ''}{m.quantity}</td>
                      <td className="text-[12px]">{db.users.find((u) => u.id === m.userId)?.name ?? '—'}</td>
                      <td className="max-w-[200px] truncate text-[12px] text-muted">{m.reason ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'transfer' && (
          db.transfers.length === 0 ? <EmptyState title="Chưa có phiếu điều chuyển" hint="Bấm “Điều chuyển kho” để chuyển hàng giữa các kho." /> : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Mã</th><th>Thời gian</th><th>Từ kho</th><th>Đến kho</th><th>Hàng hóa</th><th>Người tạo</th><th>Ghi chú</th></tr></thead>
                <tbody>
                  {db.transfers.map((t) => (
                    <tr key={t.id}>
                      <td className="font-medium">{t.code}</td>
                      <td className="text-[12px] text-muted">{formatDateTimeVN(t.at)}</td>
                      <td>{warehouseName(db, t.fromWarehouseId)}</td>
                      <td>{warehouseName(db, t.toWarehouseId)}</td>
                      <td className="text-[12.5px]">{t.lines.map((l) => `${l.name}${l.label ? ` (${l.label})` : ''} ×${l.quantity}`).join(', ')}</td>
                      <td className="text-[12px]">{db.users.find((u) => u.id === t.createdBy)?.name}</td>
                      <td className="text-[12px] text-muted">{t.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'recount' && (
          db.adjustments.length === 0 ? <EmptyState title="Chưa có phiếu kiểm kê" hint="Bấm “Kiểm kê” để nhập số đếm thực tế và điều chỉnh tồn." /> : (
            <div className="divide-y divide-line">
              {db.adjustments.map((a) => (
                <div key={a.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <b>{a.code}</b><span className="badge badge-blue">Kiểm kê</span>
                    <span className="text-muted">{warehouseName(db, a.warehouseId)} · {formatDateTimeVN(a.at)} · {db.users.find((u) => u.id === a.userId)?.name}</span>
                  </div>
                  <div className="mt-1.5 text-[12.5px] text-muted">{a.lines.map((l) => `${l.name}${l.label ? ` (${l.label})` : ''}: ${l.systemQty} → ${l.countedQty} (${l.diff > 0 ? '+' : ''}${l.diff}, ${l.reason})`).join(' · ')}</div>
                </div>
              ))}
            </div>
          )
        )}
      </div>

      {/* Modal điều chuyển */}
      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Điều chuyển kho">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Từ kho</label><select className="input" value={transferForm.from} onChange={(e) => setTransferForm({ ...transferForm, from: e.target.value })}>{home.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
            <div><label className="label">Đến kho</label><select className="input" value={transferForm.to} onChange={(e) => setTransferForm({ ...transferForm, to: e.target.value })}>{home.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
          </div>
          <div>
            <label className="label">Hàng hóa</label>
            <select className="input" value={`${transferForm.productId}::${transferForm.variantId}`} onChange={(e) => { const [pid, vid] = e.target.value.split('::'); setTransferForm({ ...transferForm, productId: pid, variantId: vid }); }}>
              <option value="::">— Chọn sản phẩm —</option>
              {selectableProducts.flatMap((p) => {
                const vs = db.variants.filter((v) => v.productId === p.id);
                if (!vs.length) return [<option key={p.id} value={`${p.id}::`}>{p.name} ({p.sku}) · tồn {db.stockLevels.find((s) => s.productId === p.id && !s.variantId && s.warehouseId === transferForm.from)?.quantity ?? 0}</option>];
                return vs.map((v) => <option key={v.id} value={`${p.id}::${v.id}`}>{p.name} — {v.label} ({v.sku}) · tồn {db.stockLevels.find((s) => s.productId === p.id && s.variantId === v.id && s.warehouseId === transferForm.from)?.quantity ?? 0}</option>);
              })}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Số lượng</label><input className="input" value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })} inputMode="numeric" /></div>
            <div><label className="label">Ghi chú</label><input className="input" value={transferForm.note} onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => setTransferOpen(false)}>Đóng</button>
            <button className="btn btn-primary" onClick={() => void saveTransfer()}>Tạo phiếu điều chuyển</button>
          </div>
        </div>
      </Modal>

      {/* Modal kiểm kê */}
      <Modal open={recountOpen} onClose={() => setRecountOpen(false)} title={`Kiểm kê — ${warehouseName(db, wh)}`} wide>
        <p className="mb-2 text-[12.5px] text-muted">Nhập số đếm thực tế. Dòng lệch tồn sẽ được điều chỉnh khi lưu; nhập lý do cho các dòng lệch.</p>
        <div className="max-h-80 overflow-y-auto">
          <table className="tbl">
            <thead><tr><th>SKU</th><th>Sản phẩm</th><th className="text-right">Hệ thống</th><th className="text-right">Thực đếm</th><th className="text-right">Lệch</th><th>Lý do</th></tr></thead>
            <tbody>
              {recountRows.map((r, i) => {
                const counted = parseInt(r.counted, 10) || 0;
                const diff = counted - r.systemQty;
                return (
                  <tr key={`${r.productId}-${r.variantId ?? ''}`}>
                    <td className="text-[12px]">{r.sku}</td>
                    <td>{r.name}{r.label ? ` · ${r.label}` : ''}</td>
                    <td className="num">{r.systemQty}</td>
                    <td className="num"><input className="input input-sm w-20 text-right" value={r.counted} onChange={(e) => setRecountRows((rows) => rows.map((x, j) => j === i ? { ...x, counted: e.target.value.replace(/[^\d]/g, '') } : x))} inputMode="numeric" /></td>
                    <td className={`num font-semibold ${diff > 0 ? 'text-positive' : diff < 0 ? 'text-danger' : 'text-muted'}`}>{diff > 0 ? '+' : ''}{diff}</td>
                    <td><input className="input input-sm" placeholder={diff !== 0 ? 'Bắt buộc' : ''} disabled={diff === 0} value={r.reason} onChange={(e) => setRecountRows((rows) => rows.map((x, j) => j === i ? { ...x, reason: e.target.value } : x))} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button className="btn btn-secondary" onClick={() => setRecountOpen(false)}>Hủy</button>
          <button className="btn btn-primary" onClick={() => void saveRecount()}>Lưu kiểm kê</button>
        </div>
      </Modal>
    </div>
  );
}
