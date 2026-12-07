// Research agent: app name → guide. One streamed Messages API call with server-side web tools and
// the guide JSON schema as output format (decisions.md: Stack; confirmed live, sources.md).
// Never throws: failures come back as `error`; quality-bar failures come back as `issues`.
import Anthropic from "@anthropic-ai/sdk";
import { getComposioFacts, type ComposioFacts } from "./composio";
import { checkGuide, guideJsonSchema, LIMITS, type Guide, type Issue } from "./guide";

export const MODEL = "claude-opus-5-5";
const MAX_TOKENS = 32_000;
const MAX_PAUSE_RESUMES = 3;
const MAX_APP_INPUT = 100;
const MAX_ATTEMPTS = 2; // first try + one repair pass
const PRICE = { inputPerToken: 4e-6, outputPerToken: 20e-6, cacheWriteMult: 1.25, cacheReadMult: 0.1, perSearch: 0.01 };

const TOOLS: Anthropic.MessageCreateParamsNonStreaming["tools"] = [
  { type: "web_search_20260318", name: "web_search", max_uses: 8 },
  { type: "web_fetch_20260318", name: "web_fetch", max_uses: 10 }, // HubSpot ran out at 8
];

export type ModelCall = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;

export type GenerateDeps = {
  callModel?: ModelCall;
  getFacts?: (app: string) => Promise<ComposioFacts>;
  now?: () => Date;
};

export type Usage = { inputTokens: number; outputTokens: number; webSearches: number; webFetches: number };

export type GenerateResult = {
  guide: Guide | null;
  issues: Issue[];
  /** True when a guide exists and has no error-severity issues (warnings allowed). */
  meetsBar: boolean;
  error: string | null;
  facts: ComposioFacts | null;
  attempts: number;
  apiCalls: number;
  usage: Usage;
  costUsd: number;
  ms: number;
};

const SYSTEM = `You write decision guides for developers who must create their own OAuth app with a provider so their users can connect through Composio. The reader's question: "Can I launch on my date, and what could block me?"

RESEARCH FIRST. Use web_search and web_fetch on the provider's official docs before writing. Prefer fetching the page you cite over relying on a search snippet. Composio facts are given below; do not contradict them.
Before you settle on "unknown": if the resolveBy you would write is a page, fetch it now and use what it says. Save fetches for pages you will cite.

LABELS (every claim):
- "sourced": an official page says it. source = the http(s) URL; quote = an exact sentence copied from that page that itself states the claim's key fact, not a heading or a lead-in ("The following users can…"). A number (time, users, price) is sourced only if the quoted sentence contains it.
- "inferred": your reasoning from sources; give the reason in the text. source/quote may be "".
- "unknown": not established. resolveBy = what would settle it (a page to check, a console step, a person to ask).
- Never use "tested": only a human-run console attempt can produce it.
- Never label a claim more certain than its evidence. When in doubt, choose the weaker label.
- verifiedOn = today's date. Use "" for none, never null.

TIER (per capability bundle). Answer three questions in order, each yes/no/unknown with its own claim:
1. gated: is a partner program, paid plan or sales contact needed for API access at all?
2. dataReview: does the provider review how you handle user data for these scopes (sensitive/restricted scope review, security assessment)?
3. identityCheck: does the provider check who you are or whether the app works (brand/domain verification, listing review) before full public use?
tier = the first "yes" (gated → "gated", dataReview → "hard", identityCheck → "moderate"); all "no" → "easy". If an "unknown" comes before the first "yes", tier = "unknown". An "unknown" answer must have an "unknown" claim, and a yes/no answer must not.
PATHS. headline = the path using the scopes in Composio's default auth config. Add otherBundles (other paths) only when a different scope set OR a different audience gets a different tier (max ${LIMITS.otherBundles}). A different audience is e.g. an app for one customer org (custom/private distribution) vs. a public app for many.
Each path: name; audience = who should take it, one short phrase ("Public apps for many merchants"); blocker = a claim naming the one thing most likely to stop or delay this path (a review, a rule, a cap), with its evidence.

DECISION-CRITICAL (decisionCritical: true) for: needOwnApp, every tier answer, every path's blocker, approvalWait, customerGate, recurringObligation, irreversibleChoices. Elsewhere, true only if a wrong answer would change the developer's decision.

DECISION CARD (must fit one screen):
- needOwnApp: whether Composio's managed app covers this, and why they might still need their own (branding on the consent screen, scopes outside the managed set, rate limits).
- effort = hands-on hours; approvalWait = calendar time waiting on the provider. Separate.
- customerGate: does someone other than the person who connects have to approve or install first?
  none = the connecting user authorizes on their own, even if the consent screen is called an "install" (a store owner installing on their own store).
  org_approval = an admin of the customer's org must approve the app or consent for the org first (workspace admin allowlisting, admin consent).
  per_org_install = an admin must install the app into each customer org before its users can connect (e.g. only a Super Admin can install).
  unknown = not established.
- recurringObligation: e.g. annual security assessment, or "None found".
- irreversibleChoices: choices that can't be undone later (max ${LIMITS.irreversibleChoices}); list them first in your thinking.
- launchRisks: each with its trigger ("only if you request scope X") (max ${LIMITS.launchRisks}).
- recommendation: one concrete action plan (max ${LIMITS.recommendation} chars). If it depends on an unknown claim, name that unknown ("review time is unknown, so submit early").

WAITING FOR REVIEW: what to prepare, common rejection reasons, what to do while waiting, what to do if rejected. Provider-specific only; if nothing specific is known, one "unknown" claim saying so.

SETUP: providerDocsUrl = the provider's page for creating the app (not the review page). Then only what those docs leave out: Composio-specific steps (redirect URI, auth config fields), console-only details, traps. Each item: actor "agent" if an agent could do it, else "you" with takeoverReason (login, identity, payment, legal consent, irreversible submission).

STYLE: each claim text 1–2 sentences, under ${LIMITS.claimText} characters. No pasted checklists. Plain language.
- Address the developer as "you"; never "I" or "we". State what the evidence shows, not what you did ("The docs don't give a review time", not "I couldn't find").
- Don't refer to setup steps by step numbers; name the step instead ("after you save the data request").
- State each fact once. If another section needs it, refer to it briefly instead of repeating it.`;

