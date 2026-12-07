import { describe, it, expect } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadLibrary, getLibraryGuide } from "../lib/library";
import { entries as committed } from "../guides/library";
import { claim, validGuide } from "./fixtures/validGuide";

const entry = (guide: unknown = validGuide()) => ({ generatedAt: "2026-12-06", model: "claude-opus-5-5", guide });

describe("loadLibrary", () => {
  it("loads every guide, slug from the key, sorted by app name", () => {
    const zoom = validGuide();
    zoom.app.name = "Zoom";
    const lib = loadLibrary({ zoom: entry(zoom), shopify: entry() });
    expect(lib.map((g) => g.slug)).toEqual(["shopify", "zoom"]);
    expect(lib[0].generatedAt).toBe("2026-12-06");
    expect(lib[0].model).toBe("claude-opus-5-5");
  });

  // Protects: the quality bar being skippable for library guides. A failing guide breaks the build.
  it("a guide that fails the bar → throws naming the guide and the issue", () => {
    const bad = validGuide();
    bad.decision.recommendation = "";
    expect(() => loadLibrary({ shopify: entry(bad) })).toThrow(/shopify[\s\S]*RECOMMENDATION_MISSING/);
  });

  it("warnings are kept, not fatal", () => {
    const g = validGuide();
    g.decision.headline.questions.gated = {
      answer: "unknown",
      claim: claim({ label: "unknown", source: "", quote: "", resolveBy: "Check the partner page." }),
    };
    g.decision.headline.tier = "unknown";
    expect(loadLibrary({ shopify: entry(g) })[0].issues.map((i) => i.code)).toEqual(["TIER_UNKNOWN"]);
  });

  // Protects: library guides are allowed `tested` (from HITL attempts); agent guides are not.
  it("checks library guides with origin 'library'", () => {
    const g = validGuide();
    g.decision.needOwnApp = claim({ label: "tested", source: "attempt:shopify-2026-12-07", quote: "" });
    expect(loadLibrary({ shopify: entry(g) })[0].issues).toEqual([]);
  });

  it.each(["Shopify", "shop ify", "shop_ify", ""])("bad slug %j → throws", (slug) => {
    expect(() => loadLibrary({ [slug]: entry() })).toThrow(/slug/i);
  });

  it("missing generatedAt or model → throws", () => {
    expect(() => loadLibrary({ shopify: { guide: validGuide() } })).toThrow(/shopify/);
  });

  it("not a guide at all → throws", () => {
    expect(() => loadLibrary({ shopify: entry({ app: "Shopify" }) })).toThrow(/SCHEMA/);
  });
});

describe("getLibraryGuide", () => {
  it("returns the guide for a known slug", () => {
    expect(getLibraryGuide("shopify", { shopify: entry() })?.guide.app.name).toBe("Shopify");
  });

  // Protects: odd URL segments (traversal, case) reaching the lookup.
  it.each(["../etc/passwd", "nope", "SHOPIFY", "", "constructor", "__proto__"])("unknown or unsafe slug %j → null", (slug) => {
    expect(getLibraryGuide(slug, { shopify: entry() })).toBeNull();
  });
});

// The build gate on the real library.
describe("the committed library", () => {
  it("loads without errors and is not empty", () => {
    expect(loadLibrary().length).toBeGreaterThan(0);
  });

  // Protects: a guide file added to the folder but never registered in index.ts (silently missing).
  it("index.ts registers every JSON file in guides/library", () => {
    const files = readdirSync(join(__dirname, "..", "guides", "library"))
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.slice(0, -5))
      .sort();
    expect(Object.keys(committed).sort()).toEqual(files);
  });

  // Protects: a "tested" label nobody can check. Every tested claim must point at a written attempt
  // record (attempt:<name> → notes/hitl-<name>.md), and at least one console attempt has been recorded.
  it("every tested claim cites an attempt with a record in notes/", () => {
    const tested: string[] = [];
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (n && typeof n === "object") {
        const o = n as Record<string, unknown>;
        if ("verifiedOn" in o && o.label === "tested") tested.push(String(o.source));
        Object.values(o).forEach(walk);
      }
    };
    loadLibrary().forEach((g) => walk(g.guide));
    expect(tested.length).toBeGreaterThan(0);
    for (const source of tested) {
      const name = source.replace(/^attempt:/, "");
      expect(name).toMatch(/^[a-z0-9-]+$/);
      expect(existsSync(join(__dirname, "..", "notes", `hitl-${name}.md`)), source).toBe(true);
    }
  });
});
