import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, ExternalLink, KeyRound, Link2, Lock, LogOut, Pencil, Plus, Search, Unlock, Upload } from 'lucide-react';
import { addressOf, api, ApiError, messageOf, type Context } from '../app/api';
import { ForcedPassword, LoginForm, Logo, PasswordForm } from '../app/screens';
import { TempPassword } from '../components/TempPassword';
import { EmptyState, Modal, toast } from '../components/ui';
import { formatDateTimeVN } from '../lib/date';
import { pickJson } from '../lib/download';

interface Owner { id: string; name: string; email: string; active: boolean; lastLoginAt: string | null }
interface Shop { id: string; name: string; subdomain: string; url: string; color?: string; status: 'active' | 'locked'; lockReason: string; ownerName: string; ownerEmail: string; ownerPhone: string; note: string; demo: boolean; createdAt: string; lastActivityAt: string | null; users: number; owners: Owner[]; oldSubdomains: string[] }
interface Log { id: number; at: string; adminName: string; action: string; shopName: string; summary: string; ip: string }
type Dialog = { t: 'create' } | { t: 'info' | 'subdomain' | 'lock' | 'unlock' | 'owners'; s: Shop } | { t: 'password' } | null;
const when = (d: string | null) => (d ? formatDateTimeVN(new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16), true) : 'Chưa có');

export default function PlatformApp({ ctx, reload }: { ctx: Extract<Context, { kind: 'platform' }>; reload: () => Promise<void> }) {
  const again = () => void reload();
  const logout = async () => { await api('/platform/logout', {}).catch(() => {}); again(); };
  if (!ctx.me) return (
    <main className="flex min-h-dvh items-start justify-center px-5 py-12 sm:items-center">
      <div className="w-full max-w-sm">
        <Logo size={44} />
        <h1 className="mt-5 text-2xl font-semibold">Quản trị nền tảng</h1>
        <p className="mb-5 mt-1 text-[13.5px] text-muted">Dành cho đơn vị sở hữu phần mềm. Chủ shop và nhân viên đăng nhập ở địa chỉ riêng của shop.</p>
        <LoginForm path="/platform/login" demo={ctx.demo} onDone={again} />
      </div>
    </main>
  );
  if (ctx.me.mustChange) return <ForcedPassword path="/platform/password" onDone={again} onLogout={() => void logout()} />;
  return <Console me={ctx.me.name} base={ctx.base} lost={again} logout={() => void logout()} />;
}

