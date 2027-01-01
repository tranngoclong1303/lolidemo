/** Bỏ dấu để mã in ra tem và quét QR ở máy nào cũng được. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toUpperCase();
/** "Áo dài gấm đỏ" thành AD01, lần sau AD02. */
export function modelCode(name: string, used: { code: string }[]): string {
  const base = (plain(name).match(/[A-Z0-9]+/g) ?? []).slice(0, 2).map((w) => w[0]).join('') || 'M';
  const taken = new Set(used.map((m) => m.code));
  for (let n = 1; ; n++) { const code = `${base}${String(n).padStart(2, '0')}`; if (!taken.has(code)) return code; }
}
export function nextItemCode(model: string, size: string, used: Set<string>): string {
  const s = plain(size).replace(/[^A-Z0-9]/g, '') || 'F';
  for (let n = 1; ; n++) { const code = `${model}-${s}-${String(n).padStart(2, '0')}`; if (!used.has(code)) return code; }
}
