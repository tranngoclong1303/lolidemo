import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Plus, Download, Eye } from 'lucide-react';
import { useStore } from '../app/store';
import { OrderStatusBadge } from '../components/badges';
import { EmptyState, Pagination } from '../components/ui';
import { formatMoney } from '../lib/format';
import { formatDateTimeVN } from '../lib/date';
import { downloadCsv } from '../lib/csv';
import { ORDER_STATUS } from '../domain/rules';
import { calcOrderNet } from '../domain/rules';
import { can } from '../domain/permissions';
import { useSearchParams } from 'react-router-dom';

const PAGE_SIZE = 15;

export default function Orders() {
  const { db, currentUser } = useStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [branch, setBranch] = useState('');
  const [page, setPage] = useState(1);
  const canExport = can(db, currentUser, 'orders', 'export');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.orders]
      .filter((o) => (!status || o.status === status) && (!branch || o.branchId === branch))
      .filter((o) => !q || o.code.toLowerCase().includes(q) || (o.customerName ?? '').toLowerCase().includes(q) || (o.customerPhone ?? '').includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [db.orders, query, status, branch]);

  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const doExport = () => {
    downloadCsv(`don-hang-${db.settings.demoDate}`, [
      ['Mã đơn', 'Ngày tạo', 'Khách', 'Điện thoại', 'Trạng thái', 'Tạm tính', 'Giảm giá', 'Thuế', 'Tổng', 'Đã trả', 'Còn nợ'],
      ...filtered.map((o) => {
        const c = calcOrderNet(o);
        return [o.code, formatDateTimeVN(o.createdAt, true), o.customerName ?? 'Khách lẻ', o.customerPhone ?? '', ORDER_STATUS[o.status].label, c.gross, c.lineDiscount + c.orderDiscount, c.taxAmount, c.netTotal, o.paid - o.refunded, Math.max(0, c.netTotal - (o.paid - o.refunded))];
      }),
    ]);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Đơn hàng</h1>
          <p className="text-[13px] text-muted">{filtered.length} đơn · bấm vào mã đơn để xem chi tiết, thanh toán và trả hàng</p>
        </div>
        <div className="flex gap-2">
          {canExport && <button className="btn btn-secondary btn-sm" onClick={doExport}><Download size={14} /> Xuất CSV</button>}
          <button className="btn btn-primary btn-sm" onClick={() => nav('/pos')}><Plus size={15} /> Tạo đơn</button>
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          <div className="relative min-w-[180px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input input-sm pl-8" placeholder="Tìm mã đơn, tên hoặc SĐT khách…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
          </div>
          <select className="input input-sm w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Mọi trạng thái</option>
            {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select className="input input-sm w-auto" value={branch} onChange={(e) => { setBranch(e.target.value); setPage(1); }}>
            <option value="">Mọi chi nhánh</option>
            {db.branches.filter((b) => !b.deleted).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="Không có đơn nào khớp bộ lọc" hint="Thử xóa từ khóa hoặc đổi trạng thái/chi nhánh." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Đơn</th><th>Khách</th><th className="text-right">Sản phẩm</th><th className="text-right">Tổng tiền</th>
                    <th className="text-right">Đã trả</th><th className="text-right">Còn lại</th><th>Trạng thái</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((o) => {
                    const c = calcOrderNet(o);
                    const remain = Math.max(0, c.netTotal - (o.paid - o.refunded));
                    const qty = o.lines.reduce((s, l) => s + l.quantity, 0);
                    return (
                      <tr key={o.id} className="cursor-pointer" onClick={() => nav(`/orders/${o.id}`)}>
                        <td>
                          <Link className="font-medium text-brand hover:underline" to={`/orders/${o.id}`} onClick={(e) => e.stopPropagation()}>{o.code}</Link>
                          <div className="text-[11px] text-muted">{formatDateTimeVN(o.createdAt)}</div>
                        </td>
                        <td className="max-w-[170px] truncate">{o.customerName ?? 'Khách lẻ'}</td>
                        <td className="num">{qty}</td>
                        <td className="num font-semibold">{formatMoney(o.total)}</td>
                        <td className="num">{formatMoney(o.paid - o.refunded)}</td>
                        <td className={`num ${remain > 0 ? 'font-semibold text-danger' : ''}`}>{remain > 0 ? formatMoney(remain) : '—'}</td>
                        <td><OrderStatusBadge status={o.status} /></td>
                        <td><Eye size={15} className="text-muted" /></td>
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
    </div>
  );
}
