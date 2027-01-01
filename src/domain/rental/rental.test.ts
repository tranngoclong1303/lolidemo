import { beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../types';
import { createSeedDatabase } from '../../data/seed';
import { ensureRental } from '../../data/rentalSeed';
import { addDays } from '../../lib/date';
import { addPayment, cancelBooking, cancelJob, completeBooking, confirmBooking, createBooking, createJob, extendBooking, finishJob, handover, holdBooking, markItem, returnItems, setLock, startJob, updateBooking, type BookingInput, type LineInput } from './actions';
import { effectiveStatus, findConflict, freeItems, itemStats, lateDays, moneyOf, openJobs, priceFor, rentalDays, suggestFees } from './core';
import type { RentalBooking } from './types';

const NOW = '2027-03-01T10:00'; // thứ hai
let db: Database;
const c = (now = NOW) => ({ now, userId: 'u_owner' });
const M = 'rm_dh';
const line = (itemId?: string): LineInput => ({ modelId: M, itemId, size: 'M', color: '' });
const input = (start: string, end: string, lines: LineInput[], extra: Partial<BookingInput> = {}): BookingInput => ({
  customerName: 'Lan', customerPhone: '0900', start, end, branchId: 'br_main', staffId: 'u_owner', note: '', discount: 0, lines, ...extra,
});
const items = () => db.rental.items.filter((i) => i.modelId === M && i.size === 'M' && i.branchId === 'br_main');
const give = (b: RentalBooking, now: string) => handover(db, c(now), b.id, { confirmedBy: 'Lan', staffId: 'u_owner', lines: b.lines.map((l) => ({ lineId: l.id, condition: 'Tốt', stains: '', photos: [], accessories: l.accessories })) });
const back = (b: RentalBooking, now: string, ids = b.lines.map((l) => l.id), o: { damage?: 'light'; lost?: boolean } = {}) => returnItems(db, c(now), b.id, {
  confirmedBy: 'Lan', staffId: 'u_owner', washAssignee: '', repairAssignee: '',
  lines: ids.map((lineId) => {
    const l = b.lines.find((x) => x.id === lineId)!;
    const accessories = l.accessories.map((a) => ({ name: a.name, given: a.given, returned: a.given }));
    return { lineId, result: o.lost ? 'lost' as const : 'ok' as const, dirty: false, damage: o.damage ?? 'none' as const, condition: 'Ổn', photos: [], accessories, fees: suggestFees(b, l, { at: now, lost: !!o.lost, dirty: false, damage: o.damage ?? 'none', accessories }) };
  }),
});

beforeEach(() => {
  db = createSeedDatabase('2027-03-01');
  Object.assign(db.rental, { bookings: [], jobs: [], events: [] });
  for (const i of db.rental.items) { i.status = 'ready'; i.locked = false; }
});

describe('dữ liệu mẫu', () => {
  it('tạo được ở mọi ngày trong năm', () => {
    for (let d = 0; d < 366; d += 9) {
      const s = createSeedDatabase(addDays('2027-01-01', d));
      expect(s.rental.bookings.length).toBeGreaterThan(12);
      expect(new Set(s.vouchers.map((v) => v.code)).size).toBe(s.vouchers.length);
    }
  });
  it('bổ sung phần cho thuê vào dữ liệu cũ mà giữ nguyên đơn bán lẻ', () => {
    const old = createSeedDatabase('2027-03-01') as Partial<Database> & Database;
    const orders = structuredClone(old.orders);
    delete (old as Partial<Database>).rental;
    for (const r of old.roles) delete r.permissions.rental;
    const next = ensureRental(old);
    expect(next.orders).toEqual(orders);
    expect(next.rental.items.length).toBeGreaterThan(0);
    expect(next.roles[0].permissions.rental).toContain('manage');
  });
});

describe('giá thuê', () => {
  const rates = { day: 100, weekend: 150, holiday: 200, packages: [{ days: 3, price: 240 }] };
  const cfg = { weekendDays: [6, 0], holidays: [{ id: 'h', name: 'Lễ', from: '2027-03-10', to: '2027-03-10' }] };
  it('tính theo ngày, cuối tuần, lễ và gói', () => {
    expect(priceFor(rates, '2027-03-01T09:00', '2027-03-02T09:00', cfg).total).toBe(100);
    expect(priceFor(rates, '2027-03-05T09:00', '2027-03-07T09:00', cfg).total).toBe(250);
    expect(priceFor(rates, '2027-03-01T09:00', '2027-03-05T09:00', cfg).total).toBe(340);
    expect(priceFor(rates, '2027-03-09T09:00', '2027-03-12T09:00', cfg).total).toBe(400);
  });
  it('làm tròn lên theo 24 giờ', () => {
    expect(rentalDays('2027-03-01T09:00', '2027-03-02T10:00')).toBe(2);
    expect(rentalDays('2027-03-01T09:00', '2027-03-01T12:00')).toBe(1);
  });
});

describe('khả dụng', () => {
  it('chặn trùng lịch theo đúng món và tính cả thời gian giặt', () => {
    const [a, b2] = items();
    createBooking(db, c(), input('2027-03-05T09:00', '2027-03-06T18:00', [line(a.id)]), 'confirmed');
    expect(() => createBooking(db, c(), input('2027-03-07T17:00', '2027-03-08T09:00', [line(a.id)]), 'confirmed')).toThrow(/không trống/);
    expect(() => createBooking(db, c(), input('2027-03-03T09:00', '2027-03-04T10:00', [line(a.id)]), 'confirmed')).toThrow(/không trống/);
    createBooking(db, c(), input('2027-03-07T18:00', '2027-03-08T09:00', [line(a.id)]), 'confirmed');
    createBooking(db, c(), input('2027-03-05T09:00', '2027-03-06T18:00', [line(b2.id)]), 'confirmed');
  });
  it('tự xếp món cùng mẫu cùng size, hết món thì từ chối', () => {
    const b = createBooking(db, c(), input('2027-03-05T09:00', '2027-03-06T18:00', [line(), line()]), 'confirmed');
    expect(new Set(b.lines.map((l) => l.itemId)).size).toBe(2);
    expect(() => createBooking(db, c(), input('2027-03-05T09:00', '2027-03-06T18:00', [line()]), 'hold')).toThrow(/Không còn đủ/);
  });
  it('giữ chỗ hết hạn thì nhả món, xác nhận lại phải kiểm tra lại', () => {
    const [a] = items();
    const h = createBooking(db, c(), input('2027-03-05T09:00', '2027-03-06T18:00', [line(a.id)], { holdHours: 2 }), 'hold');
    expect(findConflict(db.rental, a, '2027-03-05T09:00', '2027-03-06T18:00', NOW)).not.toBeNull();
    const later = '2027-03-01T13:00';
    createBooking(db, c(later), input('2027-03-05T09:00', '2027-03-06T18:00', [line(a.id)]), 'confirmed');
    expect(() => confirmBooking(db, c(later), h.id)).toThrow(/không trống/);
  });
  it('món khóa, giặt, thất lạc không khả dụng', () => {
    const [a, b2] = items();
    const q = { modelId: M, size: 'M', branchId: 'br_main', start: '2027-03-02T09:00', end: '2027-03-03T09:00', now: NOW };
    setLock(db, c(), a.id, true, 'Trưng bày');
    createJob(db, c(), { type: 'wash', itemId: b2.id, assignee: '', cost: 0, dueAt: '2027-03-02T12:00', note: '' });
    expect(freeItems(db.rental, q)).toHaveLength(0);
    expect(freeItems(db.rental, { ...q, start: '2027-03-02T13:00' })).toHaveLength(1);
  });
  it('danh sách chờ xếp được món sau khi có chỗ', () => {
    const b = createBooking(db, c(), input('2027-03-05T09:00', '2027-03-06T18:00', [line(), line()]), 'confirmed');
    const w = createBooking(db, c(), input('2027-03-05T09:00', '2027-03-06T18:00', [line()]), 'waitlist');
    expect(() => holdBooking(db, c(), w.id, 5)).toThrow();
    cancelBooking(db, c(), b.id, 'Khách bận', 0);
    confirmBooking(db, c(), w.id);
    expect(w.lines[0].itemId).toBeTruthy();
  });
  it('đổi ngày/món kiểm tra lịch và giữ bảng giá cũ', () => {
    const [a, b2] = items();
    const b = createBooking(db, c(), input('2027-03-02T09:00', '2027-03-03T09:00', [line(a.id)]), 'confirmed');
    const price = b.lines[0].price;
    db.rental.models.find((m) => m.id === M)!.rates.day = 9_999_000;
    db.rental.settings.lateGraceHours = 99;
    updateBooking(db, c(), b.id, input('2027-03-03T09:00', '2027-03-04T09:00', [{ ...line(a.id), id: b.lines[0].id }]));
    expect(b.lines[0].price).toBe(price);
    expect(b.terms.lateGraceHours).toBe(2);
    createBooking(db, c(), input('2027-03-03T09:00', '2027-03-04T09:00', [line(b2.id)]), 'confirmed');
    expect(() => updateBooking(db, c(), b.id, input('2027-03-03T09:00', '2027-03-04T09:00', [line(b2.id)]))).toThrow(/không trống/);
  });
});

describe('vòng đời thuê, tiền và phí', () => {
  it('giao, trả hư hỏng, cấn trừ cọc, hoàn cọc, giặt sửa xong mới sẵn sàng', () => {
    const [a] = items();
    const b = createBooking(db, c(), input('2027-03-02T09:00', '2027-03-03T09:00', [line(a.id)]), 'confirmed');
    addPayment(db, c(), b.id, { kind: 'hold_deposit', amount: b.holdDepositDue, method: 'cash' });
    addPayment(db, c(), b.id, { kind: 'rental', amount: moneyOf(b).due, method: 'cash' });
    addPayment(db, c(), b.id, { kind: 'security', amount: 1_000_000, method: 'cash' });
    expect(moneyOf(b)).toMatchObject({ rental: 450_000, due: 0, securityHeld: 1_000_000, refundable: 0 });
    give(b, '2027-03-02T09:00');
    expect(effectiveStatus(db.rental, a, '2027-03-02T10:00')).toBe('rented');
    expect(effectiveStatus(db.rental, a, '2027-03-03T10:00')).toBe('overdue');
    expect(() => addPayment(db, c(), b.id, { kind: 'refund_security', amount: 1, method: 'cash' })).toThrow();
    back(b, '2027-03-04T09:00', undefined, { damage: 'light' });
    // Trễ 1 ngày 450k + hư nhẹ 10% của 3,2tr = 770k
    expect(moneyOf(b)).toMatchObject({ fees: 770_000, due: 770_000, refundable: 230_000 });
    expect(a.status).toBe('wait_repair');
    expect(() => completeBooking(db, c(), b.id)).toThrow(/cọc bảo đảm/);
    addPayment(db, c(), b.id, { kind: 'apply_security', amount: 770_000, method: 'cash' });
    addPayment(db, c(), b.id, { kind: 'refund_security', amount: 100_000, method: 'cash' });
    expect(moneyOf(b).securityHeld).toBe(130_000);
    expect(() => addPayment(db, c(), b.id, { kind: 'refund_security', amount: 200_000, method: 'cash' })).toThrow();
    addPayment(db, c(), b.id, { kind: 'refund_security', amount: 130_000, method: 'cash' });
    completeBooking(db, c(), b.id);
    const t = '2027-03-04T12:00';
    const [rep] = openJobs(db.rental, a.id).filter((j) => j.type === 'repair');
    startJob(db, c(t), rep.id); expect(a.status).toBe('repairing');
    finishJob(db, c(t), rep.id, { cost: 50_000, condition: 'Đã vá', method: 'cash' });
    expect(a.status).toBe('wait_wash');
    const [wash] = openJobs(db.rental, a.id);
    startJob(db, c(t), wash.id); finishJob(db, c(t), wash.id, { cost: 20_000, condition: 'Sạch', method: 'cash' });
    expect(a.status).toBe('ready');
    const s = itemStats(db.rental, '2027-03-01', '2027-03-31', '2027-03-31T23:00').find((x) => x.item.id === a.id)!;
    expect(s).toMatchObject({ rentals: 1, days: 2, revenue: 1_220_000, cost: 70_000, profit: 1_150_000 });
  });
  it('hủy việc giặt không đưa món về sẵn sàng', () => {
    const [a] = items();
    const j = createJob(db, c(), { type: 'wash', itemId: a.id, assignee: '', cost: 0, dueAt: '2027-03-02T12:00', note: '' });
    cancelJob(db, c(), j.id);
    expect(a.status).toBe('wait_wash');
  });
  it('không giao đồ khi chưa xác nhận hoặc món chưa sẵn sàng', () => {
    const [a] = items();
    const b = createBooking(db, c(), input('2027-03-04T09:00', '2027-03-05T09:00', [line(a.id)]), 'hold');
    expect(() => give(b, NOW)).toThrow(/xác nhận booking/);
    confirmBooking(db, c(), b.id);
    createJob(db, c(), { type: 'wash', itemId: a.id, assignee: '', cost: 0, dueAt: '2027-03-02T12:00', note: '' });
    expect(() => give(b, NOW)).toThrow(/chưa giao được/);
  });
  it('trả một phần, báo mất, và không đánh dấu lại hai lần', () => {
    const b = createBooking(db, c(), input('2027-03-02T09:00', '2027-03-03T09:00', [line(), line()]), 'confirmed');
    give(b, '2027-03-02T09:00');
    back(b, '2027-03-03T09:00', [b.lines[0].id]);
    expect(b.status).toBe('picked_up');
    expect(() => back(b, '2027-03-03T09:00', [b.lines[0].id])).toThrow();
    back(b, '2027-03-03T09:00', [b.lines[1].id], { lost: true });
    expect(b.status).toBe('returned');
    expect(db.rental.items.find((i) => i.id === b.lines[1].itemId)!.status).toBe('lost');
    expect(moneyOf(b).fees).toBe(3_200_000);
    completeBooking(db, c(), b.id);
    expect(moneyOf(b).due).toBe(4_100_000);
  });
  it('hủy booking: giữ một phần cọc, phần còn lại cần hoàn', () => {
    const b = createBooking(db, c(), input('2027-03-04T09:00', '2027-03-05T09:00', [line()]), 'confirmed');
    addPayment(db, c(), b.id, { kind: 'hold_deposit', amount: 135_000, method: 'cash' });
    cancelBooking(db, c(), b.id, 'Bận', 35_000);
    expect(moneyOf(b)).toMatchObject({ charges: 35_000, overpaid: 100_000, refundable: 100_000, due: 0 });
    addPayment(db, c(), b.id, { kind: 'refund_rental', amount: 100_000, method: 'cash' });
    expect(moneyOf(b).refundable).toBe(0);
  });
  it('gia hạn khi đang thuê, chặn nếu vướng booking sau', () => {
    const [a] = items();
    const b = createBooking(db, c(), input('2027-03-02T09:00', '2027-03-03T09:00', [line(a.id)]), 'confirmed');
    give(b, '2027-03-02T09:00');
    createBooking(db, c(), input('2027-03-06T09:00', '2027-03-07T09:00', [line(a.id)]), 'confirmed');
    extendBooking(db, c('2027-03-02T10:00'), b.id, '2027-03-04T09:00');
    expect(b.lines[0].price).toBe(900_000);
    expect(() => extendBooking(db, c('2027-03-02T10:00'), b.id, '2027-03-05T10:00')).toThrow(/vướng lịch/);
  });
  it('không cho thanh lý món còn booking', () => {
    const [a] = items();
    createBooking(db, c(), input('2027-03-06T09:00', '2027-03-07T09:00', [line(a.id)]), 'confirmed');
    expect(() => markItem(db, c(), a.id, 'retired', 'Cũ')).toThrow(/booking/);
  });
  it('trễ trong thời gian ân hạn thì không tính phí', () => {
    expect(lateDays('2027-03-02T09:00', '2027-03-02T11:00', 2)).toBe(0);
    expect(lateDays('2027-03-02T09:00', '2027-03-02T12:00', 2)).toBe(1);
  });
});
