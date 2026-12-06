import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GuideView, claimCounts, pathTiers } from "../components/GuideView";
import { checkGuide, type Guide } from "../lib/guide";
import { claim, validGuide } from "./fixtures/validGuide";

const render = (guide: Guide = validGuide()) =>
  renderToStaticMarkup(
    <GuideView
      guide={guide}
      issues={checkGuide(guide, "library").issues}
      generatedAt="2026-12-06"
      model="claude-opus-5-5"
    />,
  );

const count = (html: string, s: string) => html.split(s).length - 1;

describe("GuideView", () => {
  // Protects: journey order (decisions.md 2026-12-06): decide, then set up, then wait for review.
  it("renders decision card, then setup, then waiting", () => {
    const html = render();
    const a = html.indexOf('id="decide"');
    const b = html.indexOf('id="setup"');
    const c = html.indexOf('id="waiting"');
    expect(a).toBeGreaterThan(-1);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
  });

  it("shows app, tier and recommendation up front", () => {
    const html = render();
    expect(html).toContain("Shopify");
    expect(html).toMatch(/data-tier="hard"/);
    expect(html).toContain("Pick distribution first; start the data review on day 1.");
  });

  // Protects: A8 (tested / sourced / uncertain must be visible) and the P5 audit set.
  it("every claim carries its label, and DC claims are marked", () => {
    const g = validGuide();
    const html = render(g);
    let claims = 0;
    let dc = 0;
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (n && typeof n === "object") {
        const o = n as Record<string, unknown>;
        if ("verifiedOn" in o) {
          claims++;
          if (o.decisionCritical) dc++;
        }
        Object.values(o).forEach(walk);
      }
    };
    walk(g);
    expect(count(html, "data-label=")).toBe(claims);
    expect(count(html, 'data-dc="true"')).toBe(dc);
  });

  it("an unknown claim shows what would resolve it", () => {
    const html = render();
    expect(html).toContain("To resolve");
    expect(html).toContain("Ask Shopify partner support, or time a real submission.");
  });

  it("shows the quote and links the source", () => {
    const html = render();
    expect(html).toContain("Apps that access protected customer data must meet data protection requirements.");
    expect(html).toContain('href="https://shopify.dev/docs/apps/launch/protected-customer-data"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  // Protects: XSS via a free-text source on an inferred claim (the checker only validates sourced URLs).
  it("never links a non-http source", () => {
    const g = validGuide();
    g.decision.effort = claim({ ...g.decision.effort, source: "javascript:alert(1)" });
    const html = render(g);
    expect(html).not.toContain('href="javascript:');
  });

  // Protects: quality bar 4 visible to the reader.
  it("tags setup steps agent vs you, with the takeover reason", () => {
    const html = render();
    expect(html).toMatch(/Agent can/);
    expect(html).toMatch(/You take over/);
    expect(html).toContain("Account login and identity verification.");
  });

  // Protects: "publish an unknown tier with a warning".
  it("shows checker warnings", () => {
    const g = validGuide();
    g.decision.headline.questions.gated = {
      answer: "unknown",
      claim: claim({ label: "unknown", source: "", quote: "", resolveBy: "Check the partner page." }),
    };
    g.decision.headline.tier = "unknown";
    const html = render(g);
    expect(html).toContain('role="alert"');
    expect(html).toMatch(/Tier unknown/);
  });

  it("shows the tier work: each question with its answer", () => {
    const html = render();
    expect(html).toMatch(/partner program/i);
    expect(html).toMatch(/data-answer="yes"/);
    expect(html).toMatch(/data-answer="no"/);
  });

  // Protects: the trust summary must match the claims actually on the page.
  it("summarises the evidence under the title", () => {
    const g = validGuide();
    const counts = claimCounts(g);
    const total = counts.tested + counts.sourced + counts.inferred + counts.unknown;
    const html = render(g);
    expect(html).toContain(`${total} claims`);
    expect(html).toContain(`${counts.sourced} sourced`);
    expect(html).toContain(`${counts.tested} tested`);
  });

  // Protects: the page overclaiming verification that hasn't happened (P5 not run yet).
  it("does not claim an audit it hasn't had", () => {
    const html = render();
    expect(html).not.toMatch(/audited/i);
    expect(html).toMatch(/Verification: not yet run/);
  });

  // Protects: the repeated "decision-critical" text drowning the page; the dot carries it.
  it("marks decision-critical claims with a dot, not repeated text", () => {
    const html = render();
    expect(count(html, "decision-critical")).toBeLessThanOrEqual(2); // header legend + footer legend
  });

  it("numbers the setup steps", () => {
    const html = render();
    expect(html).toContain("Step 1");
    expect(html).toContain("Step 2");
  });

  it("says who made it and when", () => {
    const html = render();
    expect(html).toContain("claude-opus-5-5");
    expect(html).toContain("2026-12-06");
  });
});

describe("pathTiers (library card)", () => {
  // Protects: a library card showing only "Hard" when another path is easier.
  it("lists the headline tier first, then each other bundle's tier and name", () => {
    expect(pathTiers(validGuide())).toEqual([
      { tier: "hard", name: "Default scopes (products, orders, customers)" },
      { tier: "moderate", name: "Without customer data" },
    ]);
  });
});
