import type { Database } from '../src/domain/types';
import type { RentalModel } from '../src/domain/rental/types';
import { createSeedDatabase, emptyDb, seedBasics, seedIntegrations } from '../src/data/seed';
import { art, emptyRental } from '../src/data/rentalSeed';
import { addPayment, completeBooking, createBooking, createJob, finishJob, handover, returnItems, startJob, type Ctx, type InitialStatus } from '../src/domain/rental/actions';
import { moneyOf, openJobs, suggestFees } from '../src/domain/rental/core';
import { addDays, todayISO } from '../src/lib/date';

/** Dữ liệu mẫu gốc có cả hàng nhà thuốc và mỹ phẩm; shop thời trang chỉ giữ hàng thời trang, phụ kiện. */
const FASHION: [string, string][] = [
  ['Viên uống Vitamin C 1000mg DeHa', 'Kẹp cà vạt kim loại'], ['VT-VC-100', 'PK-KCV-01'], ['Viên nhai Vitamin C 500mg (hương cam)', 'Khăn lụa vuông cài tóc'], ['VT-VC-500', 'PK-KL-02'],
  ['Viên cá Omega-3 Việt Sinh', 'Voan cài tóc cô dâu'], ['OM-3-60', 'PK-VOAN-03'], ['Kẽm glutinate Việt Sinh', 'Nơ cổ nam satin'], ['KM-KL-30', 'PK-NO-04'],
  ['Kít sơ cứu mini', 'Bộ kim chỉ sửa đồ cấp tốc'], ['YT-KT-50', 'PK-KIM-05'], ['Khẩu trang y tế 5 lớp (hộp 50)', 'Túi bọc váy chống bụi'], ['YT-KN-5', 'PK-TUI-06'],
  ['Sữa rửa mặt dịu nhẹ Amber', 'Thắt lưng da nữ'], ['DM-SRM-50', 'PK-TL-07'], ['Nước sơn dưỡng da Amber Beauty', 'Hoa tai ngọc trai'], ['SK-NS-30', 'TS-HT-08'],
  ['Kem chống nắng hoá lý SPF50+ PA++++', 'Vương miện cài tóc pha lê'], ['Kem chống nắng hoá lý SPF50+', 'Vương miện cài tóc pha lê'], ['SK-KC-40', 'TS-VM-09'],
  ['Kem nền LiQuid Amber (15 màu)', 'Găng tay ren cô dâu'], ['SK-KN-15', 'PK-GT-10'], ['Dịch vụ kiểm tra sức khoẻ nhanh', 'Dịch vụ chỉnh sửa áo theo số đo'], ['DV-KT-KG', 'DV-SUA-14'], ['Tư vấn liệu trình da', 'Tư vấn chọn trang phục cưới'],
  ['Hương cam', 'Hồng'], ['Không hương liệu', 'Be'], ['"Hương vị":"Cam"', '"Màu sắc":"Hồng"'], ['"Hương vị"', '"Màu sắc"'], ['Tông 01 – Sáng', 'Trắng'], ['Tông 02 – Trung bình', 'Ngà'], ['Tông 03 – Nâu ấm', 'Đen'],
  ['"Phân loại":"Tông 01"', '"Màu sắc":"Trắng"'], ['"Phân loại":"Tông 02"', '"Màu sắc":"Ngà"'], ['"Phân loại":"Tông 03"', '"Màu sắc":"Đen"'], ['80ml (du lịch)', 'Bản nhỏ'], ['"Dung tích":"80ml"', '"Phân loại":"Bản nhỏ"'], ['150ml', 'Bản to'], ['"Dung tích":"Bản to"', '"Phân loại":"Bản to"'],
  ['Bệnh xá Hoà Hưng', 'Studio ảnh Hoà Hưng'], ['Đơn bệnh xá', 'Đơn studio'], ['cho bệnh xá', 'cho studio'], ['Spa An Nhiên', 'Tiệm áo cưới An Nhiên'], ['Mua mỹ phẩm làm dịch vụ spa.', 'Lấy phụ kiện cưới theo đợt.'], ['Spa lấy mỹ phẩm làm dịch vụ.', 'Lấy phụ kiện cho mùa cưới.'],
  ['Khách thân thiết, hay mua vitamin cho cả nhà.', 'Khách thân thiết, hay thuê áo dài và vest.'], ['Khách mua mỹ phẩm trang điểm.', 'Khách mua phụ kiện đi kèm váy.'], ['Khách mua qu-choice cho khu du lịch.', 'Khách mua đồ đi du lịch.'], ['muốn lấy tông khác', 'muốn lấy mẫu khác'], ['Đơn cho cả nhà.', 'Đơn cho đội bưng quả.'], ['Đo huyết áp, đường huyết.', 'Lên gấu và bóp eo.'],
  ['Chiến dịch skincare.', 'Chiến dịch mùa cưới.'], ['Sửa tủ lạnh chứa thuốc.', 'Sửa máy lạnh phòng thử đồ.'], ['Nhập mỹ phẩm — còn nợ 50%.', 'Nhập trang sức — còn nợ 50%.'],
  ['Công ty TNHH DeHa Pharma Việt Nam', 'Phụ kiện Hoàng Gia'], ['duy@dehapharma.vn', 'duy@phukien.example'], ['Nhập thuốc, vitamin — công nợ 15 ngày.', 'Nhập phụ kiện, công nợ 15 ngày.'], ['Amber Beauty Distributor', 'Trang sức Ngọc Anh'], ['Park Ji-Woo', 'Bùi Ngọc Anh'], ['jiwoo@amberbeauty.kr', 'ngocanh@trangsuc.example'], ['Mỹ phẩm Hàn Quốc, đặt hàng 2 tuần 1 lần.', 'Trang sức cưới, đặt hàng 2 tuần 1 lần.'], ['Việt Sinh JSC', 'Xưởng ren Việt'], ['dung@vietsinh.vn', 'dung@xuongren.example'],
  ['DeHa Pharma', 'Hoàng Gia'], ['Amber Beauty', 'Ngọc Anh'], ['"Việt Sinh"', '"Ren Việt"'],
];

