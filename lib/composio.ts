// Composio facts fetched by code before the research agent runs (decisions.md: Stack).
// Never throws: anything we can't establish is left undefined (= unknown) and explained in `errors`.

const BASE_URL = "https://backend.composio.dev/api/v3.1";
const DEFAULT_TIMEOUT_MS = 8000;

export type RecommendedScopes = {
  leastPrivilege: string[];
  fewest: string[];
  conditional: { scope: string; tools: string[] }[];
};

export type ComposioFacts = {
  input: string;
  slug: string | null;
  /** true: in Composio's catalog. false: confirmed not in it. null: couldn't tell. */
  found: boolean | null;
  name?: string;
  managedOAuth?: boolean;
  authSchemes?: string[];
  managedAppScopes?: string[];
  defaultScopes?: string[];
  redirectUri?: string;
  recommendedScopes?: RecommendedScopes;
  fetchedAt: string;
  sources: string[];
  errors: string[];
};

export type ComposioOptions = {
  apiKey?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Composio tool slugs, e.g. ["GMAIL_SEND_EMAIL"]. Omit to skip the (experimental) scopes endpoint. */
  tools?: string[];
};

/** Best-effort input → slug. A stepping stone: "Google Mail" won't map to "gmail"; the agent handles that. */
export function toSlug(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (!value) return null;

  const looksLikeUrl = value.includes("://") || (value.includes(".") && !/\s/.test(value));
  if (looksLikeUrl) {
    let host: string;
    try {
      host = new URL(value.includes("://") ? value : `https://${value}`).hostname;
    } catch {
      return null;
    }
    const parts = host.replace(/^www\./, "").split(".").filter(Boolean);
    if (parts.length === 0) return null;
    // Take the label before the TLD: "shopify.com" → "shopify", "api.github.com" → "github".
    value = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  }

  const slug = value.replace(/[^a-z0-9_]/g, "");
  return slug || null;
}

type CallResult =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status?: number; body?: unknown; error: string };