function describeFacts(f: ComposioFacts): string {
  if (f.found === false) {
    return `Not in Composio's catalog (no toolkit found for slug "${f.slug}"). Composio-specific details are unknown; say so and don't invent them.`;
  }
  if (f.found === null) {
    return `Composio facts are unknown: the lookup failed (${f.errors.join("; ") || "no reason given"}). Label any Composio claim "unknown" with resolveBy "check the toolkit on docs.composio.dev".`;
  }
  const yesNo = (b: boolean | undefined) => (b === undefined ? "unknown" : b ? "yes" : "no");
  const list = (xs: string[] | undefined) => (xs?.length ? xs.join(", ") : "unknown");
  const lines = [
    `Fetched from Composio's API at ${f.fetchedAt}. Label these "sourced" with source ${f.sources[0]} and quote the field, e.g. "composio_managed_auth_schemes: [...]".`,
    `- Toolkit slug: ${f.slug}`,
    `- Managed OAuth app: ${yesNo(f.managedOAuth)}${f.managedOAuth === false ? " (every developer must create their own app)" : ""}`,
    `- Auth schemes: ${list(f.authSchemes)}`,
    `- Default auth config scopes (the headline bundle): ${list(f.defaultScopes)}`,
    `- Default redirect URI in the auth config: ${f.redirectUri ?? "unknown"}`,
  ];
  if (f.managedAppScopes) lines.push(`- Scopes available on Composio's managed app: ${list(f.managedAppScopes)}`);
  if (f.recommendedScopes) {
    lines.push(`- Composio's least-privilege scopes for the requested tools: ${list(f.recommendedScopes.leastPrivilege)}`);
  }
  if (f.errors.length) lines.push(`- Partly unknown: ${f.errors.join("; ")}`);
  return lines.join("\n");
}

export function buildPrompt(app: string, facts: ComposioFacts, today: string): { system: string; user: string } {
  const user = `App: ${app}
Today: ${today}

Composio facts:
${describeFacts(facts)}

Research this app and return the guide.`;
  return { system: SYSTEM, user };
}

