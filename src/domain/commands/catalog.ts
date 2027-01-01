import { z } from 'zod';
import type { Database, Product, Variant } from '../types';
import { categoriesFor, deleteCategory, deleteIndustry, saveCategory, saveIndustry } from '../catalog';
import { uid } from '../../lib/id';
import { adjustStock } from '../actions';
import { audit, cmd, ensure, find, id, image, images, money, optId, optTxt, txt } from './core';

const uniqueSku = (db: Database, sku: string, exceptProduct?: string, exceptVariant?: string) => {
  const s = sku.trim().toLowerCase();
  ensure(s, 'Nhập mã SKU.');
  const gone = new Set(db.products.filter((p) => p.deletedAt).map((p) => p.id));
  ensure(!db.products.some((p) => p.id !== exceptProduct && !gone.has(p.id) && p.sku.toLowerCase() === s) && !db.variants.some((v) => v.id !== exceptVariant && !gone.has(v.productId) && v.sku.toLowerCase() === s), `Mã SKU "${sku.trim()}" đã được dùng.`);
};
const attrKey = (a: Record<string, string>) => JSON.stringify(Object.entries(a).map(([k, x]) => [k, x.toLowerCase()]).sort());
const nameOf = (list: { id: string; name: string }[], x: string) => list.find((i) => i.id === x)?.name ?? '';

