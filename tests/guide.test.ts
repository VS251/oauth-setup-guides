import { describe, it, expect } from "vitest";
import { checkGuide, deriveTier, guideJsonSchema, type Guide } from "../lib/guide";
import { URL_A, claim, yes, validGuide } from "./fixtures/validGuide";


const codes = (r: ReturnType<typeof checkGuide>) => r.issues.map((i) => i.code);
const errorsAt = (r: ReturnType<typeof checkGuide>, code: string) =>
  r.issues.filter((i) => i.code === code && i.severity === "error").map((i) => i.path);

describe("deriveTier: ordered questions, first yes wins", () => {
  // Protects: the tier rule itself (guide-schema.md). Unknown before the first yes → can't be sure.
  it.each([
    [["yes", "yes", "yes"], "gated"],
    [["no", "yes", "yes"], "hard"],
    [["no", "no", "yes"], "moderate"],
    [["no", "no", "no"], "easy"],
    [["unknown", "yes", "no"], "unknown"],
    [["no", "unknown", "yes"], "unknown"],
    [["no", "yes", "unknown"], "hard"],
  ] as const)("%j → %s", ([g, d, i], expected) => {
    const q = (a: "yes" | "no" | "unknown") => ({ answer: a, claim: claim() });
    expect(deriveTier({ gated: q(g), dataReview: q(d), identityCheck: q(i) })).toBe(expected);
  });
});

describe("checkGuide: style warnings (warnings, so they never trigger a paid repair pass)", () => {
  const warn = (r: ReturnType<typeof checkGuide>, code: string) =>
    r.issues.filter((i) => i.code === code && i.severity === "warning");

  // Protects: the agent narrating ("I couldn't confirm") instead of stating evidence (Shopify v1).
  it.each(["I couldn't confirm this in the docs.", "We recommend public distribution.", "Check our notes first."])(
    "first person %j → FIRST_PERSON warning",
    (text) => {
      const g = validGuide();
      g.waiting.prepare[0] = { ...g.waiting.prepare[0], text };
      const r = checkGuide(g, "agent");
      expect(warn(r, "FIRST_PERSON")).toHaveLength(1);
      expect(warn(r, "FIRST_PERSON")[0].path).toBe("waiting.prepare.0");
    },
  );

  it.each(["Your users in the US connect normally.", "Ask the store owner; it's theirs to approve.", "Use the API, not a CSV import."])(
    "no false positive on %j",
    (text) => {
      const g = validGuide();
      g.waiting.prepare[0] = { ...g.waiting.prepare[0], text };
      expect(warn(checkGuide(g, "agent"), "FIRST_PERSON")).toHaveLength(0);
    },
  );

  // Protects: "after step 6" pointing at a number the page doesn't use (Shopify v1).
  it.each(["After you save the request (step 6), test on dev stores.", "Repeat Step 2 for production."])(
    "step number %j → STEP_REFERENCE warning",
    (text) => {
      const g = validGuide();
      g.waiting.whileWaiting[0] = { ...g.waiting.whileWaiting[0], text };
      expect(warn(checkGuide(g, "agent"), "STEP_REFERENCE")).toHaveLength(1);
    },
  );

  it("no false positive on 2-step verification", () => {
    const g = validGuide();
    g.waiting.whileWaiting[0] = { ...g.waiting.whileWaiting[0], text: "Turn on 2-step verification for the developer account." };
    expect(warn(checkGuide(g, "agent"), "STEP_REFERENCE")).toHaveLength(0);
  });

  it("style warnings alone still meet the bar", () => {
    const g = validGuide();
    g.waiting.prepare[0] = { ...g.waiting.prepare[0], text: "I couldn't confirm this (see step 6)." };
    expect(checkGuide(g, "agent").issues.every((i) => i.severity === "warning")).toBe(true);
  });
});

