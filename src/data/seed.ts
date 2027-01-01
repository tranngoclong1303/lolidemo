import type { Database, Booking, OrderLine, ReturnRecord, OrderEvent, PurchaseLine } from '../domain/types';
import { INDUSTRIES } from '../domain/rules';
import { defaultPermissionSets } from '../domain/permissions';
import { emptyRental, seedRental } from './rentalSeed';

/**
 * Sinh toàn bộ dữ liệu demo tiếng Việt, nhất quán trên nhiều ngành hàng.
 * Toàn bộ tính toán đều quy về ngày "hôm nay" = settings.demoDate để biểu đồ luôn có dữ liệu.
 */
export function createSeedDatabase(demoDate: string): Database {
  const db = emptyDb(demoDate);
  seedUsers(db);
  seedCatalog(db);
  seedStock(db);
  seedCustomers(db);
  seedSuppliers(db);
  seedOrders(db);
  seedBookings(db);
  seedPurchases(db);
  seedVouchers(db);
  seedIntegrations(db);
  seedRental(db);
  return db;
}

export function emptyDb(demoDate: string): Database {
  return {
    meta: { version: 3, seededAt: new Date().toISOString(), demoDate, lastAction: 'Seed dữ liệu demo' },
    settings: {
      storeName: 'Nhà thuốc & Shop Quốc An',
      storeLegalName: 'Cửa hàng Nhịp (demo)',
      taxCode: '0312345678',
      phone: '0901234567',
      address: '123 Nguyễn Trãi, Q.1, TP.HCM',
      industry: 'pharmacy',
      currency: 'VND',
      priceDecimals: 0,
      taxEnabled: true,
      taxRate: 8,
      taxExclusive: true,
      enableLoyalty: true,
      enableExpiryTracking: true,
      requireBatchForExpiry: true,
      lowStockThreshold: 10,
      expiryWarningDays: 30,
      bookingModes: { hold: true, service: true, delivery: true },
      invoiceFooter: 'Cảm ơn quý khách — hẹn gặp lại!',
      invoicePaper: 'a5',
      demoDate,
      dataVersion: 3,
    },
    branches: [],
    warehouses: [],
    roles: [],
    users: [],
    industries: structuredClone(Object.values(INDUSTRIES)),
    categories: [],
    brands: [],
    attributes: [],
    products: [],
    variants: [],
    stockLevels: [],
    stockLots: [],
    movements: [],
    customers: [],
    customerGroups: [],
    suppliers: [],
    paymentMethods: [],
    orders: [],
    bookings: [],
    purchases: [],
    supplierReturns: [],
    transfers: [],
    adjustments: [],
    vouchers: [],
    rental: emptyRental(demoDate),
    auditLogs: [],
    integrations: [],
    counters: {},
  };
}

// ---------- Người dùng & vai trò ----------
const ROLES = [
  { id: 'role_admin', name: 'Chủ shop', description: 'Toàn quyền cấu hình, nhân viên, báo cáo và dữ liệu của shop.', key: 'admin' as const },
  { id: 'role_manager', name: 'Quản lý', description: 'Vận hành bán hàng, kho, khách; xem báo cáo và chi phí.', key: 'manager' as const },
  { id: 'role_sales', name: 'Nhân viên', description: 'Tạo đơn, xem thông tin cần thiết. Không xem lợi nhuận/chi phí.', key: 'sales' as const },
];

/** Phần mọi shop đều cần: vai trò, phương thức thanh toán, nhóm khách. */
export function seedBasics(db: Database) {
  const perm = defaultPermissionSets();
  db.roles = ROLES.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    builtIn: true,
    permissions: perm[r.key],
  }));
  db.paymentMethods = [
    { id: 'cash', name: 'Tiền mặt', code: 'TM', active: true, isDefault: true },
    { id: 'transfer', name: 'Chuyển khoản', code: 'CK', active: true },
    { id: 'card', name: 'Thẻ / QR', code: 'QR', active: true },
    { id: 'wallet', name: 'Ví điện tử', code: 'VD', active: true },
    { id: 'custom', name: 'Khác (ghi chú)', code: 'KH', active: true, note: 'Dùng cho phương thức tùy chỉnh, ghi chú bắt buộc.' },
  ];
  db.customerGroups = [
    { id: 'cg_vip', name: 'Khách VIP', color: '#1D63D8', discountPercent: 5 },
    { id: 'cg_agent', name: 'Đại lý / CTV', color: '#0B8A78', discountPercent: 12 },
    { id: 'cg_new', name: 'Khách mới', color: '#5A6B86' },
  ];
}

function seedUsers(db: Database) {
  seedBasics(db);
  db.branches = [
    { id: 'br_main', code: 'CN01', name: 'Chi nhánh Nguyễn Trãi', address: '123 Nguyễn Trãi, Q.1, TP.HCM', phone: '0901234567', active: true },
    { id: 'br_thuduc', code: 'CN02', name: 'Chi nhánh Thủ Đức', address: '45 Võ Văn Ngân, TP.Thủ Đức, TP.HCM', phone: '0901234568', active: true },
  ];
  db.warehouses = [
    { id: 'wh_main', branchId: 'br_main', code: 'KHO01', name: 'Kho chính', isDefault: true },
    { id: 'wh_td', branchId: 'br_thuduc', code: 'KHO02', name: 'Kho Thủ Đức', isDefault: true },
    { id: 'wh_quar', branchId: 'br_main', code: 'KHO03', name: 'Kho chờ trả NCC', isDefault: false },
  ];
  db.users = [
    { id: 'u_owner', name: 'Phạm Quốc An', email: 'owner@nhip.demo', phone: '0901234567', roleId: 'role_admin', branchIds: ['br_main', 'br_thuduc'], active: true, initials: 'QA', color: '#1D63D8' },
    { id: 'u_manager', name: 'Lê Thị Hồng', email: 'hong@nhip.demo', phone: '0901234569', roleId: 'role_manager', branchIds: ['br_main', 'br_thuduc'], active: true, initials: 'LH', color: '#0B8A78' },
    { id: 'u_sales1', name: 'Nguyễn Minh Tuấn', email: 'tuan@nhip.demo', phone: '0901234570', roleId: 'role_sales', branchIds: ['br_main'], active: true, initials: 'MT', color: '#B0690E' },
    { id: 'u_sales2', name: 'Trần Ngọc Lan', email: 'lan@nhip.demo', phone: '0901234571', roleId: 'role_sales', branchIds: ['br_thuduc'], active: true, initials: 'NL', color: '#8A4FB3' },
  ];

}

// ---------- Danh mục & sản phẩm ----------
interface SeedProduct {
  sku: string; name: string; cat: string; brand: string; unit: string; cost: number; price: number;
  industry: 'pharmacy' | 'cosmetics' | 'fashion' | 'accessories';
  volume?: string; ingredients?: string; expiryRequired?: boolean; shelfLife?: string;
  variants?: { label: string; attrs: Record<string, string>; cost: number; price: number }[];
  minStock?: number; tags?: string[];
}

