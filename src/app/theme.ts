import { contrastWithWhite } from '../lib/color';

/** Màu của shop điều khiển màu nhấn của toàn giao diện. Màu quá nhạt thì giữ màu mặc định để chữ còn đọc được. */
export function applyBrand(color: string | undefined, title: string) {
  const root = document.documentElement.style;
  const ok = color && /^#[0-9a-f]{6}$/i.test(color) && contrastWithWhite(color) >= 4.5;
  const set = (k: string, v: string) => (ok ? root.setProperty(k, v) : root.removeProperty(k));
  set('--color-brand', color!);
  set('--color-brand-dark', `color-mix(in srgb, ${color} 82%, black)`);
  set('--color-brand-soft', `color-mix(in srgb, ${color} 12%, white)`);
  set('--color-sidebar', `color-mix(in srgb, ${color} 78%, #0a1a3a)`);
  document.title = title;
}
