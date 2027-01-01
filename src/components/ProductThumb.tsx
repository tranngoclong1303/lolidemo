import { FlaskConical, Package, Pill, Shirt, ShoppingBag } from 'lucide-react';
import type { Product, Variant } from '../domain/types';

const ICON: Record<string, typeof Package> = { pharmacy: Pill, cosmetics: FlaskConical, fashion: Shirt, accessories: ShoppingBag, general: Package };

/** Ảnh đại diện sản phẩm; chưa có ảnh thì hiện biểu tượng theo ngành hàng. */
export function ProductThumb({ product, variant, src, size }: { product: Product; variant?: Variant; src?: string; size?: number }) {
  const url = src ?? variant?.image ?? product.image;
  const Icon = ICON[product.industry] ?? Package;
  const box = size ? { width: size, height: size } : undefined;
  return url
    ? <img src={url} alt={product.name} style={box} className={`shrink-0 rounded-lg border border-line bg-surface object-cover ${size ? '' : 'aspect-square w-full'}`} />
    : <span role="img" aria-label={`${product.name}: chưa có ảnh`} style={box} className={`flex shrink-0 items-center justify-center rounded-lg border border-line bg-brand-soft text-brand ${size ? '' : 'aspect-square w-full'}`}><Icon size={size ? size * 0.5 : 72} strokeWidth={1.4} /></span>;
}