function seedCatalog(db: Database) {
  db.categories = [
    { id: 'cat_vitamin', name: 'Vitamin & khoáng chất', industry: 'pharmacy' },
    { id: 'cat_tpbs', name: 'Thực phẩm bổ sung', industry: 'pharmacy' },
    { id: 'cat_yte', name: 'Sản phẩm y tế', industry: 'pharmacy' },
    { id: 'cat_duocmypham', name: 'Dược mỹ phẩm', industry: 'pharmacy' },
    { id: 'cat_skincare', name: 'Chăm sóc da', industry: 'cosmetics' },
    { id: 'cat_trangdiem', name: 'Trang điểm', industry: 'cosmetics' },
    { id: 'cat_aonu', name: 'Áo nữ', industry: 'fashion' },
    { id: 'cat_aonam', name: 'Áo nam', industry: 'fashion' },
    { id: 'cat_tui', name: 'Túi xách', industry: 'accessories' },
  ];
  db.brands = [
    { id: 'brand_dh', name: 'DeHa Pharma', country: 'Việt Nam' },
    { id: 'brand_ab', name: 'Amber Beauty', country: 'Hàn Quốc' },
    { id: 'brand_mt', name: 'Maison Túi', country: 'Việt Nam' },
    { id: 'brand_ln', name: 'Linen & Co', country: 'Việt Nam' },
    { id: 'brand_vn', name: 'Việt Sinh', country: 'Việt Nam' },
  ];
  db.attributes = [
    { id: 'attr_size', name: 'Kích cỡ', values: ['S', 'M', 'L', 'XL'] },
    { id: 'attr_color', name: 'Màu sắc', values: ['Trắng', 'Đen', 'Be', 'Xanh dương'] },
    { id: 'attr_ml', name: 'Dung tích', values: ['30ml', '50ml', '100ml'] },
    { id: 'attr_flavor', name: 'Hương vị', values: ['Cam', 'Chanh', 'Không hương liệu'] },
  ];

  const prods: SeedProduct[] = [
    { sku: 'VT-VC-100', name: 'Viên uống Vitamin C 1000mg DeHa', cat: 'cat_vitamin', brand: 'brand_dh', unit: 'Hộp', cost: 45000, price: 79000, industry: 'pharmacy', volume: '10 vỉ x 10 viên', ingredients: 'Ascorbic acid 1000mg, Rosehips', expiryRequired: true, shelfLife: '36 tháng', minStock: 20, tags: ['bán chạy'] },
    { sku: 'VT-VC-500', name: 'Viên nhai Vitamin C 500mg (hương cam)', cat: 'cat_vitamin', brand: 'brand_dh', unit: 'Hộp', cost: 28000, price: 48000, industry: 'pharmacy', volume: '60 viên nhai', ingredients: 'Sodium ascorbate 500mg', expiryRequired: true, shelfLife: '36 tháng', minStock: 20, variants: [
      { label: 'Hương cam', attrs: { 'Hương vị': 'Cam' }, cost: 28000, price: 48000 },
      { label: 'Không hương liệu', attrs: { 'Hương vị': 'Không hương liệu' }, cost: 28000, price: 48000 },
    ] },
    { sku: 'OM-3-60', name: 'Viên cá Omega-3 Việt Sinh', cat: 'cat_tpbs', brand: 'brand_vn', unit: 'Chai', cost: 120000, price: 185000, industry: 'pharmacy', volume: '60 viên nang mềm', ingredients: 'Fish oil 1000mg (EPA 180mg, DHA 120mg)', expiryRequired: true, shelfLife: '24 tháng', minStock: 10 },
    { sku: 'KM-KL-30', name: 'Kẽm glutinate Việt Sinh', cat: 'cat_tpbs', brand: 'brand_vn', unit: 'Hộp', cost: 62000, price: 96000, industry: 'pharmacy', volume: '30 viên', ingredients: 'Zinc glutinate 25mg', expiryRequired: true, shelfLife: '36 tháng', minStock: 10 },
    { sku: 'YT-KT-50', name: 'Kít sơ cứu mini', cat: 'cat_yte', brand: 'brand_dh', unit: 'Bộ', cost: 85000, price: 135000, industry: 'pharmacy', volume: 'Bộ 50 chi tiết', minStock: 5 },
    { sku: 'YT-KN-5', name: 'Khẩu trang y tế 5 lớp (hộp 50)', cat: 'cat_yte', brand: 'brand_vn', unit: 'Hộp', cost: 32000, price: 55000, industry: 'pharmacy', volume: '50 chiếc', minStock: 30, tags: ['bán chạy'] },
    { sku: 'DM-SRM-50', name: 'Sữa rửa mặt dịu nhẹ Amber', cat: 'cat_duocmypham', brand: 'brand_ab', unit: 'Tuýp', cost: 98000, price: 165000, industry: 'cosmetics', volume: '150ml', ingredients: 'Centella, Niacinamide 2%', expiryRequired: true, shelfLife: '30 tháng', minStock: 8, variants: [
      { label: '150ml', attrs: { 'Dung tích': '150ml' }, cost: 98000, price: 165000 },
      { label: '80ml (du lịch)', attrs: { 'Dung tích': '80ml' }, cost: 62000, price: 105000 },
    ] },
    { sku: 'SK-NS-30', name: 'Nước sơn dưỡng da Amber Beauty', cat: 'cat_skincare', brand: 'brand_ab', unit: 'Chai', cost: 210000, price: 349000, industry: 'cosmetics', volume: '30ml', ingredients: 'Peptide, Hyaluronic acid', expiryRequired: true, shelfLife: '36 tháng', minStock: 5, tags: ['mới'] },
    { sku: 'SK-KC-40', name: 'Kem chống nắng hoá lý SPF50+ PA++++', cat: 'cat_skincare', brand: 'brand_ab', unit: 'Tuýp', cost: 175000, price: 289000, industry: 'cosmetics', volume: '40ml', ingredients: 'Uvinul A Plus, Tinosorb S', expiryRequired: true, shelfLife: '30 tháng', minStock: 8, tags: ['bán chạy'] },
    { sku: 'SK-KN-15', name: 'Kem nền LiQuid Amber (15 màu)', cat: 'cat_trangdiem', brand: 'brand_ab', unit: 'Chai', cost: 145000, price: 235000, industry: 'cosmetics', volume: '30ml', ingredients: 'Titanium dioxide, Squalane', expiryRequired: true, shelfLife: '24 tháng', minStock: 4, variants: [
      { label: 'Tông 01 – Sáng', attrs: { 'Phân loại': 'Tông 01' }, cost: 145000, price: 235000 },
      { label: 'Tông 02 – Trung bình', attrs: { 'Phân loại': 'Tông 02' }, cost: 145000, price: 235000 },
      { label: 'Tông 03 – Nâu ấm', attrs: { 'Phân loại': 'Tông 03' }, cost: 145000, price: 235000 },
    ] },
    { sku: 'AO-SS-TS', name: 'Áo sơ mi lụa cách điệu Linen', cat: 'cat_aonu', brand: 'brand_ln', unit: 'Cái', cost: 165000, price: 329000, industry: 'fashion', minStock: 4, variants: [
      { label: 'Be / S', attrs: { 'Màu sắc': 'Be', 'Kích cỡ': 'S' }, cost: 165000, price: 329000 },
      { label: 'Be / M', attrs: { 'Màu sắc': 'Be', 'Kích cỡ': 'M' }, cost: 165000, price: 329000 },
      { label: 'Be / L', attrs: { 'Màu sắc': 'Be', 'Kích cỡ': 'L' }, cost: 165000, price: 329000 },
      { label: 'Đen / S', attrs: { 'Màu sắc': 'Đen', 'Kích cỡ': 'S' }, cost: 165000, price: 329000 },
      { label: 'Đen / M', attrs: { 'Màu sắc': 'Đen', 'Kích cỡ': 'M' }, cost: 165000, price: 329000 },
    ] },
    { sku: 'AO-PO-UN', name: 'Áo polo pique unisex Linen', cat: 'cat_aonam', brand: 'brand_ln', unit: 'Cái', cost: 135000, price: 269000, industry: 'fashion', minStock: 4, variants: [
      { label: 'Xanh dương / M', attrs: { 'Màu sắc': 'Xanh dương', 'Kích cỡ': 'M' }, cost: 135000, price: 269000 },
      { label: 'Xanh dương / L', attrs: { 'Màu sắc': 'Xanh dương', 'Kích cỡ': 'L' }, cost: 135000, price: 269000 },
      { label: 'Trắng / M', attrs: { 'Màu sắc': 'Trắng', 'Kích cỡ': 'M' }, cost: 135000, price: 269000 },
    ] },
    { sku: 'TUI-ML-01', name: 'Túi đềfila da tổng hợp Maison', cat: 'cat_tui', brand: 'brand_mt', unit: 'Cái', cost: 385000, price: 690000, industry: 'accessories', minStock: 3, variants: [
      { label: 'Đen', attrs: { 'Màu sắc': 'Đen' }, cost: 385000, price: 690000 },
      { label: 'Nâu caramel', attrs: { 'Màu sắc': 'Be' }, cost: 385000, price: 690000 },
    ] },
    { sku: 'DV-KT-KG', name: 'Dịch vụ kiểm tra sức khoẻ nhanh', cat: 'cat_yte', brand: 'brand_dh', unit: 'Lượt', cost: 0, price: 120000, industry: 'pharmacy', minStock: 0, tags: ['dịch vụ'] },
  ];

  let n = 0;
  for (const s of prods) {
    n += 1;
    const id = `p_${n}`;
    const industry = INDUSTRIES[s.industry];
    db.products.push({
      id, sku: s.sku, barcode: `8934${String(500000 + n).slice(0, 6)}${n % 10}`,
      name: s.name, description: `${s.name} — ${industry.description}`,
      categoryId: s.cat, brandId: s.brand, industry: s.industry, unit: s.unit,
      costPrice: s.cost, price: s.price,
      agentPrice: Math.round(s.price * 0.9), vipPrice: Math.round(s.price * 0.95),
      taxRate: 8, status: 'active', hasVariants: Boolean(s.variants?.length),
      isService: Boolean(s.tags?.includes('dịch vụ')),
      minStock: s.minStock,
      tags: s.tags ?? [],
      createdAt: `${db.settings.demoDate.slice(0, 4)}-01-05T09:00:00`,
      updatedAt: db.settings.demoDate + 'T08:00:00',
      createdBy: 'u_owner',
      volume: s.volume, ingredients: s.ingredients,
      expiryRequired: s.expiryRequired, shelfLife: s.shelfLife,
    });
    if (s.variants?.length) {
      let vi = 0;
      for (const v of s.variants) {
        vi += 1;
        db.variants.push({
          id: `v_${n}_${vi}`, productId: id, sku: `${s.sku}-${String(vi).padStart(2, '0')}`,
          barcode: `8934${String(600000 + n * 10 + vi).slice(0, 6)}${vi % 10}`,
          label: v.label, attributes: v.attrs, costPrice: v.cost, price: v.price,
          agentPrice: Math.round(v.price * 0.9), vipPrice: Math.round(v.price * 0.95),
          status: 'active', sortOrder: vi,
        });
      }
    }
  }
  // Gán một vài danh mục hệ thống dùng chung cho filter
  db.categories.push({ id: 'cat_all', name: 'Tất cả ngành hàng' });
}