function Console({ me, base, lost, logout }: { me: string; base: string; lost: () => void; logout: () => void }) {
  const [tab, setTab] = useState<'shops' | 'audit'>('shops');
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [error, setError] = useState('');
  const [q, setQ] = useState(''); const [only, setOnly] = useState<'' | 'active' | 'locked'>('');
  const [dlg, setDlg] = useState<Dialog>(null);
  const [temp, setTemp] = useState<{ title: string; url: string; email: string; password: string } | null>(null);
  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api<{ shops: Shop[] }>('/platform/shops'), api<{ rows: Log[] }>('/platform/audit')]);
      setShops(a.shops); setLogs(b.rows); setError('');
    } catch (e) { if (e instanceof ApiError && e.status === 401) lost(); else setError(messageOf(e)); }
  }, [lost]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  /** Trả về null khi server từ chối (đã báo lỗi). */
  const send = async <T,>(path: string, body: unknown, ok?: string): Promise<T | null> => {
    try { const r = await api<T>(`/platform${path}`, body); if (ok) toast(ok); await load(); return r; } catch (e) {
      if (e instanceof ApiError && e.status === 401) lost(); else toast(messageOf(e), 'err');
      return null;
    }
  };
  const close = () => setDlg(null);
  const find = q.trim().toLowerCase();
  const rows = (shops ?? []).filter((s) => (!only || s.status === only) && (!find || [s.name, s.subdomain, s.ownerName, s.ownerEmail, s.ownerPhone].some((x) => x.toLowerCase().includes(find))));
  const count = (st: Shop['status']) => (shops ?? []).filter((s) => s.status === st).length;
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-[1300px] items-center gap-3 px-4 py-3 sm:px-6">
        <Logo size={32} /><b className="min-w-0 flex-1 truncate text-[15px]">Quản trị nền tảng</b>
        <span className="hidden text-[13px] text-muted sm:block">{me}</span>
        <button className="btn btn-ghost btn-sm" aria-label="Đổi mật khẩu" onClick={() => setDlg({ t: 'password' })}><KeyRound size={15} /><span className="hidden sm:inline">Đổi mật khẩu</span></button>
        <button className="btn btn-ghost btn-sm" aria-label="Đăng xuất" onClick={logout}><LogOut size={15} /><span className="hidden sm:inline">Đăng xuất</span></button>
      </div></header>
      <main className="mx-auto max-w-[1300px] px-4 py-6 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-2xl font-semibold">Khách hàng</h1><p className="mt-0.5 text-[13.5px] text-muted">{shops ? `${shops.length} shop, ${count('active')} đang hoạt động, ${count('locked')} đang khóa` : 'Đang tải…'}</p></div>
          <button className="btn btn-primary" onClick={() => setDlg({ t: 'create' })}><Plus size={16} /> Tạo shop</button>
        </div>
        {error && <p role="alert" className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{error} <button className="font-semibold underline" onClick={() => void load()}>Thử lại</button></p>}
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <button className={`tab ${tab === 'shops' ? 'tab-active' : ''}`} onClick={() => setTab('shops')}>Các shop</button>
            <button className={`tab ${tab === 'audit' ? 'tab-active' : ''}`} onClick={() => setTab('audit')}>Nhật ký nền tảng</button>
            {tab === 'shops' && <>
              <div className="relative min-w-[200px] flex-1"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input className="input input-sm pl-8" aria-label="Tìm shop" placeholder="Tìm tên shop, địa chỉ, chủ shop…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <select className="input input-sm w-auto" aria-label="Trạng thái" value={only} onChange={(e) => setOnly(e.target.value as typeof only)}><option value="">Mọi trạng thái</option><option value="active">Đang hoạt động</option><option value="locked">Đang khóa</option></select>
            </>}
          </div>
          {tab === 'audit' ? <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Shop</th><th>Nội dung</th><th>IP</th></tr></thead>
            <tbody>{logs.map((l) => <tr key={l.id}><td className="whitespace-nowrap text-[12.5px] text-muted">{when(l.at)}</td><td className="whitespace-nowrap">{l.adminName}</td><td className="whitespace-nowrap">{l.shopName || '—'}</td><td>{l.summary}</td><td className="text-[12.5px] text-muted">{l.ip}</td></tr>)}</tbody>
          </table></div> : shops && rows.length === 0 ? <EmptyState title={shops.length ? 'Không có shop nào khớp' : 'Chưa có shop nào'} /> : <div className="divide-y divide-line">{rows.map((s) => (
            <article key={s.id} className="grid gap-x-6 gap-y-3 px-4 py-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_170px_auto] lg:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[15px] font-semibold text-white" style={{ background: s.color ?? '#1d63d8' }}>{s.name.trim()[0]?.toUpperCase()}</span>
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-1.5"><b className="text-[14.5px]">{s.name}</b>{s.status === 'locked' ? <span className="badge badge-red">Đang khóa</span> : <span className="badge badge-green">Hoạt động</span>}{s.demo && <span className="badge badge-gray">Shop mẫu</span>}</div>
                  <a className="inline-flex max-w-full items-center gap-1 text-[13px] text-brand hover:underline" href={s.url} target="_blank" rel="noreferrer"><span className="truncate">{addressOf(s.subdomain, base)}</span><ExternalLink size={12} className="shrink-0" /></a>
                  {s.lockReason && <div className="text-[12.5px] text-danger">{s.lockReason}</div>}{s.note && <div className="text-[12.5px] text-muted">{s.note}</div>}</div>
              </div>
              <div className="min-w-0 text-[13px]"><div className="font-medium">{s.ownerName}</div><div className="truncate text-muted">{s.ownerEmail}</div>{s.ownerPhone && <div className="text-muted">{s.ownerPhone}</div>}</div>
              <div className="text-[12.5px] text-muted"><div>{s.users} tài khoản</div><div>Dùng gần nhất: {when(s.lastActivityAt)}</div></div>
              <div className="flex flex-wrap gap-1.5 lg:justify-end">
                <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'info', s })}><Pencil size={13} /> Liên hệ</button>
                <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'subdomain', s })}><Link2 size={13} /> Đổi địa chỉ</button>
                <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ t: 'owners', s })}><KeyRound size={13} /> Chủ shop</button>
                {s.status === 'locked' ? <button className="btn btn-primary btn-sm" onClick={() => setDlg({ t: 'unlock', s })}><Unlock size={13} /> Mở khóa</button> : <button className="btn btn-ghost btn-sm text-danger" onClick={() => setDlg({ t: 'lock', s })}><Lock size={13} /> Khóa</button>}
              </div>
            </article>))}</div>}
        </div>
        <p className="mt-3 text-[12.5px] text-muted">Trang này không xem được dữ liệu kinh doanh của các shop. Mọi thao tác ở đây đều được ghi nhật ký.</p>
      </main>
      {dlg?.t === 'create' && <CreateShop base={base} send={send} onClose={close} onDone={(r, name) => { close(); setTemp({ title: `Đã tạo ${name}`, ...r }); }} />}
      {dlg?.t === 'info' && <InfoForm s={dlg.s} send={send} onClose={close} />}
      {dlg?.t === 'subdomain' && <SubdomainForm s={dlg.s} base={base} send={send} onClose={close} />}
      {(dlg?.t === 'lock' || dlg?.t === 'unlock') && <LockForm s={dlg.s} locked={dlg.t === 'lock'} send={send} onClose={close} />}
      {dlg?.t === 'owners' && <Owners s={dlg.s} send={send} onClose={close} onDone={(r) => { close(); setTemp({ title: `Mật khẩu tạm cho ${dlg.s.name}`, url: dlg.s.url, ...r }); }} />}
      {dlg?.t === 'password' && <Modal open onClose={close} title="Đổi mật khẩu"><PasswordForm path="/platform/password" onDone={() => { close(); toast('Đã đổi mật khẩu.'); }} /></Modal>}
      {temp && <TempPassword {...temp} onClose={() => setTemp(null)} />}
    </div>
  );
}

