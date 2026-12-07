import { describe, it, expect } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { buildPrompt, generateGuide, type ModelCall } from "../lib/agent";
import type { ComposioFacts } from "../lib/composio";
import { claim, validGuide } from "./fixtures/validGuide";

const TODAY = new Date("2026-12-06T10:00:00Z");

const facts = (over: Partial<ComposioFacts> = {}): ComposioFacts => ({
  input: "Shopify",
  slug: "shopify",
  found: true,
  managedOAuth: false,
  authSchemes: ["OAUTH2", "S2S_OAUTH2"],
  defaultScopes: ["read_orders", "read_customers"],
  redirectUri: "https://backend.composio.dev/api/v1/auth-apps/add",
  fetchedAt: TODAY.toISOString(),
  sources: ["https://backend.composio.dev/api/v3.1/toolkits/shopify"],
  errors: [],
  ...over,
});

type Usage = { in?: number; out?: number; searches?: number; fetches?: number };

function message(stop: Anthropic.Message["stop_reason"], text: string, u: Usage = {}): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    stop_reason: stop,
    stop_sequence: null,
    content: text ? [{ type: "text", text, citations: null }] : [],
    usage: {
      input_tokens: u.in ?? 1000,
      output_tokens: u.out ?? 100,
      server_tool_use: { web_search_requests: u.searches ?? 0, web_fetch_requests: u.fetches ?? 0 },
    },
  } as unknown as Anthropic.Message;
}

const ok = (u?: Usage) => message("end_turn", JSON.stringify(validGuide()), u);

// Fake model: returns queued responses in order and records every request.
function fakeModel(responses: (Anthropic.Message | Error)[]) {
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const call: ModelCall = async (params) => {
    requests.push(structuredClone(params));
    const next = responses.shift();
    if (!next) throw new Error("fake model: no response queued");
    if (next instanceof Error) throw next;
    return next;
  };
  return { call, requests };
}

const deps = (call: ModelCall, f: ComposioFacts = facts()) => ({
  callModel: call,
  getFacts: async () => f,
  now: () => TODAY,
});

