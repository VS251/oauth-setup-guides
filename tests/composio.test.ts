import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getComposioFacts, toSlug } from "../lib/composio";

const FIXTURES = join(__dirname, "fixtures", "composio");
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));

const KEY = "ak_test_SECRET_do_not_leak";

type Route = { status: number; body: unknown } | "timeout" | Error;

// Fake fetch keyed by URL substring. Records calls so tests can assert what was (not) requested.
function fakeFetch(routes: Record<string, Route>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = async (url: string | URL, init?: RequestInit): Promise<Response> => {
    const u = url.toString();
    calls.push({ url: u, init });
    const key = Object.keys(routes).find((k) => u.includes(k));
    if (!key) throw new Error(`unexpected request: ${u}`);
    const route = routes[key];
    if (route instanceof Error) throw route;
    if (route === "timeout") {
      return new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      });
    }
    return new Response(JSON.stringify(route.body), { status: route.status });
  };
  return { fn: fn as typeof fetch, calls };
}

const opts = (f: typeof fetch, extra: object = {}) => ({
  apiKey: KEY,
  fetch: f,
  timeoutMs: 50,
  ...extra,
});

describe("toSlug: input → Composio toolkit slug", () => {
  // Protects: wasted or wrong lookups from casual user input.
  it.each([
    [" Gmail ", "gmail"],
    ["SHOPIFY", "shopify"],
    ["https://www.shopify.com/", "shopify"],
    ["linkedin.com", "linkedin"],
    ["http://github.com/some/path?x=1", "github"],
  ])("%j → %j", (input, expected) => {
    expect(toSlug(input)).toBe(expected);
  });

  it.each(["", "   ", "https://", "!!!"])("%j → null (nothing to look up)", (input) => {
    expect(toSlug(input)).toBeNull();
  });
});

