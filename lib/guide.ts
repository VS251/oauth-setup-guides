// Guide format (notes/guide-schema.md) and the quality bar a guide must meet to enter the library.
// One zod definition gives the TS type, runtime validation, and the JSON schema sent to the API.
// Length limits live in checkGuide, not the schema: structured outputs reject length constraints.
// "" means none (not null): structured outputs allow at most 16 union-typed fields, and each nullable counts.
import { z } from "zod";

const Label = z.enum(["tested", "sourced", "inferred", "unknown"]);
const Tier = z.enum(["gated", "hard", "moderate", "easy", "unknown"]);
const AnswerValue = z.enum(["yes", "no", "unknown"]);

const ClaimSchema = z.strictObject({
  text: z.string(),
  label: Label,
  /** http(s) URL for `sourced`; `attempt:<id>` for `tested`; "" when there is none. */
  source: z.string(),
  /** The sentence on the source page that supports the claim. Required for decision-critical `sourced`. */
  quote: z.string(),
  verifiedOn: z.string(),
  decisionCritical: z.boolean(),
  /** For `unknown`: what would resolve it. */
  resolveBy: z.string(),
});

const AnswerSchema = z.strictObject({ answer: AnswerValue, claim: ClaimSchema });

const BundleSchema = z.strictObject({
  name: z.string(),
  scopes: z.array(z.string()),
  questions: z.strictObject({
    gated: AnswerSchema,
    dataReview: AnswerSchema,
    identityCheck: AnswerSchema,
  }),
  tier: Tier,
  /** Who this path is for, e.g. "Apps for one merchant or one Plus org". */
  audience: z.string(),
  /** The one thing most likely to stop or delay this path. */
  blocker: ClaimSchema,
});

const GuideSchema = z.strictObject({
  app: z.strictObject({
    name: z.string(),
    slug: z.string(),
    website: z.string(),
  }),
  decision: z.strictObject({
    needOwnApp: ClaimSchema,
    headline: BundleSchema,
    otherBundles: z.array(BundleSchema),
    effort: ClaimSchema,
    approvalWait: ClaimSchema,
    customerGate: z.strictObject({
      value: z.enum(["none", "org_approval", "per_org_install", "unknown"]),
      claim: ClaimSchema,
    }),
    recurringObligation: ClaimSchema,
    irreversibleChoices: z.array(ClaimSchema),
    launchRisks: z.array(z.strictObject({ trigger: z.string(), claim: ClaimSchema })),
    recommendation: z.string(),
  }),
  waiting: z.strictObject({
    prepare: z.array(ClaimSchema),
    rejectionReasons: z.array(ClaimSchema),
    whileWaiting: z.array(ClaimSchema),
    ifRejected: z.array(ClaimSchema),
  }),
  setup: z.strictObject({
    providerDocsUrl: z.string(),
    items: z.array(
      z.strictObject({
        kind: z.enum(["composio", "console", "trap"]),
        claim: ClaimSchema,
        actor: z.enum(["agent", "you"]),
        takeoverReason: z.string(),
      }),
    ),
  }),
});

export type Claim = z.infer<typeof ClaimSchema>;
export type Bundle = z.infer<typeof BundleSchema>;
export type Guide = z.infer<typeof GuideSchema>;
export type TierValue = z.infer<typeof Tier>;

/** Who produced the guide. Supplied by the caller, never read from the guide, so a model can't promote itself. */
export type Origin = "agent" | "library";

export type Issue = {
  severity: "error" | "warning";
  code: string;
  path: string;
  message: string;
};

export const LIMITS = {
  claimText: 280,
  recommendation: 300,
  launchRisks: 5,
  otherBundles: 3,
  irreversibleChoices: 3,
} as const;

export function guideJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(GuideSchema, { reused: "ref" }) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}

/** First "yes" wins; an "unknown" before any "yes" means the tier can't be known. */
export function deriveTier(q: Bundle["questions"]): TierValue {
  const order: [keyof Bundle["questions"], TierValue][] = [
    ["gated", "gated"],
    ["dataReview", "hard"],
    ["identityCheck", "moderate"],
  ];
  for (const [key, tier] of order) {
    if (q[key].answer === "yes") return tier;
    if (q[key].answer === "unknown") return "unknown";
  }
  return "easy";
}

