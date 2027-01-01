import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Phone, MapPin, StickyNote } from 'lucide-react';
import { useStore } from '../app/store';
import { OrderStatusBadge, BookingModeBadge } from '../components/badges';
import { EmptyState } from '../components/ui';
import { formatMoney } from '../lib/format';
import { formatDateVN, formatDateTimeVN } from '../lib/date';
import { debtAging } from '../domain/reports';
import { orderOutstanding, calcOrderNet } from '../domain/rules';
import { formatPoints } from '../domain/rules';

export default function CustomerDetail() {
  const { db } = useStore();
  const { id } = useParams();
  const customer = db.customers.find((c) => c.id === id);

  if (!customer) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-center text-muted">Không tìm thấy khách hàng.</p>
        <div className="mt-4 text-center"><Link to="/customers" className="btn btn-secondary">Về danh sách khách</Link></div>
      </div>
    );
  }

  const orders = useMemo(() => db.orders.filter((o) => o.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [db.orders, customer.id]);
  const bookings = useMemo(() => db.bookings.filter((b) => b.customerId === customer.id).sort((a, b) => b.date.localeCompare(a.date)), [db.bookings, customer.id]);
  const group = db.customerGroups.find((g) => g.id === customer.groupId);
  const outstanding = orders.reduce((s, o) => s + orderOutstanding(o), 0);
  const totalSpent = orders.filter((o) => !['cancelled', 'draft', 'pending_payment'].includes(o.status)).reduce((s, o) => s + o.paid - o.refunded, 0);
  const aging = debtAging(db, customer.id, db.settings.demoDate);
  const vouchers = db.vouchers.filter((v) => v.refId === customer.id);

  return (
    <div className="mx-auto max-w-[1100px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex items-center gap-2">
        <Link to="/customers" className="btn-icon" aria-label="Quay lại"><ArrowLeft size={18} /></Link>
        <div>
          <h1 className="font-display text-xl font-semibold">{customer.name}</h1>
          <p className="text-[12.5px] text-muted">{customer.code} · Tham gia từ {formatDateVN(customer.createdAt.slice(0, 10))}</p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="card card-pad md:col-span-1 space-y-3">
          <div>
            <div className="label">Liên hệ</div>
            <div className="flex items-center gap-2 text-[13px]"><Phone size={14} className="text-muted" /> {customer.phone}</div>
            {customer.email && <div className="mt-1 text-[13px] text-muted">{customer.email}</div>}
            {customer.address && <div className="mt-1 flex items-start gap-2 text-[13px] text-muted"><MapPin size={14} className="mt-0.5 shrink-0" /> {customer.address}</div>}
          </div>
          {group && (
            <div>
              <div className="label">Nhóm khách</div>
              <span className="badge badge-gray"><span className="h-1.5 w-1.5 rounded-full" style={{ background: group.color }} /> {group.name}</span>
              {group.discountPercent ? <span className="ml-2 text-[12px] text-muted">chiết khấu {group.discountPercent}%</span> : null}
            </div>
          )}
          {db.settings.enableLoyalty && (
            <div>
              <div className="label">Tích điểm</div>
              <div className="flex items-center gap-2">
                <span className="badge badge-blue">{customer.tier}</span>
                <span className="text-[13px] font-medium">{formatPoints(customer.points)}</span>
              </div>
            </div>
          )}
          {customer.note && (
            <div>
              <div className="label">Ghi chú</div>
              <div className="flex items-start gap-2 rounded-lg bg-mist px-2.5 py-2 text-[12.5px]"><StickyNote size={14} className="mt-0.5 shrink-0 text-muted" /> {customer.note}</div>
            </div>
          )}
        </div>

        <div className="space-y-3 md:col-span-2">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="card card-pad"><div className="kpi-label">Đơn hàng</div><div className="kpi-value">{orders.length}</div></div>
            <div className="card card-pad"><div className="kpi-label">Tổng đã trả</div><div className="kpi-value">{formatMoney(totalSpent, { compact: totalSpent >= 1e8 })}</div></div>
            <div className="card card-pad"><div className="kpi-label">Công nợ</div><div className={`kpi-value ${outstanding > 0 ? 'text-danger' : ''}`}>{formatMoney(outstanding, { compact: outstanding >= 1e8 })}</div></div>
            <div className="card card-pad"><div className="kpi-label">Hạn mức nợ</div><div className="kpi-value">{formatMoney(customer.creditLimit, { compact: true })}</div></div>
          </div>

          {outstanding > 0 && (
            <div className="card card-pad">
              <h2 className="section-title mb-2">Phân bổ tuổi nợ</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[['Chưa đến hạn', aging.current], ['1–30 ngày', aging.d1_30], ['31–60 ngày', aging.d31_60], ['Trên 60 ngày', aging.d61plus]].map(([label, v]) => (
                  <div key={label as string} className="rounded-lg bg-mist px-3 py-2">
                    <div className="text-[11.5px] text-muted">{label}</div>
                    <div className="text-[14px] font-semibold tabular-nums">{formatMoney(v as number)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            <div className="px-4 pt-4"><h2 className="section-title">Lịch sử đơn hàng</h2></div>
            {orders.length === 0 ? <EmptyState title="Khách chưa có đơn hàng nào" /> : (
              <div className="mt-2 overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Đơn</th><th>Ngày</th><th className="text-right">Tổng</th><th className="text-right">Còn nợ</th><th>Trạng thái</th></tr></thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id}>
                        <td><Link className="font-medium text-brand hover:underline" to={`/orders/${o.id}`}>{o.code}</Link></td>
                        <td className="text-[12px] text-muted">{formatDateTimeVN(o.createdAt)}</td>
                        <td className="num font-medium">{formatMoney(calcOrderNet(o).netTotal)}</td>
                        <td className={`num ${orderOutstanding(o) > 0 ? 'font-semibold text-danger' : 'text-muted'}`}>{orderOutstanding(o) > 0 ? formatMoney(orderOutstanding(o)) : '—'}</td>
                        <td><OrderStatusBadge status={o.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {bookings.length > 0 && (
            <div className="card">
              <div className="px-4 pt-4"><h2 className="section-title">Lịch đặt</h2></div>
              <div className="mt-2 overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Mã</th><th>Thời gian</th><th>Loại</th><th>Nội dung</th></tr></thead>
                  <tbody>
                    {bookings.map((b) => (
                      <tr key={b.id}>
                        <td className="font-medium">{b.code}</td>
                        <td className="text-[12.5px]">{formatDateVN(b.date, 'long')} · {b.startTime}</td>
                        <td><BookingModeBadge mode={b.mode} /></td>
                        <td className="max-w-[240px] truncate text-[12.5px]">{b.items.map((i) => i.name).join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {vouchers.length > 0 && (
            <div className="card">
              <div className="px-4 pt-4"><h2 className="section-title">Phiếu thu liên quan</h2></div>
              <div className="mt-2 overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Mã</th><th>Ngày</th><th className="text-right">Số tiền</th><th>Nội dung</th></tr></thead>
                  <tbody>
                    {vouchers.map((v) => (
                      <tr key={v.id}>
                        <td className="font-medium">{v.code}</td>
                        <td className="text-[12px] text-muted">{formatDateTimeVN(v.at)}</td>
                        <td className="num font-semibold text-positive">{formatMoney(v.amount)}</td>
                        <td className="text-[12.5px]">{v.note ?? v.category}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
