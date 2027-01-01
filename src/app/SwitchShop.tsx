import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Link2, Unlink } from 'lucide-react';
import { Modal, toast } from '../components/ui';
import { addressOf, api, messageOf } from './api';
import { PasswordInput } from './screens';

interface Shop { shopId: string; accountId: string; name: string; subdomain: string; color?: string; email: string; available: boolean; current: boolean }
/** Mỗi shop là một phiên riêng. Chuyển shop nghĩa là sang địa chỉ khác và server kiểm tra lại tài khoản ở shop đó. */
export function SwitchShop({ base, onClose }: { base: string; onClose: () => void }) {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [linking, setLinking] = useState(false);
  const [v, setV] = useState({ subdomain: '', email: '', password: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<{ shops: Shop[] }>('/auth/shops').then((r) => setShops(r.shops)).catch((e) => setError(messageOf(e))), []);
  useEffect(() => { void load(); }, [load]);
  const act = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(messageOf(e)); } setBusy(false); };
  const go = (s: Shop) => act(async () => { location.href = (await api<{ url: string }>('/auth/switch', { shopId: s.shopId, accountId: s.accountId })).url; });
  const others = shops?.filter((s) => !s.current) ?? [];
  return (
    <Modal open onClose={onClose} title="Chuyển shop">
      {error && <p role="alert" className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
      {!shops ? !error && <p className="text-[13px] text-muted">Đang tải…</p> : (
        <div className="divide-y divide-line rounded-xl border border-line">{shops.map((s) => (
          <div key={s.shopId + s.accountId} className="flex items-center gap-3 px-3 py-2.5">
            <span className="h-8 w-8 shrink-0 rounded-lg" style={{ background: s.color ?? '#1d63d8' }} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{s.name}</span><span className="block truncate text-[12px] text-muted">{addressOf(s.subdomain, base)} · {s.email}</span></span>
            {s.current ? <span className="badge badge-blue">Đang ở đây</span> : <>
              <button className="btn-icon" disabled={busy} aria-label={`Bỏ liên kết ${s.name}`} title="Bỏ liên kết" onClick={() => act(async () => { await api('/auth/unlink', { shopId: s.shopId, accountId: s.accountId }); await load(); })}><Unlink size={15} /></button>
              {s.available ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go(s)}>Chuyển <ArrowRight size={14} /></button> : <span className="badge badge-gray">Đang khóa</span>}
            </>}
          </div>))}</div>
      )}
      {shops && others.length === 0 && !linking && <p className="mt-3 text-[13px] text-muted">Bạn có tài khoản ở shop khác thì liên kết một lần, sau đó chuyển qua lại không cần đăng nhập.</p>}
      {linking ? (
        <form className="mt-4 space-y-3 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api('/auth/link', v); setLinking(false); setV({ subdomain: '', email: '', password: '' }); toast('Đã liên kết shop.'); await load(); }); }}>
          <label className="block"><span className="label">Địa chỉ shop kia</span><span className="flex items-center gap-2">{base.endsWith('/') && <span className="shrink-0 text-[13px] text-muted">{base}</span>}<input className="input" autoFocus required autoCapitalize="none" placeholder="ten-shop" value={v.subdomain} onChange={(e) => setV({ ...v, subdomain: e.target.value })} />{!base.endsWith('/') && <span className="shrink-0 text-[13px] text-muted">.{base}</span>}</span></label>
          <label className="block"><span className="label">Email của bạn ở shop kia</span><input className="input" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></label>
          <PasswordInput label="Mật khẩu ở shop kia" autoComplete="off" value={v.password} onChange={(password) => setV({ ...v, password })} />
          <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={() => setLinking(false)}>Đóng</button><button className="btn btn-primary" disabled={busy}>Liên kết</button></div>
        </form>
      ) : <button className="btn btn-secondary mt-4" onClick={() => setLinking(true)}><Link2 size={15} /> Liên kết shop khác</button>}
    </Modal>
  );
}
