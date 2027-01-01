import { z } from 'zod';
import {
  addFee, addPayment, cancelBooking, cancelJob, completeBooking, confirmBooking, createBooking, createJob, extendBooking, finishJob, handover,
  holdBooking, markItem, removeFee, returnItems, saveItem, setLock, startJob, updateBooking, updateJob, type BookingInput,
} from '../rental/actions';
import type { Database } from '../types';
import { modelCode, nextItemCode } from '../rental/codes';
import { uid } from '../../lib/id';
import { audit, cmd, day, dt, ensure, find, id, image, images, method, money, optId, optTxt, qty, txt } from './core';

const line = z.object({ id: optId, modelId: id, itemId: optId, size: txt(40), color: txt(60), price: money.optional(), deposit: money.optional() });
const booking = z.object({
  customerId: optId, customerName: txt(120), customerPhone: txt(30), start: dt, end: dt, branchId: id, staffId: id, note: txt(2000),
  discount: money, holdDepositDue: money.optional(), holdHours: z.number().min(1).max(720).optional(), lines: z.array(line).max(60),
});
function refs(db: Database, b: BookingInput) {
  find(db.branches, b.branchId, 'chi nhánh');
  find(db.users, b.staffId, 'nhân viên phụ trách');
  if (b.customerId) find(db.customers, b.customerId, 'khách hàng');
}
const fee = z.enum(['late', 'wash', 'damage', 'accessory', 'lost', 'cancel', 'other']);
const job = z.object({ assignee: txt(120), cost: money, dueAt: dt, note: txt(1000) });
const reason = txt(500);