function seedStock(db: Database) {
  const demo = db.settings.demoDate;
  const addStock = (productId: string, variantId: string | undefined, warehouseId: string, qty: number, cost: number, minStock?: number) => {
    db.stockLevels.push({ productId, variantId, warehouseId, quantity: qty, minStock, updatedAt: `${demo}T07:30:00` });
    db.movements.push({
      id: `mv_open_${db.movements.length + 1}`, type: 'opening', warehouseId, productId, variantId,
      quantity: qty, unitCost: cost, refType: 'opening', userId: 'u_owner',
      createdAt: '2025-12-20T08:00:00', balanceAfter: qty,
    });
  };
  // Tồn kho theo từng SKU — một số chủ động để thấp để cảnh báo
  const stockPlan: { sku: string; vIdx?: number; main: number; td?: number; min?: number }[] = [
    { sku: 'VT-VC-100', main: 180, td: 60, min: 20 },
    { sku: 'VT-VC-500', vIdx: 1, main: 90, td: 30, min: 15 },
    { sku: 'VT-VC-500', vIdx: 2, main: 9, td: 0, min: 15 }, // thấp -> cảnh báo
    { sku: 'OM-3-60', main: 45, td: 12, min: 10 },
    { sku: 'KM-KL-30', main: 38, td: 8, min: 10 },
    { sku: 'YT-KT-50', main: 12, td: 4, min: 5 },
    { sku: 'YT-KN-5', main: 6, td: 2, min: 30 }, // thấp -> cảnh báo
    { sku: 'DM-SRM-50', vIdx: 1, main: 24, td: 9, min: 8 },
    { sku: 'DM-SRM-50', vIdx: 2, main: 5, td: 2, min: 8 },
    { sku: 'SK-NS-30', main: 18, td: 6, min: 5 },
    { sku: 'SK-KC-40', main: 31, td: 11, min: 8 },
    { sku: 'SK-KN-15', vIdx: 1, main: 14, td: 5, min: 4 },
    { sku: 'SK-KN-15', vIdx: 2, main: 0, td: 3, min: 4 }, // hết hàng ở kho chính
    { sku: 'SK-KN-15', vIdx: 3, main: 8, td: 4, min: 4 },
    { sku: 'AO-SS-TS', vIdx: 1, main: 6, td: 2, min: 4 },
    { sku: 'AO-SS-TS', vIdx: 2, main: 8, td: 3, min: 4 },
    { sku: 'AO-SS-TS', vIdx: 3, main: 5, td: 1, min: 4 },
    { sku: 'AO-SS-TS', vIdx: 4, main: 3, td: 2, min: 4 }, // thấp
    { sku: 'AO-SS-TS', vIdx: 5, main: 7, td: 2, min: 4 },
    { sku: 'AO-PO-UN', vIdx: 1, main: 9, td: 3, min: 4 },
    { sku: 'AO-PO-UN', vIdx: 2, main: 6, td: 2, min: 4 },
    { sku: 'AO-PO-UN', vIdx: 3, main: 4, td: 1, min: 4 },
    { sku: 'TUI-ML-01', vIdx: 1, main: 10, td: 4, min: 3 },
    { sku: 'TUI-ML-01', vIdx: 2, main: 0, td: 1, min: 3 }, // hết ở kho chính
  ];
  for (const sp of stockPlan) {
    const p = db.products.find((x) => x.sku === sp.sku);
    if (!p) continue;
    let variantId: string | undefined;
    if (sp.vIdx) {
      const v = db.variants.find((x) => x.productId === p.id && x.sortOrder === sp.vIdx);
      variantId = v?.id;
    }
    if (sp.main >= 0) addStock(p.id, variantId, 'wh_main', sp.main, p.costPrice, sp.min);
    if (sp.td !== undefined) addStock(p.id, variantId, 'wh_td', sp.td, p.costPrice, sp.min);
  }
  // Lô & hạn dùng cho sản phẩm có theo dõi hạn
  const lotPlan = [
    { sku: 'VT-VC-100', lots: [{ lot: 'VC25A', qty: 120, exp: 240 }, { lot: 'VC24B', qty: 60, exp: 12 }, { lot: 'VC24C', qty: 18, exp: -6 }] },
    { sku: 'VT-VC-500', vIdx: 1, lots: [{ lot: 'VCN25A', qty: 70, exp: 200 }, { lot: 'VCN25B', qty: 20, exp: 25 }] },
    { sku: 'OM-3-60', lots: [{ lot: 'OM25A', qty: 45, exp: 380 }, { lot: 'OM24X', qty: 12, exp: 9 }] },
    { sku: 'DM-SRM-50', vIdx: 1, lots: [{ lot: 'SRM25A', qty: 24, exp: 500 }] },
    { sku: 'DM-SRM-50', vIdx: 2, lots: [{ lot: 'SRM24D', qty: 5, exp: 22 }] },
    { sku: 'SK-KC-40', lots: [{ lot: 'KCN25A', qty: 31, exp: 420 }] },
  ];
  for (const lp of lotPlan) {
    const p = db.products.find((x) => x.sku === lp.sku);
    if (!p) continue;
    let variantId: string | undefined;
    if (lp.vIdx) variantId = db.variants.find((x) => x.productId === p.id && x.sortOrder === lp.vIdx)?.id;
    for (const l of lp.lots) {
      const exp = new Date(db.settings.demoDate);
      exp.setDate(exp.getDate() + l.exp);
      db.stockLots.push({
        id: `lot_${lp.sku}_${l.lot}`, productId: p.id, variantId, warehouseId: 'wh_main',
        lotCode: l.lot, expiryDate: exp.toISOString().slice(0, 10), quantity: l.qty,
      });
    }
  }
}

