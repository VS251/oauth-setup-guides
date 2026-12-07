# Decisions log

One entry per non-obvious decision. Format:

## YYYY-MM-DD: <decision>
- **Chose:** ...
- **Rejected:** ... because ...
- **Traces to:** A?/J? (see `requirements.md`)

## 2026-12-05: Two tabs, both Opus 5.5 medium; no Codex
- **Chose:** builder tab + reviewer tab running `/track-review`.
- **Rejected:** Codex as second model (grading is judgment, not code correctness); 4 parallel tabs (more output, less of Varun's thinking in it).
- **Traces to:** J11

## 2026-12-05: Repo private, deployed link gated
- **Chose:** private repo with access on request; passcode + rate limit + cache + API spend cap on the live agent.
- **Rejected:** public repo now (brief shared privately).
- **Traces to:** A17, A19

## 2026-12-06: Design around the moment before commitment
- **Chose (Varun's words):** "Design around the moment before commitment, because that's the only point where the unpredictability is still cheap to act on." Ranking: (a) before commitment (managed vs own app, when to start) → (c) waiting for review, the "make progress" half → (b) setup.
- **Setup:** links to the provider's docs and writes only what they leave out: Composio-specific steps, things only seen in the real console, and traps. Each is found by agent setup runs, dated, and routed to the moment where it changes a decision.
- **Rejected:** a full step-by-step setup walkthrough (duplicates provider docs, goes stale fastest, adds least to the decision); setup purely linked (misses A3/A11 and the console-only findings).
- **Traces to:** A3, A4, A5, A7, A11, A12, A15, J7, J11

## 2026-12-06: Total time cap 10h, overrun reported honestly
- **Chose:** go past the brief's 6–8h, hard cap ~10h; README states actual hours and where they went (P0 took 2h vs 1h budget).
- **Rejected:** cutting to fit 8h now (would cut evidence work, which is graded). Fallback cuts if needed: shorter P6, 2 HITL attempts instead of 3.
- **Traces to:** A18

## 2026-12-06: Tier = ordered cause questions, per capability bundle
- **Chose (Varun):** tier assigned by an ordered question sequence, first "yes" wins (Gated → Hard → Moderate → Easy); time derived from tier, never used to assign it; separate fields for customer gate and recurring obligation; tier per capability bundle, headline = default auth config's scopes. Full spec in `guide-schema.md`.
- **Rejected:** a judgment table (runs would disagree on "light" vs "sensitive"); time as part of the definition (timeline reports are the noisiest evidence); folding customer gates into tier (paid per customer, outside developer's control); splitting Hard (recurring-obligation field carries the difference, 4 tiers stay consistent); one tier per app (direction of read/write difficulty varies by provider).
- **Traces to:** A4, A5, A6, A13, J8

## 2026-12-06: Sensitive-scope verification is Hard
- **Chose:** sensitive-scope review (e.g. Gmail send) = Hard; the restricted/annual-assessment difference lives in the recurring-obligation field.
- **Rejected:** Moderate for sensitive scopes (more flattering, but blurs "who you are" vs "what you do with data").
- **Consequence:** Gmail send-only and read bundles are both Hard.
- **Revised 2026-12-06 (live API spike):** dropped "no annual assessment if you only need send". Composio's `GMAIL_SEND_EMAIL` needs restricted `gmail.readonly`, so the card says "Through Composio, even send-only needs a restricted scope" (`inferred`, evidence: `tests/fixtures/composio/scopes_gmail_send.json`). Gmail stays one bundle: one tier and one obligation apply to all scopes.
- **Traces to:** A4, A6, J8

## 2026-12-06: Stack
- **Chose:** Next.js (TypeScript) on Vercel; agent = one streamed Messages API call on `claude-opus-5-5` with server tools `web_search_20260318` + `web_fetch_20260318` and a JSON-schema output; Composio facts (managed status, default/recommended scopes) fetched by code before the model runs; library guides as JSON in repo; live guides in Vercel KV (share URL + cache).
- **Rejected:** Python/FastAPI + separate frontend (two deploys); Streamlit (weak share URLs, prototype look); Managed Agents (single research task per request; hosting adds session cost and a beta dependency).
- **Traces to:** A1, A2, A10, J9, J11

## 2026-12-06: Quality bar enforced in code (`lib/guide.ts`)
- **Chose:** one zod schema → TS type, runtime validation, API JSON schema; `checkGuide(input, origin)` returns errors/warnings with field paths. Origin comes from the caller, never the guide, so an agent can't produce `tested`. Stricter than the P1 bar (approved by Varun): an `unknown` answer before the first "yes" makes the tier `unknown`; every decision-critical `sourced` claim quotes the page; `irreversibleChoices` on the decision card; a stated answer can't rest on an `unknown` claim.
- **Rejected:** checking the bar by prompt alone (unverifiable); length limits in the schema (structured outputs reject them).
- **Traces to:** A6, A8, A13, A16, J3

## 2026-12-06: Single agent call confirmed; schema shaped by API limits
- **Chose:** keep one call (web tools + JSON schema), confirmed live. Guide schema uses "" for none and `$defs` reuse to fit structured-output limits (see sources.md, Claude API spike).
- **Rejected:** two calls (research, then format): not needed; two schemas (nullable internal + API copy): drift.
- **Traces to:** A10, J9

## 2026-12-06: Storage: Upstash Redis, not Vercel KV
- **Revised:** Vercel KV is retired (stores moved to Upstash Redis, Dec 2024, per Varun). Live guides + cache + rate-limit/spend counters go in Upstash Redis via Vercel Marketplace. Exact setup verified in 2c-ii.
- **Traces to:** A2, A10

## 2026-12-06: Page order = journey, not importance
- **Chose (Varun):** decide → set up → wait. The A → C → B ranking is about importance and is carried by the decision card at the top; below it, readers follow time order.
- **Rejected:** page order = importance ranking (a developer sets up before waiting; the review section read out of sequence).
- **Traces to:** A3, A7, J7

## 2026-12-06: Scope cuts to hold the 10h cap
- **Chose:** 2 HITL console attempts instead of 3; no per-visitor rate limit (passcode + global daily spend cap + 7-day cache + per-app lock cover abuse and cost for a reviewer-only link). Listed as a README limitation.
- **Rejected:** keeping full scope (5.4h used at end of P3 budget; remaining plan ~5h vs 4.6h left).
- **Traces to:** A18, A19

## 2026-12-07: Guide layout = answer first, evidence one click away
- **Chose (Varun):** one decision card (tier + "Why <tier>?" + recommendation + key facts as a label | sentence table), then irreversible choices, launch risks as "if → then" rows, setup as a numbered YOU/AGENT checklist with a step count, review lists in two columns, sticky section nav. Each claim's evidence moved from a line under it to a toggle at its right edge (quiet "source" for sourced; coloured chip for inferred/unknown). No content cut.
- **Rejected:** collapsing sections or trimming text (Varun: everything is needed, only the arrangement was wrong); making the whole sentence the toggle (breaks selecting URLs to copy from setup steps).
- **Traces to:** A3, A7, A8

## 2026-12-07: Light theme with Composio accents; header shows the date only
- **Chose (Varun):** Composio docs accents (#0007cd blue, #131211 ink, small uppercase mono labels), no logo or name. Recommendation panel light (faint blue glass), not black. Header keeps only "Generated <date>", small, top-right; model name and the "Verification:" line removed from the page (model stays in the JSON).
- **Rejected:** dropping the date (sourced claims go stale; the Shopify IP-allowlist rule dates from Nov 2026); keeping "Verification: not yet run" in the header (Varun: noise).
- **Consequence:** P5 shows verification through the claims themselves (labels raised to `tested` or corrected, with the date) instead of a header line.
- **Traces to:** A3, A8

## 2026-12-07: Unfamiliar-app test cut to 1 app; reservation raised to $2.50
- **Chose (Varun):** stop after HubSpot. $20 credits, $3.13 spent; P4 needs ~5 runs (~$9) and reviewers need headroom. P4's library runs use the same agent, so they add the data points Zoom/Xero would have.
- **Chose:** RESERVE_USD 1.50 → 2.50 (HubSpot cost $1.73, above the old reservation). Recommended DAILY_CAP_USD=5 in Vercel (2 live runs/day) plus an Anthropic Console spend limit as the hard backstop.
- **Rejected:** running all 3 apps (~$3.50 for little new signal).
- **Traces to:** A10, A19

## 2026-12-07: P4 split; HITL cut to the Shopify redirect test
- **Chose (Varun):** prompt v2 in two commits: v2a prompt-only (customer gate definition, recommendation names its unknowns, fetch resolveBy URLs, quotes must state the claim, no first person / step numbers / repeats, web_fetch 10) and v2b paths + fork table. Keep one HITL attempt: the Shopify redirect URI test (settles a real open question; ~15 min).
- **Chose:** style rules checked in code as warnings, not errors. An error triggers the repair pass, which re-sends ~350K input tokens (~$1.40); a warning is shown on the page for free. On Shopify v1 the checks flag exactly the two spots the human review found.
- **Rejected:** GitHub second-account HITL test (time: 6.65h of 10h used at end of P3).
- **Traces to:** A9, A12, A19

## 2026-12-07: Keep RESERVE_USD at 2.5 after the $2.60 Salesforce run
Salesforce cost $2.60, above the $2.50 reservation, so two overlapping runs could pass the daily cap by about $0.20. Kept at 2.5 (Varun): the worst case is cents, only happens when runs overlap, and the $20 Anthropic Console org limit (set, auto-reload off) is the hard stop. Goes in the README limitations. Raising it to 3.0 would break the "a $5 cap allows two $2.50 runs" case.