describe("buildPrompt", () => {
  // Protects: agent requirement 3 (Composio facts first) and the Q1-vs-Q15 contradiction from the baseline.
  it("gives the model Composio's facts as established, with their source", () => {
    const { user } = buildPrompt("Shopify", facts(), "2026-12-06");
    expect(user).toContain("Shopify");
    expect(user).toContain("2026-12-06");
    expect(user).toMatch(/managed oauth app: no/i);
    expect(user).toContain("https://backend.composio.dev/api/v1/auth-apps/add");
    expect(user).toContain("read_customers");
    expect(user).toContain("https://backend.composio.dev/api/v3.1/toolkits/shopify");
  });

  it("says plainly when the app is not in Composio's catalog", () => {
    const { user } = buildPrompt("Acme CRM", facts({ found: false, slug: "acmecrm", managedOAuth: undefined }), "2026-12-06");
    expect(user).toMatch(/not in composio's catalog/i);
  });

  // Protects: the model filling gaps from memory when Composio couldn't be reached.
  it("marks Composio facts unknown (with the reason) when the lookup failed", () => {
    const { user } = buildPrompt("Gmail", facts({ found: null, errors: ["timed out after 8000ms"] }), "2026-12-06");
    expect(user).toMatch(/unknown/i);
    expect(user).toContain("timed out after 8000ms");
  });

  // Protects: the core rules being dropped from the prompt in a later edit.
  it("system prompt carries the label rules, tier order and research requirement", () => {
    const { system } = buildPrompt("Shopify", facts(), "2026-12-06");
    for (const must of [/never .*tested/i, /gated/i, /dataReview/, /identityCheck/, /quote/i, /web_search|search/i]) {
      expect(system).toMatch(must);
    }
  });

  // Protects: prompt v2 fixes (Shopify + HubSpot reviews) being dropped in a later edit.
  it("system prompt carries the v2 rules", () => {
    const { system } = buildPrompt("Shopify", facts(), "2026-12-06");
    expect(system).toMatch(/someone other than the (person|user) (who )?connect/i); // customer gate definition
    expect(system).toMatch(/Super Admin/); // the HubSpot case as an org-level example
    expect(system).toMatch(/recommendation[^\n]*unknown/i); // names the unknowns it depends on
    expect(system).toMatch(/fetch[^\n]*resolveBy|resolveBy[^\n]*fetch/i); // fetch before settling on unknown
    expect(system).toMatch(/never "I" or "we"/i);
    expect(system).toMatch(/step numbers?/i);
    expect(system).toMatch(/lead-in/i); // quote must state the claim itself
  });

  // Protects: v2b paths: an audience split (Shopify custom vs public) must become its own path.
  it("system prompt asks for paths split by audience or scopes, each with audience and blocker", () => {
    const { system } = buildPrompt("Shopify", facts(), "2026-12-06");
    expect(system).toMatch(/audience/);
    expect(system).toMatch(/blocker/);
    expect(system).toMatch(/different audience/i);
  });
});

describe("generateGuide", () => {
  // Happy path. Protects: request shape (model, tools, schema, effort) and cost accounting.
  it("one call, valid guide → meets the bar, usage and cost reported", async () => {
    const m = fakeModel([ok({ in: 50_000, out: 5_000, searches: 6, fetches: 3 })]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.error).toBeNull();
    expect(r.meetsBar).toBe(true);
    expect(r.guide?.app.name).toBe("Shopify");
    expect(r.apiCalls).toBe(1);
    expect(r.usage).toEqual({ inputTokens: 50_000, outputTokens: 5_000, webSearches: 6, webFetches: 3 });
    // $4/MTok in, $20/MTok out, $10 per 1,000 searches
    expect(r.costUsd).toBeCloseTo(0.2 + 0.1 + 0.06, 6);

    const req = m.requests[0];
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config?.effort).toBe("medium");
    expect(req.output_config?.format?.type).toBe("json_schema");
    expect(req.tools?.map((t) => (t as { type: string }).type)).toEqual(["web_search_20260318", "web_fetch_20260318"]);
    // HubSpot used all 8 fetches and fell back to a search snippet; v2 allows 10.
    expect(req.tools?.map((t) => (t as { max_uses?: number }).max_uses)).toEqual([8, 10]);
  });

  // Protects: the facts handed to the prompt are the ones returned (and shown with the guide).
  it("returns the Composio facts it used", async () => {
    const m = fakeModel([ok()]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.facts?.slug).toBe("shopify");
  });

  // Protects: long server-tool turns being cut off and returned as a "final" answer.
  it("pause_turn → sends the paused content back and continues", async () => {
    const paused = message("pause_turn", "");
    paused.content = [{ type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: { query: "x" } }] as never;
    const m = fakeModel([paused, ok()]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.meetsBar).toBe(true);
    expect(r.apiCalls).toBe(2);
    const second = m.requests[1].messages;
    expect(second.at(-1)?.role).toBe("assistant");
    expect(second.at(-1)?.content).toEqual(paused.content);
  });

  it("too many pause_turns → error, no endless loop", async () => {
    const m = fakeModel(Array.from({ length: 10 }, () => message("pause_turn", "")));
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.guide).toBeNull();
    expect(r.error).toMatch(/pause/i);
    expect(r.apiCalls).toBe(4); // first call + 3 resumes
  });

  // Protects: half a guide shown as if complete.
  it.each([
    ["refusal", /declined|refus/i],
    ["max_tokens", /truncat|too long/i],
  ] as const)("%s → error, no guide", async (stop, pattern) => {
    const m = fakeModel([message(stop, '{"app":')]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.guide).toBeNull();
    expect(r.error).toMatch(pattern);
  });

  // Protects: the quality bar being advisory only. Errors go back to the model once.
  it("checker errors → one repair pass with the issues, fixed guide accepted", async () => {
    const bad = validGuide();
    bad.decision.approvalWait.decisionCritical = false;
    const m = fakeModel([message("end_turn", JSON.stringify(bad)), ok()]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.meetsBar).toBe(true);
    expect(r.attempts).toBe(2);
    const repair = m.requests[1].messages;
    expect(repair).toHaveLength(3); // user, assistant (first guide), user (issues)
    expect(JSON.stringify(repair[2].content)).toContain("DC_REQUIRED");
    expect(JSON.stringify(repair[2].content)).toContain("decision.approvalWait");
  });

  // Protects: an unbounded repair loop (cost) and hiding a mostly-good guide.
  it("still failing after the repair → guide returned with its errors, no third attempt", async () => {
    const bad = validGuide();
    bad.decision.approvalWait.decisionCritical = false;
    const m = fakeModel([message("end_turn", JSON.stringify(bad)), message("end_turn", JSON.stringify(bad))]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.guide).not.toBeNull();
    expect(r.meetsBar).toBe(false);
    expect(r.issues.some((i) => i.code === "DC_REQUIRED")).toBe(true);
    expect(r.attempts).toBe(2);
    expect(m.requests).toHaveLength(2);
  });

  it("warnings alone don't trigger a repair", async () => {
    const g = validGuide();
    g.decision.headline.questions.gated = {
      answer: "unknown",
      claim: claim({ label: "unknown", source: "", quote: "", resolveBy: "Check the partner page." }),
    };
    g.decision.headline.tier = "unknown";
    const m = fakeModel([message("end_turn", JSON.stringify(g))]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.meetsBar).toBe(true);
    expect(r.issues.map((i) => i.code)).toEqual(["TIER_UNKNOWN"]);
    expect(m.requests).toHaveLength(1);
  });

  it("unparseable JSON → treated as an issue and repaired", async () => {
    const m = fakeModel([message("end_turn", "not json"), ok()]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.meetsBar).toBe(true);
    expect(JSON.stringify(m.requests[1].messages[2].content)).toMatch(/JSON/);
  });

  // Protects: the agent promoting itself to `tested`. Origin is "agent" no matter what it writes.
  it("a tested claim from the model is rejected", async () => {
    const g = validGuide();
    g.decision.needOwnApp = claim({ label: "tested", source: "attempt:fake", quote: "" });
    const m = fakeModel([message("end_turn", JSON.stringify(g)), message("end_turn", JSON.stringify(g))]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.meetsBar).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain("TESTED_FROM_AGENT");
  });

  // Protects: an API outage crashing the route instead of returning a message.
  it("model call throws → error result, never throws", async () => {
    const m = fakeModel([new Error("529 overloaded")]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.guide).toBeNull();
    expect(r.error).toContain("529 overloaded");
  });

  it("usage is summed across pause, repair and all calls", async () => {
    const paused = message("pause_turn", "", { in: 10, out: 1, searches: 2 });
    paused.content = [{ type: "server_tool_use", id: "s", name: "web_search", input: {} }] as never;
    const bad = validGuide();
    bad.decision.recommendation = "";
    const m = fakeModel([paused, message("end_turn", JSON.stringify(bad), { in: 20, out: 2, searches: 1 }), ok({ in: 30, out: 3 })]);
    const r = await generateGuide("Shopify", deps(m.call));
    expect(r.usage).toEqual({ inputTokens: 60, outputTokens: 6, webSearches: 3, webFetches: 0 });
    expect(r.apiCalls).toBe(3);
  });

  // Protects: cost and prompt injection via a huge pasted "app name".
  it("app name over 100 characters → error before any call", async () => {
    const m = fakeModel([]);
    const r = await generateGuide("x".repeat(101), deps(m.call));
    expect(r.error).toMatch(/100/);
    expect(m.requests).toHaveLength(0);
  });

  it("empty app name → error before any call", async () => {
    const m = fakeModel([]);
    const r = await generateGuide("   ", deps(m.call));
    expect(r.error).toMatch(/app name/i);
    expect(m.requests).toHaveLength(0);
  });
});