// ---------- Khách hàng & nhà cung cấp ----------
function seedCustomers(db: Database) {
  const demo = db.settings.demoDate;
  const cs: { code: string; name: string; phone: string; email?: string; addr?: string; grp?: string; note?: string; points: number }[] = [
    { code: 'KH001', name: 'Nguyễn Thị Bích Ngân', phone: '0903112233', email: 'ngan.nguyen@example.com', addr: '22 Lê Lợi, Q.1', grp: 'cg_vip', note: 'Khách thân thiết, hay mua vitamin cho cả nhà.', points: 1420 },
    { code: 'KH002', name: 'Trần Văn Hòa', phone: '0938445566', addr: '78 Cách Mạng Tháng Tám, Q.3', grp: 'cg_new', points: 120 },
    { code: 'KH003', name: 'Lê Kim Chi', phone: '0977889900', email: 'kimchi.le@example.com', addr: '9 Phan Xích Long, Phú Nhuận', grp: 'cg_agent', note: 'CTV bán online, thường lấy số lượng lớn.', points: 2100 },
    { code: 'KH004', name: 'Phạm Thu Hà', phone: '0911223344', addr: '302 Nguyễn Văn Cừ, Long Biên', points: 340 },
    { code: 'KH005', name: 'Bệnh xá Hoà Hưng', phone: '02838111222', addr: '11 Hòa Hưng, Q.10', grp: 'cg_agent', note: 'Mua theo tháng, thanh toán chuyển khoản.', points: 980 },
    { code: 'KH006', name: 'Đỗ Hải Yến', phone: '0966554433', email: 'haiyen.do@example.com', addr: '45 Xuân Thuỷ, Cầu Giấy', grp: 'cg_vip', points: 760 },
    { code: 'KH007', name: 'Vũ Trọng Nghĩa', phone: '0909998877', addr: '3 Tô Hiến Thành', points: 60 },
    { code: 'KH008', name: 'Spa An Nhiên', phone: '02839991133', addr: '72 Nguyễn Đình Chiểu, Q.3', grp: 'cg_agent', note: 'Mua mỹ phẩm làm dịch vụ spa.', points: 1650 },
  ];
  let i = 0;
  for (const c of cs) {
    i += 1;
    db.customers.push({
      id: `c_${i}`, code: c.code, name: c.name, phone: c.phone, email: c.email, address: c.addr,
      groupId: c.grp, note: c.note, createdAt: `2025-0${(i % 9) + 1}-1${i}T10:00:00`,
      points: c.points, tier: c.points >= 1500 ? 'Kim cương' : c.points >= 500 ? 'Vàng' : 'Bạc',
      creditLimit: c.grp === 'cg_agent' ? 20_000_000 : 5_000_000, active: true,
    });
  }
  void demo;
}

function seedSuppliers(db: Database) {
  const ss = [
    { code: 'NCC001', name: 'Công ty TNHH DeHa Pharma Việt Nam', contact: 'Trịnh Anh Duy', phone: '02838887766', email: 'duy@dehapharma.vn', addr: 'Số 8 Lô E, KCN Tân Tạo, Bình Tân', tax: '0305566778', note: 'Nhập thuốc, vitamin — công nợ 15 ngày.' },
    { code: 'NCC002', name: 'Amber Beauty Distributor', contact: 'Park Ji-Woo', phone: '02822223344', email: 'jiwoo@amberbeauty.kr', addr: 'Quận 1, TP.HCM (văn phòng đại diện)', tax: '0315566443', note: 'Mỹ phẩm Hàn Quốc, đặt hàng 2 tuần 1 lần.' },
    { code: 'NCC003', name: 'Xưởng may Linen & Co', contact: 'Ngô Thanh Tâm', phone: '02466685544', addr: 'Gia Lâm, Hà Nội', tax: '0106677889' },
    { code: 'NCC004', name: 'Maison Túi (xưởng thủ công)', contact: 'Mai Trâm', phone: '0905551234', addr: 'Bình Thạnh, TP.HCM' },
    { code: 'NCC005', name: 'Việt Sinh JSC', contact: 'Cao Dũng', phone: '02437896541', email: 'dung@vietsinh.vn', addr: 'Cầu Giấy, Hà Nội', tax: '0101239876' },
  ];
  let i = 0;
  for (const s of ss) {
    i += 1;
    db.suppliers.push({ id: `s_${i}`, code: s.code, name: s.name, contactName: s.contact, phone: s.phone, email: s.email, address: s.addr, taxCode: s.tax, note: s.note, active: true });
  }
}

