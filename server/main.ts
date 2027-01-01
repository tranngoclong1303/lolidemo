import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { config } from './config';
import { app } from './app';
import { closePool, openPool } from './db';

const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
app.use('*', async (c, next) => {
  await next();
  c.header('Content-Security-Policy', CSP);
  c.header('X-Frame-Options', 'DENY');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'same-origin');
  if (config.https) c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
});
app.use('/assets/*', serveStatic({ root: './dist', onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable') }));
app.use('*', serveStatic({ root: './dist', onFound: (_p, c) => c.header('Cache-Control', 'no-cache') }));
app.get('*', serveStatic({ path: './dist/index.html', onFound: (_p, c) => c.header('Cache-Control', 'no-cache') }));

await openPool();
const server = serve({ fetch: app.fetch, port: config.port, hostname: process.env.HOST || '0.0.0.0' }, (i) => console.log(`Đang chạy ở cổng ${i.port}, tên miền gốc ${config.baseDomain}`));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { server.close(() => { void closePool().then(() => process.exit(0)); }); });
