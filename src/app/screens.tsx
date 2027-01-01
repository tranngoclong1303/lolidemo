import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Compass, Eye, EyeOff, Lock, MapPin, Phone, WifiOff } from 'lucide-react';
import { addressOf, api, messageOf, type Brand, type DemoAccount } from './api';

export const Logo = ({ size = 36 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
    <rect width="64" height="64" rx="14" fill="#2F7BEA" />
    <path d="M10 38h10l5-18 8 28 6-20 4 10h11" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="54" cy="38" r="4" fill="#9BD0FF" />
  </svg>
);
export function BrandMark({ shop, size = 44, inverted }: { shop: Pick<Brand, 'name' | 'logo'>; size?: number; inverted?: boolean }) {
  return shop.logo
    ? <img src={shop.logo} alt={`Logo ${shop.name}`} style={{ width: size, height: size }} className="shrink-0 rounded-xl bg-white object-contain" />
    : <span style={{ width: size, height: size, fontSize: size * 0.42 }} className={`flex shrink-0 items-center justify-center rounded-xl font-semibold ${inverted ? 'bg-white text-brand' : 'bg-brand text-white'}`}>{shop.name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>;
}

/** Trang thông báo toàn màn hình cho các địa chỉ không vào được. */
export function Notice({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">{icon}</div>
        <h1 className="mt-5 text-2xl font-semibold">{title}</h1>
        <div className="mt-2 text-[14.5px] leading-relaxed text-muted">{children}</div>
        {action && <div className="mt-6 flex justify-center gap-2">{action}</div>}
      </div>
    </main>
  );
}
export const Waiting = () => <main className="flex min-h-dvh items-center justify-center text-[14px] text-muted" role="status">Đang tải dữ liệu…</main>;
export const Offline = ({ retry }: { retry: () => void }) => <Notice icon={<WifiOff size={26} />} title="Chưa kết nối được máy chủ" action={<button className="btn btn-primary" onClick={retry}>Thử lại</button>}>Kiểm tra mạng rồi thử lại. Dữ liệu đã lưu trước đó không bị ảnh hưởng.</Notice>;
export const NotFound = ({ subdomain, base, rootUrl }: { subdomain: string; base: string; rootUrl: string }) => (
  <Notice icon={<Compass size={26} />} title="Không có shop ở địa chỉ này" action={<a className="btn btn-secondary" href={rootUrl}>Về trang chính</a>}>Địa chỉ <b className="break-all text-ink">{addressOf(subdomain, base)}</b> chưa được cấp cho shop nào. Kiểm tra lại chính tả hoặc hỏi quản lý shop của bạn.</Notice>
);
export const Locked = ({ shop }: { shop: Brand }) => <Notice icon={<Lock size={26} />} title={`${shop.name} đang tạm khóa`}>Shop tạm thời không truy cập được, dữ liệu vẫn được giữ nguyên. Chủ shop vui lòng liên hệ đơn vị cung cấp phần mềm để mở lại.</Notice>;
export function Moved({ shop, url }: { shop: Brand; url: string }) {
  useEffect(() => { const t = setTimeout(() => location.replace(url), 5000); return () => clearTimeout(t); }, [url]);
  return <Notice icon={<ArrowRight size={26} />} title={`${shop.name} đã đổi địa chỉ`} action={<a className="btn btn-primary" href={url}>Đến địa chỉ mới</a>}>Địa chỉ mới là <b className="break-all text-ink">{url.replace(/^https?:\/\//, '')}</b>. Trang sẽ tự chuyển sau vài giây.</Notice>;
}

export function PasswordInput({ value, onChange, label, autoComplete, autoFocus }: { value: string; onChange: (v: string) => void; label: string; autoComplete: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <label className="block"><span className="label">{label}</span>
      <span className="relative block">
        <input className="input pr-10" type={show ? 'text' : 'password'} value={value} autoComplete={autoComplete} autoFocus={autoFocus} required onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink" onClick={() => setShow(!show)} aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
      </span>
    </label>
  );
}
function Alert({ children }: { children: ReactNode }) { return <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{children}</p>; }

export function LoginForm({ path, demo, onDone, notice }: { path: string; demo?: DemoAccount[]; onDone: () => void; notice?: string }) {
  const [v, setV] = useState({ email: '', password: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setError('');
    try { await api(path, v); onDone(); } catch (e) { setError(messageOf(e)); setBusy(false); }
  };
  return (
    <>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {notice && !error && <p className="rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-warn">{notice}</p>}
        {error && <Alert>{error}</Alert>}
        <label className="block"><span className="label">Email</span><input className="input" type="email" autoComplete="username" required autoFocus value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></label>
        <PasswordInput label="Mật khẩu" autoComplete="current-password" value={v.password} onChange={(password) => setV({ ...v, password })} />
        <button className="btn btn-primary w-full py-2.5" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
      {demo && demo.length > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="text-[12.5px] text-muted">Tài khoản mẫu, chỉ có ở bản dùng thử. Bấm để điền sẵn.</p>
          <div className="mt-2 divide-y divide-line rounded-xl border border-line">
            {demo.map((d) => <button key={d.email} type="button" className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left hover:bg-mist" onClick={() => setV({ email: d.email, password: d.password })}><span className="min-w-0"><span className="block text-[13px] font-medium">{d.name}</span><span className="block truncate text-[12px] text-muted">{d.email}</span></span><span className="badge badge-blue">{d.role}</span></button>)}
          </div>
        </div>
      )}
    </>
  );
}

export function ShopLogin({ shop, demo, onDone, notice }: { shop: Brand; demo?: DemoAccount[]; onDone: () => void; notice?: string }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="flex flex-col justify-between gap-8 bg-brand px-6 py-7 text-white sm:px-10 lg:py-12">
        <div className="flex items-center gap-3"><BrandMark shop={shop} size={52} inverted /><div className="lg:hidden"><div className="text-xl font-semibold">{shop.name}</div>{shop.tagline && <div className="text-[13px] text-white/85">{shop.tagline}</div>}</div></div>
        <div className="hidden lg:block"><h1 className="text-4xl font-semibold leading-tight text-white">{shop.name}</h1>{shop.tagline && <p className="mt-3 max-w-md text-lg text-white/90">{shop.tagline}</p>}</div>
        <div className="hidden space-y-1.5 text-[13.5px] text-white/90 lg:block">
          {shop.phone && <p className="flex items-center gap-2"><Phone size={15} /> {shop.phone}</p>}
          {shop.address && <p className="flex items-center gap-2"><MapPin size={15} className="shrink-0" /> {shop.address}</p>}
        </div>
      </section>
      <section className="flex items-start justify-center bg-surface px-6 py-8 lg:items-center">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold">Đăng nhập</h2>
          <p className="mb-5 mt-1 text-[13.5px] text-muted">Dùng tài khoản do {shop.name} cấp. Quên mật khẩu thì nhờ Chủ shop đặt lại.</p>
          <LoginForm path="/auth/login" demo={demo} onDone={onDone} notice={notice} />
        </div>
      </section>
    </main>
  );
}

export function PasswordForm({ path, onDone, forced }: { path: string; onDone: () => void; forced?: boolean }) {
  const [v, setV] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (v.next !== v.again) { setError('Hai lần nhập mật khẩu mới chưa giống nhau.'); return; }
    setBusy(true); setError('');
    try { await api(path, { current: v.current, next: v.next }); onDone(); } catch (e) { setError(messageOf(e)); setBusy(false); }
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {error && <Alert>{error}</Alert>}
      <PasswordInput label={forced ? 'Mật khẩu tạm được cấp' : 'Mật khẩu hiện tại'} autoComplete="current-password" autoFocus value={v.current} onChange={(current) => setV({ ...v, current })} />
      <PasswordInput label="Mật khẩu mới, từ 8 ký tự" autoComplete="new-password" value={v.next} onChange={(next) => setV({ ...v, next })} />
      <PasswordInput label="Nhập lại mật khẩu mới" autoComplete="new-password" value={v.again} onChange={(again) => setV({ ...v, again })} />
      <p className="text-[12.5px] text-muted">Các thiết bị khác đang đăng nhập tài khoản này sẽ bị đăng xuất.</p>
      <button className="btn btn-primary w-full" disabled={busy}>Đổi mật khẩu</button>
    </form>
  );
}
export function ForcedPassword({ path, onDone, onLogout }: { path: string; onDone: () => void; onLogout: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10"><div className="card w-full max-w-sm p-6">
      <h1 className="text-xl font-semibold">Đặt mật khẩu của bạn</h1>
      <p className="mb-5 mt-1 text-[13.5px] text-muted">Bạn đang dùng mật khẩu tạm. Đổi sang mật khẩu riêng để tiếp tục.</p>
      <PasswordForm path={path} forced onDone={onDone} />
      <button className="btn btn-ghost mt-2 w-full" onClick={onLogout}>Đăng xuất</button>
    </div></main>
  );
}