// ---------- Đơn bán hàng ----------
let orderSeq = 0;
function seedOrders(db: Database) {
  const today = db.settings.demoDate;
  const mkDate = (daysAgo: number, h = 10, m = 15): string => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(h, m, 0, 0);
    return d.toISOString().slice(0, 16);
  };
  interface SeedLine { sku: string; vIdx?: number; qty: number; disc?: number; ret?: number }
  interface SeedOrder { d: number; h?: number; cust?: string; status: 'completed' | 'paid' | 'processing' | 'pending_payment' | 'draft' | 'cancelled' | 'returned'; payFull?: boolean; payPart?: number; method?: 'cash' | 'transfer' | 'card' | 'wallet'; branch?: 'br_main' | 'br_thuduc'; lines: SeedLine[]; note?: string; returnAll?: boolean; reason?: string; staff?: string }

  const plans: SeedOrder[] = [
    // 30 ngày trước tới hôm nay — doanh thu tăng dần
    { d: 29, h: 9, cust: 'c_2', status: 'completed', payFull: true, method: 'cash', lines: [{ sku: 'YT-KN-5', qty: 2 }, { sku: 'VT-VC-100', qty: 1 }] },
    { d: 28, h: 15, cust: 'c_3', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'VT-VC-100', qty: 6, disc: 4000 }, { sku: 'OM-3-60', qty: 2 }], note: 'CTV lấy mặt hàng bán online.' },
    { d: 26, h: 11, cust: 'c_1', status: 'completed', payFull: true, method: 'card', lines: [{ sku: 'SK-KC-40', qty: 1 }, { sku: 'DM-SRM-50', vIdx: 1, qty: 1 }] },
    { d: 24, h: 16, status: 'completed', payFull: true, method: 'cash', branch: 'br_thuduc', staff: 'u_sales2', lines: [{ sku: 'VT-VC-500', vIdx: 1, qty: 3 }, { sku: 'KM-KL-30', qty: 1 }] },
    { d: 22, h: 10, cust: 'c_5', status: 'completed', payPart: 2_000_000, method: 'transfer', lines: [{ sku: 'VT-VC-100', qty: 10 }, { sku: 'OM-3-60', qty: 5 }, { sku: 'KM-KL-30', qty: 4 }], note: 'Đơn bệnh xá — còn nợ, hẹn cuối tháng.' },
    { d: 20, h: 14, cust: 'c_4', status: 'completed', payFull: true, method: 'wallet', lines: [{ sku: 'AO-SS-TS', vIdx: 2, qty: 1 }, { sku: 'TUI-ML-01', vIdx: 2, qty: 1 }], note: 'Khách mua qu-choice cho khu du lịch.' },
    { d: 18, h: 9, status: 'completed', payFull: true, method: 'cash', branch: 'br_thuduc', staff: 'u_sales2', lines: [{ sku: 'YT-KT-50', qty: 2 }, { sku: 'YT-KN-5', qty: 5 }] },
    { d: 16, h: 13, cust: 'c_8', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'SK-NS-30', qty: 3 }, { sku: 'SK-KN-15', vIdx: 1, qty: 2 }, { sku: 'SK-KC-40', qty: 4 }], note: 'Spa lấy mỹ phẩm làm dịch vụ.' },
    { d: 14, h: 17, cust: 'c_6', status: 'completed', payFull: true, method: 'card', lines: [{ sku: 'SK-KN-15', vIdx: 2, qty: 1 }, { sku: 'DM-SRM-50', vIdx: 2, qty: 2 }], note: 'Khách mua mỹ phẩm trang điểm.' },
    { d: 12, h: 11, status: 'completed', payFull: true, method: 'cash', lines: [{ sku: 'VT-VC-500', vIdx: 2, qty: 2 }] },
    { d: 11, h: 15, cust: 'c_3', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'AO-PO-UN', vIdx: 1, qty: 2 }, { sku: 'AO-PO-UN', vIdx: 3, qty: 1 }, { sku: 'TUI-ML-01', vIdx: 1, qty: 1 }] },
    { d: 10, h: 10, cust: 'c_7', status: 'returned', payFull: true, method: 'cash', lines: [{ sku: 'SK-KC-40', qty: 1 }, { sku: 'DM-SRM-50', vIdx: 1, qty: 1 }], returnAll: true, reason: 'Khách đổi ý, muốn lấy tông khác.' },
    { d: 9, h: 14, cust: 'c_5', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'YT-KN-5', qty: 10 }, { sku: 'YT-KT-50', qty: 3 }] },
    { d: 8, h: 16, cust: 'c_1', status: 'completed', payFull: true, method: 'card', lines: [{ sku: 'VT-VC-100', qty: 3 }, { sku: 'OM-3-60', qty: 1 }, { sku: 'KM-KL-30', qty: 2 }], note: 'Đơn cho cả nhà.' },
    { d: 7, h: 9, status: 'completed', payFull: true, method: 'cash', branch: 'br_thuduc', staff: 'u_sales2', lines: [{ sku: 'AO-SS-TS', vIdx: 5, qty: 1 }] },
    { d: 6, h: 10, cust: 'c_2', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'SK-NS-30', qty: 1 }, { sku: 'SK-KC-40', qty: 2 }] },
    { d: 6, h: 18, status: 'pending_payment', lines: [{ sku: 'AO-SS-TS', vIdx: 1, qty: 1 }, { sku: 'TUI-ML-01', vIdx: 1, qty: 1 }], note: 'Giữ hàng chờ khách chuyển khoản.' },
    { d: 5, h: 11, cust: 'c_8', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'DM-SRM-50', vIdx: 1, qty: 6 }, { sku: 'SK-KN-15', vIdx: 3, qty: 3 }] },
    { d: 4, h: 15, cust: 'c_4', status: 'completed', payFull: true, method: 'wallet', lines: [{ sku: 'VT-VC-100', qty: 2 }, { sku: 'YT-KN-5', qty: 1 }] },
    { d: 3, h: 9, cust: 'c_3', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'AO-SS-TS', vIdx: 3, qty: 2 }, { sku: 'AO-PO-UN', vIdx: 2, qty: 2 }], note: 'Đại lý lấy size lớn.' },
    { d: 2, h: 10, status: 'completed', payFull: true, method: 'cash', branch: 'br_thuduc', staff: 'u_sales2', lines: [{ sku: 'VT-VC-500', vIdx: 1, qty: 2 }, { sku: 'OM-3-60', qty: 1 }] },
    { d: 2, h: 17, cust: 'c_6', status: 'completed', payFull: true, method: 'card', lines: [{ sku: 'SK-KC-40', qty: 2 }, { sku: 'SK-NS-30', qty: 1 }] },
    { d: 1, h: 9, cust: 'c_5', status: 'processing', payPart: 3_000_000, method: 'transfer', lines: [{ sku: 'VT-VC-100', qty: 8 }, { sku: 'YT-KN-5', qty: 6 }], note: 'Đang soạn hàng cho bệnh xá.' },
    { d: 1, h: 14, cust: 'c_2', status: 'completed', payFull: true, method: 'cash', lines: [{ sku: 'KM-KL-30', qty: 1 }, { sku: 'YT-KN-5', qty: 2 }] },
    { d: 1, h: 19, cust: 'c_1', status: 'completed', payFull: true, method: 'wallet', lines: [{ sku: 'SK-NS-30', qty: 1 }, { sku: 'DM-SRM-50', vIdx: 1, qty: 1 }, { sku: 'SK-KC-40', qty: 1 }] },
    { d: 0, h: 8, cust: 'c_4', status: 'completed', payFull: true, method: 'cash', lines: [{ sku: 'VT-VC-100', qty: 1 }, { sku: 'YT-KN-5', qty: 1 }] },
    { d: 0, h: 11, cust: 'c_8', status: 'completed', payFull: true, method: 'transfer', lines: [{ sku: 'SK-KN-15', vIdx: 1, qty: 2 }, { sku: 'SK-NS-30', qty: 2 }] },
    { d: 0, h: 14, cust: 'c_3', status: 'completed', payPart: 4_000_000, method: 'transfer', lines: [{ sku: 'TUI-ML-01', vIdx: 1, qty: 3 }, { sku: 'AO-PO-UN', vIdx: 1, qty: 4 }], note: 'Đại lý đặt số lượng lớn, còn nợ.' },
    { d: 0, h: 16, status: 'draft', lines: [{ sku: 'VT-VC-100', qty: 1 }], note: 'Nháp — khách đang chọn thêm.' },
    { d: 0, h: 17, cust: 'c_7', status: 'cancelled', lines: [{ sku: 'DM-SRM-50', vIdx: 1, qty: 1 }], note: 'Khách hủy đơn do chọn nhầm sản phẩm.' },
    { d: 0, h: 17, cust: 'c_2', status: 'completed', payFull: true, method: 'cash', lines: [{ sku: 'DV-KT-KG', qty: 1 }] },
  ];

  orderSeq = 0;
  for (const plan of plans) {
    orderSeq += 1;
    const code = `HD${String(1000 + orderSeq)}`;
    const branchId = plan.branch ?? 'br_main';
    const warehouseId = branchId === 'br_main' ? 'wh_main' : 'wh_td';
    const staff = plan.staff ?? 'u_sales1';
    const created = mkDate(plan.d, plan.h ?? 10, 15);
    const lines: OrderLine[] = [];
    let sub = 0;
    let disc = 0;
    for (const sl of plan.lines) {
      const p = db.products.find((x) => x.sku === sl.sku)!;
      const v = sl.vIdx ? db.variants.find((x) => x.productId === p.id && x.sortOrder === sl.vIdx) : undefined;
      const listPrice = v ? v.price : p.price;
      const unit = listPrice - (sl.disc ?? 0);
      const cost = v ? v.costPrice : p.costPrice;
      sub += listPrice * sl.qty;
      if (sl.disc) disc += sl.disc * sl.qty;
      lines.push({
        id: `ol_${code}_${lines.length + 1}`, productId: p.id, variantId: v?.id, sku: v?.sku ?? p.sku,
        name: p.name, label: v?.label, unit: p.unit, quantity: sl.qty, listPrice, unitPrice: unit,
        costPrice: cost, discount: (sl.disc ?? 0) * sl.qty, returnedQty: 0, returnableQty: sl.qty,
        lotId: undefined,
      });
    }
    const taxRate = db.settings.taxEnabled ? (db.settings.taxExclusive ? db.settings.taxRate : -db.settings.taxRate) : 0;
    const base = sub - disc;
    const tax = taxRate > 0 ? Math.round(base * taxRate / 100) : 0;
    const total = base + tax;
    const paidFull = plan.payFull ? total : 0;
    const paid = plan.payPart ?? paidFull;
    const stockDeducted = plan.status === 'completed' || plan.status === 'paid' || plan.status === 'processing' || plan.status === 'returned';
    const returns: ReturnRecord[] = [];
    if (plan.status === 'returned' && plan.returnAll) {
      for (const l of lines) l.returnedQty = l.quantity;
      returns.push({
        id: `ret_${code}_1`, at: mkDate(plan.d, (plan.h ?? 10) + 3, 0), userId: staff, reason: plan.reason ?? 'Khách trả hàng',
        lines: lines.map((l) => ({ lineId: l.id, productId: l.productId, variantId: l.variantId, sku: l.sku, name: l.name, label: l.label, quantity: l.quantity, unitPrice: l.unitPrice, costPrice: l.costPrice })),
        refundMethod: plan.method ?? 'cash', refundAmount: Math.round(total), restock: true, warehouseId,
      });
    }
    const events: OrderEvent[] = [
      { id: `ev_${code}_1`, at: created, userId: staff, type: 'created', text: `Tạo đơn ${code}` },
    ];
    if (paid > 0) {
      events.push({ id: `ev_${code}_2`, at: created, userId: staff, type: 'payment', text: `Thanh toán ${plan.method === 'cash' ? 'tiền mặt' : plan.method === 'transfer' ? 'chuyển khoản' : plan.method === 'card' ? 'thẻ/QR' : 'ví điện tử'}: ${paid.toLocaleString('vi-VN')}₫` });
    }
    if (plan.status === 'completed') events.push({ id: `ev_${code}_3`, at: created, userId: staff, type: 'status', text: 'Hoàn tất đơn' });
    if (plan.status === 'returned') events.push({ id: `ev_${code}_4`, at: mkDate(plan.d, (plan.h ?? 10) + 3, 0), userId: staff, type: 'return', text: `Trả toàn bộ hàng — ${plan.reason}` });
    if (plan.status === 'cancelled') events.push({ id: `ev_${code}_5`, at: created, userId: staff, type: 'status', text: 'Hủy đơn' });
    db.orders.push({
      id: `o_${code}`, code, branchId, warehouseId, customerId: plan.cust,
      customerName: plan.cust ? db.customers.find((c) => c.id === plan.cust)?.name : undefined,
      customerPhone: plan.cust ? db.customers.find((c) => c.id === plan.cust)?.phone : undefined,
      status: plan.status, lines, orderDiscount: 0, discountType: 'amount', discountValue: 0,
      subTotal: sub, taxAmount: tax, taxRate, total, paid, refunded: plan.status === 'returned' ? total : 0,
      createdAt: created, updatedAt: created, createdBy: staff, sellerId: staff,
      note: plan.note, returns, events, stockDeducted, channel: 'counter' as const,
    });
    // Trừ tồn kho khi đơn đã trừ (mô phỏng)
    if (stockDeducted) {
      for (const l of lines) {
        const retQty = l.returnedQty;
        const netQty = l.quantity - retQty;
        void retQty;
        // trừ xuất bán, cộng lại nếu trả hàng restock
        db.movements.push({
          id: `mv_${code}_${l.id}`, type: 'sale', warehouseId, productId: l.productId, variantId: l.variantId,
          quantity: -netQty, refType: 'order', refId: `o_${code}`, userId: staff, createdAt: created,
        });
        if (plan.status === 'returned') {
          db.movements.push({
            id: `mv_ret_${code}_${l.id}`, type: 'sale_return', warehouseId, productId: l.productId, variantId: l.variantId,
            quantity: l.quantity, refType: 'order', refId: `o_${code}`, userId: staff, createdAt: returns[0].at,
          });
        }
      }
    }
  }
}

