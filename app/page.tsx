import Link from "next/link";
import { loadLibrary } from "@/lib/library";
import { pathTiers } from "@/components/GuideView";
import { GenerateForm } from "@/components/GenerateForm";

const TIER_STYLE: Record<string, string> = {
  gated: "bg-rose-100 text-rose-900",
  hard: "bg-amber-100 text-amber-900",
  moderate: "bg-sky-100 text-sky-900",
  easy: "bg-emerald-100 text-emerald-900",
  unknown: "bg-zinc-100 text-zinc-800",
};

export default function Home() {
  const guides = loadLibrary();
  return (
    <main className="mx-auto w-full max-w-3xl space-y-10 px-6 py-12 text-zinc-900">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">OAuth app guides</h1>
        <p className="max-w-2xl leading-relaxed text-zinc-600">
          Before you build your own OAuth app with a provider: how hard approval is, how long you will wait, what
          could block launch, and what you can&apos;t undo. Every claim is labelled tested, sourced, inferred or
          unknown.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand">Any other app</h2>
        <p className="text-sm text-zinc-600">
          An agent checks Composio, researches the provider&apos;s docs and writes a guide to the same quality bar. Guides
          for apps in the library open straight away.
        </p>
        <GenerateForm />
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand">Library</h2>
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200">
          {guides.map((g) => (
            <li key={g.slug}>
              <Link href={`/guides/${g.slug}`} className="block space-y-2 p-4 hover:bg-zinc-50">
                <span className="block font-medium">{g.guide.app.name}</span>
                <span className="flex flex-wrap gap-2 text-xs">
                  {pathTiers(g.guide).map((p, i) => (
                    <span key={i} className={`rounded px-2 py-0.5 ${TIER_STYLE[p.tier]}`}>
                      <span className="font-semibold capitalize">{p.tier}</span>
                      <span className="opacity-80"> · {p.name}</span>
                    </span>
                  ))}
                </span>
                <span className="block text-sm text-zinc-600">{g.guide.decision.recommendation}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
