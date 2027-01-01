import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X, ChevronLeft, ChevronRight, AlertTriangle, Check, Inbox } from 'lucide-react';

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`animate-pop max-h-[92vh] w-full overflow-hidden rounded-t-2xl bg-surface shadow-2xl sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-5">
          <h3 className="section-title">{title}</h3>
          <button className="btn-icon" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
        <div className="thin-scroll max-h-[calc(92vh-56px)] overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Xác nhận', danger }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="flex gap-3">
        <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${danger ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-warn'}`}>
          <AlertTriangle size={18} />
        </div>
        <div className="text-sm text-ink-2">{message}</div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-secondary" onClick={onClose}>Để sau</button>
        <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-ink/5 text-muted">{icon ?? <Inbox size={22} />}</div>
      <p className="font-medium text-ink">{title}</p>
      {hint && <p className="max-w-sm text-[13px] text-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Pagination({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (p: number) => void }) {
  if (pageCount <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-3 py-2.5">
      <span className="text-[12.5px] text-muted">Trang {page} / {pageCount}</span>
      <div className="flex gap-1.5">
        <button className="btn-icon h-8 w-8" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Trang trước"><ChevronLeft size={16} /></button>
        <button className="btn-icon h-8 w-8" disabled={page >= pageCount} onClick={() => onChange(page + 1)} aria-label="Trang sau"><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}

// ---------- Toast ----------
interface ToastItem { id: number; text: string; kind: 'ok' | 'err' }
let toastSeq = 0;
const listeners = new Set<(items: ToastItem[]) => void>();
let items: ToastItem[] = [];

export function toast(text: string, kind: 'ok' | 'err' = 'ok') {
  const item = { id: ++toastSeq, text, kind };
  items = [...items, item];
  listeners.forEach((l) => l(items));
  setTimeout(() => {
    items = items.filter((x) => x.id !== item.id);
    listeners.forEach((l) => l(items));
  }, 3200);
}

export function ToastHost() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[70] flex -translate-x-1/2 flex-col items-center gap-2">
      {items.map((t) => (
        <div key={t.id} className={`animate-toast pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium shadow-lg ${t.kind === 'ok' ? 'bg-ink text-white' : 'bg-danger text-white'}`}>
          {t.kind === 'ok' ? <Check size={15} /> : <AlertTriangle size={15} />}
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; onOk: () => void } | null>(null);
  const node = (
    <ConfirmDialog
      open={state !== null}
      onClose={() => setState(null)}
      onConfirm={() => state?.onOk()}
      title={state?.title ?? ''}
      message={state?.message ?? ''}
      confirmLabel={state?.confirmLabel}
      danger={state?.danger}
    />
  );
  return { confirm: (opts: NonNullable<typeof state>) => setState(opts), confirmNode: node };
}

export function useClickOutside(onOut: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOut();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onOut]);
  return ref;
}