// ---------- Lịch đặt ----------
function seedBookings(db: Database) {
  const today = db.settings.demoDate;
  const mkDate = (offset: number): string => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  const bs: Partial<Booking>[] = [
    { mode: 'hold', customerId: 'c_2', customerName: 'Nguyễn Thị Bích Ngân', customerPhone: '0903112233', date: mkDate(0), startTime: '15:30', status: 'confirmed', items: [{ id: 'bi1', kind: 'product', productId: 'p_1', name: 'Viên uống Vitamin C 1000mg DeHa', sku: 'VT-VC-100', quantity: 2, price: 79000 }, { id: 'bi2', kind: 'product', productId: 'p_7', name: 'Sữa rửa mặt dịu nhẹ Amber', sku: 'DM-SRM-50', label: '150ml', quantity: 1, price: 165000 }], note: 'Khách đến nhận hàng chiều nay.', deposit: 0, totalEstimate: 323000, paymentStatus: 'unpaid', createdBy: 'u_sales1', staffId: 'u_sales1' },
    { mode: 'service', customerId: 'c_1', customerName: 'Nguyễn Thị Bích Ngân', customerPhone: '0903112233', date: mkDate(1), startTime: '09:00', endTime: '09:30', status: 'deposited', items: [{ id: 'bi3', kind: 'service', name: 'Dịch vụ kiểm tra sức khoẻ nhanh', quantity: 1, price: 120000 }], note: 'Đo huyết áp, đường huyết.', deposit: 50000, totalEstimate: 120000, paymentStatus: 'partial', createdBy: 'u_sales1', staffId: 'u_sales1' },
    { mode: 'delivery', customerId: 'c_5', customerName: 'Bệnh xá Hoà Hưng', customerPhone: '02838111222', date: mkDate(2), startTime: '08:00', endTime: '12:00', status: 'ready', items: [{ id: 'bi4', kind: 'product', productId: 'p_1', name: 'Viên uống Vitamin C 1000mg DeHa', sku: 'VT-VC-100', quantity: 10, price: 79000 }], note: 'Giao trọn bộ đơn tháng.', deposit: 300000, totalEstimate: 790000, paymentStatus: 'partial', createdBy: 'u_manager', staffId: 'u_manager' },
    { mode: 'hold', customerName: 'Đỗ Quang Vinh (khách mới)', customerPhone: '0987654321', date: mkDate(3), startTime: '17:00', status: 'new', items: [{ id: 'bi5', kind: 'product', productId: 'p_11', name: 'Áo sơ mi lụa cách điệu Linen', sku: 'AO-SS-TS', label: 'Be / M', quantity: 1, price: 329000 }], note: 'Giữ size cho khách, hết thứ 6.', deposit: 0, totalEstimate: 329000, paymentStatus: 'unpaid', createdBy: 'u_sales1', staffId: 'u_sales1' },
    { mode: 'service', customerId: 'c_8', customerName: 'Spa An Nhiên', customerPhone: '02839991133', date: mkDate(-1), startTime: '14:00', endTime: '15:30', status: 'completed', items: [{ id: 'bi6', kind: 'service', name: 'Tư vấn liệu trình da', quantity: 1, price: 200000 }], deposit: 200000, totalEstimate: 200000, paymentStatus: 'paid', createdBy: 'u_sales1', staffId: 'u_sales1' },
    { mode: 'delivery', customerId: 'c_6', customerName: 'Đỗ Hải Yến', customerPhone: '0966554433', date: mkDate(-2), startTime: '10:00', endTime: '11:00', status: 'cancelled', items: [{ id: 'bi7', kind: 'product', productId: 'p_9', name: 'Kem chống nắng hoá lý SPF50+', sku: 'SK-KC-40', quantity: 1, price: 289000 }], note: 'Khách hẹn lại.', deposit: 0, totalEstimate: 289000, paymentStatus: 'unpaid', createdBy: 'u_sales2', staffId: 'u_sales2' },
    { mode: 'service', customerId: 'c_4', customerName: 'Phạm Thu Hà', customerPhone: '0911223344', date: mkDate(5), startTime: '16:00', endTime: '16:30', status: 'confirmed', items: [{ id: 'bi8', kind: 'service', name: 'Dịch vụ kiểm tra sức khoẻ nhanh', quantity: 2, price: 120000 }], deposit: 0, totalEstimate: 240000, paymentStatus: 'unpaid', createdBy: 'u_sales1', staffId: 'u_sales1' },
  ];
  let i = 0;
  for (const b of bs) {
    i += 1;
    db.bookings.push({
      id: `bk_${i}`, code: `LD${String(200 + i)}`, mode: b.mode ?? 'hold', branchId: 'br_main',
      customerId: b.customerId, customerName: b.customerName ?? '', customerPhone: b.customerPhone ?? '',
      date: b.date ?? today, startTime: b.startTime ?? '09:00', endTime: b.endTime,
      items: b.items ?? [], note: b.note, status: b.status ?? 'new',
      deposit: b.deposit ?? 0, totalEstimate: b.totalEstimate ?? 0,
      paymentStatus: b.paymentStatus ?? 'unpaid',
      payments: (b.status === 'deposited' || b.status === 'completed') && b.deposit ? [{ id: `bkp_${i}`, at: `${b.date}T10:00`, amount: b.deposit, method: 'cash', userId: b.createdBy ?? 'u_sales1' }] : [],
      createdAt: `${b.date}T08:30`, createdBy: b.createdBy ?? 'u_sales1', staffId: b.staffId,
    });
  }
}