describe("checkGuide: paths (audience + blocker)", () => {
  // Protects: a path the reader can't match to their situation.
  it("blank audience on any path → AUDIENCE_MISSING", () => {
    const g = validGuide();
    g.decision.otherBundles[0].audience = "  ";
    const r = checkGuide(g, "agent");
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "AUDIENCE_MISSING", path: "decision.otherBundles.0", severity: "error" }));
  });

  // Protects: the main blocker of a path being treated as a side note (it drives the choice of path).
  it("blocker must be decision-critical", () => {
    const g = validGuide();
    g.decision.headline.blocker = claim({ decisionCritical: false });
    expect(checkGuide(g, "agent").issues).toContainEqual(
      expect.objectContaining({ code: "DC_REQUIRED", path: "decision.headline.blocker" }),
    );
  });

  it("blocker gets the normal claim checks (sourced + DC needs a quote)", () => {
    const g = validGuide();
    g.decision.otherBundles[0].blocker = claim({ quote: "" });
    expect(checkGuide(g, "agent").issues).toContainEqual(
      expect.objectContaining({ code: "QUOTE_MISSING", path: "decision.otherBundles.0.blocker" }),
    );
  });

  // Protects: v1 guides (no audience / blocker) silently rendering half a fork table.
  it("a v1 guide without audience/blocker → SCHEMA error", () => {
    const g = validGuide() as unknown as { decision: { headline: Record<string, unknown> } };
    delete g.decision.headline.audience;
    delete g.decision.headline.blocker;
    expect(codes(checkGuide(g, "agent"))).toContain("SCHEMA");
  });
});

