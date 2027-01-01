import { useState } from 'react';
import { MapPin, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../app/store';
import { Modal } from '../../components/ui';
import { branchUse } from '../../domain/branches';
import type { Branch } from '../../domain/types';

export function Branches() {
  const { db, run } = useStore();
  const [edit, setEdit] = useState<{ id?: string; name: string; address: string; phone: string; active: boolean } | null>(null);
  const [del, setDel] = useState<Branch | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const list = db.branches.filter((b) => !b.deleted);
  const save = async () => { if (edit && await run('branch.save', edit, edit.id ? 'Đã lưu chi nhánh.' : `Đã thêm ${edit.name.trim()}.`)) setEdit(null); };
  const remove = async () => { if (del && await run('branch.delete', { id: del.id, moveTo: moveTo || undefined }, `Đã xóa ${del.name}.`)) setDel(null); };
  const use = del && branchUse(db, del.id);
  const targets = list.filter((b) => b.active && b.id !== del?.id);
  const parts = use ? ([[use.items.length, 'món cho thuê'], [use.rentals.length, 'booking thuê chưa xong'], [use.stock.reduce((s, x) => s + x.quantity, 0), 'hàng bán đang tồn'], [use.orders.length + use.bookings.length + use.purchases.length, 'đơn, lịch, phiếu nhập chưa xong'], [use.users.length, 'nhân viên']] as [number, string][]).filter(([n]) => n > 0) : [];
  return (
    <div className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">Chi nhánh · {list.length}</h2>
        <button className="btn btn-primary btn-sm" onClick={() => setEdit({ name: '', address: '', phone: '', active: true })}><Plus size={14} /> Thêm chi nhánh</button>
      </div>
      <div className="divide-y divide-line rounded-xl border border-line">{list.map((b) => { const u = branchUse(db, b.id); return (
        <div key={b.id} className="flex items-center gap-3 px-3.5 py-3">
          <div className="min-w-0 flex-1">
            <div className="font-medium">{b.name} {!b.active && <span className="badge badge-gray ml-1">Tạm ngừng</span>}</div>
            <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] text-muted">{b.address && <span className="inline-flex items-center gap-1"><MapPin size={12} /> {b.address}</span>}{b.phone && <span className="inline-flex items-center gap-1"><Phone size={12} /> {b.phone}</span>}</div>
            <div className="mt-0.5 text-[12.5px] text-muted">{u.items.length} món cho thuê · {u.users.length} nhân viên</div>
          </div>
          <button className="btn-icon" aria-label={`Sửa ${b.name}`} onClick={() => setEdit({ id: b.id, name: b.name, address: b.address, phone: b.phone, active: b.active })}><Pencil size={15} /></button>
          <button className="btn-icon text-danger" aria-label={`Xóa ${b.name}`} onClick={() => { setMoveTo(''); setDel(b); }}><Trash2 size={15} /></button>
        </div>); })}</div>
      {edit && <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Sửa chi nhánh' : 'Thêm chi nhánh'}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className="block"><span className="label">Tên chi nhánh</span><input className="input" autoFocus required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
          <label className="block"><span className="label">Địa chỉ</span><input className="input" value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></label>
          <label className="block"><span className="label">Điện thoại</span><input className="input" inputMode="tel" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Đang hoạt động</label>
          {!edit.id && <p className="text-[12.5px] text-muted">Kho của chi nhánh được tạo kèm.</p>}
          <div className="flex justify-end gap-2 pt-1"><button type="button" className="btn btn-secondary" onClick={() => setEdit(null)}>Đóng</button><button className="btn btn-primary">{edit.id ? 'Lưu thay đổi' : 'Thêm chi nhánh'}</button></div>
        </form>
      </Modal>}
      {del && use && <Modal open onClose={() => setDel(null)} title={`Xóa ${del.name}?`}>
        {list.length === 1 || !targets.length ? <p className="text-[13.5px]">Shop cần ít nhất một chi nhánh hoạt động. Thêm hoặc mở lại một chi nhánh khác trước khi xóa.</p> : use.total ? <>
          <p className="text-[13.5px]">Chi nhánh này đang có {parts.map(([n, t]) => `${n} ${t}`).join(', ')}. Chọn chi nhánh nhận, tất cả sẽ được chuyển sang đó.</p>
          <label className="mt-3 block"><span className="label">Chuyển sang</span><select className="input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}><option value="">Chọn chi nhánh</option>{targets.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <p className="mt-3 text-[12.5px] text-muted">Đơn và booking đã xong vẫn ghi tên {del.name}.</p>
        </> : <p className="text-[13.5px]">Chi nhánh này chưa có món đồ, tồn kho hay nhân viên nào.</p>}
        <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setDel(null)}>Đóng</button>{targets.length > 0 && <button className="btn btn-danger" disabled={use.total > 0 && !moveTo} onClick={() => void remove()}>{use.total ? 'Chuyển và xóa' : 'Xóa chi nhánh'}</button>}</div>
      </Modal>}
    </div>
  );
}
