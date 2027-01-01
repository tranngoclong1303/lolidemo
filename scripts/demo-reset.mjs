// Đưa dữ liệu mẫu trên máy này về ban đầu. Dữ liệu cũ được đổi tên chứ không xóa.
import { existsSync, renameSync } from 'node:fs';
import { connect } from 'node:net';
const busy = await new Promise((done) => { const s = connect(5173, 'localhost', () => { s.destroy(); done(true); }); s.on('error', () => done(false)); });
if (busy) { console.error('Ứng dụng đang chạy ở cổng 5173. Hãy dừng `npm run dev` rồi chạy lại lệnh này.'); process.exit(1); }
if (!existsSync('.data/pg')) { console.log('Chưa có dữ liệu local, lần chạy tới sẽ tự tạo dữ liệu mẫu.'); process.exit(0); }
const to = `.data/pg-cu-${new Date().toISOString().replace(/[:.]/g, '-')}`;
renameSync('.data/pg', to);
console.log(`Đã cất dữ liệu cũ vào ${to}. Chạy \`npm run dev\` để tạo lại dữ liệu mẫu.`);