async function call(
  url: string,
  init: RequestInit,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<CallResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { ...init, signal: controller.signal });
    const text = await res.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    if (!res.ok) return { ok: false, status: res.status, body, error: `HTTP ${res.status}` };
    return { ok: true, status: res.status, body };
  } catch (err) {
    if (controller.signal.aborted) return { ok: false, error: `timed out after ${timeoutMs}ms` };
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

function errorSlug(body: unknown): string | undefined {
  if (isObject(body) && isObject(body.error) && typeof body.error.slug === "string") {
    return body.error.slug;
  }
  return undefined;
}

function fieldDefault(detail: Record<string, unknown>, fieldName: string): string | undefined {
  const fields = detail.fields;
  if (!isObject(fields) || !isObject(fields.auth_config_creation)) return undefined;
  const creation = fields.auth_config_creation;
  for (const group of [creation.required, creation.optional]) {
    if (!Array.isArray(group)) continue;
    for (const field of group) {
      if (isObject(field) && field.name === fieldName && typeof field.default === "string") {
        return field.default;
      }
    }
  }
  return undefined;
}

function parseToolkit(body: unknown, facts: ComposioFacts): void {
  if (!isObject(body)) {
    facts.errors.push("unexpected toolkit response: not an object");
    return;
  }
  if (typeof body.name === "string") facts.name = body.name;

  if (isStringArray(body.composio_managed_auth_schemes)) {
    facts.managedOAuth = body.composio_managed_auth_schemes.includes("OAUTH2");
  } else {
    facts.errors.push("unexpected toolkit response: composio_managed_auth_schemes missing");
  }

  if (Array.isArray(body.auth_config_details)) {
    const details = body.auth_config_details.filter(isObject);
    facts.authSchemes = details.map((d) => d.mode).filter((m): m is string => typeof m === "string");
    const oauth = details.find((d) => d.mode === "OAUTH2");
    if (oauth) {
      facts.redirectUri = fieldDefault(oauth, "oauth_redirect_uri");
      const scopes = fieldDefault(oauth, "scopes");
      if (scopes !== undefined) {
        facts.defaultScopes = scopes.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
  } else {
    facts.errors.push("unexpected toolkit response: auth_config_details missing");
  }

  if (Array.isArray(body.composio_managed_auth)) {
    const apps = body.composio_managed_auth.filter(isObject).filter((m) => m.mode === "OAUTH2");
    const app = apps.find((m) => m.is_default === true) ?? apps[0];
    if (app && isObject(app.scopes) && isStringArray(app.scopes.available)) {
      facts.managedAppScopes = app.scopes.available;
    }
  }
}

function parseRecommended(body: unknown): RecommendedScopes | null {
  if (!isObject(body) || !isObject(body.scopes)) return null;
  const { least_privilege, fewest, conditional } = body.scopes;
  if (!isStringArray(least_privilege) || !isStringArray(fewest)) return null;

  // Composio lists the same scope once per condition (e.g. gmail.readonly for from_email truthy AND falsy).
  // Merge to one entry per scope; that it's always needed is already visible in leastPrivilege.
  const byScope = new Map<string, Set<string>>();
  if (Array.isArray(conditional)) {
    for (const c of conditional) {
      if (!isObject(c) || typeof c.scope !== "string") return null;
      const tools = byScope.get(c.scope) ?? new Set<string>();
      if (isStringArray(c.for)) c.for.forEach((t) => tools.add(t));
      byScope.set(c.scope, tools);
    }
  }
  return {
    leastPrivilege: least_privilege,
    fewest,
    conditional: [...byScope].map(([scope, tools]) => ({ scope, tools: [...tools] })),
  };
}

export async function getComposioFacts(
  input: string,
  options: ComposioOptions = {},
): Promise<ComposioFacts> {
  const apiKey = options.apiKey ?? process.env.COMPOSIO_API_KEY ?? "";
  const fetchFn = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const slug = toSlug(input);
  const facts: ComposioFacts = {
    input,
    slug,
    found: null,
    fetchedAt: new Date().toISOString(),
    sources: [],
    errors: [],
  };

  if (!slug) {
    facts.errors.push("no app name or website to look up");
    return facts;
  }
  if (!apiKey) {
    facts.errors.push("COMPOSIO_API_KEY is not set; Composio facts unknown");
    return facts;
  }

  const headers = { "x-api-key": apiKey, accept: "application/json" };
  const toolkitUrl = `${BASE_URL}/toolkits/${slug}`;
  const toolkit = await call(toolkitUrl, { method: "GET", headers }, fetchFn, timeoutMs);

  if (toolkit.ok) {
    facts.found = true;
    facts.sources.push(toolkitUrl);
    parseToolkit(toolkit.body, facts);
  } else if (toolkit.status === 404 && errorSlug(toolkit.body) === "Toolkit_ToolkitNotFound") {
    // Branch on HTTP status + error slug, never on body `code` (it says 401 for a missing toolkit).
    facts.found = false;
  } else if (toolkit.status === 401 || toolkit.status === 403) {
    facts.errors.push(`Composio rejected the API key (HTTP ${toolkit.status}); Composio facts unknown`);
  } else {
    facts.errors.push(`Composio toolkit lookup failed: ${toolkit.error}`);
  }

  if (facts.found && options.tools?.length) {
    const scopesUrl = `${toolkitUrl}/scopes/recommended`;
    const res = await call(
      scopesUrl,
      {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ tools: options.tools }),
      },
      fetchFn,
      timeoutMs,
    );
    const parsed = res.ok ? parseRecommended(res.body) : null;
    if (parsed) {
      facts.recommendedScopes = parsed;
      facts.sources.push(scopesUrl);
    } else {
      facts.errors.push(
        `recommended scopes unknown: ${res.ok ? "unexpected response shape" : res.error}`,
      );
    }
  }

  // Errors may echo request details; make sure the key can never reach the UI or logs.
  facts.errors = facts.errors.map((e) => e.split(apiKey).join("[redacted]"));
  return facts;
}