describe("checkGuide", () => {
  it("a guide meeting the bar has no issues", () => {
    const r = checkGuide(validGuide(), "agent");
    expect(r.issues).toEqual([]);
    expect(r.guide?.app.name).toBe("Shopify");
  });

  // Protects: malformed agent output reaching the page.
  it("structurally invalid input → SCHEMA error, guide null", () => {
    const g: Record<string, unknown> = { ...validGuide() };
    delete g.decision;
    const r = checkGuide(g, "agent");
    expect(r.guide).toBeNull();
    expect(codes(r)).toContain("SCHEMA");
  });

  it("extra unknown fields are rejected (strict objects)", () => {
    const r = checkGuide({ ...validGuide(), origin: "hitl" }, "agent");
    expect(codes(r)).toContain("SCHEMA");
  });

  // Protects: zero overconfidence. A "yes"/"no" (or a gate value) can't rest on a claim marked unknown,
  // and an "unknown" answer can't carry a claim that pretends to know.
  it.each([
    ["yes answer, unknown claim", "yes", "unknown"],
    ["unknown answer, sourced claim", "unknown", "sourced"],
  ] as const)("%s → ANSWER_LABEL_MISMATCH", (_, answer, label) => {
    const g = validGuide();
    g.decision.headline.questions.identityCheck = {
      answer,
      claim: claim(label === "unknown" ? { label, source: "", quote: "", resolveBy: "Check the console." } : {}),
    };
    expect(errorsAt(checkGuide(g, "agent"), "ANSWER_LABEL_MISMATCH")).toEqual([
      "decision.headline.questions.identityCheck",
    ]);
  });

  it.each([
    ["known gate, unknown claim", "per_org_install", "unknown"],
    ["unknown gate, sourced claim", "unknown", "sourced"],
  ] as const)("%s → ANSWER_LABEL_MISMATCH", (_, value, label) => {
    const g = validGuide();
    g.decision.customerGate = {
      value,
      claim: claim(label === "unknown" ? { label, source: "", quote: "", resolveBy: "Ask an admin." } : {}),
    };
    expect(errorsAt(checkGuide(g, "agent"), "ANSWER_LABEL_MISMATCH")).toEqual(["decision.customerGate"]);
  });

  // Protects: agent requirement 4. A setup link that isn't a real URL is a dead end.
  it.each(["shopify.dev/docs", "see docs"])("providerDocsUrl %j → SOURCE_MISSING", (url) => {
    const g = validGuide();
    g.setup.providerDocsUrl = url;
    expect(errorsAt(checkGuide(g, "agent"), "SOURCE_MISSING")).toEqual(["setup.providerDocsUrl"]);
  });

  // Protects: the core promise. Only a real console run produces `tested`.
  it("agent-written guide with a tested claim → TESTED_FROM_AGENT", () => {
    const g = validGuide();
    g.decision.needOwnApp = claim({ label: "tested", source: "attempt:shopify-2026-12-07", quote: "" });
    expect(errorsAt(checkGuide(g, "agent"), "TESTED_FROM_AGENT")).toEqual(["decision.needOwnApp"]);
  });

  it("library guide may carry tested claims that cite an attempt", () => {
    const g = validGuide();
    g.decision.needOwnApp = claim({ label: "tested", source: "attempt:shopify-2026-12-07", quote: "" });
    expect(checkGuide(g, "library").issues).toEqual([]);
  });

  it("tested claim citing a URL instead of an attempt → SOURCE_MISSING", () => {
    const g = validGuide();
    g.decision.needOwnApp = claim({ label: "tested", source: URL_A, quote: "" });
    expect(errorsAt(checkGuide(g, "library"), "SOURCE_MISSING")).toEqual(["decision.needOwnApp"]);
  });

  // Protects: "sourced" with nothing to check it against.
  it.each(["", "  ", "shopify docs", "ftp://x.y"])("sourced claim with source %j → SOURCE_MISSING", (source) => {
    const g = validGuide();
    g.decision.recurringObligation = claim({ source });
    expect(errorsAt(checkGuide(g, "agent"), "SOURCE_MISSING")).toEqual(["decision.recurringObligation"]);
  });

  // Protects: agent requirement 2 (no number without a page sentence), generalised to all DC sourced claims.
  it("decision-critical sourced claim without a quote → QUOTE_MISSING", () => {
    const g = validGuide();
    g.decision.recurringObligation = claim({ quote: "  " });
    expect(errorsAt(checkGuide(g, "agent"), "QUOTE_MISSING")).toEqual(["decision.recurringObligation"]);
  });

  it("non-DC sourced claim may omit the quote", () => {
    const g = validGuide();
    g.waiting.prepare = [claim({ decisionCritical: false, quote: "" })];
    expect(checkGuide(g, "agent").issues).toEqual([]);
  });

  it.each(["2026-13-01", "06/12/2026", "yesterday", ""])("verifiedOn %j → DATE_INVALID", (verifiedOn) => {
    const g = validGuide();
    g.decision.effort = claim({ ...g.decision.effort, verifiedOn });
    expect(errorsAt(checkGuide(g, "agent"), "DATE_INVALID")).toEqual(["decision.effort"]);
  });

  // Protects: quality bar 5.
  it("unknown claim without resolveBy → UNKNOWN_UNRESOLVED", () => {
    const g = validGuide();
    g.decision.approvalWait = { ...g.decision.approvalWait, resolveBy: "" };
    expect(errorsAt(checkGuide(g, "agent"), "UNKNOWN_UNRESOLVED")).toEqual(["decision.approvalWait"]);
  });

  // Protects: quality bar 2 / agent requirement 1. The tier must follow from the shown answers.
  it("tier that doesn't follow from the answers → TIER_MISMATCH", () => {
    const g = validGuide();
    g.decision.headline.tier = "moderate"; // the baseline's original mistake: data review = yes, tier Moderate
    expect(errorsAt(checkGuide(g, "agent"), "TIER_MISMATCH")).toEqual(["decision.headline"]);
  });

  // Protects: the "publish with a warning" decision.
  it("unknown headline tier → warning only, guide still usable", () => {
    const g = validGuide();
    g.decision.headline.questions.gated = {
      answer: "unknown",
      claim: claim({ label: "unknown", source: "", quote: "", resolveBy: "Check the partner program page." }),
    };
    g.decision.headline.tier = "unknown";
    const r = checkGuide(g, "agent");
    expect(r.issues).toEqual([expect.objectContaining({ code: "TIER_UNKNOWN", severity: "warning" })]);
    expect(r.guide).not.toBeNull();
  });

  // Protects: agent requirement 6. Fields that decide the commitment must be flagged for the P5 audit.
  it.each([
    ["needOwnApp", (g: Guide) => (g.decision.needOwnApp.decisionCritical = false)],
    ["approvalWait", (g: Guide) => (g.decision.approvalWait.decisionCritical = false)],
    ["customerGate.claim", (g: Guide) => (g.decision.customerGate.claim.decisionCritical = false)],
    ["recurringObligation", (g: Guide) => (g.decision.recurringObligation.decisionCritical = false)],
    ["irreversibleChoices.0", (g: Guide) => (g.decision.irreversibleChoices[0].decisionCritical = false)],
    ["headline.questions.dataReview.claim", (g: Guide) => (g.decision.headline.questions.dataReview.claim.decisionCritical = false)],
  ])("decision.%s not flagged DC → DC_REQUIRED", (path, mutate) => {
    const g = validGuide();
    mutate(g);
    expect(errorsAt(checkGuide(g, "agent"), "DC_REQUIRED")).toEqual([`decision.${path}`]);
  });

  // Protects: quality bar 4.
  it.each(["", "   "])("'you take over' with reason %j → TAKEOVER_REASON", (takeoverReason) => {
    const g = validGuide();
    g.setup.items[1].takeoverReason = takeoverReason;
    expect(errorsAt(checkGuide(g, "agent"), "TAKEOVER_REASON")).toEqual(["setup.items.1"]);
  });

  // Protects: the bundle rule (split only when the tier differs).
  it("extra bundle with the same tier as the headline → BUNDLE_SAME_TIER", () => {
    const g = validGuide();
    g.decision.otherBundles[0].questions.dataReview = yes();
    g.decision.otherBundles[0].tier = "hard";
    expect(errorsAt(checkGuide(g, "agent"), "BUNDLE_SAME_TIER")).toEqual(["decision.otherBundles.0"]);
  });

  // Protects: quality bar 3 / agent requirement 5 (one screen, has a recommendation).
  it("missing recommendation → RECOMMENDATION_MISSING", () => {
    const g = validGuide();
    g.decision.recommendation = " ";
    expect(errorsAt(checkGuide(g, "agent"), "RECOMMENDATION_MISSING")).toEqual(["decision.recommendation"]);
  });

  it.each([
    ["decision.recommendation", (g: Guide) => (g.decision.recommendation = "x".repeat(301))],
    ["decision.launchRisks", (g: Guide) => (g.decision.launchRisks = Array(6).fill(g.decision.launchRisks[0]))],
    ["decision.otherBundles", (g: Guide) => (g.decision.otherBundles = Array(4).fill(g.decision.otherBundles[0]))],
    ["decision.irreversibleChoices", (g: Guide) => (g.decision.irreversibleChoices = Array(4).fill(g.decision.irreversibleChoices[0]))],
    ["decision.needOwnApp", (g: Guide) => (g.decision.needOwnApp.text = "x".repeat(281))],
  ])("%s over its limit → TOO_LONG", (path, mutate) => {
    const g = validGuide();
    mutate(g);
    expect(errorsAt(checkGuide(g, "agent"), "TOO_LONG")).toContain(path);
  });

  it("reports every issue, not just the first", () => {
    const g = validGuide();
    g.decision.recommendation = "";
    g.setup.items[1].takeoverReason = "";
    g.decision.headline.tier = "easy";
    expect(new Set(codes(checkGuide(g, "agent")))).toEqual(
      new Set(["RECOMMENDATION_MISSING", "TAKEOVER_REASON", "TIER_MISMATCH"]),
    );
  });
});

