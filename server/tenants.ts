import { config } from './config';
import { HttpError } from './errors';
import { platformTx, type Sql } from './db';

export interface Shop {
  id: string; subdomain: string; name: string; branding: { logo?: string; color?: string; tagline?: string; phone?: string; address?: string; email?: string };
  status: 'active' | 'locked'; lock_reason: string; is_demo: boolean; version: number; owner_name: string; owner_email: string; owner_phone: string; note: string; created_at: Date; last_activity_at: Date | null;
}
export type Target = { kind: 'root' } | { kind: 'platform' } | { kind: 'shop'; shop: Shop } | { kind: 'moved'; shop: Shop } | { kind: 'notfound'; subdomain: string };

const RESERVED = new Set(['www', 'admin', 'administrator', 'root', 'api', 'app', 'apps', 'auth', 'login', 'logout', 'account', 'accounts', 'id', 'sso', 'oauth', 'signup', 'register', 'mail', 'email', 'smtp', 'imap', 'pop', 'mx', 'webmail', 'ftp', 'sftp', 'ssh', 'vpn', 'dns', 'ns', 'ns1', 'ns2', 'cdn', 'static', 'assets', 'img', 'images', 'media', 'files', 'upload', 'uploads', 'blog', 'docs', 'help', 'support', 'hotro', 'ho-tro', 'status', 'billing', 'pay', 'payment', 'thanhtoan', 'thanh-toan', 'bank', 'dev', 'test', 'staging', 'demo', 'beta', 'internal', 'platform', 'nen-tang', 'quantri', 'quan-tri', 'dashboard', 'system', 'security', 'localhost', 'autodiscover', 'autoconfig', 'postmaster', 'webmaster', 'hostmaster', 'abuse', 'nhip']);

export function normalizeSubdomain(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (s.length < 3 || s.length > 40) throw new HttpError(422, 'Subdomain cần từ 3 đến 40 ký tự.');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s)) throw new HttpError(422, 'Subdomain chỉ gồm chữ thường không dấu, số và dấu gạch ngang ở giữa.');
  if (RESERVED.has(s) || s === config.adminSubdomain) throw new HttpError(422, `"${s}" là từ dành riêng của hệ thống, hãy chọn tên khác.`);
  return s;
}
/** Địa chỉ cũ của một shop không cấp cho shop khác, tránh khách mở link cũ lại vào nhầm nơi. */
export async function requireFree(q: Sql, sub: string, shopId?: string) {
  const [a] = await q.query('select 1 from shops where subdomain = $1 and id is distinct from $2', [sub, shopId ?? null]);
  const [b] = await q.query('select 1 from shop_old_subdomains where subdomain = $1 and shop_id is distinct from $2', [sub, shopId ?? null]);
  if (a) throw new HttpError(409, `Subdomain "${sub}" đã có shop dùng.`);
  if (b) throw new HttpError(409, `Subdomain "${sub}" từng thuộc một shop khác nên không cấp lại được.`);
}

export async function resolveHost(hostHeader: string, site?: string): Promise<Target> {
  const host = hostHeader.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const base = config.baseDomain;
  if (site === '') return { kind: 'root' };
  if (site === undefined && (host === base || host === `www.${base}` || (!config.production && (host === '127.0.0.1' || host === '[::1]')))) return { kind: 'root' };
  const sub = site ?? (host.endsWith(`.${base}`) ? host.slice(0, -base.length - 1) : '');
  if (sub === config.adminSubdomain) return { kind: 'platform' };
  if (!/^[a-z0-9-]{1,63}$/.test(sub)) return { kind: 'notfound', subdomain: sub || host };
  return platformTx(async (q): Promise<Target> => {
    const [shop] = await q.query<Shop>('select * from shops where subdomain = $1', [sub]);
    if (shop) return { kind: 'shop', shop };
    const [old] = await q.query<Shop>('select s.* from shop_old_subdomains o join shops s on s.id = o.shop_id where o.subdomain = $1', [sub]);
    return old ? { kind: 'moved', shop: old } : { kind: 'notfound', subdomain: sub };
  });
}
/** Phần đuôi để hiện địa chỉ shop trên màn hình. Kết thúc bằng "/" nghĩa là tên shop đứng sau. */
export const baseFor = (hostHeader: string) => (config.singleHost ? `${hostHeader}/s/` : config.baseDomain);
/** Địa chỉ của shop khác, giữ nguyên cổng đang dùng khi chạy local. */
export function urlFor(subdomain: string, hostHeader: string): string {
  if (config.singleHost) return `${config.https ? 'https' : 'http'}://${hostHeader}${subdomain ? `/s/${subdomain}` : ''}`;
  const port = /:(\d+)$/.exec(hostHeader)?.[0] ?? '';
  return `${config.https ? 'https' : 'http'}://${subdomain ? `${subdomain}.` : ''}${config.baseDomain}${port}`;
}
