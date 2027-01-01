import type { Context as HonoContext } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { config, SESSION_IDLE_MS, SESSION_MAX_MS } from './config';
import type { Sql } from './db';
import { HttpError } from './errors';
import { hashToken, newToken } from './security';
import type { Account } from './shopdata';
import { siteOf } from './http';

/** Cookie chỉ gắn với đúng một subdomain: không đặt Domain, và tiền tố __Host- buộc trình duyệt giữ như vậy. */
type Context = HonoContext<any, any, any>;
/** Ở bản DEMO mọi shop chung một địa chỉ, nên tên cookie kèm tên shop để đăng nhập shop này không đè shop kia. */
const name = (c: Context, who: 'shop' | 'platform') => `${config.https ? '__Host-' : ''}nhip_${who}${who === 'shop' && config.singleHost ? `_${(siteOf(c) ?? '').replace(/[^a-z0-9-]/g, '')}` : ''}`;
export const readToken = (c: Context, who: 'shop' | 'platform') => getCookie(c, name(c, who));
export function writeToken(c: Context, who: 'shop' | 'platform', token: string) {
  setCookie(c, name(c, who), token, { path: '/', httpOnly: true, sameSite: 'Lax', secure: config.https, maxAge: SESSION_MAX_MS / 1000 });
}
export const clearToken = (c: Context, who: 'shop' | 'platform') => deleteCookie(c, name(c, who), { path: '/', secure: config.https });
export const expired = () => new HttpError(401, 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.', 'session_expired');

export async function startSession(q: Sql, c: Context, shopId: string, accountId: string) {
  const token = newToken();
  await q.query(`delete from sessions where expires_at < now() or last_seen_at < now() - $1 * interval '1 millisecond'`, [SESSION_IDLE_MS]);
  await q.query(`insert into sessions (token_hash, shop_id, account_id, expires_at) values ($1, $2, $3, now() + $4 * interval '1 millisecond')`, [hashToken(token), shopId, accountId, SESSION_MAX_MS]);
  await q.query('update accounts set last_login_at = now() where id = $1', [accountId]);
  writeToken(c, 'shop', token);
}
/** Tìm người đang đăng nhập. Chạy trong shopTx nên phiên của shop khác không bao giờ khớp. */
export async function currentAccount(q: Sql, c: Context): Promise<Account | null> {
  const token = readToken(c, 'shop');
  if (!token) return null;
  const [a] = await q.query<Account & { stale: boolean }>(
    `select a.*, s.last_seen_at < now() - interval '1 minute' as stale from sessions s join accounts a on a.shop_id = s.shop_id and a.id = s.account_id
     where s.token_hash = $1 and s.expires_at > now() and s.last_seen_at > now() - $2 * interval '1 millisecond' and a.active`, [hashToken(token), SESSION_IDLE_MS]);
  if (a?.stale) await q.query('update sessions set last_seen_at = now() where token_hash = $1', [hashToken(token)]);
  return a ?? null;
}
export async function requireAccount(q: Sql, c: Context, allowTemp = false): Promise<Account> {
  const a = await currentAccount(q, c);
  if (!a) throw expired();
  if (a.must_change && !allowTemp) throw new HttpError(403, 'Hãy đổi mật khẩu tạm trước khi tiếp tục.', 'must_change');
  return a;
}
