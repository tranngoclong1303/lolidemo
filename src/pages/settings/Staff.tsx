import { BASENAME } from '../../app/api';
import { useState } from 'react';
import { KeyRound, Pencil, UserPlus } from 'lucide-react';
import { useStore } from '../../app/store';
import { Modal, useConfirm } from '../../components/ui';
import { TempPassword } from '../../components/TempPassword';
import { roleName } from '../../domain/permissions';
import type { User } from '../../domain/types';

type Form = { id?: string; name: string; email: string; phone: string; roleId: string; branchIds: string[] };
export function Staff() {
  const { db, currentUser, allow, call } = useStore();
  const [form, setForm] = useState<Form | null>(null);
  const [temp, setTemp] = useState<{ title: string; email: string; password: string } | null>(null);
  const { confirm, confirmNode } = useConfirm();
  const branches = db.branches.filter((b) => !b.deleted);
  const mine = db.roles.find((r) => r.id === currentUser.roleId);
  const owner = currentUser.roleId === 'role_admin';
  // Chỉ giao được vai trò không vượt quyền của mình, đúng như server kiểm tra
  const canGive = (roleId: string) => owner || (roleId !== 'role_admin' && Object.entries(db.roles.find((r) => r.id === roleId)?.permissions ?? {}).every(([m, list]) => list.every((a) => mine?.permissions[m]?.includes(a))));
  const save = async () => {
    if (!form) return;
    const { id, ...body } = form;
    if (id) { if (await call(`/users/${id}`, body, 'Đã lưu nhân viên.')) setForm(null); return; }
    const r = await call<{ password: string }>('/users', body);
    if (r) { setForm(null); setTemp({ title: `Đã tạo tài khoản cho ${body.name.trim()}`, email: body.email.trim(), password: r.password }); }
  };
  const reset = (u: User) => confirm({ title: `Đặt lại mật khẩu của ${u.name}?`, message: 'Người này bị đăng xuất khỏi mọi thiết bị và phải dùng mật khẩu tạm mới.', confirmLabel: 'Đặt lại', onOk: () => void call<{ password: string }>(`/users/${u.id}/reset-password`, {}).then((r) => { if (r) setTemp({ title: `Mật khẩu tạm của ${u.name}`, email: u.email, password: r.password }); }) });
  const lock = (u: User) => (u.active ? confirm({ title: `Khóa tài khoản ${u.name}?`, message: 'Người này bị đăng xuất ngay và không vào được shop cho tới khi mở khóa. Lịch sử làm việc vẫn giữ.', confirmLabel: 'Khóa tài khoản', danger: true, onOk: () => void call(`/users/${u.id}/active`, { active: false }, 'Đã khóa tài khoản.') }) : void call(`/users/${u.id}/active`, { active: true }, 'Đã mở khóa tài khoản.'));
  return (
    <div className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">Nhân viên · {db.users.length}</h2>
        {allow('admin', 'create') && <button className="btn btn-primary btn-sm" onClick={() => setForm({ name: '', email: '', phone: '', roleId: db.roles.find((r) => r.id !== 'role_admin' && canGive(r.id))?.id ?? '', branchIds: branches.slice(0, 1).map((b) => b.id) })}><UserPlus size={14} /> Thêm nhân viên</button>}
      </div>
      <div className="table-wrap"><table className="tbl">
        <thead><tr><th>Nhân viên</th><th>Vai trò</th><th>Chi nhánh</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>{db.users.map((u) => { const self = u.id === currentUser.id; return (
          <tr key={u.id}>
            <td><div className="flex items-center gap-2"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold text-white" style={{ background: u.color }}>{u.initials}</span><div><div className="font-medium">{u.name}{self && <span className="font-normal text-muted"> (bạn)</span>}</div><div className="text-[12px] text-muted">{u.email}{u.phone && ` · ${u.phone}`}</div></div></div></td>
            <td><span className="badge badge-blue">{roleName(db, u.roleId)}</span></td>
            <td className="text-[12.5px]">{u.branchIds.map((b) => branches.find((x) => x.id === b)?.name).filter(Boolean).join(', ') || '—'}</td>
            <td>{u.active ? <span className="badge badge-green">Hoạt động</span> : <span className="badge badge-gray">Đã khóa</span>}</td>
            <td className="whitespace-nowrap text-right">{allow('admin', 'update') && (self || canGive(u.roleId)) && <>
              <button className="btn-icon" aria-label={`Sửa ${u.name}`} title="Sửa" onClick={() => setForm({ id: u.id, name: u.name, email: u.email, phone: u.phone, roleId: u.roleId, branchIds: u.branchIds.filter((x) => branches.some((b) => b.id === x)) })}><Pencil size={15} /></button>
              {!self && <><button className="btn-icon" aria-label={`Đặt lại mật khẩu ${u.name}`} title="Đặt lại mật khẩu" onClick={() => reset(u)}><KeyRound size={15} /></button><button className={`btn btn-ghost btn-sm ${u.active ? 'text-danger' : ''}`} onClick={() => lock(u)}>{u.active ? 'Khóa' : 'Mở khóa'}</button></>}
            </>}</td>
          </tr>); })}</tbody>
      </table></div>
      {form && <Modal open onClose={() => setForm(null)} title={form.id ? 'Sửa nhân viên' : 'Thêm nhân viên'}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className="block"><span className="label">Họ tên</span><input className="input" autoFocus required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block"><span className="label">Email đăng nhập</span><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label><label className="block"><span className="label">Điện thoại</span><input className="input" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label></div>
          <label className="block"><span className="label">Vai trò</span><select className="input" disabled={form.id === currentUser.id} value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>{db.roles.filter((r) => canGive(r.id) || r.id === form.roleId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <div><span className="label">Chi nhánh làm việc</span><div className="flex flex-wrap gap-2">{branches.map((b) => <label key={b.id} className="chip"><input type="checkbox" className="mr-1" checked={form.branchIds.includes(b.id)} onChange={(e) => setForm({ ...form, branchIds: e.target.checked ? [...form.branchIds, b.id] : form.branchIds.filter((x) => x !== b.id) })} />{b.name}</label>)}</div></div>
          {!form.id && <p className="text-[12.5px] text-muted">App tạo mật khẩu tạm để bạn gửi cho nhân viên.</p>}
          <div className="flex justify-end gap-2 pt-1"><button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>Đóng</button><button className="btn btn-primary">{form.id ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button></div>
        </form>
      </Modal>}
      {temp && <TempPassword {...temp} url={location.origin + (BASENAME === '/' ? '' : BASENAME)} onClose={() => setTemp(null)} />}
      {confirmNode}
    </div>
  );
}
