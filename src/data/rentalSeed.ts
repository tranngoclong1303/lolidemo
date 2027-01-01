import type { Database } from '../domain/types';
import type { RentalData, RentalItem, RentalModel } from '../domain/rental/types';
import { defaultPermissionSets } from '../domain/permissions';
import { addDays } from '../lib/date';
import {
  addFee, addPayment, cancelBooking, completeBooking, createBooking, createJob, finishJob, handover, returnItems, setLock, startJob,
  type BookingInput, type Ctx, type InitialStatus,
} from '../domain/rental/actions';
import { moneyOf, openJobs, suggestFees } from '../domain/rental/core';

const TERMS = [
  'Khách đặt cọc giữ chỗ để giữ lịch. Cọc giữ chỗ được trừ vào tiền thuê.',
  'Cọc bảo đảm được hoàn sau khi shop kiểm tra đồ khách trả.',
  'Khách không tự giặt, ủi hoặc sửa đồ. Mất phụ kiện, hư hỏng, trả trễ được tính phí theo bảng phí của đơn.',
  'Hủy booking sau khi xác nhận có thể không được hoàn cọc giữ chỗ.',
].join('\n');

export function emptyRental(demoDate: string): RentalData {
  const y = Number(demoDate.slice(0, 4));
  const holidays = [y, y + 1].flatMap((n) => [
    { id: `h_ny_${n}`, name: `Tết Dương lịch ${n}`, from: `${n}-01-01`, to: `${n}-01-01` },
    { id: `h_304_${n}`, name: `30/4 – 1/5/${n}`, from: `${n}-04-30`, to: `${n}-05-01` },
    { id: `h_29_${n}`, name: `Quốc khánh ${n}`, from: `${n}-09-02`, to: `${n}-09-02` },
  ]);
  return {
    version: 1,
    settings: {
      bufferHours: 24, holdHours: 24, holdDepositPercent: 30, weekendDays: [6, 0], holidays,
      lateGraceHours: 2, latePercentPerDay: 100, specialWashFee: 150_000, damageLightPercent: 10, damageHeavyPercent: 50,
      lostAccessoryFee: 100_000, lostItemPercent: 100, text: TERMS,
    },
    models: [], items: [], bookings: [], jobs: [], events: [],
  };
}

/** Dữ liệu lưu từ bản trước chưa có phần cho thuê: bổ sung mà không đụng tới dữ liệu cũ. */
export function ensureRental(db: Database): Database {
  if (db.rental?.version === 1) return db;
  const next = structuredClone(db);
  next.rental = emptyRental(next.settings.demoDate);
  const defaults = defaultPermissionSets();
  const byRole: Record<string, string[]> = { role_admin: defaults.admin.rental, role_manager: defaults.manager.rental, role_sales: defaults.sales.rental };
  for (const role of next.roles) role.permissions.rental ??= byRole[role.id] ?? [];
  seedRental(next);
  return next;
}