// ---------- Mua hàng ----------
function seedPurchases(db: Database) {
  const today = db.settings.demoDate;
  const mkDate = (daysAgo: number, h = 9): string => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(h, 30, 0, 0);
    return d.toISOString().slice(0, 16);
  };
  const mkLine = (db: Database, sku: string, qty: number, unitCost: number, lotCode?: string, expDays?: number, vIdx?: number): PurchaseLine => {
    const p = db.products.find((x) => x.sku === sku)!;
    const v = vIdx ? db.variants.find((x) => x.productId === p.id && x.sortOrder === vIdx) : undefined;
    let expiryDate: string | undefined;
    if (expDays !== undefined) {
      const d = new Date(today);
      d.setDate(d.getDate() + expDays);
      expiryDate = d.toISOString().slice(0, 10);
    }
    return { id: `pl_${p.id}_${Math.random().toString(36).slice(2, 7)}`, productId: p.id, variantId: v?.id, sku: v?.sku ?? p.sku, name: p.name, label: v?.label, quantity: qty, unitCost, lotCode, expiryDate, receivedQty: qty };
  };

  const po1: PurchaseLine[] = [
    mkLine(db, 'VT-VC-100', 100, 44000, 'VC25D', 300),
    mkLine(db, 'VT-VC-500', 60, 27500, 'VCN25C', 280, 1),
    mkLine(db, 'OM-3-60', 30, 118000, 'OM25B', 400),
  ];
  const po2: PurchaseLine[] = [
    mkLine(db, 'SK-KC-40', 20, 172000, 'KCN25B', 420),
    mkLine(db, 'SK-NS-30', 10, 208000, 'NS25A', 360),
  ];
  const po3: PurchaseLine[] = [
    mkLine(db, 'AO-SS-TS', 10, 162000, undefined, undefined, 2),
    mkLine(db, 'AO-SS-TS', 8, 162000, undefined, undefined, 4),
    mkLine(db, 'AO-PO-UN', 10, 132000, undefined, undefined, 1),
  ];
  const mkPurchase = (id: string, code: string, supplierId: string, warehouseId: string, lines: PurchaseLine[], dAgo: number, status: 'received' | 'ordered' | 'draft', paid: number, note?: string) => {
    const sub = lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);
    const shipping = Math.round(sub * 0.02);
    db.purchases.push({
      id, code, supplierId, branchId: warehouseId === 'wh_main' ? 'br_main' : 'br_thuduc', warehouseId,
      status, lines, subTotal: sub, discount: 0, shippingFee: shipping, otherFee: 0,
      total: sub + shipping, paid, createdAt: mkDate(dAgo), receivedAt: status === 'received' ? mkDate(dAgo, 14) : undefined,
      note, createdBy: 'u_manager',
      payments: paid > 0 ? [{ id: `pp_${id}`, at: mkDate(dAgo, 15), amount: paid, method: 'transfer', userId: 'u_manager' }] : [],
    });
  };
  mkPurchase('po_1', 'PN0001', 's_1', 'wh_main', po1, 21, 'received', po1.reduce((s, l) => s + l.quantity * l.unitCost, 0), 'Đợt nhập cuối quý.');
  mkPurchase('po_2', 'PN0002', 's_2', 'wh_main', po2, 12, 'received', Math.round(po2.reduce((s, l) => s + l.quantity * l.unitCost, 0) * 0.5), 'Nhập mỹ phẩm — còn nợ 50%.');
  mkPurchase('po_3', 'PN0003', 's_3', 'wh_main', po3, 3, 'received', 0, 'Hàng mới về, chưa trả tiền (công nợ 15 ngày).');
  db.counters['purchase'] = 3;
  // Cập nhật tồn theo phiếu nhập đã nhận
  for (const pu of db.purchases) {
    if (pu.status !== 'received') continue;
    for (const l of pu.lines) {
      const s = db.stockLevels.find((x) => x.productId === l.productId && (x.variantId ?? '') === (l.variantId ?? '') && x.warehouseId === pu.warehouseId);
      if (s) s.quantity += l.quantity;
      if (l.lotCode && l.expiryDate) {
        db.stockLots.push({ id: `lot_${pu.code}_${l.id}`, productId: l.productId, variantId: l.variantId, warehouseId: pu.warehouseId, lotCode: l.lotCode, expiryDate: l.expiryDate, quantity: l.quantity });
      }
      db.movements.push({ id: `mv_${pu.code}_${l.id}`, type: 'purchase', warehouseId: pu.warehouseId, productId: l.productId, variantId: l.variantId, quantity: l.quantity, unitCost: l.unitCost, refType: 'purchase', refId: pu.id, userId: 'u_manager', createdAt: pu.receivedAt ?? pu.createdAt });
    }
  }
  void today;
}

