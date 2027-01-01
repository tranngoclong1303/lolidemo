import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Check, Database, HardDriveDownload, ImagePlus, Plug, Save, ScrollText, Shield, Tags, Upload, UserPlus } from 'lucide-react';
import { useStore } from '../app/store';
import { EmptyState, toast, useConfirm } from '../components/ui';
import { BrandMark } from '../app/screens';
import { formatDateTimeVN } from '../lib/date';
import { download, pickJson } from '../lib/download';
import { shrinkImage } from '../lib/image';
import { contrastWithWhite } from '../lib/color';
import { CatalogSettings } from './CatalogSettings';
import { Branches } from './settings/Branches';
import { Roles } from './settings/Roles';
import { Staff } from './settings/Staff';
import type { IntegrationConfig } from '../domain/types';

const TABS = [
  { key: 'store', label: 'Cửa hàng', icon: Save },
  { key: 'branches', label: 'Chi nhánh', icon: Building2, owner: true },
  { key: 'users', label: 'Nhân viên', icon: UserPlus },
  { key: 'roles', label: 'Vai trò & phân quyền', icon: Shield },
  { key: 'catalog', label: 'Ngành hàng & danh mục', icon: Tags },
  { key: 'logs', label: 'Nhật ký', icon: ScrollText },
  { key: 'integrations', label: 'Tích hợp', icon: Plug },
  { key: 'data', label: 'Sao lưu dữ liệu', icon: Database, owner: true },
];

export default function SettingsPage() {
  const { db, run, allow, currentUser } = useStore();
  const [params, setParams] = useSearchParams();
  const owner = currentUser.roleId === 'role_admin';
  const tabs = TABS.filter((t) => !t.owner || owner);
  const tab = tabs.find((t) => t.key === params.get('tab'))?.key ?? 'store';
  const canAdmin = allow('admin', 'update');
  const saveIntegration = (int: IntegrationConfig, configured: boolean) => void run('integration.save', { id: int.id, configured }, configured ? 'Đã ghi nhận.' : 'Đã xóa ghi nhận.');
  return (
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-4 sm:px-5">
      <h1 className="font-display text-xl font-semibold sm:text-2xl">Quản trị</h1>
      <div className="card">
        <div className="thin-scroll flex gap-1 overflow-x-auto border-b border-line px-2 sm:px-3">
          {tabs.map((t) => (
            <button key={t.key} className={`tab shrink-0 whitespace-nowrap ${tab === t.key ? 'tab-active' : ''}`} onClick={() => setParams({ tab: t.key }, { replace: true })}>
              <span className="inline-flex items-center gap-1.5"><t.icon size={14} /> {t.label}</span>
            </button>
          ))}
        </div>
        {tab === 'store' && <StoreForm canEdit={canAdmin} />}
        {tab === 'branches' && <Branches />}
        {tab === 'catalog' && <CatalogSettings canEdit={canAdmin} />}
        {tab === 'users' && <Staff />}
        {tab === 'roles' && <Roles />}
        {tab === 'logs' && <Logs />}
        {tab === 'integrations' && (
          <div className="grid gap-3 p-4 md:grid-cols-2">
            {db.integrations.map((int) => <IntegrationCard key={int.id} int={int} onSave={saveIntegration} canAdmin={allow('admin', 'approve')} />)}
          </div>
        )}
        {tab === 'data' && <Backup />}
      </div>
    </div>
  );
}

