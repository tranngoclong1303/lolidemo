import { useMemo, useState } from 'react';
import { Download, Info, BarChart3 } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LineChart, Line } from 'recharts';
import { useStore } from '../app/store';
import { FilterBar, useFilterBar } from '../components/Filters';
import { EmptyState } from '../components/ui';
import { formatMoney, formatCompactNumber, formatPercent, formatNumber } from '../lib/format';
import { downloadCsv } from '../lib/csv';
import { formatDateVN } from '../lib/date';
import {
  filterOrders, summarizeOrders, buildTimeSeries, granularityFor, productSales, stockValuation,
  customerDebtReport, supplierDebtReport, voucherSummary, orderMetrics, methodLabel,
} from '../domain/reports';
import { warehouseName, categoryName, brandName } from '../domain/rules';
import { can } from '../domain/permissions';
import type { ChartGranularity } from '../domain/reports';

type Tab = 'overview' | 'cashflow' | 'vouchers' | 'receivables' | 'payables' | 'inventory' | 'products' | 'returns';

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Doanh thu & Lợi nhuận' },
  { key: 'cashflow', label: 'Dòng tiền' },
  { key: 'vouchers', label: 'Thu chi' },
  { key: 'receivables', label: 'Công nợ khách' },
  { key: 'payables', label: 'Công nợ NCC' },
  { key: 'inventory', label: 'Tồn kho' },
  { key: 'products', label: 'Hiệu quả sản phẩm' },
  { key: 'returns', label: 'Trả hàng' },
];