export function dangFashion(): Database {
  let text = JSON.stringify(createSeedDatabase(todayISO()));
  for (const [a, b] of FASHION) text = text.replaceAll(a, b);
  const db = JSON.parse(text) as Database;
  db.categories = [...db.categories.filter((c) => ['cat_aonu', 'cat_aonam', 'cat_tui'].includes(c.id)), { id: 'cat_phukien', name: 'Phụ kiện', industry: 'accessories' }, { id: 'cat_dichvu', name: 'Dịch vụ sửa đồ', industry: 'fashion' }];
  db.industries = db.industries.filter((i) => i.id === 'fashion' || i.id === 'accessories');
  db.attributes = [{ id: 'attr_size', name: 'Kích cỡ', values: ['S', 'M', 'L', 'XL'] }, { id: 'attr_color', name: 'Màu sắc', values: ['Trắng', 'Đen', 'Be', 'Hồng', 'Xanh dương'] }];
  for (const p of db.products) {
    if (p.industry !== 'pharmacy' && p.industry !== 'cosmetics') continue;
    Object.assign(p, { industry: p.isService ? 'fashion' : 'accessories', categoryId: p.isService ? 'cat_dichvu' : 'cat_phukien', unit: p.isService ? 'Lượt' : p.unit === 'Bộ' ? 'Bộ' : 'Cái', description: '', volume: undefined, ingredients: undefined, expiryRequired: false, shelfLife: undefined });
  }
  for (const o of db.orders) for (const l of o.lines) l.unit = db.products.find((p) => p.id === l.productId)?.unit ?? l.unit;
  for (const l of db.purchases.flatMap((p) => p.lines)) { delete l.lotCode; delete l.expiryDate; }
  db.stockLots = [];
  db.settings = { ...db.settings, storeName: 'Đăng Fashion', storeLegalName: 'Hộ kinh doanh Đăng Fashion', phone: '0901 234 567', address: '123 Nguyễn Trãi, Q.1, TP.HCM', industry: 'fashion', enableExpiryTracking: false, brandColor: '#1d63d8', tagline: 'Áo dài, vest và váy cưới cho thuê', contactEmail: 'lienhe@dangfashion.example' };
  return db;
}

