import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CommandInput, CommandName, CommandResult } from '../domain/commands';
import type { Database, User } from '../domain/types';
import { can } from '../domain/permissions';
import { toast } from '../components/ui';
import { ApiError, api, messageOf } from './api';

interface StoreCtx {
  db: Database;
  currentUser: User;
  allow: (module: string, action: string) => boolean;
  /** Gửi một thao tác lên server. Trả về null khi bị từ chối (đã báo lỗi), ngược lại là kết quả. */
  run: <K extends CommandName>(name: K, args: CommandInput<K>, ok?: string) => Promise<{ result: CommandResult<K> } | null>;
  /** Gọi các API ngoài dữ liệu nghiệp vụ (tài khoản, khôi phục…) rồi tải lại dữ liệu shop. */
  call: <T>(path: string, body: unknown, ok?: string) => Promise<T | null>;
}
const Ctx = createContext<StoreCtx | null>(null);
interface Snapshot { version: number; me: string; db: Database }
interface StateReply { version: number; me: string; state?: Database; unchanged?: boolean }

export function StoreProvider({ children, onAuthLost, waiting, failed }: { children: ReactNode; onAuthLost: (e: ApiError) => void; waiting: ReactNode; failed: (retry: () => void) => ReactNode }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState(false);
  const latest = useRef<Snapshot | null>(null);
  const pending = useRef(new Set<string>());
  const loadedOn = useRef('');
  const lost = useRef(onAuthLost); lost.current = onAuthLost;

  const put = useCallback((s: Snapshot) => {
    // Hai phản hồi có thể về ngược thứ tự: bản cũ hơn thì bỏ
    if (latest.current && s.version <= latest.current.version && loadedOn.current === new Date().toDateString()) return;
    latest.current = s; loadedOn.current = new Date().toDateString(); setSnap(s);
  }, []);
  const authLost = (e: unknown) => {
    if (e instanceof ApiError && ['session_expired', 'shop_locked', 'must_change', 'not_found_shop'].includes(e.code ?? '')) { lost.current(e); return true; }
    return false;
  };
  const refresh = useCallback(async () => {
    const fresh = loadedOn.current === new Date().toDateString();
    const r = await api<StateReply>(`/state?since=${fresh ? latest.current?.version ?? 0 : 0}`);
    if (r.state) put({ version: r.version, me: r.me, db: r.state });
    setError(false);
  }, [put]);

  useEffect(() => {
    const load = () => refresh().catch((e) => { if (!authLost(e)) setError(true); });
    void load();
    const tick = () => { if (document.visibilityState === 'visible') void load(); };
    const timer = setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [refresh]);

  const once = useCallback(async <T,>(key: string, fn: () => Promise<T>): Promise<T | null> => {
    // Bấm hai lần liên tiếp không được tạo hai đơn
    if (pending.current.has(key)) return null;
    pending.current.add(key);
    try { return await fn(); } catch (e) {
      if (!authLost(e)) toast(messageOf(e), 'err');
      return null;
    } finally { pending.current.delete(key); }
  }, []);

  const value = useMemo<StoreCtx | null>(() => {
    if (!snap) return null;
    const { db } = snap;
    const currentUser = db.users.find((u) => u.id === snap.me);
    if (!currentUser) return null;
    return {
      db, currentUser,
      allow: (m, a) => can(db, currentUser, m, a),
      run: (name, args, ok) => once(`${name}|${JSON.stringify(args)?.slice(0, 200)}`, async () => {
        const sent = latest.current!.version;
        const r = await api<{ version: number; result: never; state?: Database; patch?: Record<string, unknown> }>('/command', { name, args, version: sent });
        const base = latest.current!;
        if (r.state) put({ version: r.version, me: base.me, db: r.state });
        else if (r.patch && base.version === sent) put({ version: r.version, me: base.me, db: applyPatch(base.db, r.patch) });
        else if (base.version < r.version) await refresh();
        if (ok) toast(ok);
        return { result: r.result };
      }),
      call: (path, body, ok) => once(path, async () => {
        const r = await api<never>(path, body);
        await refresh().catch(() => {});
        if (ok) toast(ok);
        return r;
      }),
    };
  }, [snap, once, put, refresh]);

  if (!value) return <>{error ? failed(() => { setError(false); void refresh().catch(() => setError(true)); }) : waiting}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
function applyPatch(db: Database, patch: Record<string, unknown>): Database {
  const next = { ...db, rental: { ...db.rental } };
  for (const [k, v] of Object.entries(patch)) {
    if (k.startsWith('rental.')) (next.rental as unknown as Record<string, unknown>)[k.slice(7)] = v;
    else (next as unknown as Record<string, unknown>)[k] = v;
  }
  return next;
}

export function useStore(): StoreCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
/** Chi nhánh và kho mặc định của người đang dùng, dùng làm giá trị ban đầu cho các form. */
export function useHome() {
  const { db, currentUser } = useStore();
  const branches = db.branches.filter((b) => !b.deleted && b.active);
  const branch = branches.find((b) => currentUser.branchIds.includes(b.id)) ?? branches[0] ?? db.branches[0];
  const warehouses = db.warehouses.filter((w) => !w.deleted);
  const warehouse = warehouses.find((w) => w.branchId === branch?.id && w.isDefault) ?? warehouses.find((w) => w.branchId === branch?.id) ?? warehouses[0];
  return { branches, warehouses, branchId: branch?.id ?? '', warehouseId: warehouse?.id ?? '', branch, warehouse };
}
