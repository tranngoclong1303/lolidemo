import type { AuditLog, Database } from './types';
import { nowISO } from '../lib/date';
import { uid } from '../lib/id';

export function addAudit(
  db: Database,
  input: { userId: string; action: string; entity: AuditLog['entity']; entityId?: string; summary: string; detail?: string; branchId?: string; at?: string },
): void {
  db.auditLogs.unshift({
    id: uid('al'),
    at: input.at ?? nowISO(new Date(db.settings.demoDate + 'T12:00:00')),
    userId: input.userId,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    summary: input.summary,
    detail: input.detail,
    branchId: input.branchId,
  });
  if (db.auditLogs.length > 500) db.auditLogs.length = 500;
}

export function adjustStock(
  db: Database,
  input: { productId: string; variantId?: string; warehouseId: string; delta: number; type: AuditLog extends never ? never : import('./types').StockMoveType; refType?: import('./types').StockMovement['refType']; refId?: string; userId: string; reason?: string; unitCost?: number; at?: string },
): number {
  let level = db.stockLevels.find((s) => s.productId === input.productId && (s.variantId ?? '') === (input.variantId ?? '') && s.warehouseId === input.warehouseId);
  if (!level) {
    level = { productId: input.productId, variantId: input.variantId, warehouseId: input.warehouseId, quantity: 0, updatedAt: input.at ?? nowISO(new Date(db.settings.demoDate + 'T12:00:00')) };
    db.stockLevels.push(level);
  }
  level.quantity = Math.max(0, level.quantity + input.delta);
  level.updatedAt = input.at ?? nowISO(new Date(db.settings.demoDate + 'T12:00:00'));
  db.movements.unshift({
    id: uid('mv'),
    type: input.type,
    warehouseId: input.warehouseId,
    productId: input.productId,
    variantId: input.variantId,
    quantity: input.delta,
    unitCost: input.unitCost,
    refType: input.refType,
    refId: input.refId,
    reason: input.reason,
    userId: input.userId,
    createdAt: input.at ?? nowISO(new Date(db.settings.demoDate + 'T12:00:00')),
    balanceAfter: level.quantity,
  });
  return level.quantity;
}
