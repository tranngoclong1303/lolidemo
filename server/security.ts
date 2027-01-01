import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { HttpError } from './errors';
import { platformTx } from './db';

const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(password.normalize('NFKC'), salt, 64, COST, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}
const dummy = hashPassword(randomBytes(12).toString('hex'));
/** Tài khoản không tồn tại vẫn tốn cùng thời gian tính, để không dò được email nào có thật. */
export async function checkPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [, salt, key] = (stored ?? (await dummy)).split('$');
  const same = timingSafeEqual(await derive(password, Buffer.from(salt, 'base64')), Buffer.from(key, 'base64'));
  return Boolean(stored) && same;
}
export function requireStrong(password: string, email: string) {
  if (password.length < 8 || password.length > 200) throw new HttpError(422, 'Mật khẩu cần từ 8 ký tự trở lên.');
  if (/^(.)\1*$/.test(password) || /^(12345678|123456789|1234567890|password|matkhau|qwertyui)/i.test(password)) throw new HttpError(422, 'Mật khẩu này quá dễ đoán, hãy chọn mật khẩu khác.');
  if (password.toLowerCase() === email.toLowerCase()) throw new HttpError(422, 'Mật khẩu không được trùng email.');
}
/** Bỏ các ký tự dễ đọc nhầm như 0/O, 1/l vì mật khẩu tạm thường được đọc qua điện thoại. */
export function tempPassword(): string {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 12 }, () => abc[randomInt(abc.length)]).join('');
}
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;

const WINDOW = '15 minutes';
/** Sai 6 lần cho một email, hoặc 40 lần từ một địa chỉ mạng, thì chờ 15 phút. Đếm trong database nên chạy nhiều máy chủ vẫn đúng. */
export async function guardLogin<T>(scope: string, email: string, ip: string, attempt: () => Promise<T | null>): Promise<T> {
  const keys = [`${scope}|${email}`, `ip|${ip}`];
  // Ghi nhận trước rồi mới kiểm tra mật khẩu, để gửi song song nhiều yêu cầu cũng không vượt được giới hạn
  const blocked = await platformTx(async (q) => {
    await q.query(`delete from login_attempts where at < now() - interval '1 day'`);
    const rows = await q.query<{ key: string; n: number }>(`select key, count(*)::int as n from login_attempts where key = any($1) and at > now() - interval '${WINDOW}' group by key`, [keys]);
    const n = (k: string) => rows.find((r) => r.key === k)?.n ?? 0;
    if (n(keys[0]) >= 6 || n(keys[1]) >= 40) return true;
    await q.query('insert into login_attempts (key) values ($1), ($2)', keys);
    return false;
  });
  if (blocked) throw new HttpError(429, 'Nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.', 'too_many');
  const ok = await attempt();
  if (!ok) throw new HttpError(401, 'Email hoặc mật khẩu không đúng.', 'bad_login');
  await platformTx((q) => q.query('delete from login_attempts where key = $1', [keys[0]]));
  return ok;
}
