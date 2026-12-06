// Renders a guide in journey order: decide → set up → wait for review (decisions.md).
// Server component, no client JS: toggles are <details>.
import type { Bundle, Claim, Guide, Issue } from "@/lib/guide";

type Props = { guide: Guide; issues: Issue[]; generatedAt: string; model: string; verification?: string };

const TIER: Record<Bundle["tier"], { name: string; className: string; meaning: string }> = {
  gated: { name: "Gated", className: "bg-rose-100 text-rose-900 ring-rose-300", meaning: "Needs a partner program, paid plan or sales contact first" },
  hard: { name: "Hard", className: "bg-amber-100 text-amber-900 ring-amber-300", meaning: "Provider reviews how you handle user data" },
  moderate: { name: "Moderate", className: "bg-sky-100 text-sky-900 ring-sky-300", meaning: "Provider checks who you are or that the app works" },
  easy: { name: "Easy", className: "bg-emerald-100 text-emerald-900 ring-emerald-300", meaning: "No provider review" },
  unknown: { name: "Unknown", className: "bg-zinc-100 text-zinc-800 ring-zinc-300", meaning: "Not established; see the warning" },
};

const LABEL: Record<Claim["label"], { className: string; hint: string }> = {
  tested: { className: "bg-emerald-50 text-emerald-800 ring-emerald-200", hint: "Seen in a real console run" },
  sourced: { className: "bg-sky-50 text-sky-800 ring-sky-200", hint: "An official page says it (quote below)" },
  inferred: { className: "bg-amber-50 text-amber-800 ring-amber-200", hint: "Reasoned from sources, not stated by them" },
  unknown: { className: "bg-zinc-100 text-zinc-700 ring-zinc-300", hint: "Not established" },
};

const GATE: Record<Guide["decision"]["customerGate"]["value"], string> = {
  none: "None",
  org_approval: "Org owner approval",
  per_org_install: "Install in every customer org",
  unknown: "Unknown",
};

const QUESTIONS: [keyof Bundle["questions"], string][] = [
  ["gated", "Partner program, paid plan or sales contact needed for API access?"],
  ["dataReview", "Provider reviews how you handle user data for these scopes?"],
  ["identityCheck", "Provider checks who you are or that the app works before public use?"],
];

function httpUrl(s: string): URL | null {
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

function SourceLink({ url }: { url: URL }) {
  return (
    <a href={url.href} target="_blank" rel="noopener noreferrer" className="underline decoration-zinc-300 underline-offset-2 hover:text-zinc-800">
      {url.host}
      {url.pathname.length > 1 ? url.pathname : ""}
    </a>
  );
}

function ClaimView({ claim, compact = false }: { claim: Claim; compact?: boolean }) {
  const url = httpUrl(claim.source);
  const label = LABEL[claim.label];
  // Sourced is the norm: keep it quiet and put the evidence one click away. Exceptions stay loud.
  const quiet = claim.label === "sourced";
  return (
    <div data-label={claim.label} data-dc={String(claim.decisionCritical)} className="space-y-1.5">
      <p className={compact ? "text-sm leading-relaxed" : "leading-relaxed"}>
        {claim.decisionCritical && (
          <span title="Decision-critical" aria-label="Decision-critical" className="mr-1.5 text-zinc-400">
            ●
          </span>
        )}
        {claim.text}
      </p>
      {quiet ? (
        <details className="text-xs text-zinc-500">
          <summary className="cursor-pointer select-none hover:text-zinc-900">
            <span title={label.hint}>sourced</span>
            {url && <> · {url.host}</>}
          </summary>
          <div className="mt-1 space-y-1 border-l-2 border-zinc-200 pl-3">
            {claim.quote && <blockquote className="italic text-zinc-600">“{claim.quote}”</blockquote>}
            <p>
              {url ? <SourceLink url={url} /> : claim.source} · checked {claim.verifiedOn}
            </p>
          </div>
        </details>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
          <span title={label.hint} className={`rounded px-1.5 py-0.5 font-medium ring-1 ring-inset ${label.className}`}>
            {claim.label}
          </span>
          {url ? <SourceLink url={url} /> : claim.source && <span>{claim.source}</span>}
          <span>· {claim.verifiedOn}</span>
        </div>
      )}
      {claim.label === "unknown" && claim.resolveBy && (
        <p className="text-xs text-zinc-600">
          <span className="font-medium">To resolve:</span> {claim.resolveBy}
        </p>
      )}
      {!quiet && claim.quote && (
        <details className="text-xs text-zinc-600">
          <summary className="cursor-pointer select-none hover:text-zinc-900">Quote from source</summary>
          <blockquote className="mt-1 border-l-2 border-zinc-300 pl-3 italic">{claim.quote}</blockquote>
        </details>
      )}
    </div>
  );
}

/** Count of claims per label, for the trust summary. */
export function claimCounts(guide: Guide): Record<Claim["label"], number> {
  const counts = { tested: 0, sourced: 0, inferred: 0, unknown: 0 };
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (n && typeof n === "object") {
      const o = n as Record<string, unknown>;
      if ("verifiedOn" in o && typeof o.label === "string" && o.label in counts) counts[o.label as Claim["label"]]++;
      else Object.values(o).forEach(walk);
    }
  };
  walk(guide);
  return counts;
}

