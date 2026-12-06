// Wires the live-guide service to its real dependencies from env vars.
import { generateGuide } from "./agent";
import { loadLibrary } from "./library";
import type { ServiceDeps } from "./service";
import { memoryStore, type GuideStore } from "./store";
import { redisStore } from "./store-redis";

const globalForStore = globalThis as unknown as { __devStore?: GuideStore };

/** Redis when configured; in-memory only in development (a per-instance store would break the cache and spend cap). */
export function getStore(): GuideStore | null {
  if (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) return redisStore();
  if (process.env.NODE_ENV === "production") return null;
  globalForStore.__devStore ??= memoryStore();
  return globalForStore.__devStore;
}

export function serviceDeps(store: GuideStore): ServiceDeps {
  const cap = Number(process.env.DAILY_CAP_USD ?? "10");
  return {
    store,
    passcode: process.env.GUIDE_PASSCODE ?? "",
    dailyCapUsd: Number.isFinite(cap) && cap > 0 ? cap : 10,
    librarySlugs: loadLibrary().map((g) => g.slug),
    generate: (app) => generateGuide(app),
  };
}
