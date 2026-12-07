// P5: fetch every sourced claim's page in the library and check its quote is on it.
// Usage: npx tsx --env-file=.env.local scripts/check-quotes.mts  → prints a summary, writes notes/quote-check.json
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { loadLibrary } from "../lib/library";
import { apiValuesFound, pageText, quoteFound } from "../lib/quotes";

type Row = { app: string; path: string; dc: boolean; url: string; quote: string; result: "found" | "missing" | "no-quote" | "fetch-failed"; note?: string };

const claims: Omit<Row, "result">[] = [];
for (const g of loadLibrary()) {
  const walk = (n: unknown, path: string): void => {
    if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${path}.${i}`));
    if (n && typeof n === "object") {
      const o = n as Record<string, unknown>;
      if ("verifiedOn" in o && o.label === "sourced") {
        claims.push({ app: g.slug, path: path.slice(1), dc: Boolean(o.decisionCritical), url: String(o.source), quote: String(o.quote) });
      }
      for (const [k, v] of Object.entries(o)) walk(v, `${path}.${k}`);
    }
  };
  walk(g.guide, "");
}

const pages = new Map<string, { text: string } | { error: string }>();
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// Pages rendered by JavaScript (Salesforce Help) come back as an empty shell; render them in headless Chrome.
function renderedText(url: string): string {
  const html = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--lang=en-US", "--virtual-time-budget=15000", "--dump-dom", url], {
    encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
  });
  return pageText(html);
}
async function fetchPage(url: string): Promise<{ text: string } | { error: string }> {
  try {
    const headers: Record<string, string> = { "user-agent": "Mozilla/5.0 (compatible; guide-quote-check)", "accept-language": "en-US,en;q=0.9" };
    // Composio's own API needs the (read-only) project key; it is sent only to Composio.
    if (new URL(url).hostname === "backend.composio.dev" && process.env.COMPOSIO_API_KEY) headers["x-api-key"] = process.env.COMPOSIO_API_KEY;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers, redirect: "follow" });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const text = pageText(await res.text());
    if (text.length >= 500) return { text };
    const rendered = renderedText(url);
    return rendered.length >= 500 ? { text: rendered } : { error: `page text only ${rendered.length} chars after rendering` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
const urls = [...new Set(claims.map((c) => c.url))];
for (let i = 0; i < urls.length; i += 1) { // one at a time: Chrome rendering blocks the event loop and would time out parallel fetches
  const batch = urls.slice(i, i + 1);
  const got = await Promise.all(batch.map(fetchPage));
  batch.forEach((u, j) => pages.set(u, got[j]));
}

const rows: Row[] = claims.map((c) => {
  if (!c.quote.trim()) return { ...c, result: "no-quote" };
  const p = pages.get(c.url)!;
  if ("error" in p) return { ...c, result: "fetch-failed", note: p.error };
  const isApi = new URL(c.url).hostname === "backend.composio.dev";
  return { ...c, result: (isApi ? apiValuesFound(c.quote, p.text) : quoteFound(c.quote, p.text)) ? "found" : "missing", ...(isApi ? { note: "API values" } : {}) };
});

const tally = (rs: Row[]) => rs.reduce<Record<string, number>>((t, r) => ((t[r.result] = (t[r.result] ?? 0) + 1), t), {});
console.log(`${rows.length} sourced claims, ${urls.length} pages`);
console.log("all:", tally(rows));
console.log("decision-critical:", tally(rows.filter((r) => r.dc)));
for (const r of rows.filter((r) => r.result !== "found")) console.log(`- ${r.result}${r.dc ? " [DC]" : ""} ${r.app} ${r.path} ${r.url}${r.note ? ` (${r.note})` : ""}`);
writeFileSync("notes/quote-check.json", JSON.stringify({ checkedOn: new Date().toISOString().slice(0, 10), rows }, null, 2) + "\n");
