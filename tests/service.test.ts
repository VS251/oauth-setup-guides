import { describe, it, expect } from "vitest";
import { readLiveGuide, requestGuide, RESERVE_USD, type ServiceDeps } from "../lib/service";
import { memoryStore } from "../lib/store";
import type { GenerateResult } from "../lib/agent";
import { validGuide } from "./fixtures/validGuide";

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date("2026-12-06T10:00:00Z").getTime();

function genResult(over: Partial<GenerateResult> = {}): GenerateResult {
  const g = validGuide();
  g.app.name = "Acme CRM";
  return {
    guide: g,
    issues: [],
    meetsBar: true,
    error: null,
    facts: null,
    attempts: 1,
    apiCalls: 1,
    usage: { inputTokens: 1, outputTokens: 1, webSearches: 0, webFetches: 0 },
    costUsd: 1.2,
    ms: 1000,
    ...over,
  };
}

function setup(over: Partial<ServiceDeps> = {}) {
  let now = T0;
  const calls: string[] = [];
  const store = memoryStore(() => now);
  const deps: ServiceDeps = {
    store,
    passcode: "letmein",
    dailyCapUsd: 10,
    librarySlugs: ["shopify"],
    now: () => now,
    generate: async (app) => {
      calls.push(app);
      return genResult();
    },
    ...over,
  };
  return { deps, store, calls, advance: (ms: number) => (now += ms) };
}

describe("requestGuide: access", () => {
  // Protects: anyone with the URL spending the API budget.
  it("wrong passcode → 401, nothing generated", async () => {
    const { deps, calls } = setup();
    const r = await requestGuide("Acme CRM", "nope", deps);
    expect(r).toMatchObject({ status: 401 });
    expect(calls).toHaveLength(0);
  });

  // Protects: a missing env var silently opening the endpoint (fail closed).
  it("no passcode configured → 503 for everyone", async () => {
    const { deps, calls } = setup({ passcode: "" });
    expect(await requestGuide("Acme CRM", "", deps)).toMatchObject({ status: 503 });
    expect(calls).toHaveLength(0);
  });

  it.each(["", "   ", "x".repeat(101)])("bad input %j → 400", async (app) => {
    const { deps, calls } = setup();
    expect(await requestGuide(app, "letmein", deps)).toMatchObject({ status: 400 });
    expect(calls).toHaveLength(0);
  });
});

describe("requestGuide: free paths first", () => {
  // Protects: paying to regenerate a guide the library already has.
  it.each(["Shopify", "https://www.shopify.com/"])("library app %j → library link, $0", async (app) => {
    const { deps, calls, store } = setup();
    const r = await requestGuide(app, "letmein", deps);
    expect(r).toEqual({ status: 200, kind: "library", path: "/guides/shopify" });
    expect(calls).toHaveLength(0);
    expect(await store.getSpend("2026-12-06")).toBe(0);
  });

  // Protects: cost. The same app within 7 days is served from the cache.
  it("same app within 7 days → cached guide, no second run", async () => {
    const { deps, calls, advance } = setup();
    const first = await requestGuide("Acme CRM", "letmein", deps);
    advance(6 * DAY);
    const second = await requestGuide("acme crm ", "letmein", deps);
    expect(calls).toHaveLength(1);
    expect(second).toMatchObject({ status: 200, kind: "live", cached: true });
    expect(second.status === 200 && second.kind === "live" && second.path).toBe(
      first.status === 200 && first.kind === "live" && first.path,
    );
  });

  it("older than 7 days → regenerated", async () => {
    const { deps, calls, advance } = setup();
    await requestGuide("Acme CRM", "letmein", deps);
    advance(7 * DAY + 1);
    await requestGuide("Acme CRM", "letmein", deps);
    expect(calls).toHaveLength(2);
  });
});

describe("requestGuide: generation", () => {
  it("new app → generated, stored under an unguessable id, cost recorded", async () => {
    const { deps, store } = setup();
    const r = await requestGuide("Acme CRM", "letmein", deps);
    expect(r).toMatchObject({ status: 200, kind: "live", cached: false });
    if (r.status !== 200 || r.kind !== "live") throw new Error("unreachable");
    const id = r.path.replace("/g/", "");
    expect(id).toMatch(/^[A-Za-z0-9_-]{12,}$/);
    const rec = await store.getGuide(id);
    expect(rec?.result.guide?.app.name).toBe("Acme CRM");
    expect(rec?.input).toBe("Acme CRM");
    expect(await store.getSpend("2026-12-06")).toBeCloseTo(1.2, 6);
  });

  // Protects: a failed run being cached (users stuck with an error for 7 days), and its cost going unrecorded.
  it("failed run → 502, cost still counted, not cached", async () => {
    const calls: string[] = [];
    const { deps, store } = setup({
      generate: async (app) => {
        calls.push(app);
        return genResult({ guide: null, error: "The model declined to write this guide.", costUsd: 0.3 });
      },
    });
    const r = await requestGuide("Acme CRM", "letmein", deps);
    expect(r).toMatchObject({ status: 502 });
    expect(await store.getSpend("2026-12-06")).toBeCloseTo(0.3, 6);
    await requestGuide("Acme CRM", "letmein", deps);
    expect(calls).toHaveLength(2);
  });

  // Protects: a guide below the bar being hidden; it's shown with its issues, and cached (it cost money).
  it("guide below the bar → still stored and returned", async () => {
    const { deps } = setup({ generate: async () => genResult({ meetsBar: false }) });
    expect(await requestGuide("Acme CRM", "letmein", deps)).toMatchObject({ status: 200, kind: "live" });
  });
});

