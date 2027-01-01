import { describe, expect, it } from 'vitest';
import { createSeedDatabase } from '../data/seed';
import { categoryName } from './rules';
import { categoriesFor, deleteCategory, deleteIndustry, ensureCatalog, industryOf, saveCategory, saveIndustry } from './catalog';

const db = () => createSeedDatabase('2027-01-01');
describe('ngành hàng và danh mục', () => {
  it('dữ liệu cũ được thêm ngành mặc định, giữ nguyên sản phẩm; danh sách đã sửa không bị ghi đè', () => {
    const { industries: _i, ...old } = db(); void _i;
    const up = ensureCatalog(old as ReturnType<typeof db>);
    expect(up.industries).toHaveLength(5); expect(up.products).toBe(old.products);
    deleteIndustry(up, 'general'); expect(ensureCatalog(up).industries).toHaveLength(4);
  });
  it('thêm, sửa, chặn trùng tên và tên trống', () => {
    const d = db(); const v = { name: ' Đồ cưới ', description: '', unit: 'Bộ', trackBatch: false };
    const id = saveIndustry(d, v);
    expect(industryOf(d, id)).toMatchObject({ name: 'Đồ cưới', fields: {} }); expect(industryOf(d, id).defaultUnits[0]).toBe('Bộ');
    expect(() => saveIndustry(d, { ...v, name: 'đồ CƯỚI' })).toThrow('đã có'); expect(() => saveIndustry(d, { ...v, name: ' ' })).toThrow();
    const cat = saveCategory(d, { name: 'Khăn voan', industry: id, description: '' });
    expect(() => saveCategory(d, { name: 'khăn voan', industry: id, description: '' })).toThrow('đã có');
    saveCategory(d, { name: 'Khăn voan', industry: 'fashion', description: '' });
    saveCategory(d, { id: cat, name: 'Voan cài tóc', industry: id, description: '' }); expect(categoryName(d, cat)).toBe('Voan cài tóc');
    expect(categoriesFor(d, id).map((c) => c.id)).toEqual(['cat_all', cat]);
  });
  it('xóa ngành đang dùng phải chọn nơi chuyển, không để sản phẩm mồ côi', () => {
    const d = db(); const n = d.products.length;
    expect(() => deleteIndustry(d, 'pharmacy')).toThrow('Chọn ngành');
    expect(() => deleteIndustry(d, 'pharmacy', 'pharmacy')).toThrow('Chọn ngành');
    deleteIndustry(d, 'pharmacy', 'cosmetics');
    expect(d.products).toHaveLength(n); expect(d.settings.industry).toBe('cosmetics');
    const ids = new Set(d.industries.map((i) => i.id));
    expect(d.products.every((p) => ids.has(p.industry))).toBe(true); expect(d.categories.every((c) => !c.industry || ids.has(c.industry))).toBe(true);
  });
  it('gộp danh mục trùng tên khi chuyển ngành, giữ lại ngành cuối cùng', () => {
    const d = db(); const twin = saveCategory(d, { name: 'Áo nữ', industry: 'accessories', description: '' });
    deleteIndustry(d, 'fashion', 'accessories');
    expect(d.categories.filter((c) => c.name === 'Áo nữ')).toHaveLength(1); expect(d.products.find((p) => p.sku === 'AO-SS-TS')!.categoryId).toBe(twin);
    for (const i of ['pharmacy', 'cosmetics', 'general']) deleteIndustry(d, i, 'accessories');
    expect(() => deleteIndustry(d, 'accessories')).toThrow('ít nhất một');
  });
  it('xóa danh mục chuyển sản phẩm sang mục khác hoặc về chưa phân loại; đổi ngành thì sản phẩm đi theo', () => {
    const d = db(); const p = () => d.products.find((x) => x.sku === 'AO-SS-TS')!;
    saveCategory(d, { id: 'cat_aonu', name: 'Áo nữ', industry: 'accessories', description: '' }); expect(p().industry).toBe('accessories');
    deleteCategory(d, 'cat_aonu', 'cat_aonam'); expect(p().categoryId).toBe('cat_aonam');
    deleteCategory(d, 'cat_aonam'); expect(categoryName(d, p().categoryId)).toBe('Chưa phân loại');
  });
});
