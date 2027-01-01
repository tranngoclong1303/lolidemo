import { mkdirSync } from 'node:fs';
import { config } from './config';
import { SCHEMA } from './schema';

export interface Sql { query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> }
export interface Pool { tx<T>(fn: (q: Sql) => Promise<T>): Promise<T>; exec(sql: string): Promise<void>; close(): Promise<void> }

async function openPglite(dir: string): Promise<Pool> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir !== 'memory://') mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(dir);
  return {
    tx: (fn) => pg.transaction((t) => fn({ query: async (text, params) => (await t.query(text, params)).rows as never })) as never,
    exec: async (sql) => { await pg.exec(sql); },
    close: () => pg.close(),
  };
}
async function openPostgres(url: string): Promise<Pool> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL || 10) });
  pool.on('error', (e) => console.error('[db]', e.message));
  return {
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const out = await fn({ query: async (text, params) => (await client.query(text, params as never[])).rows as never });
        await client.query('commit');
        return out;
      } catch (e) { await client.query('rollback').catch(() => {}); throw e; } finally { client.release(); }
    },
    exec: async (sql) => { await pool.query(sql); },
    close: () => pool.end(),
  };
}

// Vite nạp lại module server khi sửa code; giữ một kết nối duy nhất vì PGlite chỉ cho một tiến trình mở thư mục dữ liệu
const g = globalThis as { __nhipPool?: Promise<Pool> };
export function openPool(dir?: string): Promise<Pool> {
  return (g.__nhipPool ??= (async () => {
    const pool = config.databaseUrl && !dir ? await openPostgres(config.databaseUrl) : await openPglite(dir ?? config.localDataDir);
    await pool.exec(SCHEMA);
    return pool;
  })());
}
export async function closePool() { const p = g.__nhipPool; g.__nhipPool = undefined; await (await p)?.close(); }

/**
 * Giao dịch của một shop. Database tự lọc theo app.shop_id (row level security), nên kể cả câu lệnh
 * quên điều kiện shop_id cũng không đọc hay ghi được dữ liệu của shop khác.
 */
export async function shopTx<T>(shopId: string, fn: (q: Sql) => Promise<T>): Promise<T> {
  return (await openPool()).tx(async (q) => { await enterShop(q, shopId); return fn(q); });
}
export async function enterShop(q: Sql, shopId: string) {
  await q.query('set local role nhip_app');
  await q.query(`select set_config('app.shop_id', $1, true)`, [shopId]);
}
/** Giao dịch cấp nền tảng: thấy danh sách shop và tài khoản, không có quyền đọc bảng dữ liệu nghiệp vụ. */
export async function platformTx<T>(fn: (q: Sql) => Promise<T>): Promise<T> {
  return (await openPool()).tx(async (q) => { await enterPlatform(q); return fn(q); });
}
export async function enterPlatform(q: Sql) {
  await q.query('set local role nhip_platform');
  await q.query(`select set_config('app.shop_id', '', true)`);
}