describe("getComposioFacts", () => {
  // Case 1. Protects: misreading the managed-auth field.
  it("Gmail: managed OAuth app exists, default scopes and auth schemes parsed", async () => {
    const { fn } = fakeFetch({ "/toolkits/gmail": { status: 200, body: fixture("toolkit_gmail") } });
    const f = await getComposioFacts("Gmail", opts(fn));
    expect(f.found).toBe(true);
    expect(f.slug).toBe("gmail");
    expect(f.managedOAuth).toBe(true);
    expect(f.authSchemes).toEqual(expect.arrayContaining(["OAUTH2", "S2S_OAUTH2"]));
    expect(f.defaultScopes).toContain("https://mail.google.com/");
    expect(f.managedAppScopes).toContain("https://mail.google.com/");
    expect(f.managedAppScopes).not.toContain("https://www.googleapis.com/auth/gmail.send");
    expect(f.errors).toEqual([]);
  });

  // Case 2. Protects: crashing on null fields; losing the redirect URI (Shopify Q16).
  it("Shopify: no managed app, redirect URI reported, null all_scopes handled", async () => {
    const { fn } = fakeFetch({ "/toolkits/shopify": { status: 200, body: fixture("toolkit_shopify") } });
    const f = await getComposioFacts("https://www.shopify.com/", opts(fn));
    expect(f.found).toBe(true);
    expect(f.managedOAuth).toBe(false);
    expect(f.managedAppScopes).toBeUndefined();
    expect(f.redirectUri).toBe("https://backend.composio.dev/api/v1/auth-apps/add");
    expect(f.defaultScopes).toEqual(expect.arrayContaining(["read_customers", "read_orders"]));
    expect(f.errors).toEqual([]);
  });

  // Case 3. Protects: dropping conditional scopes, which would resurrect the overturned Gmail claim.
  it("recommended scopes for GMAIL_SEND_EMAIL keep both sets and the conditional gmail.readonly", async () => {
    const { fn, calls } = fakeFetch({
      "/scopes/recommended": { status: 200, body: fixture("scopes_gmail_send") },
      "/toolkits/gmail": { status: 200, body: fixture("toolkit_gmail") },
    });
    const f = await getComposioFacts("gmail", opts(fn, { tools: ["GMAIL_SEND_EMAIL"] }));
    expect(f.recommendedScopes?.leastPrivilege).toContain("https://www.googleapis.com/auth/gmail.readonly");
    expect(f.recommendedScopes?.leastPrivilege).toContain("https://www.googleapis.com/auth/gmail.send");
    expect(f.recommendedScopes?.fewest).toContain("https://www.googleapis.com/auth/gmail.modify");
    expect(f.recommendedScopes?.conditional).toContainEqual({
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      tools: ["GMAIL_SEND_EMAIL"],
    });
    const post = calls.find((c) => c.url.includes("/scopes/recommended"));
    expect(post?.init?.method).toBe("POST");
    expect(JSON.parse(String(post?.init?.body))).toEqual({ tools: ["GMAIL_SEND_EMAIL"] });
  });

  it("does not call the scopes endpoint when no tools are given", async () => {
    const { fn, calls } = fakeFetch({ "/toolkits/gmail": { status: 200, body: fixture("toolkit_gmail") } });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(f.recommendedScopes).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  // Case 4. Protects: telling the user their key is invalid when the app just isn't in the catalog.
  it("unknown app (HTTP 404, body code 401) → found=false, no error", async () => {
    const { fn } = fakeFetch({ "/toolkits/": { status: 404, body: fixture("toolkit_notarealapp") } });
    const f = await getComposioFacts("notarealapp123", opts(fn));
    expect(f.found).toBe(false);
    expect(f.managedOAuth).toBeUndefined();
    expect(f.errors).toEqual([]);
  });

  // Case 5. Protects: a bad key masquerading as "app not supported".
  it("real 401 → found unknown (null), error names the key problem", async () => {
    const { fn } = fakeFetch({
      "/toolkits/": {
        status: 401,
        body: { error: { message: "Invalid API key", code: 401, slug: "APIKey_InvalidAPIKey", status: 401 } },
      },
    });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(f.found).toBeNull();
    expect(f.errors.join(" ")).toMatch(/api key/i);
  });

  it("missing API key → no request made, found unknown, error says so", async () => {
    const { fn, calls } = fakeFetch({});
    const f = await getComposioFacts("gmail", { fetch: fn, apiKey: "" });
    expect(calls).toHaveLength(0);
    expect(f.found).toBeNull();
    expect(f.errors.join(" ")).toMatch(/COMPOSIO_API_KEY/);
  });

  // Case 6. Protects: the whole guide failing because Composio is slow or down.
  it("timeout → found unknown, error recorded, function still resolves", async () => {
    const { fn } = fakeFetch({ "/toolkits/": "timeout" });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(f.found).toBeNull();
    expect(f.errors.join(" ")).toMatch(/timed out/i);
  });

  it("5xx → found unknown, error includes status", async () => {
    const { fn } = fakeFetch({ "/toolkits/": { status: 503, body: { error: "unavailable" } } });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(f.found).toBeNull();
    expect(f.errors.join(" ")).toMatch(/503/);
  });

  it("network error → found unknown, error recorded", async () => {
    const { fn } = fakeFetch({ "/toolkits/": new TypeError("fetch failed") });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(f.found).toBeNull();
    expect(f.errors.length).toBe(1);
  });

  // Case 7. Protects: one experimental endpoint taking down every other fact.
  it.each([
    ["shape change", { status: 200, body: { scopes: "not-an-object" } }],
    ["server error", { status: 500, body: {} }],
  ] as const)("scopes endpoint %s → recommendedScopes unknown, toolkit facts kept", async (_, route) => {
    const { fn } = fakeFetch({
      "/scopes/recommended": route,
      "/toolkits/gmail": { status: 200, body: fixture("toolkit_gmail") },
    });
    const f = await getComposioFacts("gmail", opts(fn, { tools: ["GMAIL_SEND_EMAIL"] }));
    expect(f.recommendedScopes).toBeUndefined();
    expect(f.found).toBe(true);
    expect(f.managedOAuth).toBe(true);
    expect(f.errors.length).toBe(1);
  });

  it("toolkit 200 with unexpected shape → found true, unparsed fields unknown, error recorded", async () => {
    const { fn } = fakeFetch({ "/toolkits/gmail": { status: 200, body: { slug: "gmail" } } });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(f.found).toBe(true);
    expect(f.managedOAuth).toBeUndefined();
    expect(f.errors.length).toBeGreaterThan(0);
  });

  // Case 8 (empty input half). Protects: a wasted API call on nothing.
  it("empty input → no request, found unknown", async () => {
    const { fn, calls } = fakeFetch({});
    const f = await getComposioFacts("   ", opts(fn));
    expect(calls).toHaveLength(0);
    expect(f.found).toBeNull();
    expect(f.slug).toBeNull();
  });

  // Case 9. Protects: the key leaking into errors that end up in the UI or logs.
  it("never puts the API key in the result, even if an error message contains it", async () => {
    const { fn } = fakeFetch({ "/toolkits/": new Error(`request failed with x-api-key=${KEY}`) });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(JSON.stringify(f)).not.toContain(KEY);
  });

  it("sends the key as x-api-key and records the time and endpoints used", async () => {
    const { fn, calls } = fakeFetch({ "/toolkits/gmail": { status: 200, body: fixture("toolkit_gmail") } });
    const f = await getComposioFacts("gmail", opts(fn));
    expect(new Headers(calls[0].init?.headers).get("x-api-key")).toBe(KEY);
    expect(calls[0].url).toBe("https://backend.composio.dev/api/v3.1/toolkits/gmail");
    expect(Number.isNaN(Date.parse(f.fetchedAt))).toBe(false);
    expect(f.sources).toEqual(["https://backend.composio.dev/api/v3.1/toolkits/gmail"]);
  });
});
