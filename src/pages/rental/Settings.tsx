import { useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { uid } from '../../lib/id';
import type { RentalSettings as Cfg } from '../../domain/rental/types';
import { Field, NumInput, Page, useRental } from './shared';

const DAYS: [number, string][] = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [0, 'CN']];

export default function RentalSettings() {
  const { r, run, allow } = useRental();
  const [v, setV] = useState<Cfg>(() => structuredClone(r.settings));
  const set = (p: Partial<Cfg>) => setV({ ...v, ...p });
  const hol = (id: string, p: Partial<Cfg['holidays'][number]>) => set({ holidays: v.holidays.map((h) => (h.id === id ? { ...h, ...p } : h)) });
  const num = (label: string, k: { [K in keyof Cfg]: Cfg[K] extends number ? K : never }[keyof Cfg]) => <Field label={label}><NumInput value={v[k]} onChange={(n) => set({ [k]: n } as Partial<Cfg>)} /></Field>;
  const save = () => void run('rental.saveSettings', v, 'Đã lưu cấu hình cho thuê.');
  return (
    <Page title="Cấu hình cho thuê" sub="Thay đổi chỉ áp dụng cho booking tạo sau khi lưu, riêng thời gian giặt & chuẩn bị áp dụng ngay cho lịch trống">
      <fieldset disabled={!allow('manage')} className="grid gap-3 lg:grid-cols-2">
        <div className="card card-pad"><h2 className="section-title mb-3">Lịch và giữ chỗ</h2><div className="grid gap-3 sm:grid-cols-2">{num('Giờ giặt & chuẩn bị giữa hai booking', 'bufferHours')}{num('Giữ chỗ tạm mặc định (giờ)', 'holdHours')}{num('Cọc giữ chỗ (% tiền thuê)', 'holdDepositPercent')}<div><span className="label">Ngày tính giá cuối tuần</span><div className="flex flex-wrap gap-1">{DAYS.map(([d, l]) => <button key={d} className={`chip ${v.weekendDays.includes(d) ? 'chip-active' : ''}`} onClick={() => set({ weekendDays: v.weekendDays.includes(d) ? v.weekendDays.filter((x) => x !== d) : [...v.weekendDays, d] })}>{l}</button>)}</div></div></div></div>
        <div className="card card-pad"><h2 className="section-title mb-3">Phí khi trả đồ</h2><div className="grid gap-3 sm:grid-cols-2">{num('Cho phép trễ (giờ)', 'lateGraceHours')}{num('Phí trễ mỗi ngày (% giá ngày)', 'latePercentPerDay')}{num('Giặt đặc biệt (₫)', 'specialWashFee')}{num('Mất phụ kiện (₫ / món)', 'lostAccessoryFee')}{num('Hư hỏng nhẹ (% giá trị thay thế)', 'damageLightPercent')}{num('Hư hỏng nặng (% giá trị thay thế)', 'damageHeavyPercent')}{num('Mất món (% giá trị thay thế)', 'lostItemPercent')}</div></div>
        <div className="card card-pad"><h2 className="section-title mb-1">Dịp lễ</h2><p className="mb-3 text-[12.5px] text-muted">Các ngày này tính giá ngày lễ. Tết Âm lịch đổi mỗi năm nên cần tự thêm.</p><div className="space-y-2">{v.holidays.map((h) => <div key={h.id} className="flex flex-wrap items-center gap-2"><input className="input input-sm min-w-[140px] flex-1" aria-label="Tên dịp lễ" value={h.name} onChange={(e) => hol(h.id, { name: e.target.value })} /><input type="date" className="input input-sm w-auto" aria-label="Từ ngày" value={h.from} onChange={(e) => hol(h.id, { from: e.target.value })} /><input type="date" className="input input-sm w-auto" aria-label="Đến ngày" value={h.to} onChange={(e) => hol(h.id, { to: e.target.value })} /><button className="btn btn-ghost btn-sm" onClick={() => set({ holidays: v.holidays.filter((x) => x.id !== h.id) })}>Bỏ</button></div>)}</div><button className="btn btn-secondary btn-sm mt-2" onClick={() => set({ holidays: [...v.holidays, { id: uid('h'), name: '', from: '', to: '' }] })}><Plus size={14} /> Thêm dịp lễ</button></div>
        <div className="card card-pad"><h2 className="section-title mb-3">Điều khoản thuê in trên phiếu</h2><textarea className="input" rows={9} aria-label="Điều khoản thuê" value={v.text} onChange={(e) => set({ text: e.target.value })} /></div>
      </fieldset>
      <div className="flex items-center justify-end gap-3">{!allow('manage') && <span className="text-[12.5px] text-warn">Vai trò hiện tại chỉ xem được cấu hình.</span>}<button className="btn btn-primary" disabled={!allow('manage')} onClick={save}><Save size={15} /> Lưu cấu hình</button></div>
    </Page>
  );
}
