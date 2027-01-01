// @vitest-environment node
import { afterAll, beforeAll, expect, it } from 'vitest';

// Bản DEMO trên Vercel: mọi shop chung một địa chỉ, shop nằm ở /s/<shop>
const HOST = 'demo.vercel.app';
let fetchApp: (r: Request) => Response | Promise<Response>; let close: () => Promise<void>; let DEMO_PASSWORD = '';
beforeAll(async () => {
  process.env.VERCEL = '1'; process.env.NODE_ENV = 'production'; delete process.env.BASE_DOMAIN; delete process.env.DATABASE_URL;
  fetchApp = (await import('./app')).app.fetch as never;
  ({ DEMO_PASSWORD } = await import('./demo'));
  const db = await import('./db'); await db.openPool('memory://'); close = db.closePool;
}, 60_000);
afterAll(() => close());
async function call(site: string, path: string, o: { body?: unknown; cookie?: string; origin?: string } = {}) {
  const r = await fetchApp(new Request(`https://${HOST}/api${path}`, { method: o.body === undefined ? 'GET' : 'POST', headers: { host: HOST, origin: o.origin ?? `https://${HOST}`, 'content-type': 'application/json', ...(site ? { 'x-nhip-site': site } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }));
  return { status: r.status, body: await r.json() as any, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] };
}
it('mở đúng trang theo đường dẫn', async () => {
  const root = (await call('', '/context')).body;
  expect(root.kind).toBe('root'); expect(root.base).toBe(`${HOST}/s/`);
  expect(root.demo.shops.map((s: any) => s.url)).toContain(`https://${HOST}/s/dang-fashion`);
  expect((await call('admin', '/context')).body.kind).toBe('platform');
  expect((await call('khong-co', '/context')).body.kind).toBe('notfound');
  expect((await call('dang-shop', '/context')).body).toMatchObject({ kind: 'moved', url: `https://${HOST}/s/dang-fashion` });
});
it('đăng nhập hai shop không đè nhau và không dùng chéo được', async () => {
  const a = await call('dang-fashion', '/auth/login', { body: { email: 'admin@dang.demo', password: DEMO_PASSWORD } });
  const b = await call('luna-rental', '/auth/login', { body: { email: 'admin@luna.demo', password: DEMO_PASSWORD } });
  expect(a.status).toBe(200); expect(b.status).toBe(200);
  expect(a.cookie.split('=')[0]).not.toBe(b.cookie.split('=')[0]);
  const both = `${a.cookie}; ${b.cookie}`;
  expect((await call('dang-fashion', '/context', { cookie: both })).body.me.email).toBe('admin@dang.demo');
  expect((await call('luna-rental', '/context', { cookie: both })).body.me.email).toBe('admin@luna.demo');
  const stolen = `${b.cookie.split('=')[0]}=${a.cookie.split('=')[1]}`;
  expect((await call('luna-rental', '/state', { cookie: stolen })).status).toBe(401);
  expect((await call('dang-fashion', '/auth/logout', { cookie: both, body: {}, origin: 'https://evil.example' })).status).toBe(403);
});
