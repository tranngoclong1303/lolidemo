import type { Context } from 'hono';
import { z } from 'zod';
import { config } from './config';
import { HttpError } from './errors';
import type { Target } from './tenants';

export type Env = { Variables: { target: Target }; Bindings: { incoming?: { socket?: { remoteAddress?: string } } } };
export const hostOf = (c: Context) => c.req.header('host') ?? new URL(c.req.url).host;
/** Chỉ dùng ở bản DEMO một địa chỉ: trang web cho biết đang mở shop nào. Bản thật bỏ qua header này và chỉ tin tên miền. */
export const siteOf = (c: Context) => (config.singleHost ? (c.req.header('x-nhip-site') ?? '').toLowerCase() : undefined);
export function ipOf(c: Context<Env>): string {
  if (config.trustProxy) { const list = (c.req.header('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter(Boolean); if (list.length) return list[list.length - 1]; }
  return c.env?.incoming?.socket?.remoteAddress ?? 'local';
}
export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  return parse(schema, await c.req.json().catch(() => { throw new HttpError(400, 'Dữ liệu gửi lên không đọc được.'); }));
}
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  // Thông báo tự viết bằng tiếng Việt thì đưa thẳng, thông báo mặc định của thư viện thì chỉ nêu tên trường
  const own = /[à-ỹđ]/i.test(i.message);
  throw new HttpError(400, own ? `Dữ liệu chưa hợp lệ: ${i.message}.` : `Dữ liệu gửi lên không hợp lệ${i.path.length ? ` (${i.path.join('.')})` : ''}.`, 'invalid');
}
export const email = z.string().max(200).transform((s) => s.trim().toLowerCase()).pipe(z.email('email không đúng định dạng'));
export const pass = z.string().min(1, 'nhập mật khẩu').max(200);
