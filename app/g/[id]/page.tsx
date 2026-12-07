import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { GuideView } from "@/components/GuideView";
import { getStore } from "@/lib/runtime";
import { readLiveGuide } from "@/lib/service";

const ID = /^[A-Za-z0-9_-]{12,32}$/;

async function LiveGuide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getStore();
  const record = ID.test(id) && store ? await store.getGuide(id) : null;
  if (!record) notFound();
  const { result } = record;
  const live = readLiveGuide(record);
  if (!live) {
    return (
      <p className="mx-auto max-w-3xl px-6 py-10 text-zinc-700">
        This guide for “{record.input}” was made with an older guide format and can&apos;t be shown. Generate it again from
        the home page.
      </p>
    );
  }
  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-6 pt-4">
        <p className="rounded-lg border border-brand/20 bg-brand/5 p-3 text-sm text-ink">
          Live guide, researched by an agent on request for “{record.input}”. Not reviewed by a person and not in the
          library. Took {Math.round(result.ms / 1000)}s
          {result.attempts > 1 ? " and one repair pass" : ""}.
        </p>
      </div>
      <GuideView
        guide={live.guide}
        issues={live.issues}
        generatedAt={new Date(record.createdAt).toISOString().slice(0, 10)}
      />
    </>
  );
}

export default function LiveGuidePage({ params }: PageProps<"/g/[id]">) {
  return (
    <main>
      <nav className="mx-auto w-full max-w-3xl px-6 pt-6 text-sm">
        <Link href="/" className="text-zinc-500 hover:text-brand">← All guides</Link>
      </nav>
      <Suspense fallback={<p className="mx-auto max-w-3xl px-6 py-10 text-zinc-500">Loading guide…</p>}>
        <LiveGuide params={params} />
      </Suspense>
    </main>
  );
}
