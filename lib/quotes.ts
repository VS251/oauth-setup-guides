// P5 quote check: is a sourced claim's quote actually on the cited page? Matching is on normalised
// text (case, whitespace, typography, markdown), so it tests "the words are there", not formatting.
// It does not judge whether the quote supports the claim; that stays a human audit.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Visible text of an HTML page (or a markdown/plain page passed through unchanged). */
export function pageText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

export function normalize(s: string): string {
  return s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // [text](url) → text
    .replace(/[*_`]+/g, "")
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/ ([,.;:!?)])/g, "$1")
    .toLowerCase()
    .trim();
}

/** True if every part of the quote (split on "..." / "…") appears in the page, in order. */
export function quoteFound(quote: string, text: string): boolean {
  const parts = normalize(quote)
    .split(/\s*(?:\.\.\.|…)\s*/)
    .map((p) => p.trim().replace(/^[.:;,\s]+|[.:;,]+$/g, "")) // stray or trailing punctuation is not evidence
    .filter(Boolean);
  if (parts.length === 0) return false;
  const page = normalize(text);
  let from = 0;
  for (const part of parts) {
    const at = page.indexOf(part, from);
    if (at === -1) return false;
    from = at + part.length;
  }
  return true;
}

/**
 * Composio API claims "quote" JSON fields as `label: v1, v2; label2: [..]`. Each listed value must be a
 * JSON string value in the response; `label: []` requires that field to be an empty list.
 */
export function apiValuesFound(quote: string, rawJson: string): boolean {
  const segments = quote.split(";").map((s) => s.trim()).filter((s) => s.includes(":"));
  if (segments.length === 0) return false;
  const raw = rawJson.replace(/\s+/g, "");
  return segments.every((seg) => {
    const i = seg.indexOf(":");
    const label = seg.slice(0, i).trim();
    const values = seg.slice(i + 1).trim();
    if (values.replace(/\s+/g, "") === "[]") return raw.includes(`"${label}":[]`);
    const tokens = values.replace(/[[\]"]/g, " ").split(/[,\s]+/).filter(Boolean);
    return tokens.length > 0 && tokens.every((t) => raw.includes(`"${t}"`));
  });
}
