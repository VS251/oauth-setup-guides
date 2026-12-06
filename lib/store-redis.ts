// Upstash Redis implementation of GuideStore (Vercel Marketplace integration; replaces Vercel KV).
import { Redis } from "@upstash/redis";
import type { GuideRecord, GuideStore } from "./store";
import { CACHE_MS } from "./service";

const GUIDE_TTL_S = 30 * 24 * 60 * 60; // share links live 30 days
const SPEND_TTL_S = 3 * 24 * 60 * 60;

export function redisStore(redis: Redis = Redis.fromEnv(), prefix = "og:"): GuideStore {
  const k = (...parts: string[]) => prefix + parts.join(":");
  return {
    async getGuide(id) {
      return (await redis.get<GuideRecord>(k("guide", id))) ?? null;
    },
    async putGuide(record) {
      await redis.set(k("guide", record.id), record, { ex: GUIDE_TTL_S });
    },
    async getCached(key) {
      return (await redis.get<{ id: string; createdAt: number }>(k("cache", key))) ?? null;
    },
    async setCached(key, id, createdAt) {
      await redis.set(k("cache", key), { id, createdAt }, { px: CACHE_MS });
    },
    async acquireLock(key, ttlMs) {
      return (await redis.set(k("lock", key), "1", { nx: true, px: ttlMs })) === "OK";
    },
    async releaseLock(key) {
      await redis.del(k("lock", key));
    },
    async addSpend(day, usd) {
      const total = Number(await redis.incrbyfloat(k("spend", day), usd));
      await redis.expire(k("spend", day), SPEND_TTL_S);
      return total;
    },
    async getSpend(day) {
      return Number((await redis.get(k("spend", day))) ?? 0);
    },
  };
}
