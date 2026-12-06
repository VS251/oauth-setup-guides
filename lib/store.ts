// Storage for live guides, the per-app cache index, per-app locks and the daily spend counter.
// memoryStore is for tests and local dev without Redis; the Upstash adapter implements the same interface.
import type { GenerateResult } from "./agent";

export type GuideRecord = {
  id: string;
  /** Cache key (normalised app slug). */
  key: string;
  /** What the user typed. */
  input: string;
  createdAt: number;
  result: GenerateResult;
};

export interface GuideStore {
  getGuide(id: string): Promise<GuideRecord | null>;
  putGuide(record: GuideRecord): Promise<void>;
  getCached(key: string): Promise<{ id: string; createdAt: number } | null>;
  setCached(key: string, id: string, createdAt: number): Promise<void>;
  /** True if the lock was free and is now held; expires after ttlMs so a crash can't hold it forever. */
  acquireLock(key: string, ttlMs: number): Promise<boolean>;
  releaseLock(key: string): Promise<void>;
  /** Atomically adds usd (may be negative) to the day's total and returns the new total. */
  addSpend(day: string, usd: number): Promise<number>;
  getSpend(day: string): Promise<number>;
}

export function memoryStore(now: () => number = Date.now): GuideStore {
  const guides = new Map<string, GuideRecord>();
  const cache = new Map<string, { id: string; createdAt: number }>();
  const locks = new Map<string, number>();
  const spend = new Map<string, number>();
  return {
    async getGuide(id) {
      return guides.get(id) ?? null;
    },
    async putGuide(record) {
      guides.set(record.id, record);
    },
    async getCached(key) {
      return cache.get(key) ?? null;
    },
    async setCached(key, id, createdAt) {
      cache.set(key, { id, createdAt });
    },
    async acquireLock(key, ttlMs) {
      const until = locks.get(key);
      if (until !== undefined && until > now()) return false;
      locks.set(key, now() + ttlMs);
      return true;
    },
    async releaseLock(key) {
      locks.delete(key);
    },
    async addSpend(day, usd) {
      const total = (spend.get(day) ?? 0) + usd;
      spend.set(day, total);
      return total;
    },
    async getSpend(day) {
      return spend.get(day) ?? 0;
    },
  };
}
