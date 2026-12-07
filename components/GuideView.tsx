// Renders a guide in journey order: decide → set up → wait for review (decisions.md).
// Layout: answer first (tier, recommendation, key facts as one table), evidence one click away per claim.
// Server component, no client JS: toggles are <details>.
import type { Bundle, Claim, Guide, Issue } from "@/lib/guide";

type Props = { guide: Guide; issues: Issue[]; generatedAt: string };

const TIER: Record<Bundle["tier"], { name: string; className: string; meaning: string }> = {
  gated: { name: "Gated", className: "bg-rose-100 text-rose-900 ring-rose-300", meaning: "Needs a partner program, paid plan or sales contact first" },
  hard: { name: "Hard", className: "bg-amber-100 text-amber-900 ring-amber-300", meaning: "Provider reviews how you handle user data" },
  moderate: { name: "Moderate", className: "bg-sky-100 text-sky-900 ring-sky-300", meaning: "Provider checks who you are or that the app works" },
  easy: { name: "Easy", className: "bg-emerald-100 text-emerald-900 ring-emerald-300", meaning: "No provider review" },
  unknown: { name: "Unknown", className: "bg-zinc-100 text-zinc-800 ring-zinc-300", meaning: "Not established; see the warning" },
};

const LABEL: Record<Claim["label"], { className: string; hint: string }> = {
  tested: { className: "bg-emerald-50 text-emerald-800 ring-emerald-200", hint: "Seen in a real console run" },
  sourced: { className: "bg-sky-50 text-sky-800 ring-sky-200", hint: "An official page says it, quoted" },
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
    <a href={url.href} target="_blank" rel="noopener noreferrer" className="text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand">
      {url.host}
      {url.pathname.length > 1 ? url.pathname : ""}
    </a>
  );
}

function Evidence({ claim, url }: { claim: Claim; url: URL | null }) {
  return (
    <div className="space-y-1">
      {claim.quote && <blockquote className="italic text-zinc-700">“{claim.quote}”</blockquote>}
      <p>
        {url ? <SourceLink url={url} /> : claim.source || "No source"} · checked {claim.verifiedOn}
      </p>
    </div>
  );
}

