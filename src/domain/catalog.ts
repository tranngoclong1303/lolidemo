import type { Category, Database, IndustryConfig } from './types';
import { INDUSTRIES } from './rules';
import { uid } from '../lib/id';

/** Lỗi nghiệp vụ hiển thị thẳng cho người dùng. */
export class CatalogError extends Error {}

/** Dữ liệu lưu từ bản cũ chưa có danh sách ngành hàng: thêm các ngành mặc định, giữ nguyên phần còn lại. */
export function ensureCatalog(db: Database): Database {
  return Array.isArray(db.industries) && db.industries.length ? db : { ...db, industries: structuredClone(Object.values(INDUSTRIES)) };
}

const UNKNOWN: IndustryConfig = { ...INDUSTRIES.general, id: '', name: 'Chưa phân ngành' };
export function industryOf(db: Pick<Database, 'industries'>, id?: string): IndustryConfig {
  return db.industries.find((i) => i.id === id) ?? UNKNOWN;
}

/** Danh mục dùng được cho một ngành: của chính ngành đó và danh mục dùng chung. */
export function categoriesFor(db: Pick<Database, 'categories'>, industryId?: string): Category[] {
  return industryId ? db.categories.filter((c) => !c.industry || c.industry === industryId) : db.categories;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export interface IndustryInput { id?: string; name: string; description: string; unit: string; trackBatch: boolean }
export function saveIndustry(d: Database, v: IndustryInput): string {
  const name = v.name.trim();
  if (!name) throw new CatalogError('Nhập tên ngành hàng.');
  if (d.industries.some((i) => i.id !== v.id && same(i.name, name))) throw new CatalogError(`Ngành hàng "${name}" đã có.`);
  const old = d.industries.find((i) => i.id === v.id);
  if (v.id && !old) throw new CatalogError('Không tìm thấy ngành hàng.');
  const hasFields = Boolean(old?.fields.volume || old?.fields.ingredients);
  const unit = v.unit.trim() || 'Cái';
  const next: IndustryConfig = {
    ...(old ?? { ...structuredClone(INDUSTRIES.general), defaultCategories: [], defaultUnits: [] }),
    id: old?.id ?? uid('ind'), name, description: v.description.trim(),
    defaultUnits: [unit, ...(old?.defaultUnits ?? []).filter((u) => !same(u, unit))],
    fields: !v.trackBatch ? {} : hasFields ? old!.fields : { volume: 'Quy cách / dung tích', ingredients: 'Thành phần', batch: 'Số lô', expiry: 'Hạn sử dụng', expiryRequiredBatch: true },
  };
  d.industries = old ? d.industries.map((i) => (i.id === next.id ? next : i)) : [...d.industries, next];
  return next.id;
}

/** Xóa ngành; sản phẩm, danh mục và ngành chính của cửa hàng (nếu có) chuyển sang ngành nhận. */
export function deleteIndustry(d: Database, id: string, moveTo?: string): void {
  if (!d.industries.some((i) => i.id === id)) throw new CatalogError('Không tìm thấy ngành hàng.');
  if (d.industries.length === 1) throw new CatalogError('Cần giữ lại ít nhất một ngành hàng.');
  const used = d.settings.industry === id || d.products.some((p) => !p.deletedAt && p.industry === id) || d.categories.some((c) => c.industry === id);
  const target = d.industries.find((i) => i.id === moveTo && i.id !== id);
  if (used && !target) throw new CatalogError('Chọn ngành hàng để chuyển sản phẩm và danh mục sang.');
  if (target) {
    // Trùng tên với danh mục của ngành nhận thì gộp, tránh hai danh mục giống hệt nhau
    for (const c of d.categories.filter((x) => x.industry === id)) {
      const twin = d.categories.find((x) => x.industry === target.id && same(x.name, c.name));
      if (twin) deleteCategory(d, c.id, twin.id);
      else d.categories = d.categories.map((x) => (x.id === c.id ? { ...x, industry: target.id } : x));
    }
    d.products = d.products.map((p) => (p.industry === id ? { ...p, industry: target.id } : p));
    if (d.settings.industry === id) d.settings = { ...d.settings, industry: target.id };
  } else d.products = d.products.map((p) => (p.industry === id ? { ...p, industry: d.settings.industry } : p));
  d.industries = d.industries.filter((i) => i.id !== id);
}

export interface CategoryInput { id?: string; name: string; industry?: string; description: string }
export function saveCategory(d: Database, v: CategoryInput): string {
  const name = v.name.trim();
  const industry = v.industry || undefined;
  if (!name) throw new CatalogError('Nhập tên danh mục.');
  if (industry && !d.industries.some((i) => i.id === industry)) throw new CatalogError('Ngành hàng không còn tồn tại.');
  if (d.categories.some((c) => c.id !== v.id && (c.industry || undefined) === industry && same(c.name, name))) throw new CatalogError(`Danh mục "${name}" đã có trong ngành này.`);
  const old = d.categories.find((c) => c.id === v.id);
  if (v.id && !old) throw new CatalogError('Không tìm thấy danh mục.');
  const next: Category = { ...old, id: old?.id ?? uid('cat'), name, industry, description: v.description.trim() || undefined };
  d.categories = old ? d.categories.map((c) => (c.id === next.id ? next : c)) : [...d.categories, next];
  // Chuyển danh mục sang ngành khác thì sản phẩm đang theo ngành cũ đi cùng
  if (old?.industry && industry && old.industry !== industry) d.products = d.products.map((p) => (p.categoryId === old.id && p.industry === old.industry ? { ...p, industry } : p));
  return next.id;
}

/** Xóa danh mục; sản phẩm chuyển sang danh mục nhận, để trống nghĩa là "Chưa phân loại". */
export function deleteCategory(d: Database, id: string, moveTo = ''): void {
  if (!d.categories.some((c) => c.id === id)) throw new CatalogError('Không tìm thấy danh mục.');
  if (moveTo && (moveTo === id || !d.categories.some((c) => c.id === moveTo))) throw new CatalogError('Danh mục nhận không hợp lệ.');
  d.products = d.products.map((p) => (p.categoryId === id ? { ...p, categoryId: moveTo } : p));
  d.categories = d.categories.filter((c) => c.id !== id).map((c) => (c.parentId === id ? { ...c, parentId: undefined } : c));
}
