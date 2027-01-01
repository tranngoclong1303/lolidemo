import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Khi chạy local, API nằm ngay trong Vite nên `npm run dev` là đủ cho cả giao diện, server và database. */
function api(): Plugin {
  return {
    name: 'nhip-api',
    apply: 'serve',
    configureServer(server) {
      if (process.env.VITEST) return;
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        try {
          const [{ getRequestListener }, { app }] = await Promise.all([import('@hono/node-server'), server.ssrLoadModule('/server/app.ts')]);
          await getRequestListener(app.fetch, { overrideGlobalObjects: false })(req, res);
        } catch (e) { server.ssrFixStacktrace(e as Error); next(e); }
      });
      const close = async () => { const { closePool } = await server.ssrLoadModule('/server/db.ts'); await closePool(); };
      for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => { void close().catch(() => {}).finally(() => process.exit(0)); });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), api()],
  server: {
    port: 5173,
    // Chỉ nghe trên máy này: mọi <shop>.localhost đều trỏ về 127.0.0.1
    host: 'localhost',
    allowedHosts: ['.localhost'],
    watch: { ignored: ['**/.data/**'] },
  },
});