// One line per claim: the sentence, then its evidence toggle at the right edge. Only the toggle is
// clickable, so the sentence stays selectable (setup steps hold URLs to copy). Sourced is the norm,
// so its toggle is a quiet "source"; inferred / unknown show a coloured chip. No client JS (<details>).
function ClaimView({ claim, compact = false }: { claim: Claim; compact?: boolean }) {
  const url = httpUrl(claim.source);
  const label = LABEL[claim.label];
  const quiet = claim.label === "sourced";
  return (
    <div data-label={claim.label} data-dc={String(claim.decisionCritical)} className="space-y-1">
      <div className="flex items-baseline gap-3">
        <p className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${compact ? "text-sm leading-relaxed" : "leading-relaxed"}`}>
          {claim.decisionCritical && (
            <span title="Decision-critical" aria-label="Decision-critical" className="mr-1.5 text-zinc-400">
              ●
            </span>
          )}
          {claim.text}
        </p>
        <details className="group/ev relative shrink-0" {...(quiet ? { "data-evidence": "" } : {})}>
          <summary
            title={`${label.hint}. Show evidence.`}
            className={`cursor-pointer list-none text-xs select-none [&::-webkit-details-marker]:hidden ${
              quiet
                ? "font-mono text-zinc-400 hover:text-brand group-open/ev:text-brand"
                : `rounded px-1.5 py-0.5 font-medium ring-1 ring-inset ${label.className}`
            }`}
          >
            {quiet ? "source" : claim.label}
          </summary>
          <div className="absolute right-0 top-full z-10 mt-1 w-80 max-w-[80vw] rounded-md [overflow-wrap:anywhere] border border-zinc-200 bg-white p-3 text-xs text-zinc-500 shadow-lg">
            <p className="mb-1 font-medium text-zinc-700">{label.hint}</p>
            <Evidence claim={claim} url={url} />
          </div>
        </details>
      </div>
      {claim.label === "unknown" && claim.resolveBy && (
        <p className="text-xs text-zinc-600">
          <span className="font-medium">To resolve:</span> {claim.resolveBy}
        </p>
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
                className={`mt-0.5 h-fit rounded px-1.5 font-mono text-xs font-semibold uppercase ${a.answer === "yes" ? "bg-ink text-white" : a.answer === "no" ? "bg-zinc-100 text-zinc-600" : "bg-zinc-200 text-zinc-800"}`}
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

function FactRow({ fact, title, children }: { fact: string; title: string; children: React.ReactNode }) {
  return (
    <div data-fact={fact} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[9rem_1fr]">
      <dt className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500 sm:pt-1">{title}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function ClaimList({ title, claims }: { title: string; claims: Claim[] }) {
  if (!claims.length) return null;
  return (
    <div className="space-y-3">
      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand">{title}</h3>
      <ul className="space-y-3">
        {claims.map((c, i) => (
          <li key={i}>
            <ClaimView claim={c} compact />
          </li>
        ))}
      </ul>
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function GuideView({ guide, issues, generatedAt }: Props) {
  const d = guide.decision;
  const counts = claimCounts(guide);
  const total = counts.tested + counts.sourced + counts.inferred + counts.unknown;
  const warnings = issues.filter((i) => i.severity === "warning");
  const errors = issues.filter((i) => i.severity === "error");
  const docs = httpUrl(guide.setup.providerDocsUrl);
  const steps = guide.setup.items;
  const yours = steps.filter((s) => s.actor === "you").length;
  const tier = TIER[d.headline.tier];
  const paths = [d.headline, ...d.otherBundles];

  return (
    <article className="mx-auto w-full max-w-3xl px-6 pb-16 text-zinc-900">
      <nav aria-label="Sections" className="sticky top-0 z-20 -mx-6 mb-8 flex items-center gap-4 border-b border-zinc-200 bg-white/90 px-6 py-3 text-sm backdrop-blur">
        <span className="mr-auto truncate font-semibold">{guide.app.name}</span>
        <a href="#decide" className="text-zinc-600 hover:text-brand">Decide</a>
        <a href="#setup" className="text-zinc-600 hover:text-brand">Set up ({steps.length})</a>
        <a href="#waiting" className="text-zinc-600 hover:text-brand">Review</a>
      </nav>

      <div className="space-y-12">
        <header className="space-y-2">
          <div className="flex items-baseline justify-between gap-4">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand">OAuth app guide</p>
            <p data-generated={generatedAt} className="font-mono text-[11px] text-zinc-400">Generated {generatedAt}</p>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{guide.app.name}</h1>
          <p className="text-sm text-zinc-700">
            {total} claims: {counts.sourced} sourced · {counts.inferred} inferred · {counts.unknown} unknown · {counts.tested} tested.{" "}
            <span className="text-zinc-500">● marks decision-critical claims. Click “source” or a label for the evidence.</span>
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

        <section id="decide" className="scroll-mt-16 space-y-8">
          <h2 className="text-xl font-semibold">Before you commit</h2>

          <div className="rounded-xl border border-zinc-200 shadow-sm">
            <div className="space-y-3 p-5">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand">
                {paths.length > 1 ? "Which path fits you" : "Your path"}
              </h3>
              <div className="divide-y divide-zinc-100">
                {paths.map((p, i) => (
                  <div key={i} data-path={i} className="grid gap-x-4 gap-y-2 py-3 first:pt-0 sm:grid-cols-[7rem_1fr_1.5fr]">
                    <div className="space-y-1">
                      <span title={TIER[p.tier].meaning}>
                        <TierBadge tier={p.tier} large={i === 0} />
                      </span>
                      {i === 0 && <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Composio default</p>}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium [overflow-wrap:anywhere]">{p.name}</p>
                      <p className="text-sm text-zinc-600">{p.audience}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="mb-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">Main blocker</p>
                      <ClaimView claim={p.blocker} compact />
                    </div>
                  </div>
                ))}
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-zinc-700 select-none hover:text-zinc-900">
                  {paths.length > 1 ? "Why these tiers?" : `Why ${tier.name}?`}{" "}
                  <span className="font-normal text-zinc-500">
                    Three questions, first “yes” sets the tier
                    {d.otherBundles.length > 0 ? `; ${d.otherBundles.length + 1} paths compared` : ""}
                  </span>
                </summary>
                <div className="mt-3 space-y-3">
                  <BundleView bundle={d.headline} headline />
                  {d.otherBundles.map((b, i) => (
                    <BundleView key={i} bundle={b} headline={false} />
                  ))}
                </div>
              </details>
            </div>

            <div className="border-y border-brand/10 bg-gradient-to-br from-brand/[0.06] via-white/60 to-brand-soft/[0.04] px-5 py-4 backdrop-blur-md">
              <h3 className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-brand">Recommendation</h3>
              <p className="font-medium leading-relaxed text-ink">{d.recommendation}</p>
            </div>

            <dl className="divide-y divide-zinc-100 px-5">
              <FactRow fact="needOwnApp" title="Own app needed">
                <ClaimView claim={d.needOwnApp} compact />
              </FactRow>
              <FactRow fact="approvalWait" title="Approval wait">
                <ClaimView claim={d.approvalWait} compact />
              </FactRow>
              <FactRow fact="effort" title="Your effort">
                <ClaimView claim={d.effort} compact />
              </FactRow>
              <FactRow fact="customerGate" title="Customer gate">
                <p className="mb-1 text-sm font-semibold">{GATE[d.customerGate.value]}</p>
                <ClaimView claim={d.customerGate.claim} compact />
              </FactRow>
              <FactRow fact="recurringObligation" title="Recurring">
                <ClaimView claim={d.recurringObligation} compact />
              </FactRow>
            </dl>
          </div>

          {d.irreversibleChoices.length > 0 && (
            <div id="irreversible" className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-5">
              <h3 className="font-semibold text-rose-900">⚠ Decide before you start: these can&apos;t be undone</h3>
              <ol className="list-decimal space-y-3 pl-5 marker:text-rose-700">
                {d.irreversibleChoices.map((c, i) => (
                  <li key={i}>
                    <ClaimView claim={c} compact />
                  </li>
                ))}
              </ol>
            </div>
          )}

          {d.launchRisks.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold">What could block your launch</h3>
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 px-5">
                {d.launchRisks.map((r, i) => (
                  <div key={i} data-risk={i} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[12rem_1fr]">
                    <p className="min-w-0 text-sm font-medium text-zinc-700 [overflow-wrap:anywhere]">{r.trigger}</p>
                    <ClaimView claim={r.claim} compact />
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section id="setup" className="scroll-mt-16 space-y-4">
          <h2 className="text-xl font-semibold">Setting it up</h2>
          <p className="text-sm font-medium text-zinc-800">
            {plural(steps.length, "step", "steps")}: {yours} yours, {steps.length - yours} an agent can do
          </p>
          <p className="text-sm text-zinc-600">
            {docs ? (
              <>
                Follow{" "}
                <a href={docs.href} target="_blank" rel="noopener noreferrer" className="font-medium text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand">
                  {guide.app.name}&apos;s own setup guide
                </a>
                . Below is only what it leaves out: Composio-specific steps, console details and traps.
              </>
            ) : (
              "No official setup page was found. Below: Composio-specific steps, console details and traps."
            )}
          </p>
          <ol className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
            {steps.map((it, i) => (
              <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-x-4 px-5 py-4">
                <div className="space-y-1.5">
                  <p className="font-mono text-xs font-semibold text-zinc-900">Step {i + 1}</p>
                  {it.actor === "agent" ? (
                    <span className="inline-block rounded bg-brand/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-brand">AGENT</span>
                  ) : (
                    <span className="inline-block rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">YOU</span>
                  )}
                </div>
                <div className="min-w-0 space-y-1.5">
                  <ClaimView claim={it.claim} compact />
                  <p className="text-xs text-zinc-500">
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono font-medium text-zinc-700">{it.kind}</span>{" "}
                    {it.actor === "agent" ? (
                      <span className="text-brand">Agent can do this</span>
                    ) : (
                      <span>
                        You take over: <span className="text-zinc-600">{it.takeoverReason}</span>
                      </span>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="waiting" className="scroll-mt-16 space-y-6">
          <h2 className="text-xl font-semibold">While you wait for review</h2>
          <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            <ClaimList title="Prepare before submitting" claims={guide.waiting.prepare} />
            <ClaimList title="Common rejection reasons" claims={guide.waiting.rejectionReasons} />
            <ClaimList title="What you can do while waiting" claims={guide.waiting.whileWaiting} />
            <ClaimList title="If you're rejected" claims={guide.waiting.ifRejected} />
          </div>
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
      </div>
    </article>
  );
}