describe("requestGuide: spend cap", () => {
  // Protects: the API bill. A run is refused if its reservation would cross the daily cap.
  it("today's spend + reservation over the cap → 429, nothing generated", async () => {
    const { deps, calls, store } = setup();
    await store.addSpend("2026-12-06", 9);
    expect(await requestGuide("Acme CRM", "letmein", deps)).toMatchObject({ status: 429 });
    expect(calls).toHaveLength(0);
  });

  // Protects: concurrent runs overshooting the cap because the reservation is below a real run's cost.
  // Highest measured run so far: HubSpot, $1.73 (notes/sources.md, 2026-12-07).
  it("reserves at least the most expensive run measured so far", () => {
    expect(RESERVE_USD).toBeGreaterThanOrEqual(1.73);
  });

  it("a $5 cap still allows two runs in a day", async () => {
    const { deps, calls } = setup({ dailyCapUsd: 5, generate: async (app) => (calls.push(app), genResult({ costUsd: 2.5 })) });
    await requestGuide("Acme CRM", "letmein", deps);
    await requestGuide("Beta Desk", "letmein", deps);
    expect(calls).toHaveLength(2);
  });

  it("the cap resets on the next UTC day", async () => {
    const { deps, calls, store, advance } = setup();
    await store.addSpend("2026-12-06", 9.9);
    advance(DAY);
    await requestGuide("Acme CRM", "letmein", deps);
    expect(calls).toHaveLength(1);
  });

  // Protects: concurrent runs all passing a plain pre-check and overshooting the cap.
  it("reserves before the run, settles to the actual cost after", async () => {
    let seenDuringRun = -1;
    const { deps, store } = setup();
    deps.generate = async () => {
      seenDuringRun = await store.getSpend("2026-12-06");
      return genResult({ costUsd: 0.8 });
    };
    await requestGuide("Acme CRM", "letmein", deps);
    expect(seenDuringRun).toBeCloseTo(RESERVE_USD, 6);
    expect(await store.getSpend("2026-12-06")).toBeCloseTo(0.8, 6);
  });
});

describe("readLiveGuide (share page)", () => {
  // Protects: a stored guide in an older format (pre-paths) crashing the share page.
  it("re-checks a stored guide; an older format → null, not a crash", async () => {
    const { deps, store } = setup();
    const r = await requestGuide("Acme CRM", "letmein", deps);
    if (r.status !== 200 || r.kind !== "live") throw new Error("unreachable");
    const rec = (await store.getGuide(r.path.replace("/g/", "")))!;
    expect(readLiveGuide(rec)?.guide.app.name).toBe("Acme CRM");

    const old = structuredClone(rec);
    delete (old.result.guide!.decision.headline as { blocker?: unknown }).blocker;
    expect(readLiveGuide(old)).toBeNull();
  });

  it("a record without a guide → null", () => {
    expect(readLiveGuide({ id: "x", key: "k", input: "k", createdAt: 0, result: genResult({ guide: null }) })).toBeNull();
  });
});

describe("requestGuide: one run per app at a time", () => {
  // Protects: two reviewers clicking at once paying twice for the same guide.
  it("same app already generating → 409, second run not started", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { deps, calls } = setup();
    deps.generate = async (app) => {
      calls.push(app);
      await gate;
      return genResult();
    };
    const first = requestGuide("Acme CRM", "letmein", deps);
    await new Promise((r) => setTimeout(r, 0));
    const second = await requestGuide("Acme CRM", "letmein", deps);
    expect(second).toMatchObject({ status: 409 });
    release();
    await first;
    expect(calls).toHaveLength(1);
  });

  // Protects: a crash leaving the lock (and the reservation) stuck.
  it("generate throws → 500, lock released, reservation refunded", async () => {
    const { deps, store } = setup({
      generate: async () => {
        throw new Error("boom");
      },
    });
    expect(await requestGuide("Acme CRM", "letmein", deps)).toMatchObject({ status: 500 });
    expect(await store.getSpend("2026-12-06")).toBe(0);
    deps.generate = async () => genResult();
    expect(await requestGuide("Acme CRM", "letmein", deps)).toMatchObject({ status: 200 });
  });
});
