import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Camera, Shirt, X } from 'lucide-react';
import { shrinkImage } from '../../lib/image';
import { useStore } from '../../app/store';
import { toast } from '../../components/ui';
import { can, userName } from '../../domain/permissions';
import { ITEM_STATUS, RENTAL_STATUS, displayStatus, effectiveStatus, rentalNow } from '../../domain/rental/core';
import type { RentalBooking, RentalItem, RentalModel } from '../../domain/rental/types';

/** Truy cập dữ liệu cho thuê. `run` gửi thao tác lên server, bị từ chối thì đã báo lỗi và trả về null. */
export function useRental() {
  const { db, run, currentUser } = useStore();
  const now = rentalNow(db);
  const r = db.rental;
  return {
    db, r, now, run, currentUser,
    allow: (action: string) => can(db, currentUser, 'rental', action),
    model: (id: string) => r.models.find((m) => m.id === id),
    item: (id?: string) => r.items.find((i) => i.id === id),
    /** Chi nhánh còn dùng, cho các ô chọn. `branch()` vẫn tra được tên chi nhánh đã xóa. */
    branches: db.branches.filter((b) => !b.deleted),
    branch: (id: string) => db.branches.find((b) => b.id === id)?.name ?? '—',
    user: (id?: string) => userName(db, id),
  };
}

export function Page({ title, sub, actions, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const { allow } = useRental();
  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl">{title}</h1>
          {sub && <p className="text-[13px] text-muted">{sub}</p>}
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      {allow('view') ? children : <div className="card card-pad text-muted">Vai trò hiện tại không có quyền xem phần cho thuê.</div>}
    </div>
  );
}

export function Field({ label, children, span }: { label: string; children: ReactNode; span?: boolean }) {
  return <label className={`block ${span ? 'sm:col-span-2' : ''}`}><span className="label">{label}</span>{children}</label>;
}

export function NumInput({ value, onChange, className = '', disabled, label }: { value: number; onChange: (n: number) => void; className?: string; disabled?: boolean; label?: string }) {
  return (
    <input className={`input text-right tabular-nums ${className}`} inputMode="numeric" disabled={disabled} aria-label={label} value={value ? value.toLocaleString('vi-VN') : '0'}
      onFocus={(e) => e.target.select()} onChange={(e) => onChange(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)} />
  );
}

export function ItemBadge({ item }: { item: RentalItem }) {
  const { r, now } = useRental();
  const s = ITEM_STATUS[effectiveStatus(r, item, now)];
  return <span className="inline-flex flex-wrap gap-1"><span className={`badge ${s.badge}`}>{s.label}</span>{item.locked && <span className="badge badge-red" title={item.lockReason}>Đang khóa</span>}</span>;
}
export function RentalBadge({ booking }: { booking: RentalBooking }) {
  const { now } = useRental();
  const s = RENTAL_STATUS[displayStatus(booking, now)];
  return <span className={`badge ${s.badge}`}>{s.label}</span>;
}

export function Thumb({ model, item, size = 40 }: { model?: RentalModel; item?: RentalItem; size?: number }) {
  const src = item?.photo ?? model?.photo;
  const style = { width: size, height: size * 1.25 };
  return src
    ? <img src={src} alt={model?.name ?? ''} style={style} className="shrink-0 rounded-md border border-line object-cover" />
    : <span style={style} className="flex shrink-0 items-center justify-center rounded-md border border-line bg-mist text-muted"><Shirt size={size / 2} /></span>;
}

export function PhotoPicker({ photos, onChange, max = 4 }: { photos: string[]; onChange: (p: string[]) => void; max?: number }) {
  const add = async (files: FileList | null) => {
    try {
      const list = await Promise.all([...(files ?? [])].slice(0, max - photos.length).map((x) => shrinkImage(x)));
      onChange([...photos, ...list]);
    } catch { toast('Không đọc được ảnh này.', 'err'); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {photos.map((p, i) => (
        <div key={i} className="relative">
          <img src={p} alt={`Ảnh ${i + 1}`} className="h-16 w-14 rounded-md border border-line object-cover" />
          <button type="button" className="absolute -right-1.5 -top-1.5 rounded-full bg-danger p-0.5 text-white" onClick={() => onChange(photos.filter((_, k) => k !== i))} aria-label="Xóa ảnh"><X size={11} /></button>
        </div>
      ))}
      {photos.length < max && (
        <label className="flex h-16 w-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong text-[10px] text-muted hover:border-brand hover:text-brand">
          <Camera size={16} /> Thêm ảnh
          <input type="file" accept="image/*" multiple={max > 1} className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
        </label>
      )}
    </div>
  );
}

export function useQr(text: string): string {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    void QRCode.toDataURL(text, { margin: 1, width: 240 }).then((s) => { if (live) setSrc(s); });
    return () => { live = false; };
  }, [text]);
  return src;
}

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** In một đoạn HTML qua vùng #print-root. Mọi dữ liệu người dùng nhập phải đi qua esc(). */
export function printHtml(html: string) {
  const root = document.getElementById('print-root');
  if (!root) return;
  root.innerHTML = html;
  setTimeout(() => {
    window.print();
    setTimeout(() => { root.innerHTML = ''; }, 500);
  }, 150);
}
export async function printLabels(items: RentalItem[], models: RentalModel[]) {
  const cells = await Promise.all(items.map(async (i) => `<div style="border:1px solid #999;border-radius:6px;padding:8px;text-align:center;break-inside:avoid">
    <img src="${await QRCode.toDataURL(i.code, { margin: 1, width: 200 })}" style="width:30mm;height:30mm"><div style="font-weight:700;font-size:13px">${esc(i.code)}</div>
    <div style="font-size:10px">${esc(models.find((m) => m.id === i.modelId)?.name)} · ${esc(i.size)}</div></div>`));
  printHtml(`<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;color:#111">${cells.join('')}</div>`);
}