export const catalogCommands = {
  'product.save': cmd((a) => (a.id ? 'products.update' : 'products.create'), z.object({
    id: optId, sku: txt(60), name: txt(200), categoryId: txt(100), brandId: optId, unit: txt(40), costPrice: money, price: money, industry: id, description: txt(5000), volume: optTxt(200), ingredients: optTxt(2000),
    expiryRequired: z.boolean(), shelfLife: optTxt(100), status: z.enum(['active', 'hidden']), isService: z.boolean(), minStock: money, barcode: optTxt(60),
  }), (db, c, { id: pid, ...a }) => {
    ensure(a.name.trim() && a.sku.trim(), 'Nhập tên và mã SKU.');
    if (a.categoryId) find(db.categories, a.categoryId, 'danh mục');
    if (a.brandId) find(db.brands, a.brandId, 'thương hiệu');
    find(db.industries, a.industry, 'ngành hàng');
    uniqueSku(db, a.sku, pid);
    const old = pid ? find(db.products.filter((p) => !p.deletedAt), pid, 'sản phẩm') : undefined;
    const costPrice = c.can('products', 'view_cost') ? a.costPrice : old?.costPrice ?? 0;
    const fields = { ...a, sku: a.sku.trim(), name: a.name.trim(), costPrice, updatedAt: c.now };
    if (old) {
      if (old.price !== a.price) audit(db, c, 'update', 'price', old.id, `Đổi giá ${old.name}: ${old.price.toLocaleString('vi-VN')} → ${a.price.toLocaleString('vi-VN')} ₫`);
      Object.assign(old, fields, { barcode: a.barcode ?? old.barcode });
      audit(db, c, 'update', 'product', old.id, `Sửa sản phẩm ${old.name}`);
      return { id: old.id };
    }
    const n = db.products.length + 1;
    const p: Product = { ...fields, id: uid('p'), barcode: a.barcode ?? `8934${String(700000 + n).slice(0, 6)}${n % 10}`, agentPrice: Math.round(a.price * 0.9), vipPrice: Math.round(a.price * 0.95), taxRate: db.settings.taxRate, hasVariants: false, tags: [], createdAt: c.now, createdBy: c.userId };
    db.products.push(p);
    audit(db, c, 'create', 'product', p.id, `Tạo sản phẩm ${p.name} (${p.sku})`);
    return { id: p.id };
  }),
  'product.toggle': cmd('products.delete', z.object({ id }), (db, c, a) => {
    const p = find(db.products, a.id, 'sản phẩm');
    ensure(!p.deletedAt, 'Sản phẩm đã xóa.');
    p.status = p.status === 'active' ? 'hidden' : 'active'; p.updatedAt = c.now;
    audit(db, c, 'update', 'product', p.id, `${p.status === 'hidden' ? 'Ẩn' : 'Mở lại'} sản phẩm ${p.name}`);
  }),
  /** Sản phẩm chưa phát sinh gì thì xóa hẳn. Đã nằm trong đơn, phiếu cũ thì chỉ ẩn khỏi mọi nơi để lịch sử và báo cáo còn đúng. */
  'product.delete': cmd('products.delete', z.object({ id }), (db, c, a) => {
    const p = find(db.products, a.id, 'sản phẩm');
    ensure(!p.deletedAt, 'Sản phẩm này đã xóa rồi.');
    const has = (lines: { productId?: string }[]) => lines.some((l) => l.productId === p.id);
    const open = [
      ...db.orders.filter((o) => !o.stockDeducted && ['draft', 'pending_payment', 'paid', 'processing'].includes(o.status) && has(o.lines)),
      ...db.bookings.filter((b) => !b.orderId && b.status !== 'completed' && b.status !== 'cancelled' && has(b.items)),
      ...db.purchases.filter((x) => (x.status === 'draft' || x.status === 'ordered') && has(x.lines)),
    ].map((x) => x.code);
    ensure(!open.length, `Sản phẩm đang nằm trong ${open.slice(0, 3).join(', ')}${open.length > 3 ? ` và ${open.length - 3} phiếu khác` : ''} chưa xong. Hoàn tất hoặc hủy trước khi xóa.`);
    const used = db.orders.some((o) => has(o.lines)) || db.bookings.some((b) => has(b.items)) || db.purchases.some((x) => has(x.lines)) || db.supplierReturns.some((x) => has(x.lines)) || db.transfers.some((x) => has(x.lines)) || db.adjustments.some((x) => has(x.lines)) || db.movements.some((m) => m.productId === p.id && m.type !== 'opening');
    if (used) {
      for (const s of db.stockLevels.filter((x) => x.productId === p.id && x.quantity > 0)) adjustStock(db, { productId: p.id, variantId: s.variantId, warehouseId: s.warehouseId, delta: -s.quantity, type: 'adjust', userId: c.userId, reason: `Xóa sản phẩm ${p.sku}`, at: c.now });
      db.stockLots = db.stockLots.filter((l) => l.productId !== p.id);
      p.deletedAt = c.now; p.status = 'hidden'; p.updatedAt = c.now;
    } else {
      db.products = db.products.filter((x) => x.id !== p.id);
      db.variants = db.variants.filter((x) => x.productId !== p.id);
      db.stockLevels = db.stockLevels.filter((x) => x.productId !== p.id);
      db.stockLots = db.stockLots.filter((x) => x.productId !== p.id);
      db.movements = db.movements.filter((x) => x.productId !== p.id);
    }
    audit(db, c, 'delete', 'product', p.id, `Xóa sản phẩm ${p.name} (${p.sku})`);
  }),
  'product.images': cmd('products.update', z.object({ id, images, main: image.optional() }), (db, c, a) => {
    const p = find(db.products, a.id, 'sản phẩm');
    p.images = a.images; p.image = a.main && a.images.includes(a.main) ? a.main : a.images[0]; p.updatedAt = c.now;
    audit(db, c, 'update', 'product', p.id, `Cập nhật ảnh sản phẩm: ${p.name}`);
  }),
  'product.import': cmd(['products.export', 'products.create'], z.object({ rows: z.array(z.object({ name: txt(200), sku: txt(60), price: money, cost: money, unit: txt(40), industry: txt(120) })).min(1).max(2000) }), (db, c, a) => {
    a.rows.forEach((row, i) => {
      const industry = db.industries.find((k) => k.name.toLowerCase() === row.industry.toLowerCase() || k.id === row.industry)?.id ?? db.settings.industry;
      const sku = row.sku.trim() || `IMP-${String(db.products.length + 1).padStart(4, '0')}`;
      ensure(row.name.trim(), `Dòng ${i + 1} thiếu tên sản phẩm.`);
      uniqueSku(db, sku);
      db.products.push({ id: uid('p'), sku, barcode: '', name: row.name.trim(), description: '', categoryId: categoriesFor(db, industry)[0]?.id ?? '', industry, unit: row.unit || 'Cái', costPrice: row.cost, price: row.price, taxRate: db.settings.taxRate, status: 'active', hasVariants: false, minStock: 10, tags: ['nhập file'], createdAt: c.now, updatedAt: c.now, createdBy: c.userId });
    });
    audit(db, c, 'import', 'product', undefined, `Nhập ${a.rows.length} sản phẩm từ CSV`);
  }),
  'variant.save': cmd('products.update', z.object({ id: optId, productId: id, size: txt(40), color: txt(60), sku: txt(60), price: money, costPrice: money, status: z.enum(['active', 'hidden']), image: image.optional() }), (db, c, a) => {
    const p = find(db.products, a.productId, 'sản phẩm');
    const old = a.id ? find(db.variants, a.id, 'biến thể') : undefined;
    ensure(!old || old.productId === p.id, 'Biến thể không thuộc sản phẩm này.');
    const siblings = db.variants.filter((v) => v.productId === p.id);
    const others = Object.entries(old?.attributes ?? {}).filter(([k]) => k !== 'Kích cỡ' && k !== 'Màu sắc');
    const attributes: Record<string, string> = { ...(a.size.trim() ? { 'Kích cỡ': a.size.trim() } : {}), ...(a.color.trim() ? { 'Màu sắc': a.color.trim() } : {}), ...Object.fromEntries(others) };
    ensure(Object.keys(attributes).length, 'Nhập size hoặc màu.');
    ensure(!siblings.some((v) => v.id !== old?.id && attrKey(v.attributes) === attrKey(attributes)), 'Biến thể size, màu này đã có.');
    uniqueSku(db, a.sku, undefined, old?.id);
    const next: Variant = {
      ...old, id: old?.id ?? uid('v'), productId: p.id, sku: a.sku.trim(), barcode: old?.barcode ?? `8935${String(Date.now()).slice(-9)}`, attributes,
      label: old && attrKey(old.attributes) === attrKey(attributes) ? old.label : [a.color.trim(), a.size.trim(), ...others.map(([, x]) => x)].filter(Boolean).join(' / '),
      price: a.price, costPrice: c.can('products', 'view_cost') ? a.costPrice : old?.costPrice ?? p.costPrice, agentPrice: Math.round(a.price * 0.9), vipPrice: Math.round(a.price * 0.95), status: a.status, sortOrder: old?.sortOrder ?? siblings.length, image: a.image,
    };
    if (old) db.variants[db.variants.indexOf(old)] = next; else db.variants.push(next);
    p.hasVariants = true;
    // Biến thể đầu tiên nhận toàn bộ tồn đang ghi ở sản phẩm gốc
    if (!old && !siblings.length) {
      for (const s of db.stockLevels) if (s.productId === p.id && !s.variantId) s.variantId = next.id;
      for (const s of db.stockLots) if (s.productId === p.id && !s.variantId) s.variantId = next.id;
    }
    audit(db, c, old ? 'update' : 'create', 'product', p.id, `${old ? 'Sửa' : 'Thêm'} biến thể ${next.label}: ${p.name}`);
  }),

  'industry.save': cmd('admin.update', z.object({ id: optId, name: txt(120), description: txt(500), unit: txt(40), trackBatch: z.boolean() }), (db, c, a) => { saveIndustry(db, a); audit(db, c, a.id ? 'update' : 'create', 'settings', a.id, `${a.id ? 'Sửa' : 'Thêm'} ngành hàng ${a.name.trim()}`); }),
  'industry.delete': cmd('admin.update', z.object({ id, moveTo: optId }), (db, c, a) => { const n = nameOf(db.industries, a.id); deleteIndustry(db, a.id, a.moveTo); audit(db, c, 'delete', 'settings', a.id, `Xóa ngành hàng ${n}`); }),
  'category.save': cmd('admin.update', z.object({ id: optId, name: txt(120), industry: optId, description: txt(500) }), (db, c, a) => { saveCategory(db, a); audit(db, c, a.id ? 'update' : 'create', 'settings', a.id, `${a.id ? 'Sửa' : 'Thêm'} danh mục ${a.name.trim()}`); }),
  'category.delete': cmd('admin.update', z.object({ id, moveTo: optId }), (db, c, a) => { const n = nameOf(db.categories, a.id); deleteCategory(db, a.id, a.moveTo); audit(db, c, 'delete', 'settings', a.id, `Xóa danh mục ${n}`); }),
};