export default function Reports() {
  const { db, currentUser } = useStore();
  const f0 = useFilterBar('30d');
  const [filter, setFilter] = useState({ preset: f0.preset, branchId: f0.branchId, from: f0.from, to: f0.to });
  const [tab, setTab] = useState<Tab>('overview');
  const [gPref, setGPref] = useState<ChartGranularity | ''>('');
  const [showNotes, setShowNotes] = useState(false);
  const canCost = can(db, currentUser, 'reports', 'view_cost');
  const canExport = can(db, currentUser, 'reports', 'export');

  const warehouseIds = useMemo(() => filter.branchId ? new Set(db.warehouses.filter((w) => w.branchId === filter.branchId).map((w) => w.id)) : undefined, [db.warehouses, filter.branchId]);
  const rf = { from: filter.from, to: filter.to, branchId: filter.branchId || undefined, warehouseIds };
  const orders = useMemo(() => filterOrders(db, rf), [db, rf]);
  const s = useMemo(() => summarizeOrders(orders, db, { from: filter.from, to: filter.to }), [orders, db, filter.from, filter.to]);
  const g = gPref || granularityFor(filter.from, filter.to);
  const series = useMemo(() => buildTimeSeries(orders, db, rf, g), [orders, db, rf, g]);
  const sales = useMemo(() => productSales(db, orders, rf), [db, orders, rf]);
  const stock = useMemo(() => stockValuation(db, filter.branchId || undefined, warehouseIds), [db, filter.branchId, warehouseIds]);
  const vsum = useMemo(() => voucherSummary(db, { from: filter.from, to: filter.to, branchId: filter.branchId || undefined }), [db, filter]);

  const exportCurrent = () => {
    const fname = `bao-cao-${tab}-${filter.from}_${filter.to}`;
    if (tab === 'overview' || tab === 'cashflow') {
      downloadCsv(fname, [
        ['Mốc thời gian', 'Doanh thu thuần', 'Lợi nhuận ước tính', 'Số đơn', 'Tiền thu', 'Tiền chi'],
        ...series.map((p) => [p.tooltipLabel, Math.round(p.revenue), Math.round(p.profit), p.orders, Math.round(p.cashIn), Math.round(p.cashOut)]),
      ]);
    } else if (tab === 'vouchers') {
      downloadCsv(fname, [
        ['Danh mục', 'Loại', 'Số tiền', 'Số phiếu'],
        ...vsum.byCategory.map((c) => [c.category, c.kind === 'receipt' ? 'Thu' : 'Chi', c.amount, c.count]),
      ]);
    } else if (tab === 'receivables') {
      downloadCsv(fname, [
        ['Mã KH', 'Khách hàng', 'Điện thoại', 'Số đơn', 'Tổng mua', 'Còn nợ'],
        ...customerDebtReport(db, { from: filter.from, to: filter.to }, filter.branchId || undefined).map((r) => [r.customer.code, r.customer.name, r.customer.phone, r.orderCount, Math.round(r.totalSales), Math.round(r.outstanding)]),
      ]);
    } else if (tab === 'payables') {
      downloadCsv(fname, [
        ['Mã NCC', 'Nhà cung cấp', 'Số phiếu', 'Tổng nhập', 'Còn nợ'],
        ...supplierDebtReport(db).map((r) => [r.supplier.code, r.supplier.name, r.purchaseCount, r.totalPurchases, r.outstanding]),
      ]);
    } else if (tab === 'inventory') {
      downloadCsv(fname, [
        ['SKU', 'Sản phẩm', 'Biến thể', 'Kho', 'Tồn', 'Giá vốn', 'Giá trị tồn'],
        ...stock.map((r) => [r.sku, r.name, r.label ?? '', warehouseName(db, r.warehouseId), r.quantity, r.costPrice, r.value]),
      ]);
    } else if (tab === 'products') {
      downloadCsv(fname, [
        ['SKU', 'Sản phẩm', 'Biến thể', 'SL bán', 'SL trả', 'SL thuần', 'Doanh thu', 'Giá vốn', 'Lợi nhuận', 'Tỷ suất %'],
        ...sales.map((r) => [r.sku, r.name, r.label ?? '', r.quantity, r.returnedQty, r.netQuantity, Math.round(r.revenue), Math.round(r.cogs), Math.round(r.profit), r.revenue > 0 ? ((r.profit / r.revenue) * 100).toFixed(1) : '']),
      ]);
    } else {
      downloadCsv(fname, [
        ['Mã đơn', 'Ngày', 'Khách', 'Trạng thái', 'Giá trị trả (trước thuế)', 'Đã hoàn tiền', 'Lý do'],
        ...orders.filter((o) => o.returns.length > 0).map((o) => {
          const m = orderMetrics(o);
          return [o.code, formatDateVN(o.createdAt.slice(0, 10), 'long'), o.customerName ?? 'Khách lẻ', o.status, Math.round(m.returns), o.refunded, o.returns.map((r) => r.reason).join('; ')];
        }),
      ]);
    }
  };


  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Báo cáo</h1>
          <p className="text-[13px] text-muted">Kỳ {formatDateVN(filter.from, 'long')} – {formatDateVN(filter.to)} · {filter.branchId ? db.branches.find((b) => b.id === filter.branchId)?.name : 'Tất cả chi nhánh'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => setShowNotes((v) => !v)}><Info size={14} /> Cách tính chỉ số</button>
          {canExport && <button className="btn btn-secondary btn-sm" onClick={exportCurrent}><Download size={14} /> Xuất CSV bảng này</button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterBar filter={filter} onChange={(v) => { setFilter(v); }} />
        {gPref !== '' && (
          <select className="input input-sm w-auto" value={g} onChange={(e) => setGPref(e.target.value as ChartGranularity)}>
            <option value="day">Theo ngày</option><option value="week">Theo tuần</option><option value="month">Theo tháng</option>
          </select>
        )}
      </div>

      {showNotes && (
        <div className="card card-pad space-y-2 text-[12.5px] leading-relaxed text-ink-2">
          <h2 className="section-title">Cách tính các chỉ số</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li><b>Doanh thu gộp</b> = tổng (số lượng × giá bán) − chiết khấu dòng hàng − giảm giá đơn, trước thuế và trước trả hàng. Chỉ tính đơn ở trạng thái đã thanh toán / đang xử lý / hoàn tất / trả hàng.</li>
            <li><b>Doanh thu thuần</b> = doanh thu gộp − giá trị hàng trả (phần giảm giá đơn được hoàn theo tỷ lệ số lượng trả). Nếu giá đã gồm thuế, doanh thu được quy về trước thuế.</li>
            <li><b>Thuế GTGT</b> tính trên giá trị sau giảm giá của phần hàng còn lại; hiển thị riêng, không cộng vào doanh thu thuần.</li>
            <li><b>Lợi nhuận ước tính</b> = doanh thu thuần − giá vốn hàng đã bán (giá vốn tại thời điểm bán; hàng trả không nhập lại kho vẫn tính giá vốn).</li>
            <li><b>Tiền thực thu</b> = phần khách trả ngay khi tạo đơn + tất cả phiếu thu phát sinh trong kỳ − hoàn tiền. <b>Tiền chi</b> = tổng phiếu chi trong kỳ (gồm trả NCC, hoàn tiền khách, chi phí vận hành).</li>
            <li><b>Dòng tiền ròng</b> = tiền thực thu − tiền chi. Dòng tiền khác với doanh thu: đơn bán chịu làm doanh thu tăng nhưng chưa có tiền vào; thu nợ cũ làm tiền vào nhưng không tạo doanh thu mới.</li>
            <li><b>Công nợ khách</b> = tổng (tổng phải thu của đơn − đã trả + đã hoàn) của các đơn chưa thu đủ, tính theo số dư hiện tại — không phụ thuộc kỳ lọc; báo cáo lọc theo đơn phát sinh trong kỳ.</li>
            <li><b>Đơn chưa thu đủ</b> vẫn ghi nhận đủ doanh thu và lợi nhuận theo giá trị đơn; phần còn thiếu nằm ở công nợ.</li>
            <li><b>Giá trị tồn kho</b> = tồn × giá vốn hiện tại của SKU/biến thể (bình quân theo lần nhập gần nhất).</li>
            <li><b>Tỷ suất lợi nhuận</b> = lợi nhuận / doanh thu thuần. Hiệu quả sản phẩm tính theo doanh thu thuần sau phân bổ giảm giá đơn.</li>
            <li>Đơn <b>nháp / chờ thanh toán / đã hủy</b> không tính vào doanh thu, lợi nhuận, công nợ.</li>
          </ul>
        </div>
      )}

      <div className="card">
        <div className="flex flex-wrap gap-1 border-b border-line px-2 sm:px-3">
          {TABS.map((t) => <button key={t.key} className={`tab ${tab === t.key ? 'tab-active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
        </div>

        {/* 1. Tổng hợp doanh thu & lợi nhuận */}
        {tab === 'overview' && (
          <div className="space-y-3 p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Stat label="Doanh thu gộp" value={formatMoney(s.grossRevenue)} hint="Sau giảm giá, trước trả hàng & thuế" />
              <Stat label="Trả hàng" value={formatMoney(s.returnsValue)} hint="Giá trị hàng khách trả (trước thuế)" tone="danger" />
              <Stat label="Doanh thu thuần" value={formatMoney(s.netRevenue)} hint="Gộp − trả hàng" tone="brand" />
              {canCost && <Stat label="Lợi nhuận ước tính" value={formatMoney(s.profit)} hint={`Tỷ suất ${formatPercent(s.profitMargin)}`} tone={s.profit >= 0 ? 'positive' : 'danger'} />}
            </div>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Stat label="Số đơn" value={formatNumber(s.orderCount)} hint="Đơn ghi nhận doanh thu" />
              <Stat label="Giá trị đơn TB" value={formatMoney(s.avgOrderValue)} hint="Doanh thu thuần / số đơn" />
              <Stat label="Thuế GTGT (đơn)" value={formatMoney(s.tax)} hint="Phải nộp theo đơn trong kỳ" />
              {canCost && <Stat label="Giá vốn hàng bán" value={formatMoney(s.cogs)} hint="Theo giá vốn tại thời điểm bán" />}
            </div>

            <div className="h-72 rounded-xl border border-line p-3">
              <div className="mb-1 flex items-center justify-between">
                <h2 className="section-title">Doanh thu theo {g === 'day' ? 'ngày' : g === 'week' ? 'tuần' : 'tháng'}</h2>
                <span className="text-[11.5px] text-muted">{series.length} mốc</span>
              </div>
              <ResponsiveContainer width="100%" height="92%">
                <BarChart data={series} margin={{ top: 6, right: 6, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="#D7E3F4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactNumber(v as number)} width={58} />
                  <Tooltip formatter={(v, name) => [formatMoney(Number(v ?? 0)), String(name)]} labelFormatter={(l, payload) => (payload?.[0]?.payload as { tooltipLabel?: string })?.tooltipLabel ?? l} contentStyle={{ borderRadius: 10, border: '1px solid #D7E3F4', fontSize: 12.5 }} />
                  <Bar dataKey="revenue" name="Doanh thu thuần" fill="#1D63D8" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  {canCost && <Bar dataKey="profit" name="Lợi nhuận" fill="#12A5C9" radius={[4, 4, 0, 0]} maxBarSize={26} />}
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Mốc</th><th className="text-right">Số đơn</th><th className="text-right">Doanh thu thuần</th>{canCost && <th className="text-right">Lợi nhuận</th>}<th className="text-right">Tiền thu</th><th className="text-right">Tiền chi</th></tr></thead>
                <tbody>
                  {series.map((p) => (
                    <tr key={p.key}>
                      <td>{p.tooltipLabel}</td><td className="num">{p.orders}</td><td className="num font-medium">{formatMoney(p.revenue)}</td>
                      {canCost && <td className="num text-positive">{formatMoney(p.profit)}</td>}
                      <td className="num">{formatMoney(p.cashIn)}</td><td className="num text-danger">{formatMoney(p.cashOut)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 2. Dòng tiền */}
        {tab === 'cashflow' && (
          <div className="space-y-3 p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Stat label="Tiền thực thu" value={formatMoney(s.cashIn)} hint="Thu tại quầy + phiếu thu trong kỳ" tone="positive" />
              <Stat label="Tiền chi" value={formatMoney(s.cashOut)} hint="Phiếu chi trong kỳ" tone="danger" />
              <Stat label="Dòng tiền ròng" value={formatMoney(s.netCashFlow)} hint="Thu − chi" tone={s.netCashFlow >= 0 ? 'positive' : 'danger'} />
              <Stat label="Chênh lệch DT thuần − tiền thu" value={formatMoney(s.netRevenue - s.cashIn)} hint="Do bán chịu và thu nợ cũ" />
            </div>
            <div className="h-72 rounded-xl border border-line p-3">
              <h2 className="section-title mb-1">Dòng tiền vào / ra</h2>
              <ResponsiveContainer width="100%" height="90%">
                <LineChart data={series} margin={{ top: 6, right: 6, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="#D7E3F4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactNumber(v as number)} width={58} />
                  <Tooltip formatter={(v, name) => [formatMoney(Number(v ?? 0)), String(name)]} labelFormatter={(l, payload) => (payload?.[0]?.payload as { tooltipLabel?: string })?.tooltipLabel ?? l} contentStyle={{ borderRadius: 10, border: '1px solid #D7E3F4', fontSize: 12.5 }} />
                  <Line type="monotone" dataKey="cashIn" name="Tiền thu" stroke="#0B8A78" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="cashOut" name="Tiền chi" stroke="#B93A2E" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Mốc</th><th className="text-right">Doanh thu thuần</th><th className="text-right">Tiền thu</th><th className="text-right">Tiền chi</th><th className="text-right">Ròng</th></tr></thead>
                <tbody>
                  {series.map((p) => (
                    <tr key={p.key}><td>{p.tooltipLabel}</td><td className="num">{formatMoney(p.revenue)}</td><td className="num text-positive">{formatMoney(p.cashIn)}</td><td className="num text-danger">{formatMoney(p.cashOut)}</td><td className={`num font-medium ${p.cashIn - p.cashOut >= 0 ? 'text-positive' : 'text-danger'}`}>{formatMoney(p.cashIn - p.cashOut)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. Thu chi */}
        {tab === 'vouchers' && (
          <div className="space-y-3 p-3 sm:p-4">
            <div className="grid grid-cols-3 gap-2.5">
              <Stat label="Tổng phiếu thu" value={formatMoney(vsum.receipts)} tone="positive" />
              <Stat label="Tổng phiếu chi" value={formatMoney(vsum.payments)} tone="danger" />
              <Stat label="Chênh lệch" value={formatMoney(vsum.receipts - vsum.payments)} tone={vsum.receipts - vsum.payments >= 0 ? 'positive' : 'danger'} />
            </div>
            {vsum.byCategory.length === 0 ? <EmptyState title="Không có phiếu thu/chi trong kỳ" /> : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Danh mục</th><th>Loại</th><th className="text-right">Số phiếu</th><th className="text-right">Số tiền</th><th className="text-right">Tỷ trọng</th></tr></thead>
                  <tbody>
                    {vsum.byCategory.map((c) => (
                      <tr key={`${c.kind}-${c.category}`}>
                        <td className="font-medium">{c.category}</td>
                        <td>{c.kind === 'receipt' ? <span className="badge badge-green">Thu</span> : <span className="badge badge-red">Chi</span>}</td>
                        <td className="num">{c.count}</td>
                        <td className={`num font-semibold ${c.kind === 'receipt' ? 'text-positive' : 'text-danger'}`}>{formatMoney(c.amount)}</td>
                        <td className="num text-muted">{formatPercent((c.amount / ((c.kind === 'receipt' ? vsum.receipts : vsum.payments) || 1)) * 100)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 4. Công nợ khách */}
        {tab === 'receivables' && (() => {
          const rows = customerDebtReport(db, { from: filter.from, to: filter.to }, filter.branchId || undefined);
          const total = rows.reduce((x, r) => x + r.outstanding, 0);
          return (
            <div className="space-y-3 p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <Stat label="Tổng công nợ khách" value={formatMoney(total)} tone="danger" />
                <Stat label="Số khách còn nợ" value={formatNumber(rows.filter((r) => r.outstanding > 0).length)} />
                <Stat label="Phát sinh trong kỳ" value={formatMoney(s.receivables)} hint="Còn lại của đơn tạo trong kỳ" />
              </div>
              {rows.length === 0 ? <EmptyState title="Không có công nợ khách hàng" /> : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>Khách hàng</th><th className="text-right">Số đơn</th><th className="text-right">Tổng mua</th><th className="text-right">Còn nợ</th><th>Đơn gần nhất</th></tr></thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.customer.id}>
                          <td><div className="font-medium">{r.customer.name}</div><div className="text-[11px] text-muted">{r.customer.code} · {r.customer.phone}</div></td>
                          <td className="num">{r.orderCount}</td><td className="num">{formatMoney(r.totalSales)}</td>
                          <td className={`num font-semibold ${r.outstanding > 0 ? 'text-danger' : 'text-muted'}`}>{r.outstanding > 0 ? formatMoney(r.outstanding) : '—'}</td>
                          <td className="text-[12px] text-muted">{r.lastOrderAt ? formatDateVN(r.lastOrderAt.slice(0, 10)) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}

        {/* 5. Công nợ NCC */}
        {tab === 'payables' && (() => {
          const rows = supplierDebtReport(db);
          return (
            <div className="space-y-3 p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <Stat label="Tổng công nợ NCC" value={formatMoney(rows.reduce((x, r) => x + r.outstanding, 0))} tone="danger" />
                <Stat label="Số NCC còn nợ" value={formatNumber(rows.filter((r) => r.outstanding > 0).length)} />
                <Stat label="Phát sinh nhập trong kỳ" value={formatMoney(s.payables)} hint="Còn lại của phiếu nhập tạo trong kỳ" />
              </div>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Nhà cung cấp</th><th className="text-right">Số phiếu</th><th className="text-right">Tổng nhập</th><th className="text-right">Còn nợ</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.supplier.id}>
                        <td className="font-medium">{r.supplier.name}</td><td className="num">{r.purchaseCount}</td>
                        <td className="num">{formatMoney(r.totalPurchases)}</td>
                        <td className={`num font-semibold ${r.outstanding > 0 ? 'text-danger' : 'text-muted'}`}>{r.outstanding > 0 ? formatMoney(r.outstanding) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* 6. Tồn kho */}
        {tab === 'inventory' && (() => {
          const totalValue = stock.reduce((x, r) => x + r.value, 0);
          const totalQty = stock.reduce((x, r) => x + r.quantity, 0);
          return (
            <div className="space-y-3 p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <Stat label="Giá trị tồn kho" value={canCost ? formatMoney(totalValue) : '•••'} hint={canCost ? 'Theo giá vốn hiện tại' : 'Cần quyền xem giá vốn'} />
                <Stat label="Tổng số lượng tồn" value={formatNumber(totalQty)} />
                <Stat label="Số SKU có tồn" value={formatNumber(new Set(stock.map((r) => r.sku)).size)} />
              </div>
              {stock.length === 0 ? <EmptyState icon={<BarChart3 size={22} />} title="Không có tồn kho trong phạm vi lọc" /> : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>SKU</th><th>Sản phẩm</th><th>Kho</th><th className="text-right">Tồn</th>{canCost && <><th className="text-right">Giá vốn</th><th className="text-right">Giá trị tồn</th></>}</tr></thead>
                    <tbody>
                      {stock.sort((a, b) => b.value - a.value).map((r, i) => (
                        <tr key={i}>
                          <td className="font-mono text-[12px]">{r.sku}</td>
                          <td>{r.name}{r.label ? <span className="text-muted"> · {r.label}</span> : ''}</td>
                          <td className="text-[12px]">{warehouseName(db, r.warehouseId)}</td>
                          <td className="num">{r.quantity}</td>
                          {canCost && <><td className="num text-muted">{formatMoney(r.costPrice)}</td><td className="num font-medium">{formatMoney(r.value)}</td></>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}

        {/* 7. Hiệu quả sản phẩm */}
        {tab === 'products' && (
          <div className="p-3 sm:p-4">
            {sales.length === 0 ? <EmptyState title="Chưa có dữ liệu bán trong kỳ" /> : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>#</th><th>Sản phẩm</th><th>Danh mục</th><th className="text-right">SL bán</th><th className="text-right">SL trả</th><th className="text-right">Doanh thu thuần</th>{canCost && <><th className="text-right">Giá vốn</th><th className="text-right">Lợi nhuận</th><th className="text-right">Tỷ suất</th></>}</tr></thead>
                  <tbody>
                    {sales.map((r, i) => {
                      const p = db.products.find((x) => x.id === r.productId);
                      return (
                        <tr key={`${r.productId}-${r.variantId ?? ''}`}>
                          <td className="text-muted">{i + 1}</td>
                          <td><div className="font-medium">{r.name}{r.label ? <span className="text-muted"> · {r.label}</span> : ''}</div><div className="text-[11px] text-muted">{r.sku}{p ? ` · ${brandName(db, p.brandId)}` : ''}</div></td>
                          <td className="text-[12px] text-muted">{categoryName(db, p?.categoryId)}</td>
                          <td className="num">{r.quantity}</td><td className="num">{r.returnedQty || '—'}</td>
                          <td className="num font-medium">{formatMoney(r.revenue)}</td>
                          {canCost && <><td className="num text-muted">{formatMoney(r.cogs)}</td><td className={`num font-semibold ${r.profit >= 0 ? 'text-positive' : 'text-danger'}`}>{formatMoney(r.profit)}</td><td className="num">{r.revenue > 0 ? formatPercent((r.profit / r.revenue) * 100) : '—'}</td></>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 8. Trả hàng */}
        {tab === 'returns' && (() => {
          const retOrders = orders.filter((o) => o.returns.length > 0).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          return (
            <div className="space-y-3 p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <Stat label="Số đơn có trả hàng" value={formatNumber(retOrders.length)} />
                <Stat label="Giá trị trả (trước thuế)" value={formatMoney(s.returnsValue)} tone="danger" />
                <Stat label="Tỷ lệ trả hàng" value={s.grossRevenue > 0 ? formatPercent((s.returnsValue / s.grossRevenue) * 100) : '0%'} hint="Trả hàng / doanh thu gộp" />
              </div>
              {retOrders.length === 0 ? <EmptyState title="Không có đơn trả hàng trong kỳ" /> : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>Đơn</th><th>Ngày</th><th>Khách</th><th>Lý do</th><th className="text-right">Giá trị trả</th><th className="text-right">Đã hoàn</th></tr></thead>
                    <tbody>
                      {retOrders.map((o) => (
                        <tr key={o.id}>
                          <td className="font-medium">{o.code}</td>
                          <td className="text-[12px] text-muted">{formatDateVN(o.createdAt.slice(0, 10))}</td>
                          <td>{o.customerName ?? 'Khách lẻ'}</td>
                          <td className="max-w-[240px] text-[12.5px]">{o.returns.map((r) => `${r.reason} (${r.restock ? 'nhập kho' : 'không nhập kho'})`).join('; ')}</td>
                          <td className="num">{formatMoney(orderMetrics(o).returns)}</td>
                          <td className="num font-medium text-danger">{formatMoney(o.refunded)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      <p className="text-[11.5px] text-muted">
        Phương thức thanh toán: {db.paymentMethods.map((m) => methodLabel(db.paymentMethods, m.id)).join(', ')}.
      </p>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'positive' | 'danger' | 'brand' }) {
  const color = tone === 'positive' ? 'text-positive' : tone === 'danger' ? 'text-danger' : tone === 'brand' ? 'text-brand' : '';
  return (
    <div className="rounded-xl border border-line bg-mist/60 px-3 py-2.5">
      <div className="kpi-label">{label}</div>
      <div className={`mt-0.5 font-display text-[19px] font-semibold tabular-nums ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted">{hint}</div>}
    </div>
  );
}
