import type { Database, User } from '../src/domain/types';
import { ensureCatalog } from '../src/domain/catalog';
import { emptyRental } from '../src/data/rentalSeed';
import { emptyDb, seedBasics, seedIntegrations } from '../src/data/seed';
import { todayISO } from '../src/lib/date';
import type { Sql } from './db';

/** Danh sách lưu mỗi bản ghi một dòng. Tài khoản nằm ở bảng riêng nên không có trong đây. */
const LISTS = ['branches', 'warehouses', 'roles', 'industries', 'categories', 'brands', 'attributes', 'products', 'variants', 'stockLevels', 'stockLots', 'movements', 'customers', 'customerGroups', 'suppliers', 'paymentMethods', 'orders', 'bookings', 'purchases', 'supplierReturns', 'transfers', 'adjustments', 'vouchers', 'auditLogs', 'integrations'] as const;
const RENTAL_LISTS = ['models', 'items', 'bookings', 'jobs', 'events'] as const;
const SINGLES = ['meta', 'settings', 'counters'] as const;

type Row = { kind: string; id: string; pos: number; data: unknown };
const keyOf = (kind: string, x: Record<string, unknown>) => (kind === 'stockLevels' ? `${x.productId}|${x.variantId ?? ''}|${x.warehouseId}` : String(x.id));
/** jsonb không giữ thứ tự khóa, nên so sánh hai bản ghi phải sắp lại khóa trước. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => stable(x === undefined ? null : x)).join()}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`).join()}}`;
  return JSON.stringify(v) ?? 'null';
}

export interface Account { shop_id: string; id: string; email: string; name: string; phone: string; role_id: string; branch_ids: string[]; active: boolean; initials: string; color: string; password_hash: string | null; must_change: boolean; person_id: string; last_login_at: Date | null }
export const toUser = (a: Account): User => ({ id: a.id, name: a.name, email: a.email, phone: a.phone, roleId: a.role_id, branchIds: a.branch_ids, active: a.active, initials: a.initials, color: a.color, lastLoginAt: a.last_login_at?.toISOString(), hasPassword: Boolean(a.password_hash) });

export interface Loaded { db: Database; saved: Map<string, { text: string; pos: number }> }

/** Đọc dữ liệu của shop đang mở trong giao dịch (xem shopTx). Nhật ký chỉ nạp 500 dòng mới nhất. */
export async function loadShop(q: Sql): Promise<Loaded> {
  const rows = [
    ...(await q.query<Row>(`select kind, id, pos, data from records where kind <> 'auditLogs' order by kind, pos, id`)),
    ...(await q.query<Row>(`select kind, id, pos, data from records where kind = 'auditLogs' order by pos, id limit 500`)),
  ];
  const accounts = await q.query<Account>('select * from accounts order by created_at, id');
  const today = todayISO();
  const db = emptyDb(today);
  db.industries = [];
  const rental = db.rental as unknown as Record<string, unknown[]>;
  const top = db as unknown as Record<string, unknown>;
  const saved: Loaded['saved'] = new Map();
  for (const r of rows) {
    saved.set(`${r.kind}\n${r.id}`, { text: stable(r.data), pos: r.pos });
    if (r.kind === 'rental.settings') db.rental.settings = r.data as Database['rental']['settings'];
    else if (r.kind.startsWith('rental.')) rental[r.kind.slice(7)].push(r.data);
    else if (Array.isArray(top[r.kind])) (top[r.kind] as unknown[]).push(r.data);
    else top[r.kind] = r.data;
  }
  db.settings = { ...db.settings, demoDate: today };
  db.users = accounts.map(toUser);
  return { db: ensureCatalog(db), saved };
}

