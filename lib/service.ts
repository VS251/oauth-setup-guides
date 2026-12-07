// Live guide requests: passcode → input → library → cache → per-app lock → spend reservation → generate.
// Cheapest answers first; money is only spent after every free path is ruled out.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { GenerateResult } from "./agent";
import { checkGuide, type Guide, type Issue } from "./guide";
import { toSlug } from "./composio";
import type { GuideRecord, GuideStore } from "./store";

export const CACHE_MS = 7 * 24 * 60 * 60 * 1000;
export const RESERVE_USD = 2.5; // above the costliest measured run (HubSpot, $1.73); settled to the actual cost afterwards
const LOCK_MS = 6 * 60 * 1000; // longer than the route's max duration
const MAX_INPUT = 100;

export type ServiceDeps = {
  store: GuideStore;
  passcode: string;
  dailyCapUsd: number;
  librarySlugs: string[];
  generate: (app: string) => Promise<GenerateResult>;
  now?: () => number;
};

export type ServiceResult =
  | { status: 200; kind: "library"; path: string }
  | { status: 200; kind: "live"; path: string; cached: boolean }
  | { status: 400 | 401 | 409 | 429 | 500 | 502 | 503; error: string };

function passcodeMatches(given: string, expected: string): boolean {
  // Hash both so lengths match; timingSafeEqual then avoids leaking the passcode through timing.
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(given), h(expected));
}

/**
 * The guide to show on a share page, re-checked against the current schema. A record saved in an
 * older guide format (or corrupted) returns null instead of crashing the page.
 */
export function readLiveGuide(record: GuideRecord): { guide: Guide; issues: Issue[] } | null {
  if (!record.result.guide) return null;
  const { guide, issues } = checkGuide(record.result.guide, "agent");
  return guide ? { guide, issues } : null;
}

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function requestGuide(app: string, passcode: string, deps: ServiceDeps): Promise<ServiceResult> {
  const now = deps.now ?? Date.now;

  if (!deps.passcode) return { status: 503, error: "Live generation is not configured." };
  if (!passcodeMatches(passcode, deps.passcode)) return { status: 401, error: "Wrong passcode." };

  const input = app.trim();
  if (!input || input.length > MAX_INPUT) {
    return { status: 400, error: `Enter an app name or website (up to ${MAX_INPUT} characters).` };
  }
  const key = toSlug(input);
  if (!key) return { status: 400, error: "Enter an app name or website." };

  if (deps.librarySlugs.includes(key)) return { status: 200, kind: "library", path: `/guides/${key}` };

  const cached = await deps.store.getCached(key);
  if (cached && now() - cached.createdAt <= CACHE_MS) {
    return { status: 200, kind: "live", path: `/g/${cached.id}`, cached: true };
  }

  if (!(await deps.store.acquireLock(key, LOCK_MS))) {
    return { status: 409, error: "This app is already being researched. Try again in about two minutes." };
  }
  const day = dayKey(now());
  let reserved = false;
  try {
    // Reserve atomically, then check: a plain pre-check would let concurrent runs overshoot the cap.
    const total = await deps.store.addSpend(day, RESERVE_USD);
    reserved = true;
    if (total > deps.dailyCapUsd) {
      await deps.store.addSpend(day, -RESERVE_USD);
      reserved = false;
      return { status: 429, error: "Today's research budget is used up. Library guides are still available." };
    }

    const result = await deps.generate(input);
    await deps.store.addSpend(day, result.costUsd - RESERVE_USD);
    reserved = false;

    if (!result.guide) return { status: 502, error: result.error ?? "No guide was produced." };

    const id = randomBytes(12).toString("base64url");
    const createdAt = now();
    await deps.store.putGuide({ id, key, input, createdAt, result });
    await deps.store.setCached(key, id, createdAt);
    return { status: 200, kind: "live", path: `/g/${id}`, cached: false };
  } catch (err) {
    console.error("requestGuide failed", { key, err });
    return { status: 500, error: "Something went wrong generating this guide." };
  } finally {
    if (reserved) await deps.store.addSpend(day, -RESERVE_USD).catch((e) => console.error("refund failed", e));
    await deps.store.releaseLock(key).catch((e) => console.error("lock release failed", e));
  }
}
