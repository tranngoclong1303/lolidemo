import { useCallback, useEffect, useState } from 'react';
import App from '../App';
import Landing from './Landing';
import CatalogPreview from './CatalogPreview';
import PlatformApp from '../platform/PlatformApp';
import { api, messageOf, type Context } from './api';
import { ForcedPassword, Locked, Moved, NotFound, Offline, ShopLogin, Waiting } from './screens';
import { StoreProvider } from './store';
import { applyBrand } from './theme';

let ticketOnce: Promise<string> | undefined;
/** Người vừa bấm chuyển shop mang theo một vé dùng một lần sau dấu #. Xóa khỏi thanh địa chỉ rồi mới dùng. */
function useTicketOnce(): Promise<string> {
  return (ticketOnce ??= (async () => {
    const ticket = /^#ve=(.+)$/.exec(location.hash)?.[1];
    if (!ticket) return '';
    history.replaceState(null, '', location.pathname);
    try { await api('/auth/ticket', { ticket }); return ''; } catch (e) { return messageOf(e); }
  })());
}

export default function Root() {
  const [ctx, setCtx] = useState<Context | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const c = await api<Context>('/context');
      if (c.kind === 'shop' || c.kind === 'locked' || c.kind === 'moved') applyBrand(c.shop.color, c.shop.name);
      else applyBrand(undefined, c.kind === 'platform' ? 'Quản trị nền tảng Nhịp' : 'Nhịp');
      setCtx(c);
    } catch { setFailed(true); }
  }, []);
  const ticket = useTicketOnce();
  useEffect(() => { void ticket.then((message) => { if (message) setNotice(message); return load(); }); }, [load, ticket]);

  if (failed) return <CatalogPreview />;
  if (!ctx) return <Waiting />;
  if (ctx.kind === 'notfound') return <NotFound {...ctx} />;
  if (ctx.kind === 'locked') return <Locked shop={ctx.shop} />;
  if (ctx.kind === 'moved') return <Moved shop={ctx.shop} url={ctx.url} />;
  if (ctx.kind === 'root') return <Landing ctx={ctx} />;
  if (ctx.kind === 'platform') return <PlatformApp ctx={ctx} reload={load} />;
  const again = () => { setNotice(''); void load(); };
  if (!ctx.me) return <ShopLogin shop={ctx.shop} demo={ctx.demo} onDone={again} notice={notice} />;
  const logout = async () => { await api('/auth/logout', {}).catch(() => {}); again(); };
  if (ctx.me.mustChange) return <ForcedPassword path="/auth/password" onDone={again} onLogout={() => void logout()} />;
  return (
    <StoreProvider key={ctx.me.id} waiting={<Waiting />} failed={(retry) => <Offline retry={retry} />} onAuthLost={(e) => { if (e.code === 'session_expired') setNotice('Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.'); void load(); }}>
      <App base={ctx.base} onLogout={() => void logout()} />
    </StoreProvider>
  );
}