/** Ghi phần thay đổi. shop_id luôn lấy từ giao dịch chứ không từ dữ liệu, database từ chối nếu lệch shop. */
export async function saveShop(q: Sql, shopId: string, { db, saved }: Loaded): Promise<void> {
  const up: Row[] = []; const logs: Row[] = [];
  const seen = new Set<string>();
  const put = (kind: string, list: unknown[]) => {
    // Bản ghi cũ giữ vị trí; bản ghi mới chen vào giữa hai hàng xóm để thứ tự hiển thị không đổi
    const at = list.map((x) => saved.get(`${kind}\n${keyOf(kind, x as Record<string, unknown>)}`)?.pos);
    let prev: number | undefined;
    list.forEach((x, i) => {
      const id = keyOf(kind, x as Record<string, unknown>); const key = `${kind}\n${id}`;
      if (seen.has(key)) return;
      seen.add(key);
      const old = saved.get(key);
      let pos = old?.pos;
      if (pos === undefined || (prev !== undefined && pos <= prev)) {
        const j = at.findIndex((p, k) => k > i && p !== undefined && (prev === undefined || p > prev));
        const next = j < 0 ? undefined : at[j]!;
        const gap = j < 0 ? 0 : j - i + 1;
        pos = next === undefined ? (prev ?? 0) + 1 : prev === undefined ? next - gap + 1 : prev + (next - prev) / gap;
      }
      prev = pos;
      const row = { kind, id, pos, data: x };
      if (kind === 'auditLogs') { if (!old) logs.push(row); } else if (!old || old.pos !== pos || old.text !== stable(x)) up.push(row);
    });
  };
  for (const k of LISTS) put(k, db[k]);
  for (const k of RENTAL_LISTS) put(`rental.${k}`, db.rental[k]);
  const singles: [string, unknown][] = [...SINGLES.map((k) => [k, db[k]] as [string, unknown]), ['rental.settings', db.rental.settings]];
  for (const [kind, data] of singles) { seen.add(`${kind}\n_`); if (saved.get(`${kind}\n_`)?.text !== stable(data)) up.push({ kind, id: '_', pos: 0, data }); }

  const from = `select $1, x.kind, x.id, x.pos, x.data from jsonb_to_recordset($2::jsonb) as x(kind text, id text, pos double precision, data jsonb)`;
  if (up.length) await q.query(`insert into records (shop_id, kind, id, pos, data) ${from} on conflict (shop_id, kind, id) do update set pos = excluded.pos, data = excluded.data, updated_at = now()`, [shopId, JSON.stringify(up)]);
  if (logs.length) await q.query(`insert into records (shop_id, kind, id, pos, data) ${from} on conflict do nothing`, [shopId, JSON.stringify(logs)]);
  const gone = [...saved.keys()].filter((k) => !seen.has(k) && !k.startsWith('auditLogs\n')).map((k) => { const [kind, id] = k.split('\n'); return { kind, id }; });
  if (gone.length) await q.query(`delete from records r using jsonb_to_recordset($1::jsonb) as x(kind text, id text) where r.kind = x.kind and r.id = x.id`, [JSON.stringify(gone)]);
  const s = db.settings;
  await q.query('update shops set name = $1, branding = $2::jsonb, version = version + 1, last_activity_at = now() where id = $3', [s.storeName, JSON.stringify({ logo: s.logo, color: s.brandColor, tagline: s.tagline, phone: s.phone, address: s.address, email: s.contactEmail }), shopId]);
}

/** Khóa dòng của shop để hai thao tác cùng lúc (ví dụ hai nhân viên đặt cùng một món) chạy lần lượt. */
export async function lockShop(q: Sql): Promise<number> {
  const [r] = await q.query<{ version: number }>('select version from shops for update');
  return r.version;
}
export async function addShopLog(q: Sql, shopId: string, log: { userId: string; action: string; entity: string; entityId?: string; summary: string; at: string }) {
  const id = `al_${crypto.randomUUID()}`;
  await q.query(`insert into records (shop_id, kind, id, pos, data) select $1, 'auditLogs', $2, coalesce(min(pos), 0) - 1, $3::jsonb from records where kind = 'auditLogs'`, [shopId, id, JSON.stringify({ id, ...log })]);
}

/** Dữ liệu ban đầu của shop mới: không có hàng, khách hay đơn, chỉ có vai trò, phương thức thanh toán và cấu hình mặc định. */
export function blankShop(name: string): Database {
  const db = emptyDb(todayISO());
  db.settings = { ...db.settings, storeName: name, storeLegalName: name, taxCode: '', phone: '', address: '', industry: 'fashion', taxEnabled: false, invoiceFooter: 'Cảm ơn quý khách, hẹn gặp lại!' };
  db.rental = emptyRental(db.settings.demoDate);
  seedBasics(db); seedIntegrations(db);
  db.branches = [{ id: 'br_main', code: 'CN01', name: 'Chi nhánh chính', address: '', phone: '', active: true }];
  db.warehouses = [{ id: 'wh_main', branchId: 'br_main', code: 'KHO01', name: 'Kho chính', isDefault: true }];
  db.categories = [{ id: 'cat_ao', name: 'Áo', industry: 'fashion' }, { id: 'cat_vay', name: 'Váy đầm', industry: 'fashion' }, { id: 'cat_quan', name: 'Quần', industry: 'fashion' }, { id: 'cat_phukien', name: 'Phụ kiện', industry: 'accessories' }];
  db.attributes = [{ id: 'attr_size', name: 'Kích cỡ', values: ['S', 'M', 'L', 'XL'] }, { id: 'attr_color', name: 'Màu sắc', values: ['Trắng', 'Đen', 'Đỏ', 'Be', 'Xanh dương'] }];
  return db;
}
