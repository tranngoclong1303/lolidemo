/** Bản DEMO một địa chỉ: shop nằm ở /s/<shop>. Bản thật mỗi shop một subdomain nên SITE luôn rỗng. */
export const SITE = /^\/s\/([a-z0-9-]+)(?=\/|$)/i.exec(location.pathname)?.[1].toLowerCase() ?? '';
export const BASENAME = SITE ? location.pathname.slice(0, 3 + SITE.length) : '/';
/** Địa chỉ shop để hiện cho người đọc. */
export const addressOf = (subdomain: string, base: string) => (base.endsWith('/') ? `${base}${subdomain}` : `${subdomain}.${base}`);
const site: Record<string, string> = SITE ? { 'x-nhip-site': SITE } : {};

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); }
}
export const OFFLINE = 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, body === undefined ? { cache: 'no-store', headers: site } : { method: 'POST', headers: { 'content-type': 'application/json', ...site }, body: JSON.stringify(body) });
  } catch { throw new ApiError(0, OFFLINE, 'offline'); }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) throw new ApiError(res.status, data?.error ?? 'Máy chủ không phản hồi đúng. Hãy thử lại.', data?.code);
  return data as T;
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Có lỗi xảy ra, hãy thử lại.');

export interface DemoAccount { email: string; name: string; role: string; password: string }
export interface Brand { name: string; subdomain: string; color?: string; logo?: string; tagline?: string; phone?: string; address?: string; email?: string }
export interface Me { id: string; name: string; email: string; mustChange: boolean }
export type Context =
  | { kind: 'shop'; base: string; shop: Brand; me: Me | null; demo?: DemoAccount[] }
  | { kind: 'locked'; shop: Brand }
  | { kind: 'moved'; shop: Brand; url: string }
  | { kind: 'notfound'; subdomain: string; base: string; rootUrl: string }
  | { kind: 'root'; base: string; demo?: { shops: { name: string; color?: string; url: string }[]; adminUrl: string } }
  | { kind: 'platform'; base: string; rootUrl: string; me: Me | null; demo?: DemoAccount[] };
