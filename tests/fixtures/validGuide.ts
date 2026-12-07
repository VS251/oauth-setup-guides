import type { Claim, Guide } from "../../lib/guide";

export const URL_A = "https://shopify.dev/docs/apps/launch/protected-customer-data";

export const claim = (over: Partial<Claim> = {}): Claim => ({
  text: "Protected customer data needs its own review.",
  label: "sourced",
  source: URL_A,
  quote: "Apps that access protected customer data must meet data protection requirements.",
  verifiedOn: "2026-12-06",
  decisionCritical: true,
  resolveBy: "",
  ...over,
});

export const no = (text = "No.") => ({ answer: "no" as const, claim: claim({ text }) });
export const yes = (text = "Yes.") => ({ answer: "yes" as const, claim: claim({ text }) });

// A minimal guide that passes the quality bar. Each test breaks exactly one thing.
export function validGuide(): Guide {
  return {
    app: { name: "Shopify", slug: "shopify", website: "https://shopify.com" },
    decision: {
      needOwnApp: claim({ text: "Composio has no managed Shopify app." }),
      headline: {
        name: "Default scopes (products, orders, customers)",
        scopes: ["read_orders", "read_customers"],
        questions: { gated: no(), dataReview: yes(), identityCheck: yes() },
        tier: "hard",
        audience: "Public apps for many merchants",
        blocker: claim({ text: "Protected customer data review before launch." }),
      },
      otherBundles: [
        {
          name: "Without customer data",
          scopes: ["read_products"],
          questions: { gated: no(), dataReview: no(), identityCheck: yes() },
          tier: "moderate",
          audience: "Catalog-only apps",
          blocker: claim({ text: "App Store listing review." }),
        },
      ],
      effort: claim({ text: "Several hours of setup.", label: "inferred", source: "", quote: "", decisionCritical: false }),
      approvalWait: claim({
        text: "No published timeline.",
        label: "unknown",
        source: "",
        quote: "",
        resolveBy: "Ask Shopify partner support, or time a real submission.",
      }),
      customerGate: { value: "per_org_install", claim: claim({ text: "Each merchant installs the app." }) },
      recurringObligation: claim({ text: "None found." }),
      irreversibleChoices: [claim({ text: "Distribution method can't be changed later." })],
      launchRisks: [{ trigger: "Only if you request customer data", claim: claim() }],
      recommendation: "Pick distribution first; start the data review on day 1.",
    },
    waiting: {
      prepare: [claim({ decisionCritical: false })],
      rejectionReasons: [claim({ decisionCritical: false })],
      whileWaiting: [claim({ decisionCritical: false })],
      ifRejected: [claim({ decisionCritical: false })],
    },
    setup: {
      providerDocsUrl: "https://shopify.dev/docs/apps/build",
      items: [
        { kind: "composio", claim: claim({ decisionCritical: false }), actor: "agent", takeoverReason: "" },
        {
          kind: "console",
          claim: claim({ decisionCritical: false }),
          actor: "you",
          takeoverReason: "Account login and identity verification.",
        },
      ],
    },
  };
}

