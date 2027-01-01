// Đóng gói bản build theo chuẩn Build Output API của Vercel: giao diện tĩnh + một hàm cho /api/*.
// Chỉ chạy khi build trên Vercel (Vercel tự đặt biến VERCEL). Build trên máy chủ riêng bỏ qua bước này.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

if (!process.env.VERCEL) process.exit(0);
const out = '.vercel/output'; const func = join(out, 'functions/api.func');
rmSync(out, { recursive: true, force: true });
mkdirSync(func, { recursive: true });
cpSync('dist', join(out, 'static'), { recursive: true });

execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--ssr', 'server/vercel.ts', '--outDir', func, '--emptyOutDir'], { stdio: 'inherit' });

// Thư viện mà server cần, kèm mọi thư viện con
const skip = /\.(map|d\.ts|d\.cts|cjs|tar\.gz|md)$/;
const copied = new Set();
function copy(name, optional) {
  if (copied.has(name)) return;
  const from = join('node_modules', name);
  if (!existsSync(from)) { if (optional) return; throw new Error(`Thiếu thư viện ${name}`); }
  copied.add(name);
  const pglite = name.startsWith('@electric-sql/');
  cpSync(from, join(func, from), { recursive: true, filter: (f) => !(pglite && skip.test(f)) && !f.slice(from.length).split(sep).includes('.bin') });
  const p = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
  for (const d of Object.keys(p.dependencies ?? {})) copy(d);
  for (const d of Object.keys({ ...p.optionalDependencies, ...p.peerDependencies })) copy(d, true);
}
for (const name of ['hono', '@hono/node-server', 'zod', 'pg', '@electric-sql/pglite']) copy(name);

writeFileSync(join(func, 'package.json'), '{"type":"module"}\n');
writeFileSync(join(func, '.vc-config.json'), JSON.stringify({ runtime: 'nodejs22.x', handler: 'vercel.js', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60, memory: 1024 }, null, 2));
const headers = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
};
writeFileSync(join(out, 'config.json'), JSON.stringify({
  version: 3,
  routes: [
    { src: '/(.*)', headers, continue: true },
    { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/api(?:/.*)?', dest: '/api' },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index.html' },
  ],
}, null, 2));
console.log(`Đã đóng gói cho Vercel: ${copied.size} thư viện.`);
