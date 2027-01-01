export const VND = '₫';

export function formatMoney(value: number, opts?: { compact?: boolean; sign?: boolean }): string {
  const n = Math.round(Number.isFinite(value) ? value : 0);
  if (opts?.compact) {
    const abs = Math.abs(n);
    if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`;
    if (abs >= 1_000_000) return `${(n / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
    if (abs >= 1_000) return `${(n / 1_000).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}k`;
    return n.toLocaleString('vi-VN');
  }
  const s = `${n.toLocaleString('vi-VN')}${VND}`;
  return opts?.sign && n > 0 ? `+${s}` : s;
}

export function formatNumber(value: number, decimals = 0): string {
  return (Number.isFinite(value) ? value : 0).toLocaleString('vi-VN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toLocaleString('vi-VN', { maximumFractionDigits: decimals, minimumFractionDigits: 0 })}%`;
}

export function formatCompactNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
  if (abs >= 1_000) return `${(value / 1_000).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}k`;
  return value.toLocaleString('vi-VN');
}

export function roundMoney(n: number): number {
  return Math.round(n);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}
