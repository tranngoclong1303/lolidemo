import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { FilterBar, useFilterBar } from '../../components/Filters';
import { formatCompactNumber, formatMoney, formatNumber, formatPercent } from '../../lib/format';
import { formatDateTimeVN } from '../../lib/date';
import { downloadCsv } from '../../lib/csv';
import { FEE_LABEL, ITEM_STATUS, debtOf, displayStatus, effectiveStatus, itemStats, moneyOf, notReadyForNext, openJobs, rentalSummary, type ItemStat } from '../../domain/rental/core';
import type { FeeType } from '../../domain/rental/types';
import { ItemBadge, Page, RentalBadge, useRental } from './shared';

type Tab = 'money' | 'items' | 'schedule' | 'care';
const TABS: [Tab, string][] = [['money', 'Doanh thu & cọc'], ['items', 'Hiệu quả từng món'], ['schedule', 'Lịch & trễ hạn'], ['care', 'Giặt, sửa & thất lạc']];
type Cell = string | number | undefined;

export default function RentalReports() {
  const { r, now, allow, item, model, branch } = useRental();
  const f0 = useFilterBar('30d');
  const [filter, setFilter] = useState({ preset: f0.preset, branchId: '', from: f0.from, to: f0.to });
  const [tab, setTab] = useState<Tab>('money');
  const [group, setGroup] = useState<'item' | 'model' | 'category'>('item');
  const cost = allow('view_cost');
  const s = rentalSummary(r, filter.from, filter.to, filter.branchId || undefined);
  const stats = itemStats(r, filter.from, filter.to, now, filter.branchId || undefined);
  const inBranch = (id: string) => !filter.branchId || id === filter.branchId;
  const bookings = r.bookings.filter((b) => inBranch(b.branchId));

  const grouped = (key: (x: ItemStat) => string) => {
    const map = new Map<string, ItemStat[]>();
    for (const x of stats) map.set(key(x), [...(map.get(key(x)) ?? []), x]);
    return [...map].map(([name, xs]) => {
      const add = (g: (x: ItemStat) => number) => xs.reduce((a, x) => a + g(x), 0);
      const invested = add((x) => x.item.purchaseCost);
      return { name, id: '', sub: `${xs.length} món`, rentals: add((x) => x.rentals), days: add((x) => x.days), utilization: add((x) => x.utilization) / xs.length, revenue: add((x) => x.revenue), cost: add((x) => x.cost), profit: add((x) => x.profit), payback: invested ? add((x) => (x.payback * x.item.purchaseCost)) / invested : 0 };
    });
  };
  const rows = (group === 'item' ? stats.map((x) => ({ name: x.item.code, id: x.item.id, sub: x.model.name, rentals: x.rentals, days: x.days, utilization: x.utilization, revenue: x.revenue, cost: x.cost, profit: x.profit, payback: x.payback })) : grouped((x) => (group === 'model' ? x.model.name : x.model.category))).sort((a, b) => b.revenue - a.revenue);

  const owing = bookings.filter((b) => debtOf(b) > 0 || moneyOf(b).securityHeld > 0 || moneyOf(b).refundable > 0);
  const upcoming = bookings.filter((b) => ['confirmed', 'picked_up'].includes(b.status)).sort((a, b) => (a.status === 'picked_up' ? a.end : a.start).localeCompare(b.status === 'picked_up' ? b.end : b.start));
  const inCare = r.items.filter((i) => inBranch(i.branchId) && ['wait_wash', 'washing', 'wait_repair', 'repairing'].includes(i.status));
  const lost = r.items.filter((i) => inBranch(i.branchId) && (i.status === 'lost' || r.bookings.some((b) => b.lines.some((l) => l.itemId === i.id && l.returned && l.returned.damage !== 'none'))));
  const risky = notReadyForNext(r, now).filter((x) => inBranch(x.item.branchId));

  const exportCsv = () => {
    const data: Cell[][] = tab === 'money' ? [['Chỉ số', 'Số tiền'], ['Doanh thu tiền thuê', s.rental], ['Phí phát sinh', s.fees], ['Cọc bảo đảm đang giữ', s.held], ['Cần hoàn khách', s.refund], ['Công nợ', s.debt], [], ['Booking', 'Khách', 'Còn nợ', 'Cọc đang giữ', 'Cần hoàn'], ...owing.map((b) => [b.code, b.customerName, debtOf(b), moneyOf(b).securityHeld, moneyOf(b).refundable])]
      : tab === 'items' ? [['Món / nhóm', 'Mô tả', 'Số lần thuê', 'Số ngày thuê', 'Tỷ lệ sử dụng %', 'Doanh thu', ...(cost ? ['Chi phí giặt sửa', 'Lợi nhuận ước tính', 'Thu hồi vốn %'] : [])], ...rows.map((x) => [x.name, x.sub, x.rentals, x.days.toFixed(1), x.utilization.toFixed(1), x.revenue, ...(cost ? [x.cost, x.profit, x.payback.toFixed(1)] : [])])]
        : tab === 'schedule' ? [['Booking', 'Khách', 'SĐT', 'Nhận', 'Trả', 'Trễ hạn'], ...upcoming.map((b) => [b.code, b.customerName, b.customerPhone, b.start, b.end, displayStatus(b, now) === 'overdue' ? 'Có' : ''])]
          : [['Mã món', 'Mẫu', 'Trạng thái'], ...[...inCare, ...lost].map((i) => [i.code, model(i.modelId)?.name, ITEM_STATUS[effectiveStatus(r, i, now)].label])];
    downloadCsv(`bao-cao-thue-${tab}-${filter.from}-${filter.to}`, data);
  };
  const kpi = (label: string, v: number, hint: string, tone = '') => <div className="card card-pad"><div className="kpi-label">{label}</div><div className={`kpi-value mt-1 ${tone}`}>{formatMoney(v)}</div><div className="mt-0.5 text-[11.5px] text-muted">{hint}</div></div>;
  const chart = grouped((x) => x.model.category).sort((a, b) => b.revenue - a.revenue);

  return (
    <Page title="Báo cáo cho thuê" sub="Tiền thuê ghi nhận ngày giao đồ, phí ghi nhận ngày phát sinh" actions={<><FilterBar filter={filter} onChange={setFilter} /><button className="btn btn-secondary btn-sm" onClick={exportCsv}><Download size={14} /> Xuất CSV</button></>}>
      <div className="card flex flex-wrap px-2">{TABS.map(([k, label]) => <button key={k} className={`tab ${tab === k ? 'tab-active' : ''}`} onClick={() => setTab(k)}>{label}</button>)}</div>
      {tab === 'money' && <>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
          {kpi('Doanh thu tiền thuê', s.rental, 'Trong kỳ đã chọn')}{kpi('Phí phát sinh', s.fees, 'Trễ, giặt, hư hỏng, mất đồ, hủy')}{kpi('Công nợ thuê', s.debt, 'Tính đến hiện tại', s.debt ? 'text-danger' : '')}
          {kpi('Cọc bảo đảm đang giữ', s.held, 'Tính đến hiện tại')}{kpi('Tiền cần hoàn khách', s.refund, 'Các đơn đã trả đồ hoặc đã hủy', 'text-brand')}{kpi('Cọc giữ chỗ chưa giao đồ', s.holdDeposits, 'Thu trước, chưa tính doanh thu')}
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="card card-pad"><h2 className="section-title">Doanh thu theo loại trang phục</h2><div className="mt-3 h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={chart} margin={{ left: -8, right: 4 }}><CartesianGrid strokeDasharray="2 4" stroke="#D7E3F4" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} /><YAxis tick={{ fontSize: 11, fill: '#5A6B86' }} axisLine={false} tickLine={false} width={58} tickFormatter={(v) => formatCompactNumber(Number(v))} /><Tooltip formatter={(v) => [formatMoney(Number(v ?? 0)), 'Doanh thu']} /><Bar dataKey="revenue" fill="#1D63D8" radius={[4, 4, 0, 0]} maxBarSize={44} /></BarChart></ResponsiveContainer></div></div>
          <div className="card card-pad"><h2 className="section-title">Phí phát sinh theo loại</h2><dl className="mt-2 divide-y divide-line">{(Object.keys(FEE_LABEL) as FeeType[]).filter((k) => s.feeByType[k]).map((k) => <div key={k} className="flex justify-between py-2 text-[13px]"><dt>{FEE_LABEL[k]}</dt><dd className="font-semibold">{formatMoney(s.feeByType[k] ?? 0)}</dd></div>)}{!s.fees && <p className="py-2 text-[13px] text-muted">Không có phí trong kỳ.</p>}</dl></div>
        </div>
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Booking còn nợ / đang giữ cọc</th><th>Khách</th><th>Trạng thái</th><th className="text-right">Còn nợ</th><th className="text-right">Cọc đang giữ</th><th className="text-right">Cần hoàn</th></tr></thead><tbody>{owing.map((b) => { const m = moneyOf(b); return <tr key={b.id}><td><Link className="font-semibold text-brand" to={`/rental/bookings/${b.id}`}>{b.code}</Link></td><td>{b.customerName}</td><td><RentalBadge booking={b} /></td><td className="num">{formatMoney(debtOf(b))}</td><td className="num">{formatMoney(m.securityHeld)}</td><td className="num">{formatMoney(m.refundable)}</td></tr>; })}</tbody></table></div>
      </>}
      {tab === 'items' && <div className="card overflow-hidden"><div className="flex flex-wrap gap-1.5 border-b border-line p-3">{([['item', 'Từng món'], ['model', 'Theo mẫu'], ['category', 'Theo loại']] as const).map(([k, l]) => <button key={k} className={`chip ${group === k ? 'chip-active' : ''}`} onClick={() => setGroup(k)}>{l}</button>)}</div>
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Món / nhóm</th><th className="text-right">Số lần thuê</th><th className="text-right">Số ngày thuê</th><th>Tỷ lệ sử dụng</th><th className="text-right">Doanh thu</th>{cost && <><th className="text-right">Giặt / sửa</th><th className="text-right">Lợi nhuận ước tính</th><th className="text-right">Thu hồi vốn</th></>}</tr></thead><tbody>{rows.map((x) => <tr key={x.id || x.name}><td>{x.id ? <Link className="font-semibold text-brand" to={`/rental/items/${x.id}`}>{x.name}</Link> : <b>{x.name}</b>}<span className="block text-[12px] text-muted">{x.sub}</span></td><td className="num">{x.rentals}</td><td className="num">{formatNumber(x.days, 1)}</td><td><div className="flex items-center gap-2"><span className="h-1.5 w-20 overflow-hidden rounded-full bg-line"><i className="block h-full bg-brand" style={{ width: `${x.utilization}%` }} /></span>{formatPercent(x.utilization)}</div></td><td className="num font-semibold">{formatMoney(x.revenue)}</td>{cost && <><td className="num">{formatMoney(x.cost)}</td><td className={`num font-semibold ${x.profit < 0 ? 'text-danger' : ''}`}>{formatMoney(x.profit)}</td><td className="num">{formatPercent(x.payback)}</td></>}</tr>)}</tbody></table></div>
        {cost && <p className="border-t border-line px-3 py-2 text-[12px] text-muted">Lợi nhuận ước tính = doanh thu và phí của món, trừ chi phí giặt / sửa trong kỳ. Thu hồi vốn tính từ lúc mua: (doanh thu − giặt / sửa) ÷ giá mua.</p>}</div>}
      {tab === 'schedule' && <div className="table-wrap"><table className="tbl"><thead><tr><th>Booking</th><th>Khách</th><th>Việc tiếp theo</th><th>Món</th><th>Trạng thái</th></tr></thead><tbody>{upcoming.map((b) => <tr key={b.id}><td><Link className="font-semibold text-brand" to={`/rental/bookings/${b.id}`}>{b.code}</Link></td><td>{b.customerName}<span className="block text-[12px] text-muted">{b.customerPhone}</span></td><td>{b.status === 'picked_up' ? `Trả ${formatDateTimeVN(b.end)}` : `Nhận ${formatDateTimeVN(b.start)}`}</td><td className="text-[12.5px]">{b.lines.map((l) => item(l.itemId)?.code).join(', ')}</td><td><RentalBadge booking={b} /></td></tr>)}</tbody></table></div>}
      {tab === 'care' && <>
        {cost && <div className="grid grid-cols-2 gap-2.5">{kpi('Chi phí giặt', s.washCost, 'Việc hoàn thành trong kỳ')}{kpi('Chi phí sửa', s.repairCost, 'Việc hoàn thành trong kỳ')}</div>}
        <div className="grid gap-3 lg:grid-cols-3">{([['Đang giặt / sửa', inCare.map((i) => ({ i, text: openJobs(r, i.id).map((j) => `${j.code} hạn ${formatDateTimeVN(j.dueAt)}`).join(', ') || 'Chưa có việc' }))], ['Chưa sẵn sàng cho lịch tiếp theo', risky.map((x) => ({ i: x.item, text: `${x.reason} · ${x.booking.code} nhận ${formatDateTimeVN(x.booking.start)}` }))], ['Từng hư hỏng / thất lạc', lost.map((i) => ({ i, text: `${branch(i.branchId)} · ${i.condition}` }))]] as const).map(([title, xs]) => <div key={title} className="card"><h2 className="section-title px-4 pt-3">{title} · {xs.length}</h2><div className="mt-2 divide-y divide-line">{xs.map(({ i, text }) => <Link key={i.id} to={`/rental/items/${i.id}`} className="block px-4 py-2.5 text-[13px] hover:bg-mist"><span className="flex justify-between gap-2"><b className="text-brand">{i.code}</b><ItemBadge item={i} /></span><span className="text-[12px] text-muted">{text}</span></Link>)}{!xs.length && <p className="px-4 pb-4 text-[13px] text-muted">Không có món nào.</p>}</div></div>)}</div>
      </>}
    </Page>
  );
}
