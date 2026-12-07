// Generate one guide with the live agent and save it as evidence (and as a library candidate).
// Usage: npx tsx --env-file=.env.local scripts/generate.mts "<app>" [label]
// Writes guides/<slug>.agent.<label>.json in the library entry format. Costs ~$1.20–1.80 per run.
import { writeFileSync } from "node:fs";
import { generateGuide, MODEL } from "../lib/agent";
import { toSlug } from "../lib/composio";

const [app, label = "v2"] = process.argv.slice(2);
const slug = app ? toSlug(app) : null;
if (!app || !slug) {
  console.error('Usage: npx tsx --env-file=.env.local scripts/generate.mts "<app>" [label]');
  process.exit(1);
}
if (!process.env.ANTHROPIC_API_KEY || !process.env.COMPOSIO_API_KEY) {
  console.error("ANTHROPIC_API_KEY and COMPOSIO_API_KEY must be set (use --env-file=.env.local).");
  process.exit(1);
}

const r = await generateGuide(app);
const out = `guides/${slug}.agent.${label}.json`;
const { guide, facts, issues, meetsBar, attempts, apiCalls, usage, costUsd, ms, error } = r;
const generatedAt = new Date().toISOString().slice(0, 10);
writeFileSync(out, JSON.stringify({ generatedAt, model: MODEL, run: { meetsBar, attempts, apiCalls, usage, costUsd, ms, issues, error }, facts, guide }, null, 2) + "\n");

console.log(JSON.stringify({ out, meetsBar, error, attempts, seconds: Math.round(ms / 1000), costUsd: +costUsd.toFixed(3), usage, issues: issues.map((i) => `${i.severity} ${i.code} ${i.path}`) }, null, 2));
process.exit(guide ? 0 : 2);