// ---------- Thu chi ----------
function seedVouchers(db: Database) {
  const today = db.settings.demoDate;
  const mk = (daysAgo: number, h: number): string => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(h, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  };
  const vs: { kind: 'receipt' | 'payment'; d: number; h: number; amount: number; method: 'cash' | 'transfer' | 'card' | 'wallet'; category: string; refType?: 'customer' | 'supplier' | 'order' | 'other'; refId?: string; person: string; note?: string }[] = [
    { kind: 'payment', d: 25, h: 9, amount: 1_500_000, method: 'transfer', category: 'Điện nước', person: 'EVN HCMC', note: 'Tiền điện tháng trước.' },
    { kind: 'payment', d: 24, h: 10, amount: 6_500_000, method: 'transfer', category: 'Lương & thưởng', person: 'Nhân viên cửa hàng', note: 'Lương tháng trước.' },
    { kind: 'payment', d: 20, h: 11, amount: 2_400_000, method: 'cash', category: 'Vận chuyển', person: 'Giao hàng tiết kiệm', note: 'Phí giao đơn online.' },
    { kind: 'payment', d: 15, h: 14, amount: 3_200_000, method: 'transfer', category: 'Marketing & quảng cáo', person: 'Facebook Ads', note: 'Chiến dịch skincare.' },
    { kind: 'receipt', d: 12, h: 15, amount: 4_500_000, method: 'transfer', category: 'Thu nợ khách hàng', refType: 'customer', refId: 'c_5', person: 'Bệnh xá Hoà Hưng', note: 'Thu nợ đơn HD1005.' },
    { kind: 'payment', d: 8, h: 9, amount: 900_000, method: 'cash', category: 'Bảo trì & sửa chữa', person: 'Thợ điện lạnh', note: 'Sửa tủ lạnh chứa thuốc.' },
    { kind: 'receipt', d: 5, h: 10, amount: 1_200_000, method: 'cash', category: 'Thu khác', refType: 'other', person: 'Cho thuê góc trưng bày', note: 'Thuê mặt bằng quảng cáo 1 tháng.' },
    { kind: 'payment', d: 2, h: 16, amount: 2_000_000, method: 'transfer', category: 'Đóng gói & vật tư', person: 'In ấn bao bì', note: 'Túi giấy, hộp.', },
    { kind: 'payment', d: 1, h: 11, amount: 1_800_000, method: 'cash', category: 'Văn phòng phẩm & dụng cụ', person: 'VPP Thành Đạt', note: 'Sổ sách, mực in.' },
    { kind: 'receipt', d: 0, h: 10, amount: 2_000_000, method: 'transfer', category: 'Thu nợ khách hàng', refType: 'customer', refId: 'c_3', person: 'Lê Kim Chi', note: 'Thu một phần nợ đơn gần nhất.' },
  ];
  let i = 0;
  for (const v of vs) {
    i += 1;
    db.vouchers.push({
      id: `vc_${i}`, code: `${v.kind === 'receipt' ? 'PT' : 'PC'}${String(300 + i)}`,
      kind: v.kind, at: mk(v.d, v.h), amount: v.amount, method: v.method, category: v.category,
      branchId: 'br_main', person: v.person, note: v.note, refType: v.refType, refId: v.refId,
      createdBy: 'u_manager',
    });
  }
  db.counters['voucher_receipt'] = 3;
  db.counters['voucher_payment'] = 7;
  db.counters['order'] = orderSeq;
  db.counters['booking'] = 7;
}

// ---------- Tích hợp ----------
export function seedIntegrations(db: Database) {
  db.integrations = [
    { id: 'zalo', name: 'Thông báo Zalo', description: 'Gửi tin nhắn xác nhận lịch đặt và trạng thái đơn qua Zalo OA.', category: 'notification', status: 'not_configured', fields: [{ key: 'oaId', label: 'OA ID', placeholder: 'VD: 1234567890' }, { key: 'apiKey', label: 'API key', placeholder: 'Nhập API key từ Zalo', secret: true }] },
    { id: 'telegram', name: 'Telegram Bot', description: 'Cảnh báo tồn kho thấp và lịch hẹn trong ngày qua Telegram.', category: 'notification', status: 'not_configured', fields: [{ key: 'botToken', label: 'Bot token', placeholder: 'Từ @BotFather', secret: true }, { key: 'chatId', label: 'Chat ID', placeholder: 'VD: -100123456' }] },
    { id: 'ghn', name: 'Giao hàng Nhanh', description: 'Tạo vận đơn, in Label và theo dõi hành trình giao hàng.', category: 'shipping', status: 'not_configured', fields: [{ key: 'token', label: 'API token', placeholder: 'Nhập token từ GHN', secret: true }, { key: 'shopId', label: 'Shop ID', placeholder: 'VD: 123456' }] },
    { id: 'vnpay', name: 'Cổng thanh toán VNPay', description: 'Nhận chuyển khoản/QR tự động cho đơn và đặt cọc.', category: 'payment', status: 'not_configured', fields: [{ key: 'tmnCode', label: 'Mã TMN', placeholder: 'Mã website từ VNPay' }, { key: 'hashSecret', label: 'Hash secret', placeholder: 'Chuỗi bí mật từ VNPay', secret: true }] },
    { id: 'fast', name: 'Xuất sổ sách kế toán', description: 'Đồng bộ phiếu thu/chi và hóa đơn sang phần mềm kế toán.', category: 'accounting', status: 'not_configured', fields: [{ key: 'endpoint', label: 'Địa chỉ API kế toán', placeholder: 'https://...' }] },
  ];
  db.counters['order'] = Math.max(db.counters['order'] ?? 0, orderSeq);
}
