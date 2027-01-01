import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Modal } from './ui';

/** Mật khẩu tạm chỉ hiện một lần; server chỉ giữ bản băm. */
export function TempPassword({ title, url, email, password, onClose }: { title: string; url: string; email: string; password: string; onClose: () => void }) {
  const [ok, setOk] = useState(false);
  const text = `Địa chỉ: ${url}\nEmail: ${email}\nMật khẩu tạm: ${password}`;
  const copy = () => navigator.clipboard.writeText(text).then(() => setOk(true)).catch(() => {});
  return (
    <Modal open onClose={onClose} title={title}>
      <dl className="space-y-2 rounded-xl bg-mist p-4 text-[13.5px]">{([['Địa chỉ', url], ['Email', email], ['Mật khẩu tạm', password]] as const).map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted">{k}</dt><dd className="select-all break-all font-semibold">{v}</dd></div>)}</dl>
      <p className="mt-3 text-[13px] text-muted">Gửi riêng cho người dùng. Mật khẩu này chỉ hiện một lần và phải đổi ngay ở lần đăng nhập đầu.</p>
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => void copy()}>{ok ? <Check size={15} /> : <Copy size={15} />} {ok ? 'Đã chép' : 'Chép thông tin'}</button><button className="btn btn-primary" onClick={onClose}>Xong</button></div>
    </Modal>
  );
}
