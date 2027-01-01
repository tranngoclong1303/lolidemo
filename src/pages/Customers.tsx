import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Users } from 'lucide-react';
import { useStore } from '../app/store';
import { Modal, EmptyState, toast } from '../components/ui';
import { formatMoney } from '../lib/format';
import { formatDateVN } from '../lib/date';
import { formatPoints } from '../domain/rules';
import { customerDebtReport } from '../domain/reports';
import { can } from '../domain/permissions';

export default function Customers() {
  const { db, run, currentUser } = useStore();
  const nav = useNavigate();
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', groupId: '', note: '', creditLimit: '5000000' });

  const canCreate = can(db, currentUser, 'customers', 'create');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return db.customers
      .filter((c) => !groupFilter || c.groupId === groupFilter)
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q) || c.code.toLowerCase().includes(q))
      .map((c) => {
        const debt = db.orders.filter((o) => o.customerId === c.id);
        const totalSpent = debt.filter((o) => ['completed', 'paid', 'processing', 'returned'].includes(o.status) && o.status !== 'cancelled').reduce((s, o) => s + o.paid - o.refunded, 0);
        return { c, orders: debt.length, totalSpent };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent);
  }, [db.customers, db.orders, query, groupFilter]);

  const debtRows = useMemo(() => customerDebtReport(db).filter((r) => r.outstanding > 0), [db]);
  const totalDebt = debtRows.reduce((s, r) => s + r.outstanding, 0);

  const saveCustomer = async () => {
    if (!form.name.trim() || !form.phone.trim()) { toast('Nhập tên và số điện thoại.', 'err'); return; }
    if (db.customers.some((c) => c.phone === form.phone.trim())) { toast('Số điện thoại đã tồn tại.', 'err'); return; }
    if (!await run('customer.create', { ...form, groupId: form.groupId || undefined, creditLimit: parseInt(form.creditLimit, 10) || 0 }, 'Đã thêm khách hàng.')) return;
    setFormOpen(false);
    setForm({ name: '', phone: '', email: '', address: '', groupId: '', note: '', creditLimit: '5000000' });
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Khách hàng</h1>
          <p className="text-[13px] text-muted">{db.customers.length} khách · Công nợ còn lại {formatMoney(totalDebt)}</p>
        </div>
        {canCreate && <button className="btn btn-primary btn-sm" onClick={() => setFormOpen(true)}><Plus size={15} /> Thêm khách hàng</button>}
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          <div className="relative min-w-[180px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input input-sm pl-8" placeholder="Tìm tên, SĐT, mã khách…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button className={`chip ${groupFilter === '' ? 'chip-active' : ''}`} onClick={() => setGroupFilter('')}>Tất cả</button>
            {db.customerGroups.map((g) => (
              <button key={g.id} className={`chip ${groupFilter === g.id ? 'chip-active' : ''}`} onClick={() => setGroupFilter(g.id)}>
                <span className="h-2 w-2 rounded-full" style={{ background: g.color }} /> {g.name}
              </button>
            ))}
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={<Users size={22} />} title="Không có khách hàng khớp" hint="Thử từ khóa khác hoặc thêm khách mới." />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Khách hàng</th><th>Nhóm</th><th className="text-right">Đơn</th><th className="text-right">Tổng mua</th><th className="text-right">Công nợ</th><th className="text-right">Điểm</th><th>Ngày thêm</th></tr></thead>
              <tbody>
                {rows.map(({ c, orders, totalSpent }) => {
                  const g = db.customerGroups.find((x) => x.id === c.groupId);
                  const outstanding = debtRows.find((r) => r.customer.id === c.id)?.outstanding ?? 0;
                  return (
                    <tr key={c.id} className="cursor-pointer" onClick={() => nav(`/customers/${c.id}`)}>
                      <td><div className="font-medium">{c.name}</div><div className="text-[11px] text-muted">{c.code} · {c.phone}</div></td>
                      <td>{g ? <span className="badge badge-gray"><span className="h-1.5 w-1.5 rounded-full" style={{ background: g.color }} /> {g.name}</span> : '—'}</td>
                      <td className="num">{orders}</td>
                      <td className="num font-medium">{formatMoney(totalSpent, { compact: totalSpent >= 1e8 })}</td>
                      <td className={`num ${outstanding > 0 ? 'font-semibold text-danger' : 'text-muted'}`}>{outstanding > 0 ? formatMoney(outstanding) : '—'}</td>
                      <td className="num text-[12px]">{db.settings.enableLoyalty ? formatPoints(c.points) : '—'}</td>
                      <td className="text-[12px] text-muted">{formatDateVN(c.createdAt.slice(0, 10))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Thêm khách hàng">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Tên khách hàng *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></div>
          <div><label className="label">Số điện thoại *</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" /></div>
          <div><label className="label">Email</label><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Địa chỉ</label><input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div>
            <label className="label">Nhóm khách</label>
            <select className="input" value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
              <option value="">— Không nhóm —</option>
              {db.customerGroups.map((g) => <option key={g.id} value={g.id}>{g.name}{g.discountPercent ? ` (giảm ${g.discountPercent}%)` : ''}</option>)}
            </select>
          </div>
          <div><label className="label">Hạn mức công nợ (₫)</label><input className="input" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value.replace(/[^\d]/g, '') })} inputMode="numeric" /></div>
          <div className="sm:col-span-2"><label className="label">Ghi chú</label><textarea className="input min-h-14" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button className="btn btn-secondary" onClick={() => setFormOpen(false)}>Đóng</button>
            <button className="btn btn-primary" onClick={() => void saveCustomer()}>Lưu khách hàng</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
