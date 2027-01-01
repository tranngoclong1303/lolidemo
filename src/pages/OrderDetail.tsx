import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Printer, Banknote, RotateCcw, CheckCircle, FileDown, Clock } from 'lucide-react';
import { useStore } from '../app/store';
import { Modal, toast, useConfirm } from '../components/ui';
import { OrderStatusBadge } from '../components/badges';
import { formatMoney } from '../lib/format';
import { formatDateTimeVN } from '../lib/date';
import { calcOrderNet, ORDER_STATUS } from '../domain/rules';
import { can } from '../domain/permissions';
import { esc } from './rental/shared';
import { userName } from '../domain/permissions';
import type { PaymentMethod } from '../domain/types';

export default function OrderDetail() {
  const { db, run, currentUser } = useStore();
  const { id } = useParams();
  const nav = useNavigate();
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnQty, setReturnQty] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [restock, setRestock] = useState(true);
  const { confirm, confirmNode } = useConfirm();

  const order = db.orders.find((o) => o.id === id);
  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-center text-muted">Không tìm thấy đơn hàng này.</p>
        <div className="mt-4 text-center"><Link to="/orders" className="btn btn-secondary">Về danh sách đơn</Link></div>
      </div>
    );
  }

  const canPay = can(db, currentUser, 'orders', 'update');
  const canReturn = can(db, currentUser, 'orders', 'approve');
  const c = calcOrderNet(order);
  const remain = Math.max(0, c.netTotal - (order.paid - order.refunded));
  const canReturnLines = order.lines.filter((l) => l.returnedQty < l.quantity);
  const maxRefund = canReturnLines.reduce((s, l) => s + (returnQty[l.id] ?? 0) * l.unitPrice, 0);

  const doPay = async () => {
    if (payAmount <= 0) { toast('Nhập số tiền thu.', 'err'); return; }
    if (await run('order.pay', { id: order.id, amount: payAmount, method: payMethod }, `Đã ghi nhận thu ${formatMoney(payAmount)}.`)) setPayOpen(false);
  };
  const doConfirmStock = () => void run('order.confirmStock', { id: order.id }, 'Đã xác nhận đơn và trừ tồn kho.');
  const doComplete = () => void run('order.complete', { id: order.id }, 'Đơn đã hoàn tất.');
  const doCancel = () => void run('order.cancel', { id: order.id }, 'Đã hủy đơn (tồn kho đã hoàn lại nếu trước đó đã trừ).');
  const submitReturn = async () => {
    const lines = canReturnLines.map((l) => ({ lineId: l.id, quantity: returnQty[l.id] ?? 0 })).filter((x) => x.quantity > 0);
    if (!lines.length) { toast('Nhập số lượng cần trả cho ít nhất một dòng hàng.', 'err'); return; }
    if (!returnReason.trim()) { toast('Ghi lý do trả hàng.', 'err'); return; }
    if (!await run('order.return', { id: order.id, lines, reason: returnReason, restock, method: payMethod }, `Đã ghi nhận trả hàng, hoàn ${formatMoney(maxRefund)}.`)) return;
    setReturnOpen(false);
    setReturnQty({});
    setReturnReason('');
  };

  const printHtml = () => {
    const rows = order.lines.map((l) => `
      <tr>
        <td>${esc(l.name)}${l.label ? ` (${esc(l.label)})` : ''}<br><small>${esc(l.sku)}</small></td>
        <td style="text-align:center">${l.quantity}</td>
        <td style="text-align:right">${l.unitPrice.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${(l.unitPrice * l.quantity).toLocaleString('vi-VN')}</td>
      </tr>`).join('');
    const s = db.settings;
    return `
      <div class="receipt receipt-${s.invoicePaper === 'a5' ? 'a5' : '80'}">
        <div style="text-align:center">
          <h2 style="margin:0">${esc(s.storeName)}</h2>
          <div style="font-size:12px">${esc(s.address)}</div>
          <div style="font-size:12px">ĐT: ${esc(s.phone)}${s.taxCode ? ` · MST: ${esc(s.taxCode)}` : ''}</div>
          <hr>
          <h3 style="margin:6px 0">HÓA ĐƠN BÁN HÀNG</h3>
          <div style="font-size:12px">Số: <b>${esc(order.code)}</b> · ${formatDateTimeVN(order.createdAt, true)}</div>
          <div style="font-size:12px">Khách: ${esc(order.customerName ?? 'Khách lẻ')} ${esc(order.customerPhone)}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:8px">
          <thead><tr style="border-bottom:1px solid #999"><th style="text-align:left">Hàng hóa</th><th>SL</th><th style="text-align:right">Đơn giá</th><th style="text-align:right">Thành tiền</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <table style="width:100%;font-size:12px;margin-top:8px">
          <tr><td></td><td style="text-align:right;width:40%">Tạm tính:</td><td style="text-align:right;width:25%">${order.subTotal.toLocaleString('vi-VN')}</td></tr>
          ${c.lineDiscount + c.orderDiscount > 0 ? `<tr><td></td><td style="text-align:right">Giảm giá:</td><td style="text-align:right">-${(c.lineDiscount + c.orderDiscount).toLocaleString('vi-VN')}</td></tr>` : ''}
          ${c.taxAmount > 0 ? `<tr><td></td><td style="text-align:right">Thuế GTGT ${Math.abs(order.taxRate)}%:</td><td style="text-align:right">${c.taxAmount.toLocaleString('vi-VN')}</td></tr>` : ''}
          <tr style="font-weight:bold;border-top:1px solid #999"><td></td><td style="text-align:right">Tổng cộng:</td><td style="text-align:right">${c.netTotal.toLocaleString('vi-VN')}</td></tr>
          <tr><td></td><td style="text-align:right">Khách đã trả:</td><td style="text-align:right">${(order.paid - order.refunded).toLocaleString('vi-VN')}</td></tr>
          ${remain > 0 ? `<tr style="font-weight:bold"><td></td><td style="text-align:right">Còn lại:</td><td style="text-align:right">${remain.toLocaleString('vi-VN')}</td></tr>` : ''}
        </table>
        <p style="text-align:center;margin-top:14px;font-size:12px">${esc(s.invoiceFooter)}</p>
        <p style="text-align:center;font-size:10px;color:#777">Phiếu bán hàng, không phải hóa đơn tài chính.</p>
      </div>`;
  };

  const onPrint = () => {
    const root = document.getElementById('print-root');
    if (root) {
      root.innerHTML = printHtml();
      setTimeout(() => { window.print(); setTimeout(() => { root.innerHTML = ''; }, 500); }, 100);
      void run('order.printed', { id: order.id });
    }
  };

  const doExportDetail = () => {
    const rows = [
      ['Mã đơn', order.code],
      ['Ngày tạo', formatDateTimeVN(order.createdAt, true)],
      ['Khách', order.customerName ?? 'Khách lẻ'],
      ['Trạng thái', ORDER_STATUS[order.status].label],
      [],
      ['SKU', 'Tên hàng', 'Biến thể', 'Số lượng', 'Đơn giá', 'Thành tiền'],
      ...order.lines.map((l) => [l.sku, l.name, l.label ?? '', l.quantity, l.unitPrice, l.quantity * l.unitPrice]),
      [],
      ['Tạm tính', order.subTotal],
      ['Giảm giá', c.lineDiscount + c.orderDiscount],
      ['Thuế', c.taxAmount],
      ['Tổng cộng', c.netTotal],
      ['Đã trả', order.paid - order.refunded],
      ['Còn lại', remain],
    ];
    import('../lib/csv').then(({ downloadCsv }) => downloadCsv(`hoa-don-${order.code}`, rows));
  };

  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button className="btn-icon" onClick={() => nav('/orders')} aria-label="Quay lại"><ArrowLeft size={18} /></button>
          <div>
            <h1 className="font-display text-xl font-semibold">Đơn {order.code}</h1>
            <p className="text-[12.5px] text-muted">{formatDateTimeVN(order.createdAt, true)} · NV lập: {userName(db, order.createdBy)}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary btn-sm" onClick={onPrint}><Printer size={14} /> In hóa đơn</button>
          <button className="btn btn-secondary btn-sm" onClick={doExportDetail}><FileDown size={14} /> Xuất CSV</button>
          {canPay && remain > 0 && order.status !== 'cancelled' && order.status !== 'draft' && (
            <button className="btn btn-primary btn-sm" onClick={() => { setPayAmount(remain); setPayOpen(true); }}><Banknote size={14} /> Thu tiền {formatMoney(remain)}</button>
          )}
          {canPay && order.status === 'pending_payment' && (
            <button className="btn btn-primary btn-sm" onClick={() => confirm({ title: 'Xác nhận đơn?', message: 'Đơn sẽ chuyển sang đã thanh toán và trừ tồn kho theo số lượng các dòng hàng.', confirmLabel: 'Xác nhận', onOk: doConfirmStock })}><CheckCircle size={14} /> Xác nhận đơn</button>
          )}
          {canPay && order.stockDeducted && (order.status === 'paid' || order.status === 'processing') && (
            <button className="btn btn-primary btn-sm" onClick={doComplete}><CheckCircle size={14} /> Hoàn tất</button>
          )}
          {canReturn && order.stockDeducted && canReturnLines.length > 0 && order.status !== 'cancelled' && order.status !== 'draft' && (
            <button className="btn btn-accent btn-sm" onClick={() => setReturnOpen(true)}><RotateCcw size={14} /> Trả hàng</button>
          )}
          {canReturn && ['draft', 'pending_payment'].includes(order.status) && (
            <button className="btn btn-danger btn-sm" onClick={() => confirm({ title: 'Hủy đơn này?', message: `Đơn ${order.code} sẽ bị hủy và không tính doanh thu.`, confirmLabel: 'Hủy đơn', danger: true, onOk: doCancel })}>Hủy đơn</button>
          )}
          {canReturn && order.status === 'paid' && (
            <button className="btn btn-danger btn-sm" onClick={() => confirm({ title: 'Hủy đơn đã thanh toán?', message: 'Đơn sẽ bị hủy; tồn kho đã trừ sẽ được hoàn lại. Tiền đã thu cần hoàn qua phiếu chi.', confirmLabel: 'Hủy đơn', danger: true, onOk: doCancel })}>Hủy đơn</button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <OrderStatusBadge status={order.status} />
        <span className="text-[12.5px] text-muted">{ORDER_STATUS[order.status].desc}</span>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="card card-pad md:col-span-2">
          <h2 className="section-title mb-2">Hàng hóa</h2>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Sản phẩm</th><th className="text-right">SL</th><th className="text-right">Đơn giá</th><th className="text-right">Thành tiền</th><th className="text-right">Đã trả</th></tr></thead>
              <tbody>
                {order.lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div className="font-medium">{l.name}{l.label ? <span className="text-muted"> · {l.label}</span> : ''}</div>
                      <div className="text-[11px] text-muted">{l.sku} · {l.unit}</div>
                    </td>
                    <td className="num">{l.quantity}</td>
                    <td className="num">{formatMoney(l.unitPrice)}{l.unitPrice < l.listPrice && <div className="text-[10.5px] text-muted line-through">{formatMoney(l.listPrice)}</div>}</td>
                    <td className="num font-medium">{formatMoney(l.unitPrice * l.quantity)}</td>
                    <td className="num">{l.returnedQty > 0 ? <span className="badge badge-amber">trả {l.returnedQty}</span> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 space-y-1 border-t border-line pt-3 text-[13px]">
            <div className="flex justify-between"><span className="text-muted">Tạm tính</span><span className="tabular-nums">{formatMoney(order.subTotal)}</span></div>
            {c.lineDiscount > 0 && <div className="flex justify-between text-positive"><span>Chiết khấu dòng hàng</span><span className="tabular-nums">−{formatMoney(c.lineDiscount)}</span></div>}
            {c.orderDiscount > 0 && <div className="flex justify-between text-positive"><span>Giảm giá đơn</span><span className="tabular-nums">−{formatMoney(c.orderDiscount)}</span></div>}
            {c.taxAmount > 0 && <div className="flex justify-between"><span className="text-muted">Thuế GTGT {Math.abs(order.taxRate)}%</span><span className="tabular-nums">{formatMoney(c.taxAmount)}</span></div>}
            {c.returnsValue > 0 && <div className="flex justify-between text-danger"><span>Trả hàng</span><span className="tabular-nums">−{formatMoney(c.returnsValue)}</span></div>}
            <div className="flex justify-between border-t border-line pt-2 text-[14px] font-semibold"><span>Tổng cộng</span><span className="tabular-nums">{formatMoney(c.netTotal)}</span></div>
            <div className="flex justify-between"><span className="text-muted">Khách đã trả</span><span className="tabular-nums">{formatMoney(order.paid - order.refunded)}</span></div>
            {remain > 0 && <div className="flex justify-between font-semibold text-danger"><span>Còn công nợ</span><span className="tabular-nums">{formatMoney(remain)}</span></div>}
          </div>
        </div>

        <div className="space-y-3">
          <div className="card card-pad">
            <h2 className="section-title mb-2">Khách hàng</h2>
            {order.customerId ? (
              <Link className="text-[13.5px] font-medium text-brand hover:underline" to={`/customers/${order.customerId}`}>{order.customerName}</Link>
            ) : (
              <div className="text-[13.5px]">Khách lẻ</div>
            )}
            {order.customerPhone && <div className="text-[12.5px] text-muted">{order.customerPhone}</div>}
            {order.note && <p className="mt-2 rounded-lg bg-mist px-2.5 py-2 text-[12.5px]">{order.note}</p>}
            <div className="mt-2 text-[12px] text-muted">Chi nhánh: {db.branches.find((b) => b.id === order.branchId)?.name}</div>
            <div className="text-[12px] text-muted">Kho xuất: {db.warehouses.find((w) => w.id === order.warehouseId)?.name}</div>
          </div>

          {order.returns.length > 0 && (
            <div className="card card-pad">
              <h2 className="section-title mb-2">Lịch sử trả hàng</h2>
              {order.returns.map((r) => (
                <div key={r.id} className="border-b border-line py-2 last:border-0">
                  <div className="flex justify-between text-[12.5px] font-medium"><span>{formatDateTimeVN(r.at)}</span><span className="text-danger">−{formatMoney(r.refundAmount)}</span></div>
                  <div className="text-[11.5px] text-muted">Lý do: {r.reason} · {r.restock ? 'đã nhập lại kho' : 'không nhập lại kho'}</div>
                  <div className="text-[11.5px] text-muted">{r.lines.map((rl) => `${rl.name}${rl.label ? ` (${rl.label})` : ''} ×${rl.quantity}`).join('; ')}</div>
                </div>
              ))}
            </div>
          )}

          <div className="card card-pad">
            <h2 className="section-title mb-2 flex items-center gap-1.5"><Clock size={15} /> Dòng thời gian</h2>
            <ol className="space-y-2.5">
              {[...order.events].reverse().map((e) => (
                <li key={e.id} className="flex gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                  <div>
                    <div className="text-[12.5px]">{e.text}</div>
                    <div className="text-[11px] text-muted">{formatDateTimeVN(e.at, true)} · {userName(db, e.userId)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Thu tiền đơn ${order.code}`}>
        <div className="space-y-3">
          <div className="rounded-xl bg-mist p-3 text-center">
            <div className="text-[12px] text-muted">Còn cần thu</div>
            <div className="font-display text-2xl font-bold">{formatMoney(remain)}</div>
          </div>
          <div><label className="label">Số tiền thu</label><input className="input" value={payAmount} onChange={(e) => setPayAmount(Math.max(0, parseInt(e.target.value, 10) || 0))} inputMode="numeric" /></div>
          <div>
            <label className="label">Phương thức</label>
            <div className="flex flex-wrap gap-2">
              {db.paymentMethods.filter((m) => m.active).map((m) => (
                <button key={m.id} className={`chip ${payMethod === m.id ? 'chip-active' : ''}`} onClick={() => setPayMethod(m.id)}>{m.name}</button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => setPayOpen(false)}>Đóng</button>
            <button className="btn btn-primary" onClick={doPay}>Ghi nhận thu tiền</button>
          </div>
        </div>
      </Modal>

      <Modal open={returnOpen} onClose={() => setReturnOpen(false)} title={`Trả hàng — đơn ${order.code}`} wide>
        <div className="space-y-3">
          <table className="tbl">
            <thead><tr><th>Sản phẩm</th><th className="text-right">Đã bán</th><th className="text-right">Đã trả</th><th className="text-right">Số lượng trả</th></tr></thead>
            <tbody>
              {canReturnLines.map((l) => {
                const maxRet = l.quantity - l.returnedQty;
                return (
                  <tr key={l.id}>
                    <td><div className="font-medium">{l.name}{l.label ? ` · ${l.label}` : ''}</div><div className="text-[11px] text-muted">{l.sku}</div></td>
                    <td className="num">{l.quantity}</td>
                    <td className="num">{l.returnedQty}</td>
                    <td className="num">
                      <input className="input input-sm w-20 text-right" value={returnQty[l.id] ?? ''} placeholder={`0–${maxRet}`}
                        onChange={(e) => { const v = Math.min(maxRet, Math.max(0, parseInt(e.target.value, 10) || 0)); setReturnQty({ ...returnQty, [l.id]: v }); }} inputMode="numeric" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div><label className="label">Lý do trả hàng *</label><input className="input" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="VD: Khách đổi ý, sản phẩm lỗi…" /></div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Nhập lại kho (hàng còn bán được)</label>
          <div className="rounded-lg bg-mist px-3 py-2 text-[13px]">
            Tiền hoàn dự kiến: <b>{formatMoney(maxRefund)}</b> · Phương thức hoàn: {db.paymentMethods.find((m) => m.id === payMethod)?.name}
          </div>
          <div className="flex justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => setReturnOpen(false)}>Đóng</button>
            <button className="btn btn-accent" onClick={submitReturn}>Xác nhận trả hàng</button>
          </div>
        </div>
      </Modal>

      {confirmNode}
    </div>
  );
}
