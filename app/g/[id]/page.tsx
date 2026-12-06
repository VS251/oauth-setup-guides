import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { GuideView } from "@/components/GuideView";
import { getStore } from "@/lib/runtime";

const ID = /^[A-Za-z0-9_-]{12,32}$/;

async function LiveGuide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getStore();
  const record = ID.test(id) && store ? await store.getGuide(id) : null;
  if (!record?.result.guide) notFound();
  const { result } = record;
  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-6 pt-4">
        <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          Live guide, researched by an agent on request for “{record.input}”. Not reviewed by a person and not in the
          library. Took {Math.round(result.ms / 1000)}s
          {result.attempts > 1 ? " and one repair pass" : ""}.
        </p>
      </div>
      <GuideView
        guide={result.guide!}
        issues={result.issues}
        generatedAt={new Date(record.createdAt).toISOString().slice(0, 10)}
        model="claude-opus-5-5"
      />
    </>
  );
}

export default function LiveGuidePage({ params }: PageProps<"/g/[id]">) {
  return (
    <main>
      <nav className="mx-auto w-full max-w-3xl px-6 pt-6 text-sm">
        <Link href="/" className="text-zinc-500 hover:text-zinc-900">← All guides</Link>
      </nav>
      <Suspense fallback={<p className="mx-auto max-w-3xl px-6 py-10 text-zinc-500">Loading guide…</p>}>
        <LiveGuide params={params} />
      </Suspense>
    </main>
  );
}