type Send = <T>(path: string, body: unknown, ok?: string) => Promise<T | null>;
const Text = ({ label, value, onChange, type = 'text', required, auto, placeholder }: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean; auto?: boolean; placeholder?: string }) => <label className="block"><span className="label">{label}</span><input className="input" type={type} required={required} autoFocus={auto} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
function Form({ title, wide, onClose, onSubmit, ok, danger, children }: { title: string; wide?: boolean; onClose: () => void; onSubmit: () => Promise<unknown>; ok: string; danger?: boolean; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  return <Modal open wide={wide} onClose={onClose} title={title}><form onSubmit={(e) => { e.preventDefault(); setBusy(true); void onSubmit().finally(() => setBusy(false)); }}><div className="space-y-3">{children}</div><div className="mt-4 flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button><button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>{ok}</button></div></form></Modal>;
}
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const Address = ({ label, base, value, onChange, auto }: { label: string; base: string; value: string; onChange: (v: string) => void; auto?: boolean }) => <label className="block"><span className="label">{label}</span><span className="flex items-center gap-2">{base.endsWith('/') && <span className="shrink-0 text-[13px] text-muted">{base}</span>}<input className="input" required autoFocus={auto} autoCapitalize="none" value={value} onChange={(e) => onChange(e.target.value.toLowerCase())} />{!base.endsWith('/') && <span className="shrink-0 text-[13px] text-muted">.{base}</span>}</span></label>;

function CreateShop({ base, send, onClose, onDone }: { base: string; send: Send; onClose: () => void; onDone: (r: { url: string; email: string; password: string }, name: string) => void }) {
  const [v, setV] = useState({ name: '', subdomain: '', ownerName: '', ownerEmail: '', ownerPhone: '', note: '', source: 'blank' as 'blank' | 'sample' | 'backup' });
  const [touched, setTouched] = useState(false);
  const [backup, setBackup] = useState<unknown>();
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const submit = async () => {
    if (v.source === 'backup' && !backup) { toast('Chọn file sao lưu.', 'err'); return; }
    const r = await send<{ url: string; email: string; password: string }>('/shops', { ...v, backup });
    if (r) onDone({ url: r.url, email: r.email, password: r.password }, v.name.trim());
  };
  return (
    <Form title="Tạo shop" wide onClose={onClose} onSubmit={submit} ok="Tạo shop">
      <div className="grid gap-3 sm:grid-cols-2">
        <Text label="Tên shop" required auto value={v.name} onChange={(name) => set({ name, ...(touched ? {} : { subdomain: slug(name) }) })} />
        <Address label="Địa chỉ riêng" base={base} value={v.subdomain} onChange={(subdomain) => { setTouched(true); set({ subdomain }); }} />
        <Text label="Tên chủ shop" required value={v.ownerName} onChange={(ownerName) => set({ ownerName })} />
        <Text label="Email đăng nhập của chủ shop" type="email" required value={v.ownerEmail} onChange={(ownerEmail) => set({ ownerEmail })} />
        <Text label="Điện thoại" value={v.ownerPhone} onChange={(ownerPhone) => set({ ownerPhone })} />
        <Text label="Ghi chú nội bộ" value={v.note} onChange={(note) => set({ note })} />
      </div>
      <fieldset><legend className="label">Dữ liệu ban đầu</legend><div className="grid gap-2 sm:grid-cols-3">{([['blank', 'Shop trống', 'Bắt đầu nhập từ đầu'], ['sample', 'Có dữ liệu mẫu', 'Để khách dùng thử'], ['backup', 'Từ file sao lưu', 'Chuyển dữ liệu có sẵn']] as const).map(([k, a, b]) => <label key={k} className={`cursor-pointer rounded-lg border px-3 py-2.5 ${v.source === k ? 'border-brand bg-brand-soft' : 'border-line-strong'}`}><input type="radio" name="source" className="sr-only" checked={v.source === k} onChange={() => set({ source: k })} /><span className="flex items-center justify-between text-[13.5px] font-medium">{a}{v.source === k && <Check size={15} className="text-brand" />}</span><span className="text-[12.5px] text-muted">{b}</span></label>)}</div></fieldset>
      {v.source === 'backup' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => void pickJson().then(setBackup).catch(() => toast('File không đọc được.', 'err'))}>{backup ? <><Check size={14} /> Đã chọn file, bấm để đổi</> : <><Upload size={14} /> Chọn file .json</>}</button>}
    </Form>
  );
}
function InfoForm({ s, send, onClose }: { s: Shop; send: Send; onClose: () => void }) {
  const [v, setV] = useState({ ownerName: s.ownerName, ownerEmail: s.ownerEmail, ownerPhone: s.ownerPhone, note: s.note });
  return <Form title={`Liên hệ của ${s.name}`} ok="Lưu" onClose={onClose} onSubmit={async () => { if (await send(`/shops/${s.id}/info`, v, 'Đã lưu liên hệ.')) onClose(); }}>
    <Text label="Tên chủ shop" required auto value={v.ownerName} onChange={(ownerName) => setV({ ...v, ownerName })} /><Text label="Email liên hệ" type="email" required value={v.ownerEmail} onChange={(ownerEmail) => setV({ ...v, ownerEmail })} /><Text label="Điện thoại" value={v.ownerPhone} onChange={(ownerPhone) => setV({ ...v, ownerPhone })} /><Text label="Ghi chú nội bộ" value={v.note} onChange={(note) => setV({ ...v, note })} />
    <p className="text-[12.5px] text-muted">Đây là thông tin để bạn liên hệ. Email đăng nhập của Chủ shop không đổi theo.</p>
  </Form>;
}
function SubdomainForm({ s, base, send, onClose }: { s: Shop; base: string; send: Send; onClose: () => void }) {
  const [v, setV] = useState({ subdomain: '', confirm: '' });
  return <Form title={`Đổi địa chỉ của ${s.name}`} ok="Đổi địa chỉ" onClose={onClose} onSubmit={async () => { if (await send(`/shops/${s.id}/subdomain`, v, 'Đã đổi địa chỉ.')) onClose(); }}>
    <Address label="Địa chỉ mới" base={base} auto value={v.subdomain} onChange={(subdomain) => setV({ ...v, subdomain })} />
    <p className="text-[13px] text-muted">Dữ liệu của shop không thay đổi. Người mở địa chỉ cũ được báo và chuyển sang địa chỉ mới, và cần đăng nhập lại.{s.oldSubdomains.length > 0 && ` Địa chỉ cũ: ${s.oldSubdomains.join(', ')}.`}</p>
    <Text label={`Gõ ${s.subdomain} để xác nhận`} required value={v.confirm} onChange={(confirm) => setV({ ...v, confirm })} />
  </Form>;
}
function LockForm({ s, locked, send, onClose }: { s: Shop; locked: boolean; send: Send; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return <Form title={locked ? `Khóa ${s.name}?` : `Mở khóa ${s.name}?`} ok={locked ? 'Khóa shop' : 'Mở khóa'} danger={locked} onClose={onClose} onSubmit={async () => { if (await send(`/shops/${s.id}/status`, { locked, reason }, locked ? 'Đã khóa shop.' : 'Đã mở khóa shop.')) onClose(); }}>
    <p className="text-[13.5px]">{locked ? `${s.users} tài khoản của shop bị đăng xuất ngay và không vào được. Dữ liệu vẫn giữ nguyên.` : 'Chủ shop và nhân viên đăng nhập lại được như trước.'}</p>
    {locked && <Text label="Lý do, chỉ bạn thấy" required auto value={reason} onChange={setReason} placeholder="VD: Hết hạn thuê phần mềm" />}
  </Form>;
}
function Owners({ s, send, onClose, onDone }: { s: Shop; send: Send; onClose: () => void; onDone: (r: { email: string; password: string }) => void }) {
  const [sure, setSure] = useState('');
  return <Modal open onClose={onClose} title={`Chủ shop của ${s.name}`}>
    <p className="mb-3 text-[13px] text-muted">Dùng khi chủ shop quên mật khẩu và đã xác minh đúng người. Việc này hiện trong nhật ký của shop.</p>
    <div className="divide-y divide-line rounded-xl border border-line">{s.owners.map((o) => <div key={o.id} className="px-3 py-2.5"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="text-[13.5px] font-medium">{o.name}{!o.active && <span className="badge badge-gray ml-1.5">Đã khóa</span>}</div><div className="truncate text-[12.5px] text-muted">{o.email} · đăng nhập gần nhất: {when(o.lastLoginAt)}</div></div>{sure !== o.id && <button className="btn btn-secondary btn-sm shrink-0" onClick={() => setSure(o.id)}>Đặt lại mật khẩu</button>}</div>
      {sure === o.id && <div className="mt-2 flex flex-wrap items-center justify-end gap-2 text-[12.5px]"><span className="mr-auto">Người này sẽ bị đăng xuất khỏi mọi thiết bị.</span><button className="btn btn-ghost btn-sm" onClick={() => setSure('')}>Thôi</button><button className="btn btn-danger btn-sm" onClick={() => void send<{ email: string; password: string }>(`/shops/${s.id}/reset-owner`, { accountId: o.id }).then((r) => { if (r) onDone(r); })}>Đặt lại</button></div>}</div>)}</div>
  </Modal>;
}