function StoreForm({ canEdit }: { canEdit: boolean }) {
  const { db, run } = useStore();
  const [form, setForm] = useState({ ...db.settings, brandColor: db.settings.brandColor ?? '#1d63d8' });
  const set = (p: Partial<typeof form>) => setForm((x) => ({ ...x, ...p }));
  // Ngành đang chọn trong form có thể vừa bị xóa ở tab bên cạnh
  const industry = db.industries.some((i) => i.id === form.industry) ? form.industry : db.settings.industry;
  const pale = contrastWithWhite(form.brandColor) < 4.5;
  const text = (label: string, key: 'storeName' | 'storeLegalName' | 'taxCode' | 'phone' | 'address' | 'tagline' | 'contactEmail', wide = false) => <label className={`block ${wide ? 'sm:col-span-2' : ''}`}><span className="label">{label}</span><input className="input" value={form[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} /></label>;
  const save = () => run('settings.save', { ...form, industry }, 'Đã lưu cấu hình cửa hàng.');
  return (
    <fieldset disabled={!canEdit} className="p-4">
      {!canEdit && <p className="mb-3 text-[12.5px] text-warn">Tài khoản của bạn chỉ xem được phần này.</p>}
      <h2 className="section-title mb-3">Nhận diện, hiện ở trang đăng nhập và thanh menu</h2>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <BrandMark shop={{ name: form.storeName || 'S', logo: form.logo }} size={56} />
          <label className="btn btn-secondary btn-sm"><ImagePlus size={14} /> Chọn logo<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) shrinkImage(f, 256, 'image/png').then((logo) => set({ logo })).catch(() => toast('Không đọc được ảnh này.', 'err')); e.target.value = ''; }} /></label>
          {form.logo && <button className="btn btn-ghost btn-sm" onClick={() => set({ logo: undefined })}>Bỏ logo</button>}
          <label className="flex items-center gap-2 text-[13px]"><input type="color" className="h-9 w-12 cursor-pointer rounded border border-line-strong bg-surface p-0.5" value={form.brandColor} onChange={(e) => set({ brandColor: e.target.value })} /> Màu của shop</label>
          {pale && <span className="text-[12.5px] text-danger">Màu này quá nhạt, chữ trắng sẽ khó đọc. Chọn màu đậm hơn.</span>}
        </div>
        {text('Tên cửa hàng', 'storeName')}{text('Câu giới thiệu', 'tagline')}{text('Điện thoại', 'phone')}{text('Email liên hệ', 'contactEmail')}{text('Địa chỉ', 'address', true)}
      </div>
      <h2 className="section-title mb-3">Hóa đơn, kho và thuế</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {text('Tên pháp nhân trên hóa đơn', 'storeLegalName')}{text('Mã số thuế', 'taxCode')}
            <div>
              <label className="label">Ngành hàng chính</label>
              <select className="input" value={industry} onChange={(e) => set({ industry: e.target.value })}>
                {db.industries.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Kích thước giấy in hóa đơn</label>
              <select className="input" value={form.invoicePaper} onChange={(e) => set({ invoicePaper: e.target.value as 'a5' | '80' })}>
                <option value="a5">A5 (máy in thường)</option>
                <option value="80">Giấy nhiệt 80mm</option>
              </select>
            </div>
            <div><label className="label">Ngưỡng cảnh báo tồn thấp</label><input className="input" value={form.lowStockThreshold} onChange={(e) => set({ lowStockThreshold: parseInt(e.target.value, 10) || 0 })} inputMode="numeric" /></div>
            <div><label className="label">Cảnh báo hết hạn trước (ngày)</label><input className="input" value={form.expiryWarningDays} onChange={(e) => set({ expiryWarningDays: parseInt(e.target.value, 10) || 0 })} inputMode="numeric" /></div>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={form.taxEnabled} onChange={(e) => set({ taxEnabled: e.target.checked })} /> Bật thuế GTGT trên đơn</label>
            <div><label className="label">Thuế suất (%)</label><input className="input" value={form.taxRate} onChange={(e) => set({ taxRate: parseInt(e.target.value, 10) || 0 })} inputMode="numeric" /></div>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={form.enableLoyalty} onChange={(e) => set({ enableLoyalty: e.target.checked })} /> Bật tích điểm / hạng thành viên</label>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={form.enableExpiryTracking} onChange={(e) => set({ enableExpiryTracking: e.target.checked })} /> Theo dõi lô & hạn sử dụng</label>
            <div className="sm:col-span-2"><label className="label">Lời cảm ơn dưới hóa đơn</label><input className="input" value={form.invoiceFooter} onChange={(e) => set({ invoiceFooter: e.target.value })} /></div>
            <div className="flex justify-end sm:col-span-2">
              <button className="btn btn-primary" onClick={() => void save()} disabled={!canEdit}><Save size={15} /> Lưu cấu hình</button>
            </div>
      </div>
    </fieldset>
  );
}