/** Ảnh minh họa đơn giản để demo có hình; shop thay bằng ảnh thật. */
export function art(shape: 'dress' | 'gown' | 'suit' | 'aodai', c1: string, c2: string): string {
  const body = {
    dress: '<path d="M48 26 L72 26 L76 58 L98 134 L22 134 L44 58 Z"/>',
    gown: '<path d="M46 28 L74 28 L74 62 Q112 98 112 136 L8 136 Q8 98 46 62 Z"/>',
    suit: '<path d="M36 26 L52 20 L60 34 L68 20 L84 26 L96 78 L84 80 L80 60 L80 86 L78 136 L62 136 L60 96 L58 136 L42 136 L40 86 L40 60 L36 80 L24 78 Z"/>',
    aodai: '<path d="M44 26 L54 20 L66 20 L76 26 L100 74 L90 78 L74 52 L74 70 L88 136 L62 136 L60 84 L58 136 L32 136 L46 70 L46 52 L30 78 L20 74 Z"/>',
  }[shape];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150"><rect width="120" height="150" fill="${c2}"/><g fill="${c1}">${body}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function seedRental(db: Database): void {
  const r = db.rental;
  const today = db.settings.demoDate;
  const at = (d: number, h: number) => `${addDays(today, d)}T${String(h).padStart(2, '0')}:00`;

  const M = (id: string, code: string, name: string, category: string, collection: string, brand: string, material: string, day: number, sec: number, value: number, accessories: string[], photo: string, bufferHours?: number): RentalModel => ({
    id, code, name, category, collection, brand, material, photo, bufferHours,
    rates: { day, weekend: Math.round((day * 1.25) / 10000) * 10000, holiday: Math.round((day * 1.5) / 10000) * 10000, packages: [{ days: 3, price: Math.round((day * 2.4) / 10000) * 10000 }, { days: 5, price: Math.round((day * 3.6) / 10000) * 10000 }] },
    securityDeposit: sec, replacementValue: value, accessories, note: '', active: true,
  });
  r.models.push(
    M('rm_ad', 'AD01', 'Áo dài cưới đỏ thêu phượng', 'Áo dài', 'Hỷ sự 2026', 'Nhà may Lụa Việt', 'Lụa tơ tằm, thêu tay', 350_000, 1_000_000, 3_800_000, ['Mấn đội đầu', 'Quần lụa'], art('aodai', '#c0322b', '#fdeceb')),
    M('rm_vc', 'VC01', 'Váy cưới đuôi cá ren Pháp', 'Váy cưới', 'Bridal Muse', 'An Bridal', 'Ren Pháp, satin', 1_500_000, 3_000_000, 15_000_000, ['Voan cô dâu', 'Hộp đựng váy'], art('dress', '#ffffff', '#cfdcef'), 48),
    M('rm_vb', 'VC02', 'Váy cưới công chúa đính pha lê', 'Váy cưới', 'Bridal Muse', 'An Bridal', 'Tulle nhiều lớp, pha lê', 2_200_000, 5_000_000, 24_000_000, ['Voan cô dâu', 'Tùng phồng', 'Vương miện'], art('gown', '#ffffff', '#d9d3ee'), 48),
    M('rm_dh', 'DH01', 'Đầm dạ hội satin hai dây', 'Đầm dạ hội', 'Night Out', 'Maison Lan', 'Satin cao cấp', 450_000, 1_000_000, 3_200_000, ['Thắt lưng'], art('dress', '#1c4fae', '#e3eefd')),
    M('rm_vs', 'VS01', 'Vest nam 3 mảnh slim fit', 'Vest nam', 'Gentleman', 'Adam Suit', 'Wool pha', 500_000, 1_500_000, 4_500_000, ['Cà vạt', 'Áo gile', 'Kẹp cà vạt'], art('suit', '#26324a', '#e6ebf3')),
    M('rm_cp', 'CP01', 'Cổ phục Nhật Bình hoàng triều', 'Cổ phục', 'Hoài cổ', 'Ỷ Vân', 'Gấm dệt hoa văn', 400_000, 1_200_000, 3_500_000, ['Khăn vành', 'Hài'], art('aodai', '#d39a1e', '#fdf4dd')),
  );

  const sizes: Record<string, string> = { S: 'Ngực 82, eo 64, mông 88', M: 'Ngực 86, eo 68, mông 92', L: 'Ngực 90, eo 72, mông 96', '48': 'Vai 44, ngực 96, eo 82', '50': 'Vai 46, ngực 100, eo 86' };
  const stock: [string, string, string, string[]][] = [
    ['rm_ad', 'Đỏ', 'AD01', ['S', 'M', 'M', 'L']], ['rm_vc', 'Trắng ngà', 'VC01', ['S', 'M', 'M']], ['rm_vb', 'Trắng', 'VC02', ['S', 'M']],
    ['rm_dh', 'Xanh dương', 'DH01', ['S', 'M', 'M', 'L']], ['rm_vs', 'Xanh than', 'VS01', ['48', '48', '50']], ['rm_cp', 'Vàng', 'CP01', ['M', 'M', 'L']],
  ];
  const ids: Record<string, string> = {};
  for (const [modelId, color, prefix, list] of stock) {
    const seen: Record<string, number> = {};
    list.forEach((size, i) => {
      seen[size] = (seen[size] ?? 0) + 1;
      const code = `${prefix}-${size}-${String(seen[size]).padStart(2, '0')}`;
      const model = r.models.find((m) => m.id === modelId)!;
      const item: RentalItem = {
        id: `ri_${prefix}_${i}`, code, modelId, size, color, measurements: sizes[size], branchId: i === list.length - 1 ? 'br_thuduc' : 'br_main', status: 'ready', locked: false,
        condition: 'Tốt', purchaseCost: Math.round((model.replacementValue * 0.7) / 10000) * 10000, purchaseDate: addDays(today, -120), note: '',
      };
      r.items.push(item); ids[code] = item.id;
      r.events.unshift({ id: `ie_${item.id}`, itemId: item.id, at: at(-120, 9), userId: 'u_manager', type: 'info', text: `Thêm món ${code}` });
    });
  }

  const cust = (id: string) => db.customers.find((c) => c.id === id);
  const WALKIN: Record<string, [string, string]> = { linh: ['Hoàng Mỹ Linh', '0912345001'], khoa: ['Đặng Anh Khoa', '0912345002'], thao: ['Bùi Phương Thảo', '0912345003'], vy: ['Lý Tường Vy', '0912345004'], duc: ['Ngô Minh Đức', '0912345005'] };
  const ctx = (t: string, userId = 'u_sales1'): Ctx => ({ now: t, userId });
  const book = (made: string, who: string, from: string, to: string, codes: string[], status: InitialStatus, extra: Partial<BookingInput> = {}) => {
    const c = cust(who);
    const [name, phone] = c ? [c.name, c.phone] : WALKIN[who] ?? ['Khách demo', '0900000000'];
    return createBooking(db, ctx(made), {
      customerId: c?.id, customerName: name, customerPhone: phone, start: from, end: to, branchId: 'br_main', staffId: 'u_sales1', note: '', discount: 0,
      lines: codes.map((code) => { const it = r.items.find((x) => x.id === ids[code])!; return { modelId: it.modelId, itemId: it.id, size: it.size, color: it.color }; }), ...extra,
    }, status);
  };
  type B = ReturnType<typeof book>;
  const deposit = (b: B, t: string) => addPayment(db, ctx(t), b.id, { kind: 'hold_deposit', amount: b.holdDepositDue, method: 'transfer' });
  const give = (b: B, t: string) => {
    const m = moneyOf(b);
    if (m.due) addPayment(db, ctx(t), b.id, { kind: 'rental', amount: m.due, method: 'cash' });
    addPayment(db, ctx(t), b.id, { kind: 'security', amount: m.securityDue, method: 'transfer' });
    handover(db, ctx(t), b.id, { confirmedBy: b.customerName, staffId: 'u_sales1', lines: b.lines.map((l) => ({ lineId: l.id, condition: 'Sạch, nguyên vẹn', stains: '', photos: [], accessories: l.accessories.map((a) => ({ name: a.name, given: 1 })) })) });
  };
  const back = (b: B, t: string, o: { dirty?: boolean; damage?: 'light' | 'heavy'; missing?: boolean; note?: string } = {}) => {
    returnItems(db, ctx(t), b.id, {
      confirmedBy: b.customerName, staffId: 'u_sales1', washAssignee: 'Giặt ủi Hồng Phát', repairAssignee: 'Thợ may cô Sáu',
      lines: b.lines.map((l, i) => {
        const accessories = l.accessories.map((a, k) => ({ name: a.name, given: a.given, returned: o.missing && i === 0 && k === 0 ? 0 : a.given }));
        const v = { dirty: Boolean(o.dirty && i === 0), damage: i === 0 && o.damage ? o.damage : 'none' as const, accessories };
        return { lineId: l.id, result: 'ok' as const, condition: i === 0 && o.note ? o.note : 'Bình thường, cần giặt', photos: [], ...v, fees: suggestFees(b, l, { at: t, lost: false, ...v }) };
      }),
    });
  };
  const settle = (b: B, t: string) => {
    let m = moneyOf(b);
    const cut = Math.min(m.due, m.securityHeld);
    if (cut) addPayment(db, ctx(t), b.id, { kind: 'apply_security', amount: cut, method: 'cash' });
    m = moneyOf(b);
    if (m.securityHeld) addPayment(db, ctx(t), b.id, { kind: 'refund_security', amount: m.securityHeld, method: 'transfer' });
    completeBooking(db, ctx(t), b.id);
  };
  const clean = (b: B, t0: string, t1: string) => {
    for (const l of b.lines) for (const type of ['repair', 'wash'] as const) for (const j of openJobs(r, l.itemId!).filter((x) => x.type === type)) {
      startJob(db, ctx(t0, 'u_manager'), j.id);
      finishJob(db, ctx(t1, 'u_manager'), j.id, { cost: type === 'repair' ? 180_000 : 45_000, condition: 'Đã kiểm tra, sạch đẹp', method: 'cash' });
    }
  };

  // Các đơn đã xong trong 30 ngày qua
  const past: [string, number, number, string[], Parameters<typeof back>[2]?][] = [
    ['c_1', -28, -26, ['AD01-M-01', 'VS01-48-01']], ['linh', -26, -23, ['VC01-M-01']], ['c_6', -22, -21, ['DH01-M-01'], { dirty: true, note: 'Dính vết rượu ở chân váy' }],
    ['khoa', -20, -18, ['VS01-48-02', 'VS01-50-01']], ['thao', -18, -15, ['VC02-M-01'], { damage: 'light', note: 'Bung 3 hạt pha lê ở eo' }], ['c_4', -14, -13, ['CP01-M-01', 'CP01-M-02']],
    ['vy', -12, -10, ['AD01-M-01', 'AD01-M-02'], { missing: true }], ['c_3', -9, -7, ['DH01-S-01', 'DH01-M-01']],
  ];
  for (const [who, s, e, codes, o] of past) {
    const b = book(at(s - 5, 10), who, at(s, 9), at(e, 18), codes, 'confirmed');
    deposit(b, at(s - 5, 10)); give(b, at(s, 9)); back(b, at(e, 17), o); settle(b, at(e, 17)); clean(b, at(e, 19), at(e + 1, 15));
  }

  // Đang giặt và đang sửa
  const w = book(at(-8, 10), 'c_8', at(-3, 9), at(-1, 12), ['VC01-S-01'], 'confirmed');
  deposit(w, at(-8, 10)); give(w, at(-3, 9)); back(w, at(-1, 11)); settle(w, at(-1, 11));
  startJob(db, ctx(at(-1, 14), 'u_manager'), openJobs(r, w.lines[0].itemId!)[0].id);

  // Đã trả, có hư hỏng, đang chờ quyết toán cọc
  const q = book(at(-10, 10), 'thao', at(-4, 9), at(-1, 18), ['DH01-M-02'], 'confirmed');
  deposit(q, at(-10, 10)); give(q, at(-4, 9)); back(q, at(-1, 16), { damage: 'light', dirty: true, note: 'Rách đường chỉ dây áo, dính phấn' });
  startJob(db, ctx(at(-1, 17), 'u_manager'), openJobs(r, q.lines[0].itemId!).find((j) => j.type === 'repair')!.id);

  // Trễ hạn, chưa trả
  const late = book(at(-7, 10), 'duc', at(-4, 9), at(-2, 18), ['VS01-48-01'], 'confirmed');
  deposit(late, at(-7, 10)); give(late, at(-4, 9));
  addFee(db, ctx(at(-1, 19)), late.id, { type: 'other', amount: 50_000, reason: 'Cước giao đồ tận nơi khách yêu cầu' });

  // Đang thuê đúng hạn
  const out = book(at(-6, 10), 'c_1', at(-1, 9), at(1, 18), ['AD01-S-01', 'AD01-M-01'], 'confirmed');
  deposit(out, at(-6, 10)); give(out, at(-1, 9));

  // Sắp nhận
  const p1 = book(at(-5, 11), 'linh', at(0, 23), at(2, 18), ['AD01-M-02', 'VS01-48-02'], 'confirmed', { note: 'Khách thử đồ trước 30 phút' });
  deposit(p1, at(-5, 11));
  const p2 = book(at(-4, 11), 'c_6', at(2, 9), at(4, 18), ['VC02-M-01'], 'confirmed', { note: 'Chụp ảnh cưới Đà Lạt' });
  deposit(p2, at(-4, 11));
  book(at(-1, 20), 'vy', at(5, 9), at(7, 18), ['CP01-M-01', 'CP01-M-02'], 'hold', { holdHours: 52 });
  const p3 = book(at(-3, 15), 'khoa', at(9, 9), at(11, 18), ['VS01-48-01', 'AD01-M-01'], 'confirmed', { discount: 100_000 });
  deposit(p3, at(-3, 15));

  // Danh sách chờ và đơn hủy
  book(at(-1, 15), 'c_4', at(2, 10), at(3, 18), ['VC02-M-01'], 'waitlist', { note: 'Cần đúng size M, có thể đổi sang mẫu khác' });
  const x = book(at(-6, 9), 'duc', at(4, 9), at(5, 18), ['DH01-S-01'], 'confirmed');
  deposit(x, at(-6, 9));
  cancelBooking(db, ctx(at(-2, 9), 'u_manager'), x.id, 'Khách đổi kế hoạch', Math.round(x.holdDepositDue / 2 / 1000) * 1000);

  createJob(db, ctx(at(-1, 18), 'u_manager'), { type: 'wash', itemId: ids['CP01-L-01'], assignee: 'Nội bộ', cost: 0, dueAt: at(1, 12), note: 'Hấp lại trước mùa chụp Tết' });
  setLock(db, ctx(at(-3, 9), 'u_manager'), ids['VC02-S-01'], true, 'Giữ lại để trưng bày cửa kính');
  r.events.sort((a, b) => b.at.localeCompare(a.at));
}