export function lunaRental(): Database {
  const today = todayISO();
  const db = emptyDb(today);
  seedBasics(db); seedIntegrations(db);
  db.settings = { ...db.settings, storeName: 'Luna Rental', storeLegalName: 'Luna Rental', taxCode: '', phone: '0987 000 111', address: '18 Hàng Bông, Hoàn Kiếm, Hà Nội', industry: 'fashion', taxEnabled: false, enableExpiryTracking: false, invoiceFooter: 'Luna cảm ơn bạn!', brandColor: '#8a2f6b', tagline: 'Đầm dạ hội và đồ chụp ảnh', contactEmail: 'hello@lunarental.example' };
  db.rental = emptyRental(today);
  db.rental.settings.bufferHours = 12; db.rental.settings.holdDepositPercent = 50;
  // Vai trò tự tạo: chỉ giao nhận và giặt sửa, không thấy bán lẻ, khách hàng hay tiền
  db.roles.push({ id: 'role_ops', name: 'Giao nhận & giặt sửa', description: 'Giao, nhận đồ, tìm món và cập nhật việc giặt, sửa.', builtIn: false, permissions: { rental: ['view', 'update'] } });
  db.branches = [{ id: 'br_main', code: 'CN01', name: 'Luna Hàng Bông', address: '18 Hàng Bông, Hà Nội', phone: '0987 000 111', active: true }];
  db.warehouses = [{ id: 'wh_main', branchId: 'br_main', code: 'KHO01', name: 'Kho Hàng Bông', isDefault: true }];
  db.categories = [{ id: 'cat_vay', name: 'Váy đầm', industry: 'fashion' }, { id: 'cat_phukien', name: 'Phụ kiện', industry: 'accessories' }];
  db.industries = db.industries.filter((i) => i.id === 'fashion' || i.id === 'accessories');
  db.attributes = [{ id: 'attr_size', name: 'Kích cỡ', values: ['S', 'M', 'L'] }, { id: 'attr_color', name: 'Màu sắc', values: ['Đỏ đô', 'Đen', 'Champagne'] }];
  const user = (id: string, name: string, roleId: string, initials: string, color: string) => db.users.push({ id, name, email: '', phone: '', roleId, branchIds: ['br_main'], active: true, initials, color });
  user('u_owner', 'Đỗ Khánh Vy', 'role_admin', 'KV', '#8a2f6b'); user('u_ops', 'Lê Thị Hồng', 'role_ops', 'LH', '#0B8A78');
  const people = [['Trịnh Mai Phương', '0971000201'], ['Phan Gia Hân', '0971000202'], ['Hồ Ngọc Diệp', '0971000203'], ['Studio Mây Trắng', '0971000204']];
  db.customers = people.map(([name, phone], i) => ({ id: `c_${i + 1}`, code: `KH00${i + 1}`, name, phone, createdAt: `${addDays(today, -90)}T10:00`, points: 0, tier: 'Bạc', creditLimit: 5_000_000, active: true, groupId: i === 3 ? 'cg_agent' : undefined }));
  const stamp = `${addDays(today, -60)}T09:00`;
  [['PK-CLUTCH', 'Clutch cầm tay đính đá', 220_000, 390_000, 12], ['PK-CHOKER', 'Vòng cổ choker ngọc trai', 90_000, 180_000, 20], ['PK-MIENGDAN', 'Miếng dán ngực silicon', 45_000, 95_000, 6]].forEach(([sku, name, cost, price, qty], i) => {
    const id = `p_${i + 1}`;
    db.products.push({ id, sku: String(sku), barcode: `89350001${i}`, name: String(name), description: '', categoryId: 'cat_phukien', industry: 'accessories', unit: 'Cái', costPrice: Number(cost), price: Number(price), status: 'active', hasVariants: false, minStock: 5, tags: [], createdAt: stamp, updatedAt: stamp, createdBy: 'u_owner' });
    db.stockLevels.push({ productId: id, warehouseId: 'wh_main', quantity: Number(qty), updatedAt: stamp });
  });

  const r = db.rental;
  const M = (id: string, code: string, name: string, category: string, day: number, value: number, accessories: string[], photo: string): RentalModel => ({ id, code, name, category, collection: 'Luna 2026', brand: 'Luna', material: '', photo, rates: { day, weekend: Math.round(day * 1.2), holiday: Math.round(day * 1.5), packages: [{ days: 3, price: Math.round(day * 2.5) }] }, securityDeposit: Math.round(value * 0.3), replacementValue: value, accessories, note: '', active: true });
  r.models = [
    M('rm_l1', 'LD01', 'Đầm dạ hội đuôi cá đỏ đô', 'Đầm dạ hội', 600_000, 4_000_000, ['Thắt lưng'], art('dress', '#8a1f3c', '#fbe9ee')),
    M('rm_l2', 'LD02', 'Đầm xoè champagne kim sa', 'Đầm dạ hội', 750_000, 5_200_000, ['Tùng phồng'], art('gown', '#d9b98a', '#fbf5ea')),
    M('rm_l3', 'LD03', 'Đầm lụa đen trễ vai', 'Đầm dạ hội', 480_000, 2_800_000, [], art('dress', '#23232b', '#ececf2')),
    M('rm_l4', 'LC01', 'Áo dài cách tân chụp Tết', 'Đồ chụp ảnh', 300_000, 1_600_000, ['Mấn', 'Quạt giấy'], art('aodai', '#c2462f', '#fdefe6')),
  ];
  const ids: Record<string, string> = {};
  for (const [m, prefix, color, sizes] of [['rm_l1', 'LD01', 'Đỏ đô', 'SML'], ['rm_l2', 'LD02', 'Champagne', 'SM'], ['rm_l3', 'LD03', 'Đen', 'SML'], ['rm_l4', 'LC01', 'Đỏ cam', 'SML']]) for (const size of sizes) {
    const code = `${prefix}-${size}`; ids[code] = `ri_${code}`;
    r.items.push({ id: ids[code], code, modelId: m, size, color, measurements: '', branchId: 'br_main', status: 'ready', locked: false, condition: 'Tốt', purchaseCost: 1_500_000, purchaseDate: addDays(today, -90), note: '' });
  }
  const at = (d: number, h: number) => `${addDays(today, d)}T${String(h).padStart(2, '0')}:00`;
  const ctx = (now: string): Ctx => ({ now, userId: 'u_owner' });
  const book = (made: string, who: number, s: string, e: string, codes: string[], status: InitialStatus) => createBooking(db, ctx(made), { customerId: `c_${who}`, customerName: people[who - 1][0], customerPhone: people[who - 1][1], start: s, end: e, branchId: 'br_main', staffId: 'u_owner', note: '', discount: 0, lines: codes.map((c) => { const i = r.items.find((x) => x.id === ids[c])!; return { modelId: i.modelId, itemId: i.id, size: i.size, color: i.color }; }) }, status);
  const deposit = (b: ReturnType<typeof book>, t: string) => addPayment(db, ctx(t), b.id, { kind: 'hold_deposit', amount: b.holdDepositDue, method: 'transfer' });
  const give = (b: ReturnType<typeof book>, t: string) => {
    const m = moneyOf(b);
    addPayment(db, ctx(t), b.id, { kind: 'rental', amount: m.due, method: 'cash' }); addPayment(db, ctx(t), b.id, { kind: 'security', amount: m.securityDue, method: 'transfer' });
    handover(db, ctx(t), b.id, { confirmedBy: b.customerName, staffId: 'u_ops', lines: b.lines.map((l) => ({ lineId: l.id, condition: 'Sạch, nguyên vẹn', stains: '', photos: [], accessories: l.accessories })) });
  };
  for (const [who, s, e, codes] of [[1, -16, -14, ['LD01-M']], [4, -10, -8, ['LC01-S', 'LC01-M', 'LC01-L']], [2, -6, -4, ['LD02-S']]] as [number, number, number, string[]][]) {
    const b = book(at(s - 3, 10), who, at(s, 9), at(e, 18), codes, 'confirmed'); deposit(b, at(s - 3, 10)); give(b, at(s, 9));
    const t = at(e, 17);
    returnItems(db, ctx(t), b.id, { confirmedBy: b.customerName, staffId: 'u_ops', washAssignee: 'Nội bộ', repairAssignee: '', lines: b.lines.map((l) => { const v = { dirty: false, damage: 'none' as const, accessories: l.accessories.map((a) => ({ name: a.name, given: a.given, returned: a.given })) }; return { lineId: l.id, result: 'ok' as const, condition: 'Bình thường', photos: [], ...v, fees: suggestFees(b, l, { at: t, lost: false, ...v }) }; }) });
    addPayment(db, ctx(t), b.id, { kind: 'refund_security', amount: moneyOf(b).securityHeld, method: 'transfer' }); completeBooking(db, ctx(t), b.id);
    for (const l of b.lines) for (const j of openJobs(r, l.itemId!)) { startJob(db, ctx(at(e, 19)), j.id); finishJob(db, ctx(at(e, 21)), j.id, { cost: 40_000, condition: 'Đã giặt sạch', method: 'cash' }); }
  }
  const out = book(at(-3, 10), 3, at(-1, 9), at(1, 20), ['LD03-M'], 'confirmed'); deposit(out, at(-3, 10)); give(out, at(-1, 9));
  const next = book(at(-2, 10), 1, at(1, 9), at(3, 18), ['LD01-S', 'LD02-M'], 'confirmed'); deposit(next, at(-2, 10));
  createJob(db, ctx(at(-1, 18)), { type: 'repair', itemId: ids['LD03-L'], assignee: 'Thợ may Hương', cost: 0, dueAt: at(1, 17), note: 'Thay khoá kéo sau lưng' });
  r.events.sort((a, b) => b.at.localeCompare(a.at));
  return db;
}
