import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ScanLine, Trash2, Minus, Plus, ShoppingCart, UserPlus, Percent, Banknote, Check, AlertCircle } from 'lucide-react';
import { useHome, useStore } from '../app/store';
import { Modal, ConfirmDialog, toast } from '../components/ui';
import { formatMoney } from '../lib/format';
import { stockAt } from '../domain/rules';
import type { PaymentMethod, Product, Variant } from '../domain/types';

interface CartLine {
  key: string;
  productId: string;
  variantId?: string;
  sku: string;
  name: string;
  label?: string;
  unit: string;
  listPrice: number;
  unitPrice: number;
  costPrice: number;
  quantity: number;
  maxQty: number;
}

export default function Pos() {
  const { db, run, allow } = useStore();
  const home = useHome();
  const branchName = (id: string) => db.branches.find((b) => b.id === id)?.name ?? '';
  const nav = useNavigate();
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<string>('');
  const [note, setNote] = useState('');
  const [orderDiscount, setOrderDiscount] = useState(0);
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [customPayNote, setCustomPayNote] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '' });
  const [submitting, setSubmitting] = useState(false);
  const [warehouseId, setWarehouseId] = useState(home.warehouseId);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: { product: Product; variant?: Variant }[] = [];
    for (const p of db.products) {
      if (p.status !== 'active') continue;
      const vs = db.variants.filter((v) => v.productId === p.id && v.status === 'active');
      if (vs.length) {
        for (const v of vs) {
          if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q) || v.barcode.includes(q) || v.label.toLowerCase().includes(q)) {
            out.push({ product: p, variant: v });
          }
        }
      } else if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q)) {
        out.push({ product: p });
      }
    }
    return out.slice(0, 12);
  }, [db.products, db.variants, query]);

  const addToCart = (product: Product, variant?: Variant) => {
    const price = variant ? variant.price : product.price;
    const cost = variant ? variant.costPrice : product.costPrice;
    const qtyInStock = stockAt(db, product.id, variant?.id, warehouseId);
    if (product.isService !== true && qtyInStock <= 0) {
      toast(`${product.name}${variant ? ` (${variant.label})` : ''} đã hết hàng ở kho này.`, 'err');
      return;
    }
    const key = `${product.id}::${variant?.id ?? ''}`;
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.key === key);
      if (idx >= 0) {
        const next = [...prev];
        const line = next[idx];
        if (!product.isService && line.quantity + 1 > qtyInStock) {
          toast(`Chỉ còn ${qtyInStock} ${product.unit} trong kho.`, 'err');
          return prev;
        }
        next[idx] = { ...line, quantity: line.quantity + 1 };
        return next;
      }
      return [...prev, {
        key, productId: product.id, variantId: variant?.id, sku: variant?.sku ?? product.sku,
        name: product.name, label: variant?.label, unit: product.unit,
        listPrice: price, unitPrice: price, costPrice: cost, quantity: 1,
        maxQty: product.isService ? 999 : qtyInStock,
      }];
    });
  };

  const onBarcode = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = query.trim();
    if (!code) return;
    // Tìm đúng theo mã vạch trước, rồi mới SKU
    const variant = db.variants.find((v) => v.barcode === code && v.status === 'active');
    const product = variant
      ? db.products.find((p) => p.id === variant.productId)
      : db.products.find((p) => (p.barcode === code || p.sku.toLowerCase() === code.toLowerCase()) && p.status === 'active');
    if (product) {
      addToCart(product, variant);
      setQuery('');
    } else {
      toast(`Không tìm thấy sản phẩm với mã "${code}".`, 'err');
    }
  };

  const setQty = (key: string, qty: number) => {
    setCart((prev) => prev.flatMap((l) => {
      if (l.key !== key) return [l];
      const max = l.maxQty;
      if (qty > max) { toast(`Tối đa ${max} ${l.unit}.`, 'err'); return [l]; }
      return qty <= 0 ? [] : [{ ...l, quantity: qty }];
    }));
  };

  const setLinePrice = (key: string, price: number) => {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, unitPrice: Math.max(0, price) } : l)));
  };

  const subTotal = cart.reduce((s, l) => s + l.listPrice * l.quantity, 0);
  const lineDiscount = cart.reduce((s, l) => s + (l.listPrice - l.unitPrice) * l.quantity, 0);
  const afterLine = subTotal - lineDiscount;
  const orderDiscValue = Math.min(orderDiscount, afterLine);
  const taxRate = db.settings.taxEnabled ? db.settings.taxRate : 0;
  const taxAmount = Math.round((afterLine - orderDiscValue) * taxRate / 100);
  const total = afterLine - orderDiscValue + taxAmount;

  const customer = db.customers.find((c) => c.id === customerId);
  const group = db.customerGroups.find((g) => g.id === customer?.groupId);

  const applyGroupDiscount = () => {
    if (!group?.discountPercent) { toast('Khách này không thuộc nhóm có chiết khấu.'); return; }
    setCart((prev) => prev.map((l) => ({ ...l, unitPrice: Math.round(l.listPrice * (1 - group.discountPercent! / 100)) })));
    toast(`Đã áp dụng chiết khấu ${group.discountPercent}% cho nhóm ${group.name}.`);
  };

  const createNewCustomer = async () => {
    if (!newCustomer.name.trim() || !newCustomer.phone.trim()) { toast('Nhập tên và số điện thoại khách.', 'err'); return; }
    const r = await run('customer.create', { name: newCustomer.name, phone: newCustomer.phone }, 'Đã tạo khách hàng mới.');
    if (!r) return;
    setCustomerId(r.result.id);
    setNewCustomerOpen(false);
    setNewCustomer({ name: '', phone: '' });
  };

  const submitOrder = async (payNow: boolean) => {
    if (!cart.length) { toast('Giỏ hàng đang trống.', 'err'); return; }
    if (payNow && payMethod === 'custom' && !customPayNote.trim()) { toast('Ghi rõ phương thức thanh toán.', 'err'); return; }
    if (submitting) return;
    setSubmitting(true);
    const r = await run('order.create', {
      warehouseId, customerId: customerId || undefined, note: [note, payNow && payMethod === 'custom' ? `Trả bằng: ${customPayNote.trim()}` : ''].filter(Boolean).join('. '),
      orderDiscount: orderDiscValue, payNow, payAmount, payMethod,
      lines: cart.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity, unitPrice: l.unitPrice })),
    }, 'Đã tạo đơn thành công.');
    setSubmitting(false);
    if (!r) return;
    setCart([]); setOrderDiscount(0); setCustomerId(''); setNote(''); setCustomPayNote(''); setPayOpen(false);
    if (allow('orders', 'view')) nav(`/orders/${r.result.id}`);
  };

  return (
    <div className="mx-auto grid h-full max-w-[1400px] gap-3 px-3 py-4 sm:px-5 lg:grid-cols-[1fr_400px]">
      {/* Cột trái: tìm kiếm */}
      <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-xl font-semibold">Bán hàng</h1>
          {home.warehouses.length > 1
            ? <select className="input input-sm w-auto" aria-label="Bán từ kho" value={warehouseId} disabled={cart.length > 0} title={cart.length ? 'Xóa giỏ hàng để đổi kho' : undefined} onChange={(e) => setWarehouseId(e.target.value)}>{home.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} · {branchName(w.branchId)}</option>)}</select>
            : <span className="badge badge-blue">{home.warehouse?.name}</span>}
        </div>

        <div className="relative">
          <ScanLine size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            className="input pl-9"
            placeholder="Quét mã vạch hoặc tìm theo tên / SKU… (Enter để thêm)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onBarcode}
            autoFocus
          />
        </div>

        {query && results.length > 0 && (
          <div className="card thin-scroll max-h-72 overflow-y-auto divide-y divide-line">
            {results.map(({ product, variant }) => {
              const stock = stockAt(db, product.id, variant?.id, warehouseId);
              return (
                <button key={`${product.id}-${variant?.id ?? ''}`} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-mist" onClick={() => { addToCart(product, variant); }}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium">{product.name}</div>
                    <div className="text-[11.5px] text-muted">
                      {variant?.sku ?? product.sku}{variant ? ` · ${variant.label}` : ''} · Tồn: {product.isService ? '∞' : stock}
                    </div>
                  </div>
                  <div className="shrink-0 text-[13px] font-semibold">{formatMoney(variant?.price ?? product.price)}</div>
                  <Plus size={15} className="shrink-0 text-brand" />
                </button>
              );
            })}
          </div>
        )}
        {query && results.length === 0 && (
          <div className="card px-4 py-6 text-center text-[13px] text-muted">Không tìm thấy sản phẩm khớp “{query}”.</div>
        )}

        {/* Gợi ý nhanh: sản phẩm bán chạy */}
        {!query && (
          <div>
            <div className="mb-2 text-[12.5px] font-medium text-muted">Gợi ý nhanh</div>
            <div className="flex flex-wrap gap-2">
              {db.products.filter((p) => p.status === 'active' && !p.hasVariants).slice(0, 6).map((p) => (
                <button key={p.id} className="chip" onClick={() => addToCart(p)}>
                  <Plus size={13} className="text-brand" /> {p.name}
                </button>
              ))}
              {db.products.filter((p) => p.status === 'active' && p.hasVariants).slice(0, 4).map((p) => (
                <VariantPicker key={p.id} product={p} onPick={(v) => addToCart(p, v)} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Cột phải: giỏ hàng */}
      <div className="card flex max-h-[calc(100dvh-140px)] flex-col lg:sticky lg:top-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold"><ShoppingCart size={16} /> Giỏ hàng {cart.length > 0 && <span className="badge badge-ink">{cart.reduce((s, l) => s + l.quantity, 0)}</span>}</h2>
          {cart.length > 0 && <button className="btn btn-ghost btn-sm text-danger" onClick={() => setConfirmCancel(true)}><Trash2 size={13} /> Xóa</button>}
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto px-3 py-2">
          {cart.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <ShoppingCart size={26} className="mx-auto text-muted/50" />
              <p className="mt-2 text-[13px] text-muted">Chưa có hàng trong giỏ. Tìm hoặc quét mã để thêm.</p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {cart.map((l) => (
                <div key={l.key} className="py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium">{l.name}</div>
                      <div className="text-[11px] text-muted">{l.sku}{l.label ? ` · ${l.label}` : ''}</div>
                    </div>
                    <button className="btn-icon h-7 w-7" onClick={() => setQty(l.key, 0)} aria-label="Xóa dòng"><Trash2 size={13} /></button>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center rounded-lg border border-line">
                      <button className="flex h-7 w-7 items-center justify-center hover:bg-mist" onClick={() => setQty(l.key, l.quantity - 1)} aria-label="Giảm"><Minus size={13} /></button>
                      <input className="w-10 border-0 bg-transparent text-center text-[13px] font-medium outline-none" value={l.quantity}
                        onChange={(e) => setQty(l.key, parseInt(e.target.value, 10) || 0)} inputMode="numeric" />
                      <button className="flex h-7 w-7 items-center justify-center hover:bg-mist" onClick={() => setQty(l.key, l.quantity + 1)} aria-label="Tăng"><Plus size={13} /></button>
                    </div>
                    <input className="input input-sm w-28 text-right" value={l.unitPrice} onChange={(e) => setLinePrice(l.key, parseInt(e.target.value, 10) || 0)} inputMode="numeric" title="Đơn giá sau chiết khấu" />
                    <div className="w-24 shrink-0 text-right text-[13px] font-semibold tabular-nums">{formatMoney(l.unitPrice * l.quantity)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2.5 border-t border-line px-4 py-3">
          <div className="flex gap-2">
            <select className="input input-sm flex-1" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Khách lẻ</option>
              {db.customers.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
            </select>
            <button className="btn btn-secondary btn-sm" onClick={() => setNewCustomerOpen(true)} title="Thêm khách nhanh"><UserPlus size={14} /></button>
            {customer && <button className="btn btn-secondary btn-sm" onClick={applyGroupDiscount} title={`Áp chiết khấu nhóm ${group?.name ?? ''}`}><Percent size={14} /></button>}
          </div>

          <div className="flex items-center justify-between text-[13px]">
            <span className="text-muted">Tạm tính</span><span className="font-medium tabular-nums">{formatMoney(subTotal)}</span>
          </div>
          {lineDiscount > 0 && (
            <div className="flex items-center justify-between text-[13px] text-positive">
              <span>Chiết khấu dòng hàng</span><span className="tabular-nums">−{formatMoney(lineDiscount)}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-muted">Giảm giá đơn</span>
            <input className="input input-sm w-28 text-right" value={orderDiscount} onChange={(e) => setOrderDiscount(Math.max(0, parseInt(e.target.value, 10) || 0))} inputMode="numeric" />
          </div>
          {taxRate > 0 && (
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-muted">Thuế GTGT {taxRate}%</span><span className="tabular-nums">{formatMoney(taxAmount)}</span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-line pt-2.5">
            <span className="text-[14px] font-semibold">Tổng cộng</span>
            <span className="font-display text-lg font-bold tabular-nums">{formatMoney(total)}</span>
          </div>
          <input className="input input-sm" placeholder="Ghi chú đơn (không bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-secondary" disabled={!cart.length || submitting} onClick={() => void submitOrder(false)}>
              Giữ đơn / chờ thanh toán
            </button>
            <button className="btn btn-primary" disabled={!cart.length} onClick={() => { setPayAmount(total); setPayOpen(true); }}>
              <Banknote size={15} /> Thanh toán
            </button>
          </div>
        </div>
      </div>

      {/* Modal thanh toán */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Thanh toán đơn">
        <div className="space-y-3">
          <div className="rounded-xl bg-mist p-3 text-center">
            <div className="text-[12px] text-muted">Khách cần trả</div>
            <div className="font-display text-2xl font-bold">{formatMoney(total)}</div>
            {customer && <div className="mt-1 text-[12px] text-muted">Khách: {customer.name} · {customer.phone}</div>}
          </div>
          <div>
            <label className="label">Phương thức</label>
            <div className="flex flex-wrap gap-2">
              {db.paymentMethods.filter((m) => m.active).map((m) => (
                <button key={m.id} className={`chip ${payMethod === m.id ? 'chip-active' : ''}`} onClick={() => setPayMethod(m.id)}>{m.name}</button>
              ))}
            </div>
            {payMethod === 'custom' && (
              <input className="input input-sm mt-2" placeholder="Ghi rõ phương thức (bắt buộc)" value={customPayNote} onChange={(e) => setCustomPayNote(e.target.value)} />
            )}
          </div>
          <div>
            <label className="label">Số tiền khách trả (để ít hơn tổng để bán chịu phần còn lại)</label>
            <div className="flex gap-2">
              <input className="input" value={payAmount} onChange={(e) => setPayAmount(Math.max(0, parseInt(e.target.value, 10) || 0))} inputMode="numeric" />
              <button className="btn btn-secondary" onClick={() => setPayAmount(total)}>Đủ</button>
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {[50_000, 100_000, 200_000, 500_000].map((v) => (
                <button key={v} className="chip text-[12px]" onClick={() => setPayAmount(v)}>{formatMoney(v)}</button>
              ))}
            </div>
          </div>
          {payAmount < total && payAmount > 0 && (
            <div className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[12.5px] text-warn">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              Còn lại {formatMoney(total - payAmount)} sẽ ghi vào công nợ khách{customer ? '' : ' (khách lẻ — nên chọn khách hàng để theo dõi nợ)'}.
            </div>
          )}
          {payAmount > total && (
            <div className="rounded-lg bg-positive-soft px-3 py-2 text-[12.5px] text-positive">
              Tiền thừa trả khách: {formatMoney(payAmount - total)}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn btn-secondary" onClick={() => setPayOpen(false)}>Hủy</button>
            <button className="btn btn-primary" disabled={submitting} onClick={() => void submitOrder(true)}>
              <Check size={15} /> Xác nhận & lưu đơn
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={newCustomerOpen} onClose={() => setNewCustomerOpen(false)} title="Thêm khách hàng nhanh">
        <div className="space-y-3">
          <div><label className="label">Tên khách *</label><input className="input" value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} autoFocus /></div>
          <div><label className="label">Số điện thoại *</label><input className="input" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} inputMode="tel" /></div>
          <div className="flex justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => setNewCustomerOpen(false)}>Để sau</button>
            <button className="btn btn-primary" onClick={() => void createNewCustomer()}><Check size={15} /> Lưu khách</button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={confirmCancel} onClose={() => setConfirmCancel(false)} onConfirm={() => setCart([])} title="Xóa giỏ hàng?" message="Toàn bộ hàng trong giỏ sẽ bị bỏ. Đơn chưa lưu sẽ không được tạo." confirmLabel="Xóa giỏ" danger />
    </div>
  );
}

function VariantPicker({ product, onPick }: { product: Product; onPick: (v: Variant) => void }) {
  const [open, setOpen] = useState(false);
  const variants = useStore().db.variants.filter((v) => v.productId === product.id && v.status === 'active');
  return (
    <div className="relative">
      <button className="chip" onClick={() => setOpen((v) => !v)}>{product.name} ▾</button>
      {open && (
        <div className="animate-pop absolute left-0 top-9 z-30 w-56 overflow-hidden rounded-lg border border-line bg-surface shadow-xl">
          {variants.map((v) => (
            <button key={v.id} className="block w-full px-3 py-2 text-left text-[12.5px] hover:bg-mist" onClick={() => { onPick(v); setOpen(false); }}>
              <span className="font-medium">{v.label}</span>
              <span className="float-right">{formatMoney(v.price)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