export const rentalCommands = {
  'rental.createBooking': cmd('rental.create', z.object({ booking, status: z.enum(['hold', 'confirmed', 'waitlist']) }), (db, c, a) => { refs(db, a.booking); return { id: createBooking(db, c, a.booking, a.status).id }; }),
  'rental.updateBooking': cmd('rental.update', z.object({ id, booking }), (db, c, a) => { refs(db, a.booking); updateBooking(db, c, a.id, a.booking); }),
  'rental.extend': cmd('rental.update', z.object({ id, end: dt }), (db, c, a) => extendBooking(db, c, a.id, a.end)),
  'rental.confirm': cmd('rental.update', z.object({ id }), (db, c, a) => confirmBooking(db, c, a.id)),
  'rental.hold': cmd('rental.update', z.object({ id, hours: z.number().min(1).max(720) }), (db, c, a) => holdBooking(db, c, a.id, a.hours)),
  'rental.cancel': cmd('rental.approve', z.object({ id, reason, retain: money }), (db, c, a) => cancelBooking(db, c, a.id, a.reason, a.retain)),
  'rental.pay': cmd((a) => (a.kind.startsWith('refund') ? 'rental.approve' : 'rental.update'),
    z.object({ id, kind: z.enum(['hold_deposit', 'rental', 'security', 'apply_security', 'refund_security', 'refund_rental']), amount: money, method, note: optTxt() }),
    (db, c, { id: bookingId, ...p }) => {
      addPayment(db, c, bookingId, p);
      if (p.kind.startsWith('refund')) audit(db, c, 'refund', 'booking', bookingId, `Hoàn ${p.amount.toLocaleString('vi-VN')} ₫ cho ${db.rental.bookings.find((b) => b.id === bookingId)?.code}`);
    }),
  'rental.addFee': cmd('rental.update', z.object({ id, type: fee, amount: money, reason }), (db, c, { id: bookingId, ...f }) => addFee(db, c, bookingId, f)),
  'rental.removeFee': cmd('rental.approve', z.object({ id, feeId: id, reason }), (db, c, a) => { removeFee(db, c, a.id, a.feeId, a.reason); audit(db, c, 'update', 'booking', a.id, `Bỏ phí của ${db.rental.bookings.find((b) => b.id === a.id)?.code}: ${a.reason.trim()}`); }),
  'rental.handover': cmd('rental.update', z.object({
    id, confirmedBy: txt(120), staffId: id,
    lines: z.array(z.object({ lineId: id, condition: txt(500), stains: txt(500), photos: images, accessories: z.array(z.object({ name: txt(120), given: qty })).max(40) })).max(60),
  }), (db, c, { id: bookingId, ...input }) => { find(db.users, input.staffId, 'nhân viên'); handover(db, c, bookingId, input); }),
  'rental.return': cmd('rental.update', z.object({
    id, confirmedBy: txt(120), staffId: id, washAssignee: txt(120), repairAssignee: txt(120),
    lines: z.array(z.object({
      lineId: id, result: z.enum(['ok', 'lost']), dirty: z.boolean(), damage: z.enum(['none', 'light', 'heavy']), condition: txt(500), photos: images,
      accessories: z.array(z.object({ name: txt(120), given: qty, returned: qty })).max(40),
      fees: z.array(z.object({ type: fee, amount: money, reason })).max(20),
    })).max(60),
  }), (db, c, { id: bookingId, ...input }) => { find(db.users, input.staffId, 'nhân viên'); returnItems(db, c, bookingId, input); }),
  'rental.complete': cmd('rental.update', z.object({ id }), (db, c, a) => completeBooking(db, c, a.id)),

  'rental.createJob': cmd('rental.update', job.extend({ type: z.enum(['wash', 'repair']), itemId: id, bookingId: optId }), (db, c, a) => { createJob(db, c, a); }),
  'rental.updateJob': cmd('rental.update', z.object({ id, job }), (db, c, a) => updateJob(db, c, a.id, a.job)),
  'rental.startJob': cmd('rental.update', z.object({ id }), (db, c, a) => startJob(db, c, a.id)),
  'rental.finishJob': cmd('rental.update', z.object({ id, cost: money, condition: txt(500), method }), (db, c, { id: jobId, ...r }) => finishJob(db, c, jobId, r)),
  'rental.cancelJob': cmd('rental.update', z.object({ id }), (db, c, a) => cancelJob(db, c, a.id)),

  'rental.lockItem': cmd('rental.manage', z.object({ id, locked: z.boolean(), reason }), (db, c, a) => setLock(db, c, a.id, a.locked, a.reason)),
  'rental.markItem': cmd('rental.manage', z.object({ id, to: z.enum(['lost', 'retired', 'wait_wash']), reason }), (db, c, a) => { markItem(db, c, a.id, a.to, a.reason); audit(db, c, 'update', 'product', a.id, `Món ${db.rental.items.find((i) => i.id === a.id)?.code}: ${a.reason.trim()}`); }),
  'rental.saveItem': cmd('rental.manage', z.object({
    id, code: txt(60), modelId: id, size: txt(40), color: txt(60), measurements: txt(300), branchId: id, condition: txt(500), customDayPrice: money.optional(),
    replacementValue: money.optional(), purchaseCost: money, purchaseDate: day, photo: image.optional(), note: txt(1000),
  }), (db, c, a) => {
    find(db.branches, a.branchId, 'chi nhánh');
    const old = db.rental.items.find((i) => i.id === a.id);
    // Người không được xem giá mua nhận về số 0, nên giữ nguyên giá đang lưu
    const purchaseCost = c.can('rental', 'view_cost') ? a.purchaseCost : old?.purchaseCost ?? 0;
    saveItem(db, c, { ...old, ...a, purchaseCost, status: old?.status ?? 'ready', locked: old?.locked ?? false, lockReason: old?.lockReason });
    audit(db, c, old ? 'update' : 'create', 'product', a.id, `${old ? 'Sửa' : 'Thêm'} món cho thuê ${a.code.trim().toUpperCase()}`);
  }),
  /** Thêm nhanh: một lần nhập ra cả mẫu, bảng giá và từng món theo size. Mã tự sinh, chi tiết khác sửa sau. */
  'rental.quickAdd': cmd('rental.manage', z.object({
    modelId: optId, name: txt(200), category: txt(120), photo: image.optional(), dayPrice: money, securityDeposit: money, replacementValue: money, accessories: z.array(txt(120)).max(40),
    color: txt(60), branchId: id, purchaseCost: money, sizes: z.array(z.object({ size: txt(40), quantity: qty })).max(40),
  }), (db, c, a) => {
    find(db.branches.filter((b) => !b.deleted), a.branchId, 'chi nhánh');
    const rows = a.sizes.map((s) => ({ size: s.size.trim(), n: s.quantity })).filter((s) => s.n > 0);
    ensure(rows.length && rows.every((s) => s.size), 'Chọn ít nhất một size và số lượng.');
    ensure(rows.reduce((t, s) => t + s.n, 0) <= 200, 'Mỗi lần thêm tối đa 200 món.');
    const models = db.rental.models;
    let m = a.modelId ? find(models, a.modelId, 'mẫu trang phục') : undefined;
    if (!m) {
      ensure(a.name.trim(), 'Nhập tên trang phục.');
      ensure(a.dayPrice > 0, 'Nhập giá thuê một ngày.');
      m = {
        id: uid('rm'), code: modelCode(a.name, models), name: a.name.trim(), category: a.category.trim() || 'Khác', collection: '', brand: '', material: '', photo: a.photo,
        rates: { day: a.dayPrice, weekend: a.dayPrice, holiday: a.dayPrice, packages: [] }, securityDeposit: a.securityDeposit, replacementValue: a.replacementValue,
        accessories: a.accessories.map((s) => s.trim()).filter(Boolean), note: '', active: true,
      };
      models.push(m);
    }
    const codes: string[] = [];
    const used = new Set(db.rental.items.map((i) => i.code));
    for (const s of rows) for (let k = 0; k < s.n; k++) {
      const code = nextItemCode(m.code, s.size, used); used.add(code); codes.push(code);
      saveItem(db, c, { id: uid('ri'), code, modelId: m.id, size: s.size, color: a.color.trim(), measurements: '', branchId: a.branchId, status: 'ready', locked: false, condition: 'Mới', purchaseCost: a.purchaseCost, purchaseDate: c.now.slice(0, 10), note: '' });
    }
    audit(db, c, 'create', 'product', m.id, `Thêm ${codes.length} món ${m.name}: ${codes[0]}${codes.length > 1 ? ` … ${codes[codes.length - 1]}` : ''}`);
    return { modelId: m.id, codes };
  }),
  'rental.saveModel': cmd('rental.manage', z.object({
    id, code: txt(40), name: txt(200), category: txt(120), collection: txt(120), brand: txt(120), material: txt(200), photo: image.optional(),
    rates: z.object({ day: money, weekend: money, holiday: money, packages: z.array(z.object({ days: qty, price: money })).max(20) }),
    securityDeposit: money, replacementValue: money, accessories: z.array(txt(120)).max(40), bufferHours: z.number().min(0).max(720).optional(), note: txt(1000), active: z.boolean(),
  }), (db, c, a) => {
    const models = db.rental.models;
    const m = { ...a, code: a.code.trim().toUpperCase(), name: a.name.trim(), category: a.category.trim(), accessories: a.accessories.map((s) => s.trim()).filter(Boolean) };
    ensure(m.code && m.name && m.category, 'Nhập mã, tên và loại trang phục.');
    ensure(m.rates.day, 'Nhập giá thuê ngày thường.');
    ensure(!models.some((x) => x.code === m.code && x.id !== m.id), `Mã mẫu ${m.code} đã tồn tại.`);
    m.rates = { day: m.rates.day, weekend: m.rates.weekend || m.rates.day, holiday: m.rates.holiday || m.rates.weekend || m.rates.day, packages: m.rates.packages.filter((p) => p.days > 0 && p.price > 0).sort((x, y) => x.days - y.days) };
    const i = models.findIndex((x) => x.id === m.id);
    if (i >= 0) models[i] = m; else models.push(m);
    audit(db, c, i >= 0 ? 'update' : 'create', 'product', m.id, `${i >= 0 ? 'Sửa' : 'Thêm'} mẫu và bảng giá ${m.code}`);
  }),
  'rental.saveSettings': cmd('rental.manage', z.object({
    bufferHours: z.number().min(0).max(720), holdHours: z.number().min(1, 'thời hạn giữ chỗ tối thiểu 1 giờ').max(720), holdDepositPercent: z.number().min(0).max(100, 'cọc giữ chỗ không vượt quá 100%'),
    weekendDays: z.array(z.number().int().min(0).max(6)).max(7), holidays: z.array(z.object({ id, name: txt(120), from: txt(10), to: txt(10) })).max(200),
    lateGraceHours: z.number().min(0).max(240), latePercentPerDay: z.number().min(0).max(1000), specialWashFee: money, damageLightPercent: z.number().min(0).max(1000), damageHeavyPercent: z.number().min(0).max(1000),
    lostAccessoryFee: money, lostItemPercent: z.number().min(0).max(1000), text: txt(10_000),
  }), (db, c, a) => {
    ensure(!a.holidays.some((h) => !h.name.trim() || !h.from || !h.to || h.to < h.from), 'Kiểm tra lại tên và khoảng ngày của các dịp lễ.');
    db.rental.settings = a;
    audit(db, c, 'update', 'settings', undefined, 'Cập nhật cấu hình cho thuê');
  }),
};
