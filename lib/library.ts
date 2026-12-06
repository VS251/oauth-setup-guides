// Library guides: JSON files in guides/library/, registered in guides/library/index.ts (static
// imports, so no filesystem access at runtime). Every guide must pass the quality bar with origin
// "library"; one failing guide throws, which fails the build.
import { entries as committed } from "../guides/library";
import { checkGuide, type Guide, type Issue } from "./guide";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export type LibraryGuide = {
  slug: string;
  generatedAt: string;
  model: string;
  guide: Guide;
  /** Warnings only; errors make loadLibrary throw. */
  issues: Issue[];
};

function loadEntry(slug: string, raw: unknown): LibraryGuide {
  if (!SLUG.test(slug)) throw new Error(`guides/library: "${slug}" is not a valid slug (a-z, 0-9, -).`);
  const entry = (raw ?? {}) as { generatedAt?: unknown; model?: unknown; guide?: unknown };
  if (typeof entry.generatedAt !== "string" || typeof entry.model !== "string") {
    throw new Error(`guides/library/${slug}.json: needs string "generatedAt" and "model".`);
  }
  const { guide, issues } = checkGuide(entry.guide, "library");
  const errors = issues.filter((i) => i.severity === "error");
  if (!guide || errors.length) {
    const list = errors.map((i) => `${i.code} at ${i.path || "(root)"}`).join("; ");
    throw new Error(`guides/library/${slug}.json fails the quality bar: ${list}`);
  }
  return { slug, generatedAt: entry.generatedAt, model: entry.model, guide, issues };
}

export function loadLibrary(entries: Record<string, unknown> = committed): LibraryGuide[] {
  return Object.entries(entries)
    .map(([slug, raw]) => loadEntry(slug, raw))
    .sort((a, b) => a.guide.app.name.localeCompare(b.guide.app.name));
}

export function getLibraryGuide(slug: string, entries: Record<string, unknown> = committed): LibraryGuide | null {
  if (!SLUG.test(slug) || !Object.hasOwn(entries, slug)) return null;
  return loadEntry(slug, entries[slug]);
}
