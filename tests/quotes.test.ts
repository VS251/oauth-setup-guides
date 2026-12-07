import { describe, it, expect } from "vitest";
import { apiValuesFound, pageText, normalize, quoteFound } from "../lib/quotes";

describe("pageText", () => {
  // Protects: script/style contents or tags producing false matches or hiding real text.
  it("drops tags, scripts and styles, and decodes common entities", () => {
    const html = `<html><head><style>p{x:1}</style><script>var q="Apps must";</script></head>
      <body><p>Apps that access <b>protected</b>&nbsp;customer data&#39;s rules &amp; more</p></body></html>`;
    const t = pageText(html);
    expect(t).toContain("Apps that access protected customer data's rules & more");
    expect(t).not.toContain("var q");
    expect(t).not.toContain("p{x:1}");
  });
});

describe("normalize", () => {
  // Protects: false "missing" results from typography the model or the page changed.
  it("unifies case, whitespace, curly quotes and dashes", () => {
    expect(normalize("Don’t  wait\n— “really”")).toBe(normalize("don't wait - \"really\""));
  });

  // Protects: false misses from tag removal leaving "<b>Public</b>, then" as "Public , then".
  it("ignores spaces before punctuation", () => {
    expect(normalize(pageText("<p>If you selected <strong>Public distribution</strong>, then submit.</p>"))).toBe(
      normalize("If you selected Public distribution, then submit."),
    );
  });

  // Protects: quotes the model copied from a markdown page (docs served as .md) never matching.
  it("strips markdown emphasis, code ticks and link syntax", () => {
    expect(normalize("**Must** use `read_orders`, see [the docs](https://x.dev/a).")).toBe(
      normalize("Must use read_orders, see the docs."),
    );
  });
});

describe("quoteFound", () => {
  const page = pageText("<p>Apps that access protected customer data must meet data protection requirements.</p>");

  it("finds a verbatim quote", () => {
    expect(quoteFound("Apps that access protected customer data must meet data protection requirements.", page)).toBe(true);
  });

  // Protects: a quote the model paraphrased passing as verbatim.
  it("rejects a paraphrase", () => {
    expect(quoteFound("Apps using customer data have to meet protection requirements.", page)).toBe(false);
  });

  // Protects: an empty quote counting as found (empty string is a substring of everything).
  it("an empty or whitespace quote is never found", () => {
    expect(quoteFound("", page)).toBe(false);
    expect(quoteFound("   ", page)).toBe(false);
  });

  // Protects: the model eliding the middle of a sentence with "..." and failing a strict substring match.
  it("accepts a quote with an ellipsis when each part is on the page, in order", () => {
    expect(quoteFound("Apps that access protected customer data ... data protection requirements.", page)).toBe(true);
    expect(quoteFound("data protection requirements … Apps that access", page)).toBe(false);
  });

  // Protects: "sentence. ... next" collapsing to four dots (space-before-punctuation rule) and leaving a stray "." on a part.
  it("accepts an ellipsis right after a full stop", () => {
    const two = pageText("<p>First sentence here. Middle bit; last part follows.</p>");
    expect(quoteFound("First sentence here. ... last part follows.", two)).toBe(true);
  });
});

describe("apiValuesFound (Composio API claims quote JSON fields, not prose)", () => {
  const raw = JSON.stringify({
    composio_managed_auth_schemes: [],
    auth_config_details: [{ redirect: "https://backend.composio.dev/api/v1/auth-apps/add", scopes: ["repo", "user"] }],
  });

  it("every listed value must be in the JSON", () => {
    expect(apiValuesFound("redirect_uri: https://backend.composio.dev/api/v1/auth-apps/add", raw)).toBe(true);
    expect(apiValuesFound("default scopes: repo, user", raw)).toBe(true);
    expect(apiValuesFound("default scopes: repo, user, gist", raw)).toBe(false);
  });

  // Protects: "managed: []" passing just because the field name exists with other values.
  it("an empty list must be empty in the JSON", () => {
    expect(apiValuesFound("composio_managed_auth_schemes: []", raw)).toBe(true);
    expect(apiValuesFound("composio_managed_auth_schemes: []", JSON.stringify({ composio_managed_auth_schemes: ["OAUTH2"] }))).toBe(false);
  });

  it("a quote with no values is never found", () => {
    expect(apiValuesFound("", raw)).toBe(false);
    expect(apiValuesFound("no colon here", raw)).toBe(false);
  });
});
