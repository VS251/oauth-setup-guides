import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { GuideView } from "@/components/GuideView";
import { getLibraryGuide, loadLibrary } from "@/lib/library";

export function generateStaticParams() {
  return loadLibrary().map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const entry = getLibraryGuide(slug);
  return { title: entry ? `${entry.guide.app.name}: OAuth app guide` : "Guide not found" };
}

export default async function GuidePage({ params }: PageProps<"/guides/[slug]">) {
  const { slug } = await params;
  const entry = getLibraryGuide(slug);
  if (!entry) notFound();
  return (
    <main>
      <nav className="mx-auto w-full max-w-3xl px-6 pt-6 text-sm">
        <Link href="/" className="text-zinc-500 hover:text-zinc-900">← All guides</Link>
      </nav>
      <GuideView guide={entry.guide} issues={entry.issues} generatedAt={entry.generatedAt} model={entry.model} />
    </main>
  );
}