const ENTITY: Record<string, string> = { rental: 'Cho thuê', product: 'Sản phẩm', order: 'Đơn hàng', booking: 'Lịch đặt', customer: 'Khách hàng', voucher: 'Thu chi', purchase: 'Mua hàng', supplier: 'Nhà cung cấp', stock: 'Kho', user: 'Nhân viên', role: 'Phân quyền', settings: 'Cấu hình', data: 'Dữ liệu' };
function Logs() {
  const { db } = useStore();
  const [f, setF] = useState({ user: '', entity: '' });
  const [n, setN] = useState(50);
  const kinds = [...new Set(db.auditLogs.map((l) => l.entity))];
  const rows = db.auditLogs.filter((l) => (!f.user || l.userId === f.user) && (!f.entity || l.entity === f.entity));
  const who = (id: string) => (id === 'platform' ? 'Quản trị nền tảng' : db.users.find((u) => u.id === id)?.name ?? '—');
  return (
    <div className="p-4">
      <div className="mb-3 flex flex-wrap gap-2">
        <select className="input input-sm w-auto" aria-label="Người thực hiện" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })}><option value="">Mọi người</option>{db.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <select className="input input-sm w-auto" aria-label="Loại thao tác" value={f.entity} onChange={(e) => setF({ ...f, entity: e.target.value })}><option value="">Mọi loại</option>{kinds.map((k) => <option key={k} value={k}>{ENTITY[k] ?? k}</option>)}</select>
      </div>
      {rows.length === 0 ? <EmptyState icon={<ScrollText size={22} />} title="Chưa có thao tác nào" /> : <>
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Loại</th><th>Nội dung</th></tr></thead>
          <tbody>{rows.slice(0, n).map((l) => <tr key={l.id}><td className="whitespace-nowrap text-[12.5px] text-muted">{formatDateTimeVN(l.at, true)}</td><td className="text-[12.5px]">{who(l.userId)}</td><td className="text-[12.5px]">{ENTITY[l.entity] ?? l.entity}</td><td className="text-[12.5px]">{l.summary}</td></tr>)}</tbody>
        </table></div>
        {rows.length > n && <button className="btn btn-secondary btn-sm mt-3" onClick={() => setN(n + 100)}>Xem thêm</button>}
      </>}
    </div>
  );
}

function Backup() {
  const { db, call } = useStore();
  const { confirm, confirmNode } = useConfirm();
  const restore = async () => {
    let backup: unknown;
    try { backup = await pickJson(); } catch { toast('File không phải bản sao lưu hợp lệ.', 'err'); return; }
    confirm({ title: 'Thay toàn bộ dữ liệu shop bằng file này?', message: 'Sản phẩm, món đồ, booking, đơn và thu chi hiện tại sẽ bị thay. Tài khoản nhân viên giữ nguyên. Nên tải bản sao lưu hiện tại trước.', confirmLabel: 'Khôi phục', danger: true, onOk: () => void call('/restore', { backup }, 'Đã khôi phục dữ liệu.') });
  };
  return (
    <div className="max-w-2xl space-y-3 p-4">
      <h2 className="section-title">Bản sao lưu của shop</h2>
      <p className="text-[13.5px] text-muted">File chứa toàn bộ dữ liệu kinh doanh của {db.settings.storeName}, không có mật khẩu. Trong file có tên và số điện thoại khách, hãy cất ở nơi an toàn.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary btn-sm" onClick={() => { download(`sao-luu-${location.hostname.split('.')[0]}-${db.settings.demoDate}.json`, JSON.stringify(db)); toast('Đã tải bản sao lưu.'); }}><HardDriveDownload size={14} /> Tải bản sao lưu</button>
        <button className="btn btn-secondary btn-sm" onClick={() => void restore()}><Upload size={14} /> Khôi phục từ file</button>
      </div>
      {confirmNode}
    </div>
  );
}

function IntegrationCard({ int, onSave, canAdmin }: { int: IntegrationConfig; onSave: (int: IntegrationConfig, configured: boolean) => void; canAdmin: boolean }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const status = int.status === 'configured' ? { label: 'Đã chuẩn bị, chưa kết nối', badge: 'badge-amber' } : { label: 'Chưa cấu hình', badge: 'badge-gray' };
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-medium">{int.name}</div>
          <div className="mt-0.5 text-[12.5px] text-muted">{int.description}</div>
        </div>
        <span className={`badge ${status.badge}`}>{status.label}</span>
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          {int.fields.map((f) => (
            <div key={f.key}>
              <label className="label">{f.label}</label>
              <input className="input input-sm" type={f.secret ? 'password' : 'text'} placeholder={f.placeholder} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} disabled={!canAdmin} />
            </div>
          ))}
          <p className="text-[11.5px] text-muted">Chưa có kết nối thật tới dịch vụ này. App chỉ ghi nhận đã chuẩn bị, không gửi và không lưu khóa bạn nhập ở đây.</p>
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={!canAdmin} onClick={() => { onSave(int, Object.values(values).some((v) => v.trim())); setValues({}); setOpen(false); }}><Check size={13} /> Lưu</button>
            {int.status === 'configured' && <button className="btn btn-secondary btn-sm" onClick={() => { onSave(int, false); setValues({}); }}>Xóa cấu hình</button>}
          </div>
        </div>
      )}
      <div className="mt-3">
        <button className="btn btn-ghost btn-sm" onClick={() => setOpen((v) => !v)}>{open ? 'Thu gọn' : canAdmin ? 'Cấu hình' : 'Xem trường cấu hình'}</button>
      </div>
    </div>
  );
}
