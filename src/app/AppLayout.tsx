import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, ChevronDown, KeyRound, LogOut, Menu, ScanLine, X } from 'lucide-react';
import { useStore } from '../app/store';
import { Modal, toast, useClickOutside } from '../components/ui';
import { roleName } from '../domain/permissions';
import { GROUPS, NAV } from './nav';
import { BrandMark, PasswordForm } from './screens';
import { SwitchShop } from './SwitchShop';
import { applyBrand } from './theme';

export function AppLayout({ base, onLogout }: { base: string; onLogout: () => void }) {
  const { db, currentUser, allow } = useStore();
  const [dialog, setDialog] = useState<'password' | 'shops' | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const menuRef = useClickOutside(() => setUserMenuOpen(false));
  const navigate = useNavigate();

  const { storeName, brandColor, logo, tagline } = db.settings;
  // Chủ shop đổi tên hay màu thì thấy ngay, không cần tải lại trang
  useEffect(() => applyBrand(brandColor, storeName), [brandColor, storeName]);
  const money = allow('rental', 'view_cost') || allow('reports', 'view');
  const navGroups = GROUPS.map((g) => ({ g, items: NAV.filter((n) => n.group === g && n.ok(allow)) })).filter((x) => x.items.length);

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-white">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-5">
        <BrandMark shop={{ name: storeName, logo }} size={34} inverted />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-semibold">{storeName}</div>
          <div className="truncate text-[11.5px] text-white/80">{tagline || 'Cho thuê & bán lẻ'}</div>
        </div>
      </div>
      <nav className="thin-scroll flex-1 overflow-y-auto pb-3">
        {navGroups.map(({ g, items }) => (
          <div key={g}>
            <div className="nav-group-title">{g}</div>
            {items.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}>
                <n.icon size={17} strokeWidth={1.8} />
                {n.to === '/' && !money ? 'Việc hôm nay' : n.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div id="app-shell" className="flex h-dvh overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden w-[232px] shrink-0 lg:block">{sidebar}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setMobileOpen(false)} />
          <div className="animate-pop absolute inset-y-0 left-0 w-[250px]">
            {sidebar}
            <button className="absolute -right-11 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-ink text-white" onClick={() => setMobileOpen(false)} aria-label="Đóng menu"><X size={18} /></button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:px-4" style={{ height: 56 }}>
          <button className="btn-icon lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Mở menu"><Menu size={20} /></button>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[15px] font-semibold">{db.settings.storeName}</div>
          </div>
          {allow('pos', 'create') && <button className="btn btn-ghost btn-sm hidden sm:inline-flex" onClick={() => navigate('/pos')}><ScanLine size={15} /> Bán nhanh</button>}
          <div className="relative" ref={menuRef}>
            <button className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 hover:bg-ink/5" aria-label="Tài khoản" aria-expanded={userMenuOpen} onClick={() => setUserMenuOpen((v) => !v)}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-semibold text-white" style={{ background: currentUser.color }}>{currentUser.initials}</span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-[12.5px] font-medium">{currentUser.name}</span>
                <span className="block text-[10.5px] text-muted">{roleName(db, currentUser.roleId)}</span>
              </span>
              <ChevronDown size={14} className="text-muted" />
            </button>
            {userMenuOpen && (
              <div className="animate-pop absolute right-0 top-11 z-40 w-64 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
                <div className="border-b border-line px-3.5 py-2.5">
                  <div className="text-[13px] font-medium">{currentUser.name}</div>
                  <div className="text-[11.5px] text-muted">{currentUser.email} · {roleName(db, currentUser.roleId)}</div>
                </div>
                <div className="p-1.5">
                  {([[ArrowLeftRight, 'Chuyển shop', () => setDialog('shops')], [KeyRound, 'Đổi mật khẩu', () => setDialog('password')], [LogOut, 'Đăng xuất', onLogout]] as const).map(([Icon, label, go]) => <button key={label} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] hover:bg-mist" onClick={() => { setUserMenuOpen(false); go(); }}><Icon size={16} className="text-muted" /> {label}</button>)}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="thin-scroll min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      {dialog === 'password' && <Modal open onClose={() => setDialog(null)} title="Đổi mật khẩu"><PasswordForm path="/auth/password" onDone={() => { setDialog(null); toast('Đã đổi mật khẩu.'); }} /></Modal>}
      {dialog === 'shops' && <SwitchShop base={base} onClose={() => setDialog(null)} />}
    </div>
  );
}
