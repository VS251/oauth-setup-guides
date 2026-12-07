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

  // Protects: the page overclaiming verification that hasn't happened.
  it("does not claim an audit it hasn't had", () => {
    expect(render()).not.toMatch(/audited|verified by/i);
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

  // Protects: sourced claims going stale unnoticed; the date stays visible but quiet (Varun, 2026-12-07).
  it("shows when it was generated, quietly, without the model name", () => {
    const html = render();
    expect(html).toMatch(/data-generated="2026-12-06"[^>]*>Generated 2026-12-06</);
    expect(html).not.toContain("claude-opus-5-5");
    expect(html).not.toMatch(/Verification:/);
  });

  // Protects: the recommendation panel reverting to a heavy dark block (Varun, 2026-12-07).
  it("keeps the recommendation panel light", () => {
    const html = render();
    const panel = html.slice(html.lastIndexOf("<div", html.indexOf(">Recommendation<")), html.indexOf(">Recommendation<"));
    expect(panel).not.toMatch(/bg-ink|bg-zinc-9|bg-black/);
  });
});

describe("GuideView layout (scannable, nothing cut)", () => {
  // Protects: the reader having to hunt for the answer; tier, recommendation and key facts sit together first.
  it("puts the recommendation and key facts at the top of the decision card, in a fixed order", () => {
    const html = render();
    const rec = html.indexOf("Pick distribution first");
    const facts = ["needOwnApp", "approvalWait", "effort", "customerGate", "recurringObligation"].map((f) =>
      html.indexOf(`data-fact="${f}"`),
    );
    facts.forEach((i) => expect(i).toBeGreaterThan(-1));
    expect(rec).toBeLessThan(facts[0]);
    expect([...facts].sort((a, b) => a - b)).toEqual(facts);
  });

  // Protects: irreversible choices getting lost below launch risks or setup.
  it("shows irreversible choices before launch risks and before setup", () => {
    const html = render();
    const irr = html.indexOf('id="irreversible"');
    expect(irr).toBeGreaterThan(html.indexOf('data-fact="recurringObligation"'));
    expect(irr).toBeLessThan(html.indexOf('data-risk="0"'));
    expect(irr).toBeLessThan(html.indexOf('id="setup"'));
  });

  // Protects: launch risks read as "if X, then Y", one row each.
  it("renders each launch risk as a trigger → consequence row", () => {
    const g = validGuide();
    const html = render(g);
    expect(count(html, "data-risk=")).toBe(g.decision.launchRisks.length);
    expect(html).toContain("Only if you request customer data");
  });

  // Protects: the reader not knowing up front how much of setup is theirs.
  it("summarises the setup steps: total, yours, agent's", () => {
    const html = render();
    expect(html).toMatch(/2 steps: 1 yours, 1 an agent can do/);
  });

  // Protects: long pages with no way to jump between phases.
  it("has a section nav to decide, set up and review", () => {
    const html = render();
    for (const id of ["decide", "setup", "waiting"]) expect(html).toContain(`href="#${id}"`);
  });

  // Protects: tidying the evidence away so far that it is lost: every sourced claim keeps its quote one click away.
  it("every sourced claim keeps an evidence toggle", () => {
    const g = validGuide();
    expect(count(render(g), "data-evidence")).toBe(claimCounts(g).sourced);
  });

  // Protects: the tier explanation being disconnected from the tier.
  it("offers 'Why these tiers?' right under the fork table, before the key facts", () => {
    const html = render();
    expect(html).toContain("Why these tiers?");
    expect(html.indexOf('data-path="0"')).toBeLessThan(html.indexOf("Why these tiers?"));
    expect(html.indexOf("Why these tiers?")).toBeLessThan(html.indexOf('data-fact="needOwnApp"'));
  });

  it("with a single path, the summary names its tier", () => {
    const g = validGuide();
    g.decision.otherBundles = [];
    expect(render(g)).toContain("Why Hard?");
  });

  // Protects: the reader not seeing their own path (v1 showed one tier; Shopify custom vs public was invisible).
  it("fork table: one row per path with tier, name, audience and blocker, before the recommendation", () => {
    const g = validGuide();
    const html = render(g);
    const paths = [g.decision.headline, ...g.decision.otherBundles];
    expect(count(html, "data-path=")).toBe(paths.length);
    paths.forEach((p, i) => {
      const start = html.indexOf(`data-path="${i}"`);
      const row = html.slice(start, i + 1 < paths.length ? html.indexOf(`data-path="${i + 1}"`) : undefined);
      expect(row).toContain(`data-tier="${p.tier}"`);
      expect(row).toContain(p.name);
      expect(row).toContain(p.audience);
      expect(row).toContain(p.blocker.text);
    });
    expect(html.indexOf('data-path="0"')).toBeLessThan(html.indexOf(">Recommendation<"));
  });

  it("fork table marks the Composio default path", () => {
    const html = render();
    const row0 = html.slice(html.indexOf('data-path="0"'), html.indexOf('data-path="1"'));
    expect(row0).toContain("Composio default");
    const row1 = html.slice(html.indexOf('data-path="1"'), html.indexOf("Why these tiers?"));
    expect(row1).not.toContain("Composio default");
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