function addUsage(total: Usage, m: Anthropic.Message): number {
  const u = m.usage;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const searches = u.server_tool_use?.web_search_requests ?? 0;
  total.inputTokens += u.input_tokens + cacheWrite + cacheRead;
  total.outputTokens += u.output_tokens;
  total.webSearches += searches;
  total.webFetches += u.server_tool_use?.web_fetch_requests ?? 0;
  return (
    u.input_tokens * PRICE.inputPerToken +
    cacheWrite * PRICE.inputPerToken * PRICE.cacheWriteMult +
    cacheRead * PRICE.inputPerToken * PRICE.cacheReadMult +
    u.output_tokens * PRICE.outputPerToken +
    searches * PRICE.perSearch
  );
}

function defaultModelCall(): ModelCall {
  const client = new Anthropic();
  return (params) => client.messages.stream(params).finalMessage();
}

function issueReport(issues: Issue[]): string {
  const errors = issues.filter((i) => i.severity === "error");
  return `Your guide failed these quality checks. Fix every one (research more if you need a source or quote) and return the complete corrected guide.\n${errors
    .map((i) => `- [${i.code}] ${i.path}: ${i.message}`)
    .join("\n")}`;
}

export async function generateGuide(app: string, deps: GenerateDeps = {}): Promise<GenerateResult> {
  const started = Date.now();
  const usage: Usage = { inputTokens: 0, outputTokens: 0, webSearches: 0, webFetches: 0 };
  const result: GenerateResult = {
    guide: null,
    issues: [],
    meetsBar: false,
    error: null,
    facts: null,
    attempts: 0,
    apiCalls: 0,
    usage,
    costUsd: 0,
    ms: 0,
  };
  const finish = (error: string | null = null): GenerateResult => {
    result.error = error;
    result.meetsBar = error === null && result.guide !== null && !result.issues.some((i) => i.severity === "error");
    result.ms = Date.now() - started;
    return result;
  };

  if (!app.trim()) return finish("Enter an app name or website.");
  if (app.length > MAX_APP_INPUT) return finish(`App name or website must be at most ${MAX_APP_INPUT} characters.`);

  try {
    const callModel = deps.callModel ?? defaultModelCall();
    const now = (deps.now ?? (() => new Date()))();
    result.facts = await (deps.getFacts ?? getComposioFacts)(app);
    const { system, user } = buildPrompt(app.trim(), result.facts, now.toISOString().slice(0, 10));
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: user }];
    const schema = guideJsonSchema();

    while (result.attempts < MAX_ATTEMPTS) {
      result.attempts++;

      let response: Anthropic.Message | null = null;
      for (let resumes = 0; ; resumes++) {
        response = await callModel({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          system,
          messages,
          tools: TOOLS,
          output_config: { effort: "medium", format: { type: "json_schema", schema } },
        });
        result.apiCalls++;
        result.costUsd += addUsage(usage, response);
        if (response.stop_reason !== "pause_turn") break;
        if (resumes >= MAX_PAUSE_RESUMES) return finish(`Research paused ${resumes + 1} times without finishing.`);
        // Server tools hit their per-turn limit; send the partial turn back so the server continues it.
        messages.push({ role: "assistant", content: response.content });
      }

      if (response.stop_reason === "refusal") return finish("The model declined to write this guide.");
      if (response.stop_reason === "max_tokens") return finish("The guide was truncated (output too long).");

      const text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
      const checked =
        parsed === undefined
          ? { guide: null, issues: [{ severity: "error" as const, code: "JSON", path: "", message: "Output was not valid JSON." }] }
          : checkGuide(parsed, "agent");

      // Keep a guide from an earlier attempt rather than replacing it with nothing.
      if (checked.guide || !result.guide) {
        result.guide = checked.guide;
        result.issues = checked.issues;
      }
      if (!checked.issues.some((i) => i.severity === "error")) break;
      if (result.attempts < MAX_ATTEMPTS) {
        messages.push({ role: "assistant", content: response.content });
        messages.push({ role: "user", content: issueReport(checked.issues) });
      }
    }
    return finish();
  } catch (err) {
    return finish(`Guide generation failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
