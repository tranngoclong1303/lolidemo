import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp, TrendingDown, ShoppingBag, Banknote, Wallet, Scale,
  ArrowRight, CalendarDays, PackageX, AlertTriangle, LayoutGrid,
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar,
} from 'recharts';
import { useStore } from '../app/store';
import { FilterBar, useFilterBar } from '../components/Filters';
import { OrderStatusBadge, BookingModeBadge } from '../components/badges';
import { EmptyState } from '../components/ui';
import { formatMoney, formatCompactNumber, formatNumber } from '../lib/format';
import { granularityFor, buildTimeSeries, summarizeOrders, productSales, filterOrders } from '../domain/reports';
import { lowStockRows, expiringLots } from '../domain/rules';
import { bookingsAgenda } from '../domain/reports';
import { can } from '../domain/permissions';
import { ORDER_STATUS } from '../domain/rules';
import { formatDateVN, relativeDate } from '../lib/date';
import type { ChartGranularity } from '../domain/reports';

const CHART_COLORS = { revenue: '#1D63D8', profit: '#12A5C9', cash: '#1D63D8', cashOut: '#B93A2E' };

export default function Dashboard() {
  const { db, currentUser } = useStore();
  const f0 = useFilterBar('30d');
  const [filter, setFilter] = useState({ preset: f0.preset, branchId: f0.branchId, from: f0.from, to: f0.to });
  const today = db.settings.demoDate;
  const canSeeCost = can(db, currentUser, 'reports', 'view_cost');
  const warehouseIds = useMemo(() => {
    if (!filter.branchId) return undefined;
    return new Set(db.warehouses.filter((w) => w.branchId === filter.branchId).map((w) => w.id));
  }, [db.warehouses, filter.branchId]);

  const g: ChartGranularity = useMemo(() => granularityFor(filter.from, filter.to), [filter.from, filter.to]);
  const rf = { from: filter.from, to: filter.to, branchId: filter.branchId || undefined, warehouseIds };

  const orders = useMemo(() => filterOrders(db, rf), [db, rf]);
  const prev = useMemo(() => {
    const days = Math.max(1, Math.round((new Date(filter.to).getTime() - new Date(filter.from).getTime()) / 86400000) + 1);
    const from = new Date(filter.from); from.setDate(from.getDate() - days);
    const to = new Date(filter.from); to.setDate(to.getDate() - 1);
    return summarizeOrders(filterOrders(db, { ...rf, from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }), db, { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) });
  }, [db, rf, filter.from, filter.to]);
  const s = useMemo(() => summarizeOrders(orders, db, { from: filter.from, to: filter.to }), [orders, db, filter.from, filter.to]);
  const series = useMemo(() => buildTimeSeries(orders, db, rf, g), [orders, db, rf, g]);
  const topProducts = useMemo(() => productSales(db, orders, rf).slice(0, 5), [db, orders, rf]);
  const lowStock = useMemo(() => lowStockRows(db, filter.branchId || undefined, warehouseIds).slice(0, 6), [db, filter.branchId, warehouseIds]);
  const expiring = useMemo(() => expiringLots(db, today, db.settings.expiryWarningDays, filter.branchId || undefined, warehouseIds).slice(0, 6), [db, today, filter.branchId, warehouseIds]);
  const agenda = useMemo(() => bookingsAgenda(db, today, filter.branchId || undefined), [db, today, filter.branchId]);
  const recentOrders = useMemo(() =>
    [...db.orders].filter((o) => !filter.branchId || o.branchId === filter.branchId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6),
  [db, filter.branchId]);

  const statusCount = useMemo(() => {
    const c: Record<string, number> = {};
    for (const o of orders) c[o.status] = (c[o.status] ?? 0) + 1;
    return c;
  }, [orders]);

  const kpis = [
    { label: 'Doanh thu gộp', value: s.grossRevenue, icon: TrendingUp, prev: prev.grossRevenue, money: true, hint: 'Sau giảm giá, trước trả hàng & thuế' },
    ...(canSeeCost ? [{ label: 'Doanh thu thuần', value: s.netRevenue, icon: TrendingDown, prev: prev.netRevenue, money: true, hint: 'Đã trừ trả hàng' }] : []),
    { label: 'Số đơn', value: s.orderCount, icon: ShoppingBag, prev: prev.orderCount, money: false, hint: 'Đơn đã ghi nhận doanh thu' },
    { label: 'Giá trị đơn TB', value: s.avgOrderValue, icon: Scale, prev: prev.avgOrderValue, money: true, hint: 'Doanh thu thuần / số đơn' },
    ...(canSeeCost ? [{ label: 'Lợi nhuận ước tính', value: s.profit, icon: Banknote, prev: prev.profit, money: true, hint: 'Doanh thu thuần − giá vốn hàng bán' }] : []),
    { label: 'Tiền thực thu', value: s.cashIn, icon: Wallet, prev: prev.cashIn, money: true, hint: 'Khách trả tại quầy + phiếu thu trong kỳ' },
    { label: 'Tiền chi', value: s.cashOut, icon: Wallet, prev: prev.cashOut, money: true, hint: 'Phiếu chi trong kỳ' },
    { label: 'Công nợ khách', value: s.receivables, icon: Scale, prev: prev.receivables, money: true, hint: 'Chưa thu đủ từ đơn trong kỳ' },
  ].filter(Boolean) as { label: string; value: number; icon: typeof TrendingUp; prev: number; money: boolean; hint: string }[];

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 px-3 py-4 sm:px-5 sm:py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Tổng quan bán lẻ</h1>
          <p className="mt-0.5 text-[13px] text-muted">Hôm nay {formatDateVN(today, 'full')}</p>
        </div>
        <FilterBar filter={filter} onChange={setFilter} />
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="card card-pad">
            <div className="flex items-center justify-between">
              <span className="kpi-label">{k.label}</span>
              <k.icon size={15} className="text-muted" />
            </div>
            <div className="kpi-value mt-1.5">{k.money ? formatMoney(k.value, { compact: k.value >= 1e9 }) : formatNumber(k.value)}</div>
            <div className="mt-1 flex items-center gap-1.5"><Delta2 current={k.value} prev={k.prev} /><span className="truncate text-[10.5px] text-muted/80" title={k.hint}>{k.hint}</span></div>
          </div>
        ))}
      </div>

      {/* Biểu đồ doanh thu + dòng tiền */}
      <div className="grid gap-3 lg:grid-cols-5">
        <div className="card card-pad lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title">Doanh thu{canSeeCost ? ' & lợi nhuận' : ''}</h2>
            <span className="text-[11px] text-muted">{g === 'day' ? 'Theo ngày' : g === 'week' ? 'Theo tuần' : 'Theo tháng'}</span>
          </div>
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART_COLORS.revenue} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={CHART_COLORS.revenue} stopOpacity={0.02} />
                  </linearGradient>
                  {canSeeCost && (
                    <linearGradient id="gProf" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART_COLORS.profit} stopOpacity={0.18} />
                      <stop offset="100%" stopColor={CHART_COLORS.profit} stopOpacity={0.02} />
                    </linearGradient>
                  )}
                </defs>
                <CartesianGrid strokeDasharray="2 4" stroke="#D7E3F4" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactNumber(v as number)} width={58} />
                <Tooltip formatter={(v, name) => [formatMoney(Number(v ?? 0)), String(name)]} labelFormatter={(l, payload) => (payload?.[0]?.payload as { tooltipLabel?: string })?.tooltipLabel ?? l} contentStyle={{ borderRadius: 10, border: '1px solid #D7E3F4', fontSize: 12.5 }} />
                <Area type="monotone" dataKey="revenue" name="Doanh thu thuần" stroke={CHART_COLORS.revenue} strokeWidth={2} fill="url(#gRev)" />
                {canSeeCost && <Area type="monotone" dataKey="profit" name="Lợi nhuận" stroke={CHART_COLORS.profit} strokeWidth={2} fill="url(#gProf)" />}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex gap-4 text-[11.5px] text-muted">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: CHART_COLORS.revenue }} /> Doanh thu thuần</span>
            {canSeeCost && <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: CHART_COLORS.profit }} /> Lợi nhuận</span>}
          </div>
        </div>

        <div className="card card-pad lg:col-span-2">
          <h2 className="section-title">Dòng tiền</h2>
          <p className="text-[11.5px] text-muted">Tiền thu và tiền chi qua quỹ (phiếu thu/chi + thu tại quầy)</p>
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 4, right: 4, left: -18, bottom: 0 }} barGap={2}>
                <CartesianGrid strokeDasharray="2 4" stroke="#D7E3F4" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompactNumber(v as number)} width={58} />
                <Tooltip formatter={(v, name) => [formatMoney(Number(v ?? 0)), String(name)]} labelFormatter={(l, payload) => (payload?.[0]?.payload as { tooltipLabel?: string })?.tooltipLabel ?? l} contentStyle={{ borderRadius: 10, border: '1px solid #D7E3F4', fontSize: 12.5 }} />
                <Bar dataKey="cashIn" name="Tiền thu" fill={CHART_COLORS.cash} radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="cashOut" name="Tiền chi" fill={CHART_COLORS.cashOut} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex gap-4 text-[11.5px] text-muted">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_COLORS.cash }} /> Tiền thu</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_COLORS.cashOut }} /> Tiền chi</span>
          </div>
        </div>
      </div>

      {/* Trạng thái đơn */}
      <div className="card card-pad">
        <h2 className="section-title">Đơn hàng theo trạng thái</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(ORDER_STATUS).map(([k, v]) => (
            <Link key={k} to={`/orders?status=${k}`} className="chip">
              <span className={`badge ${v.badge}`}>{v.label}</span>
              <span className="font-semibold">{statusCount[k] ?? 0}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* Đơn gần đây */}
        <div className="card">
          <div className="flex items-center justify-between px-4 pt-4 sm:px-5">
            <h2 className="section-title">Đơn gần đây</h2>
            <Link to="/orders" className="btn btn-ghost btn-sm">Xem tất cả <ArrowRight size={14} /></Link>
          </div>
          {recentOrders.length === 0 ? (
            <EmptyState title="Chưa có đơn nào" hint="Đơn mới sẽ xuất hiện tại đây." />
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Mã đơn</th><th>Khách</th><th className="text-right">Tổng</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  {recentOrders.map((o) => (
                    <tr key={o.id}>
                      <td><Link className="font-medium text-brand hover:underline" to={`/orders/${o.id}`}>{o.code}</Link><div className="text-[11px] text-muted">{formatDateVN(o.createdAt.slice(0, 10), 'long')} · {o.createdAt.slice(11, 16)}</div></td>
                      <td className="max-w-[160px] truncate">{o.customerName ?? 'Khách lẻ'}</td>
                      <td className="num font-medium">{formatMoney(o.total)}</td>
                      <td><OrderStatusBadge status={o.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sản phẩm bán chạy */}
        <div className="card">
          <div className="flex items-center justify-between px-4 pt-4 sm:px-5">
            <h2 className="section-title">Sản phẩm bán chạy</h2>
            <Link to="/reports" className="btn btn-ghost btn-sm">Báo cáo chi tiết <ArrowRight size={14} /></Link>
          </div>
          {topProducts.length === 0 ? (
            <EmptyState title="Chưa có dữ liệu bán" />
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Sản phẩm</th><th className="text-right">SL bán</th><th className="text-right">Doanh thu</th>{canSeeCost && <th className="text-right">Lợi nhuận</th>}</tr></thead>
                <tbody>
                  {topProducts.map((p) => (
                    <tr key={`${p.productId}${p.variantId ?? ''}`}>
                      <td><div className="font-medium">{p.name}</div><div className="text-[11px] text-muted">{p.sku}{p.label ? ` · ${p.label}` : ''}</div></td>
                      <td className="num">{p.netQuantity}</td>
                      <td className="num font-medium">{formatMoney(p.revenue, { compact: p.revenue >= 1e8 })}</td>
                      {canSeeCost && <td className="num text-positive">{formatMoney(p.profit, { compact: p.profit >= 1e8 })}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Hàng sắp hết */}
        <div className="card">
          <div className="flex items-center gap-2 px-4 pt-4 sm:px-5">
            <PackageX size={16} className="text-warn" />
            <h2 className="section-title">Hàng sắp hết / hết hàng</h2>
          </div>
          {lowStock.length === 0 ? (
            <EmptyState title="Tồn kho đều trên mức đặt" />
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Sản phẩm</th><th className="text-right">Tồn</th><th className="text-right">Tối thiểu</th><th></th></tr></thead>
                <tbody>
                  {lowStock.map((r, i) => (
                    <tr key={i}>
                      <td><div className="font-medium">{r.product.name}</div><div className="text-[11px] text-muted">{r.variant?.sku ?? r.product.sku}{r.variant ? ` · ${r.variant.label}` : ''}</div></td>
                      <td className="num font-semibold">{r.quantity}</td>
                      <td className="num text-muted">{r.minStock}</td>
                      <td>{r.quantity <= 0 ? <span className="badge badge-red">Hết hàng</span> : <span className="badge badge-amber">Sắp hết</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Hàng sắp hết hạn */}
        <div className="card">
          <div className="flex items-center gap-2 px-4 pt-4 sm:px-5">
            <AlertTriangle size={16} className="text-warn" />
            <h2 className="section-title">Lô hàng sắp hết hạn</h2>
          </div>
          {expiring.length === 0 ? (
            <EmptyState title="Không có lô nào sắp hết hạn" />
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Sản phẩm</th><th>Lô</th><th className="text-right">Tồn</th><th>Hạn dùng</th></tr></thead>
                <tbody>
                  {expiring.map((l) => (
                    <tr key={l.id}>
                      <td><div className="font-medium">{l.product?.name}</div><div className="text-[11px] text-muted">{l.product?.sku}</div></td>
                      <td className="font-mono text-[12px]">{l.lotCode}</td>
                      <td className="num font-semibold">{l.quantity}</td>
                      <td>
                        <span className={l.status === 'expired' ? 'badge badge-red' : 'badge badge-amber'}>
                          {l.status === 'expired' ? `Quá hạn ${-l.daysLeft} ngày` : `Còn ${l.daysLeft} ngày`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Lịch đặt sắp tới */}
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between px-4 pt-4 sm:px-5">
            <div className="flex items-center gap-2">
              <CalendarDays size={16} className="text-brand" />
              <h2 className="section-title">Lịch đặt sắp tới</h2>
            </div>
            <Link to="/bookings" className="btn btn-ghost btn-sm">Lịch đặt <ArrowRight size={14} /></Link>
          </div>
          {agenda.overdue.length > 0 && (
            <div className="mx-4 mt-3 flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] text-danger sm:mx-5">
              <AlertTriangle size={15} /> {agenda.overdue.length} lịch đã qua ngày hẹn chưa hoàn tất — cần xử lý.
            </div>
          )}
          {agenda.upcoming.length === 0 ? (
            <EmptyState icon={<LayoutGrid size={20} />} title="Không có lịch nào trong 7 ngày tới" hint="Lịch giữ hàng, dịch vụ và giao hàng sẽ hiển thị tại đây." />
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Thời gian</th><th>Khách</th><th>Loại</th><th>Nội dung</th><th className="text-right">Còn lại</th></tr></thead>
                <tbody>
                  {agenda.upcoming.slice(0, 6).map(({ booking: b }) => {
                    const remaining = Math.max(0, b.totalEstimate - b.payments.reduce((x, p) => x + p.amount, 0));
                    return (
                      <tr key={b.id}>
                        <td><div className="font-medium">{relativeDate(b.date, today)} · {b.startTime}</div><div className="text-[11px] text-muted">{formatDateVN(b.date, 'long')}</div></td>
                        <td className="max-w-[150px] truncate">{b.customerName}</td>
                        <td><BookingModeBadge mode={b.mode} /></td>
                        <td className="max-w-[220px] truncate">{b.items.map((i) => i.name).join(', ')}</td>
                        <td className="num font-medium">{remaining > 0 ? formatMoney(remaining) : <span className="badge badge-green">Đã đủ tiền</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Delta2({ current, prev }: { current: number; prev: number }) {
  if (!prev) return <span className="text-[11px] text-muted">—</span>;
  const pct = ((current - prev) / Math.abs(prev)) * 100;
  const up = pct >= 0;
  return (
    <span className={`text-[11px] font-medium ${up ? 'text-positive' : 'text-danger'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
    </span>
  );
}
