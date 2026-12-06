import { describe, it, expect, afterAll } from "vitest";
import { Redis } from "@upstash/redis";
import { memoryStore, type GuideStore } from "../lib/store";
import { redisStore } from "../lib/store-redis";
import type { GenerateResult } from "../lib/agent";

const hasRedis = Boolean(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL);
const prefix = `test:${Date.now()}:`;
const redis = hasRedis ? Redis.fromEnv() : null;

const result = { guide: null, issues: [], meetsBar: false, error: "x", facts: null, attempts: 1, apiCalls: 1,
  usage: { inputTokens: 1, outputTokens: 1, webSearches: 0, webFetches: 0 }, costUsd: 0.5, ms: 1 } as GenerateResult;

// One contract, two implementations: the in-memory store must behave like the Redis one.
function contract(name: string, make: () => GuideStore) {
  describe(`${name} store contract`, () => {
    it("stores and reads back a guide record (JSON round-trip)", async () => {
      const s = make();
      await s.putGuide({ id: "abc", key: "acme", input: "Acme", createdAt: 123, result });
      expect(await s.getGuide("abc")).toEqual({ id: "abc", key: "acme", input: "Acme", createdAt: 123, result });
      expect(await s.getGuide("missing")).toBeNull();
    });

    it("cache index round-trips", async () => {
      const s = make();
      expect(await s.getCached("acme")).toBeNull();
      await s.setCached("acme", "abc", 123);
      expect(await s.getCached("acme")).toEqual({ id: "abc", createdAt: 123 });
    });

    // Protects: two concurrent runs for one app.
    it("lock is exclusive until released", async () => {
      const s = make();
      expect(await s.acquireLock("acme", 60_000)).toBe(true);
      expect(await s.acquireLock("acme", 60_000)).toBe(false);
      await s.releaseLock("acme");
      expect(await s.acquireLock("acme", 60_000)).toBe(true);
      await s.releaseLock("acme");
    });

    // Protects: the spend cap's arithmetic (reserve, settle, refund) and string/number confusion from Redis.
    it("spend adds atomically, including negatives, and reads back as a number", async () => {
      const s = make();
      expect(await s.getSpend("2026-12-06")).toBe(0);
      expect(await s.addSpend("2026-12-06", 1.5)).toBeCloseTo(1.5, 6);
      expect(await s.addSpend("2026-12-06", -0.7)).toBeCloseTo(0.8, 6);
      expect(typeof (await s.getSpend("2026-12-06"))).toBe("number");
      expect(await s.getSpend("2026-12-06")).toBeCloseTo(0.8, 6);
    });
  });
}

let n = 0;
contract("memory", () => memoryStore());
// Each Redis test gets its own prefix so tests don't see each other's keys.
if (redis) contract("redis (live)", () => redisStore(redis, `${prefix}${n++}:`));
else describe.skip("redis (live): no Redis env vars", () => it("skipped", () => {}));

afterAll(async () => {
  if (!redis) return;
  const keys = await redis.keys(`${prefix}*`);
  if (keys.length) await redis.del(...keys);
});
