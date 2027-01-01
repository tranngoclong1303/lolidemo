import { useState } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import type { Context } from './api';
import { Logo } from './screens';
import { download } from '../lib/download';

const OLD_KEY = 'nhip-db-v3';
/** Trang ở tên miền gốc: nhân viên gõ địa chỉ shop để vào đúng chỗ. */
export default function Landing({ ctx }: { ctx: Extract<Context, { kind: 'root' }> }) {
  const [sub, setSub] = useState('');
  const single = ctx.base.endsWith('/');
  const old = (() => { try { return localStorage.getItem(OLD_KEY); } catch { return null; } })();
  const go = () => { const s = sub.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^.*\/s\//, '').split(/[./]/)[0]; if (s) location.href = single ? `/s/${s}` : `${location.protocol}//${s}.${location.host}`; };
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-5 py-12 sm:py-20">
      <div className="flex items-center gap-3"><Logo size={44} /><span className="text-xl font-semibold">Nhịp</span></div>
      <h1 className="mt-8 text-3xl font-semibold leading-tight sm:text-4xl">Vào trang quản lý của shop bạn</h1>
      <form className="mt-6 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <label className="flex flex-1 items-center rounded-lg border border-line-strong bg-surface focus-within:border-brand"><span className="sr-only">Địa chỉ shop</span>{single && <span className="pl-3 text-[14px] text-muted">{ctx.base}</span>}<input className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-[15px] outline-none" placeholder="ten-shop" autoCapitalize="none" autoFocus value={sub} onChange={(e) => setSub(e.target.value)} />{!single && <span className="pr-3 text-[14px] text-muted">.{ctx.base}</span>}</label>
        <button className="btn btn-primary py-2.5">Vào shop <ArrowRight size={16} /></button>
      </form>
      {ctx.demo && (
        <section className="mt-10">
          <h2 className="section-title">Shop mẫu</h2>
          <div className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {[...ctx.demo.shops, { name: 'Quản trị nền tảng', color: '#10254a', url: ctx.demo.adminUrl }].map((s) => <a key={s.url} href={s.url} className="flex items-center gap-3 px-4 py-3 hover:bg-mist"><span className="h-8 w-8 shrink-0 rounded-lg" style={{ background: s.color }} /><span className="min-w-0 flex-1"><span className="block font-medium">{s.name}</span><span className="block truncate text-[12.5px] text-muted">{s.url.replace(/^https?:\/\//, '')}</span></span><ArrowRight size={16} className="text-muted" /></a>)}
          </div>
        </section>
      )}
      {old && (
        <section className="card card-pad mt-6">
          <h2 className="section-title">Dữ liệu của bản cũ vẫn còn trong trình duyệt này</h2>
          <p className="mt-1 text-[13.5px] text-muted">Tải về thành một file, rồi trong trang quản trị nền tảng chọn "Tạo shop" và "Từ file sao lưu" để chuyển sang shop mới. Dữ liệu cũ không bị xóa.</p>
          <button className="btn btn-secondary mt-3" onClick={() => download('nhip-du-lieu-cu.json', old)}><Download size={15} /> Tải dữ liệu cũ</button>
        </section>
      )}
    </main>
  );
}
