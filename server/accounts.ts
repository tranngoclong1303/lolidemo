import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { Database } from '../src/domain/types';
import { OWNER_ROLE, canGrant } from '../src/domain/commands/admin';
import { nowISO } from '../src/lib/date';
import { shopTx, type Sql } from './db';
import { HttpError } from './errors';
import { body, email, type Env } from './http';
import { hashPassword, newId, tempPassword } from './security';
import { requireAccount } from './session';
import { addShopLog, loadShop, lockShop, type Account } from './shopdata';
import { makeCan, type Can } from './view';

const COLORS = ['#1D63D8', '#0B8A78', '#B0690E', '#8A4FB3', '#B93A5E', '#3C6E8F'];
export const initialsOf = (name: string) => name.trim().split(/\s+/).map((w) => w[0]).slice(-2).join('').toUpperCase();

export async function insertAccount(q: Sql, shopId: string, v: { id?: string; email: string; name: string; phone?: string; roleId: string; branchIds: string[]; active?: boolean; passwordHash: string | null; mustChange?: boolean; personId?: string; color?: string; initials?: string }): Promise<string> {
  const id = v.id ?? newId('u');
  const [n] = await q.query<{ n: number }>('select count(*)::int as n from accounts where shop_id = $1', [shopId]);
  const [row] = await q.query(
    `insert into accounts (shop_id, id, email, name, phone, role_id, branch_ids, active, initials, color, password_hash, must_change, person_id)
     values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13) on conflict do nothing returning id`,
    [shopId, id, v.email.toLowerCase(), v.name, v.phone ?? '', v.roleId, JSON.stringify(v.branchIds), v.active ?? true, v.initials || initialsOf(v.name), v.color ?? COLORS[n.n % COLORS.length], v.passwordHash, v.mustChange ?? false, v.personId ?? newId('person')]);
  if (!row) throw new HttpError(409, 'Email này đã có tài khoản trong shop.');
  return id;
}

const input = z.object({ name: z.string().trim().min(1, 'nhập họ tên').max(120), email, phone: z.string().max(40), roleId: z.string().max(100), branchIds: z.array(z.string().max(100)).max(200) });

interface Job { q: Sql; me: Account; db: Database; can: Can; shopId: string; log: (action: string, id: string, summary: string) => Promise<void> }
/** Mọi thay đổi tài khoản đều khóa shop, kiểm tra quyền, rồi tăng version để các máy khác nhận ngay. */
async function manage<T>(c: Context<Env, any, any>, action: string, fn: (j: Job) => Promise<T>): Promise<T> {
  const t = c.var.target;
  if (t.kind !== 'shop') throw new HttpError(404, 'Không tìm thấy.');
  return shopTx(t.shop.id, async (q) => {
    await lockShop(q);
    const me = await requireAccount(q, c);
    const { db } = await loadShop(q);
    const can = makeCan(db, me.id);
    if (!can('admin', action)) throw new HttpError(403, 'Vai trò của bạn không được làm việc này.', 'forbidden');
    const out = await fn({ q, me, db, can, shopId: t.shop.id, log: (a, id, summary) => addShopLog(q, t.shop.id, { userId: me.id, action: a, entity: 'user', entityId: id, summary, at: nowISO() }) });
    await q.query('update shops set version = version + 1, last_activity_at = now() where id = $1', [t.shop.id]);
    return out;
  });
}
function checkBranches(j: Job, ids: string[]) {
  if (ids.some((b) => !j.db.branches.some((x) => !x.deleted && x.id === b))) throw new HttpError(422, 'Chi nhánh không tồn tại.');
}
function checkRole(j: Job, roleId: string, branchIds: string[]) {
  const role = j.db.roles.find((r) => r.id === roleId);
  if (!role) throw new HttpError(422, 'Vai trò không tồn tại.');
  checkBranches(j, branchIds);
  if ((roleId === OWNER_ROLE && j.me.role_id !== OWNER_ROLE) || !canGrant(j.db, { userId: j.me.id, now: '', can: j.can }, role.permissions)) throw new HttpError(403, 'Bạn chỉ giao được vai trò có quyền không vượt quá quyền của mình.', 'forbidden');
}
async function target(j: Job, id: string): Promise<Account> {
  const [a] = await j.q.query<Account>('select * from accounts where id = $1', [id]);
  if (!a) throw new HttpError(404, 'Không tìm thấy tài khoản.');
  if (a.id !== j.me.id) checkRole(j, a.role_id, []);
  return a;
}
async function requireOtherOwner(j: Job, a: Account) {
  if (a.role_id !== OWNER_ROLE) return;
  const [n] = await j.q.query<{ n: number }>('select count(*)::int as n from accounts where role_id = $1 and active and password_hash is not null and id <> $2', [OWNER_ROLE, a.id]);
  if (!n.n) throw new HttpError(422, 'Đây là Chủ shop duy nhất đang hoạt động, cần có thêm một Chủ shop khác trước.');
}

