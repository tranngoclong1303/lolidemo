import type { Database } from '../src/domain/types';
import { contrastWithWhite } from '../src/lib/color';
import { insertAccount } from './accounts';
import { keepOldUsers, normalizeRoles } from './backup';
import { enterPlatform, enterShop, openPool, type Sql } from './db';
import { newId } from './security';
import { saveShop } from './shopdata';
import { requireFree } from './tenants';

/** Tạo shop, tài khoản Chủ shop và dữ liệu ban đầu trong một giao dịch: lỗi ở đâu thì không để lại shop dở dang. */
export async function createShop(v: { subdomain: string; owner: { name: string; email: string; phone: string }; note: string; db: Database; passwordHash: string; mustChange: boolean; demo?: boolean }, also?: (q: Sql, shopId: string) => Promise<void>): Promise<{ shopId: string }> {
  const shopId = newId('shop'); const { db } = v;
  if (!db.settings.brandColor || contrastWithWhite(db.settings.brandColor) < 4.5) db.settings.brandColor = '#1d63d8';
  db.roles = normalizeRoles(db.roles);
  await (await openPool()).tx(async (q) => {
    await enterPlatform(q);
    await requireFree(q, v.subdomain);
    await q.query('insert into shops (id, subdomain, name, owner_name, owner_email, owner_phone, note, is_demo) values ($1,$2,$3,$4,$5,$6,$7,$8)', [shopId, v.subdomain, db.settings.storeName, v.owner.name, v.owner.email.toLowerCase(), v.owner.phone, v.note, v.demo ?? false]);
    await enterShop(q, shopId);
    // Giữ id của chủ cũ trong file sao lưu để lịch sử vẫn đứng tên họ
    const ownerId = db.users.find((u) => u.roleId === 'role_admin')?.id ?? 'u_owner';
    await insertAccount(q, shopId, { id: ownerId, email: v.owner.email, name: v.owner.name, phone: v.owner.phone, roleId: 'role_admin', branchIds: db.branches.map((b) => b.id), passwordHash: v.passwordHash, mustChange: v.mustChange });
    await keepOldUsers(q, shopId, db, new Set([ownerId]));
    await saveShop(q, shopId, { db, saved: new Map() });
    await enterPlatform(q);
    await q.query('update shops set last_activity_at = null where id = $1', [shopId]);
    await also?.(q, shopId);
  });
  return { shopId };
}
