import { closePool, platformTx } from './db';
import { ensureDemo } from './demo';
import { hashPassword, newId, requireStrong } from './security';

/** Lệnh cho người vận hành: tạo hoặc đặt lại tài khoản quản trị nền tảng, nạp dữ liệu mẫu. */
export async function run(command: string | undefined) {
  if (command === 'admin') {
    const email = (process.env.PLATFORM_ADMIN_EMAIL ?? '').trim().toLowerCase(); const password = process.env.PLATFORM_ADMIN_PASSWORD ?? '';
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('Đặt biến PLATFORM_ADMIN_EMAIL và PLATFORM_ADMIN_PASSWORD trước khi chạy.');
    requireStrong(password, email);
    const hash = await hashPassword(password);
    await platformTx(async (q) => {
      const [a] = await q.query<{ id: string }>(`insert into platform_admins (id, email, name, password_hash) values ($1,$2,$3,$4) on conflict (email) do update set password_hash = excluded.password_hash, must_change = false returning id`, [newId('pa'), email, process.env.PLATFORM_ADMIN_NAME || 'Quản trị nền tảng', hash]);
      await q.query('delete from platform_sessions where admin_id = $1', [a.id]);
    });
    console.log(`Đã tạo hoặc cập nhật tài khoản quản trị nền tảng ${email}.`);
  } else if (command === 'demo') { await ensureDemo(); console.log('Đã nạp dữ liệu mẫu.'); } else throw new Error('Lệnh hợp lệ: admin, demo.');
  await closePool();
}
if (process.env.NHIP_CLI) run(process.argv[2]).catch((e) => { console.error(e.message); process.exitCode = 1; });