export const accountRoutes = new Hono<Env>()
  .post('/', async (c) => {
    const v = await body(c, input);
    const password = tempPassword(); const hash = await hashPassword(password);
    const id = await manage(c, 'create', async (j) => {
      checkRole(j, v.roleId, v.branchIds);
      const made = await insertAccount(j.q, j.shopId, { ...v, passwordHash: hash, mustChange: true });
      await j.log('create', made, `Tạo tài khoản ${v.name} (${v.email}) với vai trò ${j.db.roles.find((r) => r.id === v.roleId)?.name}`);
      return made;
    });
    return c.json({ id, password });
  })
  .post('/:id', async (c) => {
    const v = await body(c, input);
    await manage(c, 'update', async (j) => {
      const a = await target(j, c.req.param('id'));
      if (v.roleId !== a.role_id) {
        if (a.id === j.me.id) throw new HttpError(422, 'Bạn không tự đổi vai trò của mình.');
        checkRole(j, v.roleId, v.branchIds); await requireOtherOwner(j, a);
      } else checkBranches(j, v.branchIds);
      const [dup] = await j.q.query('select 1 from accounts where email = $1 and id <> $2', [v.email, a.id]);
      if (dup) throw new HttpError(409, 'Email này đã có tài khoản trong shop.');
      await j.q.query('update accounts set name = $1, email = $2, phone = $3, role_id = $4, branch_ids = $5::jsonb, initials = $6 where id = $7', [v.name, v.email, v.phone, v.roleId, JSON.stringify(v.branchIds), initialsOf(v.name), a.id]);
      const role = (id: string) => j.db.roles.find((r) => r.id === id)?.name;
      await j.log('update', a.id, v.roleId !== a.role_id ? `Đổi vai trò của ${v.name}: ${role(a.role_id)} → ${role(v.roleId)}` : `Sửa thông tin tài khoản ${v.name}`);
    });
    return c.json({ ok: true });
  })
  .post('/:id/active', async (c) => {
    const { active } = await body(c, z.object({ active: z.boolean() }));
    await manage(c, 'update', async (j) => {
      const a = await target(j, c.req.param('id'));
      if (a.id === j.me.id) throw new HttpError(422, 'Bạn không tự khóa tài khoản đang dùng.');
      if (active && !a.password_hash) throw new HttpError(422, 'Tài khoản chưa có mật khẩu. Bấm "Đặt lại mật khẩu" để kích hoạt.');
      if (!active) { await requireOtherOwner(j, a); await j.q.query('delete from sessions where account_id = $1', [a.id]); }
      await j.q.query('update accounts set active = $1 where id = $2', [active, a.id]);
      await j.log('update', a.id, `${active ? 'Mở khóa' : 'Khóa'} tài khoản ${a.name}`);
    });
    return c.json({ ok: true });
  })
  .post('/:id/reset-password', async (c) => {
    const password = tempPassword(); const hash = await hashPassword(password);
    await manage(c, 'update', async (j) => {
      const a = await target(j, c.req.param('id'));
      if (a.id === j.me.id) throw new HttpError(422, 'Dùng mục "Đổi mật khẩu" cho tài khoản của chính bạn.');
      await setTempPassword(j.q, j.shopId, a.id, hash);
      await j.log('update', a.id, `Đặt lại mật khẩu cho ${a.name}`);
    });
    return c.json({ password });
  });

/** Người khác đặt mật khẩu thì cắt liên kết với shop khác, để quản trị shop này không mượn được tài khoản sang shop kia. */
export async function setTempPassword(q: Sql, shopId: string, accountId: string, hash: string) {
  await q.query('update accounts set password_hash = $1, must_change = true, active = true, person_id = $2 where shop_id = $3 and id = $4', [hash, newId('person'), shopId, accountId]);
  await q.query('delete from sessions where shop_id = $1 and account_id = $2', [shopId, accountId]);
}
