import { z } from 'zod';
import type { AuditLog, Database } from '../types';
import { addAudit } from '../actions';

/** Người thực hiện và thời điểm do server xác định từ phiên đăng nhập, không lấy từ trình duyệt. */
export interface CmdCtx { userId: string; now: string; can: (module: string, action: string) => boolean }
export class CommandError extends Error {}
export function fail(msg: string): never { throw new CommandError(msg); }
export function ensure(ok: unknown, msg: string): asserts ok { if (!ok) fail(msg); }
/** Dữ liệu nạp vào lệnh chỉ gồm bản ghi của shop hiện tại, nên ID của shop khác luôn rơi vào nhánh "không tìm thấy". */
export function find<T extends { id: string }>(list: T[], id: string | undefined, what: string): T {
  return list.find((x) => x.id === id) ?? fail(`Không tìm thấy ${what}.`);
}

/** Quyền cần có, dạng "module.action". Mảng nghĩa là phải có đủ mọi quyền; chuỗi "a|b" nghĩa là một trong các quyền. */
export type Need = string | string[];
export interface Command<S extends z.ZodType = z.ZodType, R = unknown> {
  need: Need | ((args: z.output<S>) => Need);
  input: S;
  run: (db: Database, c: CmdCtx, args: z.output<S>) => R;
}
export const cmd = <S extends z.ZodType, R>(need: Command<S, R>['need'], input: S, run: Command<S, R>['run']): Command<S, R> => ({ need, input, run });

export function allowed(need: Need, can: CmdCtx['can']): boolean {
  const one = (n: string) => n.split('|').some((p) => { const [m, a] = p.split('.'); return can(m, a); });
  return Array.isArray(need) ? need.every(one) : one(need);
}

export function audit(db: Database, c: CmdCtx, action: string, entity: AuditLog['entity'], entityId: string | undefined, summary: string, branchId?: string) {
  addAudit(db, { userId: c.userId, action, entity, entityId, summary, branchId, at: c.now });
}
export function bump(db: Database, key: string): number {
  db.counters[key] = (db.counters[key] ?? 0) + 1;
  return db.counters[key];
}
/** Lấy mã tiếp theo, bỏ qua mã đã có trong dữ liệu nhập từ nơi khác. */
export function nextFree(db: Database, key: string, make: (n: number) => string, used: { code: string }[]): string {
  const taken = new Set(used.map((x) => x.code));
  let code = make(bump(db, key));
  while (taken.has(code)) code = make(bump(db, key));
  return code;
}

// ---------- Kiểu dữ liệu đầu vào ----------
export const id = z.string().min(1).max(100);
export const optId = z.string().max(100).optional().transform((v) => v || undefined);
export const txt = (max = 500) => z.string().max(max);
export const optTxt = (max = 500) => z.string().max(max).optional().transform((v) => v?.trim() || undefined);
export const money = z.number().min(0).max(1e12).transform(Math.round);
export const qty = z.number().int().min(0).max(1e7);
export const pos = z.number().int().min(1).max(1e7);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'ngày không hợp lệ');
export const optDay = z.union([day, z.literal('')]).optional().transform((v) => v || undefined);
export const dt = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'ngày giờ không hợp lệ');
export const hm = z.string().regex(/^\d{2}:\d{2}$/);
export const method = z.enum(['cash', 'transfer', 'card', 'wallet', 'custom']);
/** Ảnh chỉ nhận dạng data URL để trang không bao giờ tải nội dung từ địa chỉ lạ. */
export const image = z.string().max(900_000, 'ảnh quá lớn').regex(/^data:image\/(jpeg|png|webp|svg\+xml)[;,]/, 'ảnh không hợp lệ');
export const images = z.array(image).max(8);
export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'mã màu không hợp lệ');