describe("guideJsonSchema (sent to the API as the output format in 2b)", () => {
  // Protects: a schema the structured-output API rejects (it requires additionalProperties:false
  // on every object and doesn't support length/number constraints).
  it("every object is closed and lists all its properties as required", () => {
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node !== "object" || node === null) return;
      const n = node as Record<string, unknown>;
      if (n.type === "object") {
        expect(n.additionalProperties).toBe(false);
        expect(new Set(n.required as string[])).toEqual(new Set(Object.keys(n.properties as object)));
      }
      for (const k of ["minLength", "maxLength", "minimum", "maximum", "minItems", "maxItems"]) {
        expect(n).not.toHaveProperty(k);
      }
      Object.values(n).forEach(walk);
    };
    walk(guideJsonSchema());
  });

  // Protects: the live 400 "too many parameters with union types" (limit 16; nullable fields count).
  // Absent values are "" instead of null, so the schema has no unions at all.
  it("has no union types (no type arrays, no anyOf)", () => {
    const json = JSON.stringify(guideJsonSchema());
    expect(json).not.toMatch(/"type":\[/);
    expect(json).not.toContain('"anyOf"');
  });

  // Protects: the live 400 "compiled grammar is too large". Claim must be defined once ($defs), not inlined ~19 times.
  it("defines Claim once and references it", () => {
    const json = JSON.stringify(guideJsonSchema());
    expect(json.match(/"verifiedOn":/g)).toHaveLength(1);
    expect(json).toContain('"$ref"');
  });
});

describe("empty string means none", () => {
  it("a guide with no provider docs link is allowed", () => {
    const g = validGuide();
    g.setup.providerDocsUrl = "";
    expect(checkGuide(g, "agent").issues).toEqual([]);
  });
});
