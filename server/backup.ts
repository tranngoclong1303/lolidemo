import { MODULES, defaultPermissionSets } from '../src/domain/permissions';
import type { Database, Role } from '../src/domain/types';
import { ensureCatalog } from '../src/domain/catalog';
import { ensureRental } from '../src/data/rentalSeed';
import { emptyDb } from '../src/data/seed';
import { todayISO } from '../src/lib/date';
import type { Sql } from './db';
import { HttpError } from './errors';
import { insertAccount } from './accounts';

const IMAGE = /^data:image\/(jpeg|png|webp|svg\+xml)[;,]/;
const bad = (): never => { throw new HttpError(422, 'File không đúng cấu trúc bản sao lưu của phần mềm.'); };

/** File sao lưu do người dùng đưa lên nên chỉ nhận đúng các nhóm dữ liệu đã biết, mỗi bản ghi phải có id. */
export function readBackup(raw: unknown): Database {
  const src = raw as Database;
  if (!src || typeof src !== 'object' || src.meta?.version !== 3 || !src.settings || !Array.isArray(src.products)) bad();
  const base = emptyDb(todayISO());
  const list = (x: unknown, name: string) => {
    if (x === undefined) return [];
    if (!Array.isArray(x) || x.length > 50_000) return bad();
    const seen = new Set<string>();
    return x.filter((r) => {
      if (!r || typeof r !== 'object') return bad();
      if (name === 'stockLevels') return true;
      if (typeof r.id !== 'string' || !r.id || r.id.length > 100 || /[\n|]/.test(r.id)) return bad();
      return !seen.has(r.id) && Boolean(seen.add(r.id));
    });
  };
  const clean = (v: unknown, key = ''): unknown => {
    if (Array.isArray(v)) return v.map((x) => clean(x, key)).filter((x) => x !== undefined);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => k !== '__proto__').map(([k, x]) => [k, clean(x, k)]));
    return typeof v === 'string' && v && /^(image|images|photo|photos|logo)$/.test(key) && !IMAGE.test(v) ? undefined : v;
  };
  const out = { ...base } as unknown as Record<string, unknown>;
  for (const k of Object.keys(base)) if (Array.isArray((base as never)[k])) out[k] = clean(list((src as never)[k], k));
  const db = out as unknown as Database;
  db.settings = { ...base.settings, ...(clean(src.settings) as Database['settings']) };
  if (!/^#[0-9a-f]{6}$/i.test(db.settings.brandColor ?? '')) delete db.settings.brandColor;
  db.settings.storeName = String(db.settings.storeName || 'Cửa hàng').slice(0, 120);
  db.counters = Object.fromEntries(Object.entries(src.counters ?? {}).filter(([, n]) => Number.isInteger(n))) as Database['counters'];
  if (src.rental?.version === 1) {
    for (const k of ['models', 'items', 'bookings', 'jobs', 'events'] as const) (db.rental as unknown as Record<string, unknown>)[k] = clean(list(src.rental[k], k));
    db.rental.settings = { ...base.rental.settings, ...(clean(src.rental.settings) as Database['rental']['settings']) };
  } else (db as { rental?: unknown }).rental = undefined;
  db.roles = normalizeRoles(db.roles);
  if (!db.branches.length || !db.warehouses.length) bad();
  return ensureCatalog(ensureRental(db));
}
export function normalizeRoles(roles: Role[]): Role[] {
  const known = roles.filter((r) => r.id !== 'role_admin').map((r) => ({ id: r.id, name: String(r.name), description: String(r.description ?? ''), builtIn: Boolean(r.builtIn), permissions: Object.fromEntries(MODULES.map((m) => [m.key, m.actions.map((a) => a.key).filter((a) => Array.isArray(r.permissions?.[m.key]) && r.permissions[m.key].includes(a))])) }));
  return [{ id: 'role_admin', name: 'Chủ shop', description: 'Toàn quyền cấu hình, nhân viên, báo cáo và dữ liệu của shop.', builtIn: true, permissions: defaultPermissionSets().admin }, ...known];
}
/** Người từng thao tác trong dữ liệu cũ được giữ tên để lịch sử đọc được, nhưng bị khóa tới khi chủ shop cấp mật khẩu. */
export async function keepOldUsers(q: Sql, shopId: string, db: Database, existing: Set<string>) {
  const emails = new Set((await q.query<{ email: string }>('select email from accounts where shop_id = $1', [shopId])).map((a) => a.email));
  for (const u of db.users) {
    if (existing.has(u.id)) continue;
    let email = String(u.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || emails.has(email)) email = `${u.id.toLowerCase()}@chua-co-email.invalid`;
    emails.add(email);
    const roleId = db.roles.some((r) => r.id === u.roleId) && u.roleId !== 'role_admin' ? u.roleId : 'role_sales';
    await insertAccount(q, shopId, { id: u.id, email, name: String(u.name || 'Nhân viên cũ').slice(0, 120), phone: String(u.phone ?? '').slice(0, 40), roleId, branchIds: (u.branchIds ?? []).filter((b) => db.branches.some((x) => x.id === b)), active: false, passwordHash: null, initials: u.initials, color: u.color });
  }
}
