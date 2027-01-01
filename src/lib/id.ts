import type { Database } from '../domain/types';

export function nextCode(db: Pick<Database, 'counters'>, key: string, prefix: string, pad = 4): string {
  const n = (db.counters[key] ?? 0) + 1;
  return `${prefix}${String(n).padStart(pad, '0')}`;
}

export function bumpCounter(db: Database, key: string): void {
  db.counters[key] = (db.counters[key] ?? 0) + 1;
}

let idSeed = Math.floor(Math.random() * 1e6);
export function uid(prefix = 'id'): string {
  idSeed += 1;
  return `${prefix}_${Date.now().toString(36)}${idSeed.toString(36)}`;
}