function isHttpUrl(s: string): boolean {
  if (!s || !/^https?:\/\/\S+$/.test(s)) return false;
  try {
    new URL(s);
    return true;
  } catch {
    return false;
  }
}

function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const blank = (s: string) => !s.trim();

type ClaimAt = { path: string; claim: Claim; mustBeDC: boolean };

function bundleClaims(b: Bundle, path: string): ClaimAt[] {
  return [
    ...(["gated", "dataReview", "identityCheck"] as const).map((k) => ({
      path: `${path}.questions.${k}.claim`,
      claim: b.questions[k].claim,
      mustBeDC: true,
    })),
    { path: `${path}.blocker`, claim: b.blocker, mustBeDC: true },
  ];
}

function allClaims(g: Guide): ClaimAt[] {
  const d = g.decision;
  const list = (arr: Claim[], path: string, mustBeDC: boolean): ClaimAt[] =>
    arr.map((claim, i) => ({ path: `${path}.${i}`, claim, mustBeDC }));
  return [
    { path: "decision.needOwnApp", claim: d.needOwnApp, mustBeDC: true },
    ...bundleClaims(d.headline, "decision.headline"),
    ...d.otherBundles.flatMap((b, i) => bundleClaims(b, `decision.otherBundles.${i}`)),
    { path: "decision.effort", claim: d.effort, mustBeDC: false },
    { path: "decision.approvalWait", claim: d.approvalWait, mustBeDC: true },
    { path: "decision.customerGate.claim", claim: d.customerGate.claim, mustBeDC: true },
    { path: "decision.recurringObligation", claim: d.recurringObligation, mustBeDC: true },
    ...list(d.irreversibleChoices, "decision.irreversibleChoices", true),
    ...d.launchRisks.map((r, i) => ({ path: `decision.launchRisks.${i}.claim`, claim: r.claim, mustBeDC: false })),
    ...list(g.waiting.prepare, "waiting.prepare", false),
    ...list(g.waiting.rejectionReasons, "waiting.rejectionReasons", false),
    ...list(g.waiting.whileWaiting, "waiting.whileWaiting", false),
    ...list(g.waiting.ifRejected, "waiting.ifRejected", false),
    ...g.setup.items.map((it, i) => ({ path: `setup.items.${i}.claim`, claim: it.claim, mustBeDC: false })),
  ];
}

function checkClaim({ path, claim, mustBeDC }: ClaimAt, origin: Origin, issues: Issue[]): void {
  const err = (code: string, message: string) => issues.push({ severity: "error", code, path, message });

  if (claim.label === "tested") {
    if (origin === "agent") err("TESTED_FROM_AGENT", "Only a real console run can produce a tested claim.");
    if (!claim.source.startsWith("attempt:")) err("SOURCE_MISSING", "A tested claim must cite an attempt:<id>.");
  }
  if (claim.label === "sourced") {
    if (!isHttpUrl(claim.source)) err("SOURCE_MISSING", "A sourced claim must cite an http(s) URL.");
    if (claim.decisionCritical && blank(claim.quote)) {
      err("QUOTE_MISSING", "A decision-critical sourced claim must quote the supporting sentence.");
    }
  }
  if (claim.label === "unknown" && blank(claim.resolveBy)) {
    err("UNKNOWN_UNRESOLVED", "An unknown claim must say what would resolve it.");
  }
  if (!isIsoDate(claim.verifiedOn)) err("DATE_INVALID", `verifiedOn must be YYYY-MM-DD, got "${claim.verifiedOn}".`);
  if (mustBeDC && !claim.decisionCritical) err("DC_REQUIRED", "This field changes the decision; flag it decision-critical.");
  if (claim.text.length > LIMITS.claimText) err("TOO_LONG", `Claim text over ${LIMITS.claimText} characters.`);

  // Style: warnings, not errors, so they never trigger a paid repair pass; they show on the page instead.
  const warn = (code: string, message: string) => issues.push({ severity: "warning", code, path, message });
  if (FIRST_PERSON.test(claim.text)) warn("FIRST_PERSON", "Written in first person; state the evidence instead.");
  if (STEP_REFERENCE.test(claim.text)) warn("STEP_REFERENCE", "Refers to a step by number, which may not match this page.");
}

