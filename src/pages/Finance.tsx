import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, Wallet } from 'lucide-react';
import { useHome, useStore } from '../app/store';
import { Modal, EmptyState, toast, Pagination } from '../components/ui';
import { FilterBar, useFilterBar } from '../components/Filters';
import { formatMoney } from '../lib/format';
import { formatDateVN, formatDateTimeVN } from '../lib/date';
import { downloadCsv } from '../lib/csv';
import { customerDebtReport, supplierDebtReport, voucherSummary } from '../domain/reports';
import { can } from '../domain/permissions';
import type { PaymentMethod, Voucher, VoucherKind } from '../domain/types';

const INCOME_CATEGORIES = ['Thu nợ khách hàng', 'Thu khác', 'Thu bán hàng', 'Thu cọc lịch đặt', 'Hoàn tiền NCC'];
const EXPENSE_CATEGORIES = ['Nhà cung cấp', 'Lương & thưởng', 'Điện nước', 'Vận chuyển', 'Marketing & quảng cáo', 'Bảo trì & sửa chữa', 'Đóng gói & vật tư', 'Văn phòng phẩm & dụng cụ', 'Chi khác', 'Hoàn tiền khách', 'Trả hàng hoàn tiền'];

const PAGE_SIZE = 14;

export default function Finance() {
  const { db, run, currentUser } = useStore();
  const { branchId } = useHome();
  const f0 = useFilterBar('thisMonth');
  const [filter, setFilter] = useState({ preset: f0.preset, branchId: f0.branchId, from: f0.from, to: f0.to });
  const [tab, setTab] = useState<'vouchers' | 'customers' | 'suppliers'>('vouchers');
  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState<VoucherKind>('receipt');
  const [form, setForm] = useState({ amount: '', category: 'Thu khác', method: 'cash' as PaymentMethod, person: '', note: '', refType: 'other' as Voucher['refType'], refId: '' });
  const [page, setPage] = useState(1);

  const canCreate = can(db, currentUser, 'finance', 'create');
  const canCollect = can(db, currentUser, 'finance', 'update');
  const canExport = can(db, currentUser, 'finance', 'export');

  const vouchers = useMemo(() => db.vouchers
    .filter((v) => v.at.slice(0, 10) >= filter.from && v.at.slice(0, 10) <= filter.to)
    .filter((v) => !filter.branchId || v.branchId === filter.branchId)
    .sort((a, b) => b.at.localeCompare(a.at)), [db.vouchers, filter]);

  const summary = useMemo(() => voucherSummary(db, { from: filter.from, to: filter.to, branchId: filter.branchId || undefined }), [db, filter]);

  const customerDebts = useMemo(() => customerDebtReport(db).filter((r) => r.outstanding > 0), [db]);
  const supplierDebts = useMemo(() => supplierDebtReport(db).filter((r) => r.outstanding > 0), [db]);

  const pageCount = Math.ceil(vouchers.length / PAGE_SIZE);
  const pageRows = vouchers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openNew = (k: VoucherKind) => {
    setKind(k);
    setForm({ amount: '', category: k === 'receipt' ? 'Thu khác' : 'Chi khác', method: 'cash', person: '', note: '', refType: 'other', refId: '' });
    setFormOpen(true);
  };

  const saveVoucher = async () => {
    const amount = parseInt(form.amount, 10) || 0;
    if (amount <= 0) { toast('Nhập số tiền.', 'err'); return; }
    if (!form.person.trim()) { toast('Nhập người giao dịch / đối tượng.', 'err'); return; }
    if (kind === 'payment' && (form.category === 'Nhà cung cấp' || form.refType === 'supplier') && !form.refId) {
      toast('Ghi chú rõ phiếu/hợp đồng liên quan khi chi cho nhà cung cấp.', 'err');
      return;
    }
    if (await run('voucher.create', { ...form, kind, amount, branchId: filter.branchId || branchId, refId: form.refId || undefined }, `Đã ghi ${kind === 'receipt' ? 'phiếu thu' : 'phiếu chi'} ${formatMoney(amount)}.`)) setFormOpen(false);
  };

  const payCustomerDebt = (customerId: string, outstanding: number) => void run('debt.collect', { customerId }, `Đã ghi phiếu thu nợ ${formatMoney(outstanding)} và cấn trừ vào các đơn còn nợ.`);

  const doExport = () => {
    downloadCsv(`thu-chi-${filter.from}_${filter.to}`, [
      ['Mã phiếu', 'Loại', 'Ngày', 'Danh mục', 'Đối tượng', 'Số tiền', 'Phương thức', 'Chi nhánh', 'Ghi chú', 'Người tạo'],
      ...vouchers.map((v) => [v.code, v.kind === 'receipt' ? 'Thu' : 'Chi', formatDateTimeVN(v.at, true), v.category, v.person, v.amount, db.paymentMethods.find((m) => m.id === v.method)?.name ?? v.method, db.branches.find((b) => b.id === v.branchId)?.name ?? '', v.note ?? '', db.users.find((u) => u.id === v.createdBy)?.name ?? '']),
    ]);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Thu chi & Công nợ</h1>
          <p className="text-[13px] text-muted">Quỹ tiền mặt, phiếu thu/chi và công nợ phải thu – phải trả</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && <button className="btn btn-secondary btn-sm" onClick={doExport}><Download size={14} /> Xuất CSV</button>}
          {canCreate && <>
            <button className="btn btn-secondary btn-sm" onClick={() => openNew('payment')}><ArrowUpRight size={15} /> Phiếu chi</button>
            <button className="btn btn-primary btn-sm" onClick={() => openNew('receipt')}><ArrowDownLeft size={15} /> Phiếu thu</button>
          </>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterBar filter={filter} onChange={setFilter} />
        <div className="flex gap-1.5">
          {([['vouchers', 'Phiếu thu/chi'], ['customers', 'Nợ khách hàng'], ['suppliers', 'Nợ nhà cung cấp']] as const).map(([k, label]) => (
            <button key={k} className={`chip ${tab === k ? 'chip-active' : ''}`} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
      </div>

      {tab === 'vouchers' && (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="card card-pad">
              <div className="flex items-center justify-between"><span className="kpi-label">Tổng thu</span><ArrowDownLeft size={15} className="text-positive" /></div>
              <div className="kpi-value text-positive">{formatMoney(summary.receipts, { compact: summary.receipts >= 1e9 })}</div>
            </div>
            <div className="card card-pad">
              <div className="flex items-center justify-between"><span className="kpi-label">Tổng chi</span><ArrowUpRight size={15} className="text-danger" /></div>
              <div className="kpi-value text-danger">{formatMoney(summary.payments, { compact: summary.payments >= 1e9 })}</div>
            </div>
            <div className="card card-pad">
              <div className="flex items-center justify-between"><span className="kpi-label">Chênh lệch quỹ</span><Wallet size={15} className="text-muted" /></div>
              <div className={`kpi-value ${summary.receipts - summary.payments >= 0 ? 'text-positive' : 'text-danger'}`}>{formatMoney(summary.receipts - summary.payments, { compact: true })}</div>
            </div>
            <div className="card card-pad">
              <div className="kpi-label">Số phiếu</div>
              <div className="kpi-value">{vouchers.length}</div>
            </div>
          </div>

          {summary.byCategory.length > 0 && (
            <div className="card card-pad">
              <h2 className="section-title mb-2">Theo danh mục</h2>
              <div className="flex flex-wrap gap-2">
                {summary.byCategory.slice(0, 10).map((c) => (
                  <span key={`${c.kind}-${c.category}`} className={`badge ${c.kind === 'receipt' ? 'badge-green' : 'badge-amber'}`}>
                    {c.category}: {formatMoney(c.amount, { compact: true })} ({c.count} phiếu)
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            {vouchers.length === 0 ? (
              <EmptyState icon={<Wallet size={22} />} title="Chưa có phiếu thu/chi trong kỳ" hint="Đổi khoảng thời gian hoặc tạo phiếu mới." />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead><tr><th>Phiếu</th><th>Loại</th><th>Thời gian</th><th>Danh mục</th><th>Đối tượng</th><th className="text-right">Số tiền</th><th>Phương thức</th><th>Người tạo</th></tr></thead>
                    <tbody>
                      {pageRows.map((v) => (
                        <tr key={v.id}>
                          <td className="font-medium">{v.code}</td>
                          <td>{v.kind === 'receipt' ? <span className="badge badge-green">Thu</span> : <span className="badge badge-red">Chi</span>}</td>
                          <td className="whitespace-nowrap text-[12px] text-muted">{formatDateTimeVN(v.at, true)}</td>
                          <td className="text-[12.5px]">{v.category}</td>
                          <td className="max-w-[160px] truncate text-[12.5px]">{v.person}</td>
                          <td className={`num font-semibold ${v.kind === 'receipt' ? 'text-positive' : 'text-danger'}`}>{v.kind === 'receipt' ? '+' : '−'}{formatMoney(v.amount)}</td>
                          <td className="text-[12.5px]">{db.paymentMethods.find((m) => m.id === v.method)?.name}</td>
                          <td className="text-[12px] text-muted">{db.users.find((u) => u.id === v.createdBy)?.name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} pageCount={pageCount} onChange={setPage} />
              </>
            )}
          </div>
        </>
      )}

      {tab === 'customers' && (
        <div className="card">
          {customerDebts.length === 0 ? <EmptyState title="Không có công nợ khách hàng" /> : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Khách hàng</th><th className="text-right">Số đơn</th><th className="text-right">Tổng mua</th><th className="text-right">Còn nợ</th><th>Đơn nợ gần nhất</th><th></th></tr></thead>
                <tbody>
                  {customerDebts.map((r) => {
                    const overdue = r.customer.creditLimit > 0 && r.outstanding > r.customer.creditLimit;
                    return (
                      <tr key={r.customer.id}>
                        <td>
                          <Link className="font-medium text-brand hover:underline" to={`/customers/${r.customer.id}`}>{r.customer.name}</Link>
                          <div className="text-[11px] text-muted">{r.customer.code} · {r.customer.phone}{overdue ? ' · vượt hạn mức' : ''}</div>
                        </td>
                        <td className="num">{r.orderCount}</td>
                        <td className="num">{formatMoney(r.totalSales, { compact: r.totalSales >= 1e8 })}</td>
                        <td className="num font-semibold text-danger">{formatMoney(r.outstanding)}</td>
                        <td className="text-[12px] text-muted">{r.lastOrderAt ? formatDateVN(r.lastOrderAt.slice(0, 10)) : '—'}</td>
                        <td className="text-right">
                          {canCollect && <button className="btn btn-primary btn-sm" onClick={() => payCustomerDebt(r.customer.id, r.outstanding)}>Thu nợ {formatMoney(r.outstanding, { compact: true })}</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="card">
          {supplierDebts.length === 0 ? <EmptyState title="Không có công nợ nhà cung cấp" /> : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Nhà cung cấp</th><th className="text-right">Số phiếu nhập</th><th className="text-right">Tổng nhập</th><th className="text-right">Còn nợ</th><th>Ghi chú</th></tr></thead>
                <tbody>
                  {supplierDebts.map((r) => (
                    <tr key={r.supplier.id}>
                      <td><div className="font-medium">{r.supplier.name}</div><div className="text-[11px] text-muted">{r.supplier.code} · {r.supplier.phone}</div></td>
                      <td className="num">{r.purchaseCount}</td>
                      <td className="num">{formatMoney(r.totalPurchases, { compact: r.totalPurchases >= 1e8 })}</td>
                      <td className={`num font-semibold ${r.outstanding > 0 ? 'text-danger' : 'text-muted'}`}>{formatMoney(r.outstanding)}</td>
                      <td className="max-w-[220px] truncate text-[12px] text-muted">{r.supplier.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-line px-4 py-2.5 text-[12px] text-muted">
            Trả tiền nhà cung cấp thực hiện tại tab “Mua hàng & NCC” → phiếu nhập → “Trả tiền”. Mỗi lần trả sinh một phiếu chi và giảm công nợ tương ứng.
          </div>
        </div>
      )}

      {/* Modal tạo phiếu */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={kind === 'receipt' ? 'Phiếu thu' : 'Phiếu chi'}>
        <div className="space-y-3">
          <div className="rounded-xl bg-mist p-3 text-center">
            <div className="text-[12px] text-muted">{kind === 'receipt' ? 'Số tiền thu vào quỹ' : 'Số tiền chi từ quỹ'}</div>
            <input className="mt-1 w-full bg-transparent text-center font-display text-2xl font-bold outline-none" value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d]/g, '') })} inputMode="numeric" placeholder="0" autoFocus />
            {form.amount && <div className="text-[12.5px] text-muted">{formatMoney(parseInt(form.amount, 10) || 0)}</div>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Danh mục</label>
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {(kind === 'receipt' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Phương thức</label>
              <select className="input" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}>
                {db.paymentMethods.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
          </div>
          <div><label className="label">Đối tượng *</label><input className="input" value={form.person} onChange={(e) => setForm({ ...form, person: e.target.value })} placeholder={kind === 'receipt' ? 'Người nộp tiền' : 'Người nhận tiền'} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Liên kết</label>
              <select className="input" value={form.refType} onChange={(e) => setForm({ ...form, refType: e.target.value as Voucher['refType'], refId: '' })}>
                <option value="other">Không liên kết</option>
                {kind === 'receipt' && <option value="customer">Khách hàng</option>}
                {kind === 'payment' && <option value="supplier">Nhà cung cấp</option>}
              </select>
            </div>
            <div>
              <label className="label">Chọn đối tượng</label>
              <select className="input" value={form.refId} onChange={(e) => {
                const rid = e.target.value;
                const c = db.customers.find((x) => x.id === rid);
                const s = db.suppliers.find((x) => x.id === rid);
                setForm({ ...form, refId: rid, person: c?.name ?? s?.name ?? form.person });
              }} disabled={form.refType === 'other'}>
                <option value="">—</option>
                {form.refType === 'customer' && db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                {form.refType === 'supplier' && db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div><label className="label">Ghi chú</label><input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          <div className="flex justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => setFormOpen(false)}>Đóng</button>
            <button className={`btn ${kind === 'receipt' ? 'btn-primary' : 'btn-accent'}`} onClick={() => void saveVoucher()}>Lưu phiếu</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

