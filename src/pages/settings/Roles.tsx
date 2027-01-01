import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../app/store';
import { Modal, useConfirm } from '../../components/ui';
import { MODULES } from '../../domain/permissions';

type Form = { id?: string; name: string; description: string; permissions: Record<string, string[]> };
export function Roles() {
  const { db, run, allow, currentUser } = useStore();
  const [form, setForm] = useState<Form | null>(null);
  const { confirm, confirmNode } = useConfirm();
  const canEdit = allow('admin', 'approve');
  const has = (m: string, a: string) => Boolean(form?.permissions[m]?.includes(a));
  const flip = (m: string, a: string) => {
    if (!form) return;
    const old = form.permissions[m] ?? [];
    // Bỏ "Xem" thì các quyền khác của mục đó không dùng được; thêm quyền khác thì tự bật "Xem"
    const next = old.includes(a) ? (a === 'view' ? [] : old.filter((x) => x !== a)) : [...new Set(['view', ...old, a])];
    setForm({ ...form, permissions: { ...form.permissions, [m]: next } });
  };
  const save = async () => { if (form && await run('role.save', form, 'Đã lưu vai trò.')) setForm(null); };
  return (
    <div className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">Vai trò · {db.roles.length}</h2>
        {canEdit && <button className="btn btn-primary btn-sm" onClick={() => setForm({ name: '', description: '', permissions: { rental: ['view'] } })}><Plus size={14} /> Thêm vai trò</button>}
      </div>
      <div className="divide-y divide-line rounded-xl border border-line">{db.roles.map((r) => {
        const users = db.users.filter((u) => u.roleId === r.id).length; const owner = r.id === 'role_admin';
        return (
          <div key={r.id} className="flex items-center gap-3 px-3.5 py-3">
            <div className="min-w-0 flex-1"><div className="font-medium">{r.name}</div><div className="text-[12.5px] text-muted">{r.description}</div><div className="mt-0.5 text-[12.5px] text-muted">{owner ? 'Toàn quyền' : `Dùng được: ${MODULES.filter((m) => r.permissions[m.key]?.includes('view')).map((m) => m.label.replace(/ \(.*/, '')).join(', ') || 'chưa có mục nào'}`} · {users} người</div></div>
            {canEdit && !owner && r.id !== currentUser.roleId && <><button className="btn-icon" aria-label={`Sửa vai trò ${r.name}`} onClick={() => setForm({ id: r.id, name: r.name, description: r.description, permissions: structuredClone(r.permissions) })}><Pencil size={15} /></button>
              {!r.builtIn && <button className="btn-icon text-danger" aria-label={`Xóa vai trò ${r.name}`} onClick={() => confirm({ title: `Xóa vai trò ${r.name}?`, message: users ? 'Còn nhân viên đang dùng vai trò này, cần chuyển họ sang vai trò khác trước.' : 'Chưa có nhân viên nào dùng vai trò này.', confirmLabel: 'Xóa vai trò', danger: true, onOk: () => void run('role.delete', { id: r.id }, 'Đã xóa vai trò.') })}><Trash2 size={15} /></button>}</>}
          </div>);
      })}</div>
      {form && <Modal open wide onClose={() => setForm(null)} title={form.id ? `Sửa vai trò ${form.name}` : 'Thêm vai trò'}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="label">Tên vai trò</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="block"><span className="label">Mô tả</span><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        </div>
        <div className="mt-4 divide-y divide-line border-y border-line">{MODULES.map((m) => (
          <fieldset key={m.key} className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[180px_1fr]"><legend className="sr-only">{m.label}</legend>
            <div className="text-[13.5px] font-medium">{m.label}</div>
            <div className="flex flex-wrap gap-1.5">{m.actions.map((a) => <button key={a.key} type="button" aria-pressed={has(m.key, a.key)} className={`chip ${has(m.key, a.key) ? 'chip-active' : ''}`} onClick={() => flip(m.key, a.key)}>{a.label}</button>)}</div>
          </fieldset>))}</div>
        <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setForm(null)}>Đóng</button><button className="btn btn-primary" onClick={() => void save()}>Lưu vai trò</button></div>
      </Modal>}
      {confirmNode}
    </div>
  );
}