// Case-sensitive on purpose: "US" (the country) must not match "us".
const FIRST_PERSON = /\b(I|[Ww]e|[Oo]ur|[Uu]s)\b/;
const STEP_REFERENCE = /\bstep\s+\d+\b/i;

export function checkGuide(input: unknown, origin: Origin): { guide: Guide | null; issues: Issue[] } {
  const parsed = GuideSchema.safeParse(input);
  if (!parsed.success) {
    return {
      guide: null,
      issues: parsed.error.issues.map((i) => ({
        severity: "error" as const,
        code: "SCHEMA",
        path: i.path.join("."),
        message: i.message,
      })),
    };
  }

  const g = parsed.data;
  const d = g.decision;
  const issues: Issue[] = [];
  const err = (code: string, path: string, message: string) => issues.push({ severity: "error", code, path, message });

  for (const c of allClaims(g)) checkClaim(c, origin, issues);

  const bundles: [Bundle, string][] = [
    [d.headline, "decision.headline"],
    ...d.otherBundles.map((b, i): [Bundle, string] => [b, `decision.otherBundles.${i}`]),
  ];
  for (const [b, path] of bundles) {
    if (blank(b.audience)) err("AUDIENCE_MISSING", path, "Every path must say who it is for.");
    const expected = deriveTier(b.questions);
    if (b.tier !== expected) err("TIER_MISMATCH", path, `Answers give tier "${expected}", guide says "${b.tier}".`);
  }
  if (d.headline.tier === "unknown") {
    issues.push({
      severity: "warning",
      code: "TIER_UNKNOWN",
      path: "decision.headline",
      message: "Tier unknown; shown with a warning naming what would resolve it.",
    });
  }
  // A stated answer must not rest on an unknown claim, and an unknown answer must not claim to know.
  const consistent = (value: string, claim: Claim) => (value === "unknown") === (claim.label === "unknown");
  for (const [b, path] of bundles) {
    for (const k of ["gated", "dataReview", "identityCheck"] as const) {
      if (!consistent(b.questions[k].answer, b.questions[k].claim)) {
        err("ANSWER_LABEL_MISMATCH", `${path}.questions.${k}`, `Answer "${b.questions[k].answer}" contradicts claim label "${b.questions[k].claim.label}".`);
      }
    }
  }
  if (!consistent(d.customerGate.value, d.customerGate.claim)) {
    err("ANSWER_LABEL_MISMATCH", "decision.customerGate", `Gate "${d.customerGate.value}" contradicts claim label "${d.customerGate.claim.label}".`);
  }

  if (!blank(g.setup.providerDocsUrl) && !isHttpUrl(g.setup.providerDocsUrl)) {
    err("SOURCE_MISSING", "setup.providerDocsUrl", "Provider docs link must be an http(s) URL or empty.");
  }

  d.otherBundles.forEach((b, i) => {
    if (b.tier === d.headline.tier) {
      err("BUNDLE_SAME_TIER", `decision.otherBundles.${i}`, "Split into a bundle only when the tier differs.");
    }
  });

  g.setup.items.forEach((it, i) => {
    if (it.actor === "you" && blank(it.takeoverReason)) {
      err("TAKEOVER_REASON", `setup.items.${i}`, "Every 'you take over' step needs a reason.");
    }
  });

  if (blank(d.recommendation)) err("RECOMMENDATION_MISSING", "decision.recommendation", "The decision card needs a recommendation.");
  if (d.recommendation.length > LIMITS.recommendation) {
    err("TOO_LONG", "decision.recommendation", `Recommendation over ${LIMITS.recommendation} characters.`);
  }
  const countLimits: [unknown[], number, string][] = [
    [d.launchRisks, LIMITS.launchRisks, "decision.launchRisks"],
    [d.otherBundles, LIMITS.otherBundles, "decision.otherBundles"],
    [d.irreversibleChoices, LIMITS.irreversibleChoices, "decision.irreversibleChoices"],
  ];
  for (const [arr, max, path] of countLimits) {
    if (arr.length > max) err("TOO_LONG", path, `More than ${max} items; the decision card must fit one screen.`);
  }

  return { guide: g, issues };
}