/** Headline tier first, then every other path's tier: so a card never shows only the hardest path. */
export function pathTiers(guide: Guide): { tier: Bundle["tier"]; name: string }[] {
  return [guide.decision.headline, ...guide.decision.otherBundles].map((b) => ({ tier: b.tier, name: b.name }));
}

function TierBadge({ tier, large = false }: { tier: Bundle["tier"]; large?: boolean }) {
  const t = TIER[tier];
  return (
    <span data-tier={tier} className={`inline-block rounded-md font-semibold ring-1 ring-inset ${t.className} ${large ? "px-3 py-1 text-lg" : "px-2 py-0.5 text-xs"}`}>
      {t.name}
    </span>
  );
}

function BundleView({ bundle, headline }: { bundle: Bundle; headline: boolean }) {
  return (
    <div className="space-y-3 rounded-lg border border-zinc-200 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <TierBadge tier={bundle.tier} />
        <span className="font-medium">{bundle.name}</span>
        {headline && <span className="text-xs text-zinc-500">(Composio default scopes)</span>}
      </div>
      <ol className="space-y-3">
        {QUESTIONS.map(([key, question], i) => {
          const a = bundle.questions[key];
          return (
            <li key={key} className="grid grid-cols-[auto_1fr] gap-x-3">
              <span
                data-answer={a.answer}
                className={`mt-0.5 h-fit rounded px-1.5 text-xs font-semibold uppercase ${a.answer === "yes" ? "bg-zinc-900 text-white" : a.answer === "no" ? "bg-zinc-100 text-zinc-600" : "bg-zinc-200 text-zinc-800"}`}
              >
                {a.answer}
              </span>
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {i + 1}. {question}
                </p>
                <ClaimView claim={a.claim} compact />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Fact({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-zinc-200 p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</h3>
      {children}
    </div>
  );
}

function ClaimList({ title, claims }: { title: string; claims: Claim[] }) {
  if (!claims.length) return null;
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{title}</h3>
      <ul className="space-y-4">
        {claims.map((c, i) => (
          <li key={i}>
            <ClaimView claim={c} compact />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GuideView({ guide, issues, generatedAt, model, verification = "not yet run" }: Props) {
  const d = guide.decision;
  const counts = claimCounts(guide);
  const total = counts.tested + counts.sourced + counts.inferred + counts.unknown;
  const warnings = issues.filter((i) => i.severity === "warning");
  const errors = issues.filter((i) => i.severity === "error");
  const docs = httpUrl(guide.setup.providerDocsUrl);

  return (
    <article className="mx-auto w-full max-w-3xl space-y-12 px-6 py-10 text-zinc-900">
      <header className="space-y-2">
        <p className="text-sm text-zinc-500">OAuth app guide</p>
        <h1 className="text-3xl font-semibold tracking-tight">{guide.app.name}</h1>
        <p className="text-sm text-zinc-500">
          Generated {generatedAt} by {model}. Verification: {verification}.
        </p>
        <p className="text-sm text-zinc-700">
          {total} claims: {counts.sourced} sourced · {counts.inferred} inferred · {counts.unknown} unknown · {counts.tested} tested.{" "}
          <span className="text-zinc-500">● marks decision-critical claims.</span>
        </p>
      </header>

      {(warnings.length > 0 || errors.length > 0) && (
        <div role="alert" className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {errors.length > 0 && <p className="font-semibold">This guide does not meet the quality bar. Use with care.</p>}
          {[...errors, ...warnings].map((i, n) => (
            <p key={n}>
              {i.message} <span className="text-amber-700">({i.path})</span>
            </p>
          ))}
        </div>
      )}

      <section id="decide" className="space-y-6">
        <h2 className="text-xl font-semibold">Before you commit</h2>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <TierBadge tier={d.headline.tier} large />
            <span className="text-sm text-zinc-600">{TIER[d.headline.tier].meaning}</span>
          </div>
          <Fact title="Do you need your own app?">
            <ClaimView claim={d.needOwnApp} />
          </Fact>
        </div>

        <div className="rounded-lg bg-zinc-900 p-5 text-zinc-50">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">Recommendation</h3>
          <p className="leading-relaxed">{d.recommendation}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Fact title="Your effort">
            <ClaimView claim={d.effort} compact />
          </Fact>
          <Fact title="Approval wait">
            <ClaimView claim={d.approvalWait} compact />
          </Fact>
          <Fact title={`Customer gate: ${GATE[d.customerGate.value]}`}>
            <ClaimView claim={d.customerGate.claim} compact />
          </Fact>
          <Fact title="Recurring obligation">
            <ClaimView claim={d.recurringObligation} compact />
          </Fact>
        </div>

        {d.irreversibleChoices.length > 0 && (
          <div className="space-y-3 rounded-lg border border-rose-200 bg-rose-50/60 p-4">
            <h3 className="font-semibold text-rose-900">Can&apos;t be undone: decide these first</h3>
            <ul className="space-y-4">
              {d.irreversibleChoices.map((c, i) => (
                <li key={i}>
                  <ClaimView claim={c} compact />
                </li>
              ))}
            </ul>
          </div>
        )}

        {d.launchRisks.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-semibold">What could block your launch</h3>
            <ul className="space-y-4">
              {d.launchRisks.map((r, i) => (
                <li key={i} className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{r.trigger}</p>
                  <ClaimView claim={r.claim} compact />
                </li>
              ))}
            </ul>
          </div>
        )}

        <details className="group space-y-3">
          <summary className="cursor-pointer font-semibold select-none">
            Why this tier{d.otherBundles.length > 0 ? `, and when it changes (${d.otherBundles.length + 1} scope sets)` : ""}
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-sm text-zinc-600">Three questions in order; the first “yes” sets the tier.</p>
            <BundleView bundle={d.headline} headline />
            {d.otherBundles.map((b, i) => (
              <BundleView key={i} bundle={b} headline={false} />
            ))}
          </div>
        </details>
      </section>


      <section id="setup" className="space-y-6">
        <h2 className="text-xl font-semibold">Setting it up</h2>
        <p className="text-sm text-zinc-600">
          {docs ? (
            <>
              Follow{" "}
              <a href={docs.href} target="_blank" rel="noopener noreferrer" className="font-medium text-zinc-900 underline underline-offset-2">
                {guide.app.name}&apos;s own setup guide
              </a>
              . Below is only what it leaves out: Composio-specific steps, console details and traps.
            </>
          ) : (
            "No official setup page was found. Below: Composio-specific steps, console details and traps."
          )}
        </p>
        <ol className="space-y-4">
          {guide.setup.items.map((it, i) => (
            <li key={i} className="space-y-2 rounded-lg border border-zinc-200 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-zinc-900">Step {i + 1}</span>
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-700">{it.kind}</span>
                {it.actor === "agent" ? (
                  <span className="font-medium text-emerald-700">Agent can do this</span>
                ) : (
                  <span className="font-medium text-zinc-800">
                    You take over: <span className="font-normal text-zinc-600">{it.takeoverReason}</span>
                  </span>
                )}
              </div>
              <ClaimView claim={it.claim} compact />
            </li>
          ))}
        </ol>
      </section>

      <section id="waiting" className="space-y-6">
        <h2 className="text-xl font-semibold">While you wait for review</h2>
        <ClaimList title="Prepare before submitting" claims={guide.waiting.prepare} />
        <ClaimList title="Common rejection reasons" claims={guide.waiting.rejectionReasons} />
        <ClaimList title="What you can do while waiting" claims={guide.waiting.whileWaiting} />
        <ClaimList title="If you're rejected" claims={guide.waiting.ifRejected} />
      </section>

      <footer className="space-y-2 border-t border-zinc-200 pt-6 text-xs text-zinc-500">
        <p className="font-medium text-zinc-700">How to read the labels</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {(Object.keys(LABEL) as Claim["label"][]).map((l) => (
            <li key={l}>
              <span className="font-medium">{l}</span>: {LABEL[l].hint}
            </li>
          ))}
        </ul>
      </footer>
    </article>
  );
}
