# OAuth app guides

Live: https://oauth-setup-guides-zeta.vercel.app (the live generator needs a passcode, sent with the submission)

Before an agent builder's users can connect Gmail or Shopify, someone has to register an OAuth app with that provider and often get it reviewed. Composio has a managed app for 139 of its 687 OAuth toolkits. For the other 548 you bring your own, and even where a managed app exists you may want your own for branding, your own rate limits, or scopes Composio doesn't request. Filling in the form is easy. What you can't tell before you start is whether this is an afternoon or six weeks, and which early choice you can't undo.

So each guide is built around the moment before commitment, because that's the only point where the unpredictability is still cheap to act on. Setup and the review wait come after it, in that order.

## What a guide answers

The top of every guide is a decision card:

- **Which path fits you.** One row per path (default Composio scopes, fewer scopes, a different audience), each with a tier, who it's for, and the one thing most likely to block it. Shopify has three: public with default scopes is Hard (protected customer data review), custom distribution is Easy but blocked by a Nov 20, 2026 IP-allowlist rule, public without customer data is Moderate.
- **Recommendation**, which has to name the unknowns it depends on.
- **Do you need your own app at all, the approval wait, your effort, the customer gate** (does someone on the customer's side have to approve or install it) **and any recurring obligation** (Gmail's restricted scopes need a new security assessment every 12 months).
- **Choices you can't undo**, above everything else. Google's 100-user cap for unverified apps never resets. Salesforce fixes Distribution State when you create the app.

Below that: launch risks as trigger → consequence, setup steps marked YOU or AGENT (with the reason a human has to take over), and what to do while waiting and if rejected.

The tier isn't a judgment call. It comes from three questions asked in order (gated program? data or scope review? identity or brand check?) and the first "yes" sets it. If an earlier question is unknown, the tier is unknown. Time is derived from the tier, never used to set it, because timeline reports are the noisiest evidence there is.

## Every claim is labelled

There are four labels, and every sentence on a guide carries one:

| Label | Meaning | Enforced how |
|---|---|---|
| tested | Seen in a real console run | Only allowed if the caller is the library loader and the source is `attempt:<name>` with a matching `notes/hitl-<name>.md`. The agent can't produce it. |
| sourced | An official page says it, quoted | Must cite an http(s) URL. Decision-critical ones must quote the sentence. |
| inferred | Reasoned, not stated anywhere official | Third-party guides land here, even when they're right. |
| unknown | Not established | Must say what would resolve it. |

`lib/guide.ts` holds one zod schema that is the TypeScript type, the runtime validator and the JSON schema sent to the model. `checkGuide()` returns errors and warnings with field paths. A library guide with any error fails the build.

## How a guide gets made

```
app name or URL
  → passcode, 100-char limit, slug
  → library hit?          → /guides/<slug>                    $0
  → cached < 7 days?      → /g/<id>                           $0
  → per-app lock (6 min)  → 409 if someone's already researching it
  → reserve $2.50 against the daily cap (atomic INCRBYFLOAT), settle to real cost after
  → Composio facts by code: managed app? default scopes? redirect URI?
  → one streamed Claude call (claude-opus-5-5): web_search ×8, web_fetch ×10, structured output
  → checkGuide(); one repair pass only if there are errors
  → Upstash Redis, unguessable id, share link lives 30 days
```

Composio facts are fetched by code before the model runs, so the model can't get them wrong. One call does both research and formatting. I tried to keep it at one because a second call means a second schema that drifts. Style problems (first person, "see step 3") are warnings, not errors, because a repair pass re-sends ~350K tokens and costs about $1.40.

Measured cost and time per guide:

| Run | Time | Cost | Attempts | Searches / fetches |
|---|---|---|---|---|
| Shopify v1 (library) | 112 s | $1.19 | 1 | |
| HubSpot (live, deployed) | 136 s | $1.73 | 1 | 8 / 8 |
| Shopify v2 | 149 s | $1.79 | 1 | 6 / 10 |
| GitHub | 119 s | $0.90 | 2 | 5 / 10 |
| Gmail | 90 s | $0.77 | 1 | 7 / 6 |
| Salesforce | 182 s | $2.60 | 2 | 7 / 8 |
| LinkedIn | 140 s | $1.19 | 2 | 6 / 6 |

## What I checked, and what it changed

I did the manual version first. A Shopify guide by hand took about 45 minutes with Shopify's own docs assistant, and review found 4 decision-critical errors in it, including a wrong tier and a timeline no source backed. The first agent run on Shopify ($1.19, 112 s) got all 13 quotes verbatim and found the Nov 20, 2026 IP-allowlist rule I'd missed.

**Review → prompt.** I reviewed the v1 page like a user would and turned the findings into prompt v2 (paths with audience and blocker, a stricter customer-gate definition, the recommendation must name its unknowns). The re-run fixed 6 of 8 review items. The two it didn't: fetching the "to resolve" page before settling on unknown (it runs out of fetches every time), and one quote that is a lead-in sentence ending in a colon.

**Quote check, all 5 guides.** `scripts/check-quotes.mts` fetches every cited page and checks the quote is on it after normalising case, whitespace, curly quotes and markdown, with "…" elisions matched in order. Composio API claims are checked against the live JSON instead. Salesforce Help is rendered client-side, so those pages go through headless Chrome.

| Pass | Quotes found on their page |
|---|---|
| Plain fetch | 48 / 84 (22 couldn't be fetched) |
| API key, Chrome render, punctuation fix, en-US | 83 / 84 |
| After fixing the one real miss | 84 / 84 |

The one miss was a GitHub quote the model reworded and presented as verbatim. The claim was right, the quote wasn't. 1 of 84. Also: Google serves different wording for the same URL depending on Accept-Language. The en-US page has the quote. Without the header, the same URL said "any Google Account" instead of "a Google Account" and phrased the admin part differently. Someone reading from outside the US may not find a quote word for word.

**Manual audit, Gmail and Salesforce, all 36 decision-critical claims.** A quote being on the page doesn't mean it supports the claim, so I read each one against its source.

| | Verified | Corrected | Inferred/unknown, label right | Couldn't confirm |
|---|---|---|---|---|
| Gmail (17) | 11 | 1 | 5 | 0 |
| Salesforce (19) | 5 | 3 | 10 | 1 |

4 of 20 sourced claims said more than their quote did. No conclusion was wrong. The pattern worth remembering is Salesforce: the guide recommends External Client Apps, but quoted Salesforce's notice about uninstalled classic connected apps, a page that never mentions External Client Apps. The conclusion (each customer admin installs your package) holds, but the only source saying it for External Client Apps is Merge's setup guide, so those claims are now inferred. The Gmail fix quoted a setup instruction ("select Internal, then click Save") as evidence for who can connect. Re-sourcing it turned up a caveat the guide had missed: restricted Gmail scopes on an internal app may still need your Workspace admin to allow it.

**A console attempt.** I ran one console attempt (own Shopify dev store, own Composio project, `read_products` only, everything deleted after). The question: Composio's dashboard defaults Shopify's redirect to `/api/v1/auth-apps/add`, its generic docs say `/api/v3/toolkits/auth/callback`, and my manual guide said copying the generic one "will fail".

| Shopify allowlist | Composio redirect | Result |
|---|---|---|
| v3 only | v1 (default) | Shopify: "Oauth error invalid_request: The redirect_uri is not whitelisted". No install screen. |
| v3 + v1 | v1 | Connected, Active |
| v3 + v1 | v3 | Connected, Active |

So both work. What matters is that the URL in the auth config is on the app's allowlist. The manual guide was wrong, and the Shopify library guide's setup step is now the first `tested` claim. Two things came out of it that no doc says. A wrong client secret comes back as a bare "token exchange 400 invalid_request", which I hit by pasting the client ID into both fields. And Shopify's default (non-legacy) install flow works fine with Composio. One caveat: after the secret fix I didn't rerun the v3-only allowlist with the v3 redirect. Since Shopify matches exactly, the extra v1 entry shouldn't matter, but that exact combination isn't tested. Full log: `notes/hitl-shopify-redirect.md`.

## Decisions

- **The tier is per path, not per app.** Gmail read and Gmail send both need a restricted scope through Composio (`GMAIL_SEND_EMAIL` requires `gmail.readonly`, found in the live API, not the docs), so "send-only is easier" was wrong for Composio users.
- **Setup links to the provider's docs and only writes what they leave out:** Composio steps, console-only details, traps. A full walkthrough duplicates the provider and goes stale fastest.
- **Sensitive-scope review counts as Hard.** The restricted-vs-sensitive difference lives in the recurring-obligation field, not a fifth tier.
- **The customer gate is its own field, not part of the tier.** It's paid per customer and outside the developer's control.
- **Next.js on Vercel, Upstash Redis, library guides as JSON in the repo.** I rejected Python plus a separate frontend (two deploys) and Managed Agents (one research task per request doesn't need a hosted session).
- **Passcode, global daily spend cap, 7-day cache and per-app lock** instead of per-visitor rate limiting. It's a reviewer-only link.

## Running this at 100 apps

The process is agent first, and a person only where it changes the answer.

1. **Pick the next app.** Rank Composio OAuth toolkits by what people type into the live generator, then by having no managed app. Shopify's `composio_managed_auth_schemes` is `[]`, so those builders have no choice.
2. **Generate** with `scripts/generate.mts`. The 5 library runs cost $0.77 to $2.60, $1.45 on average, so about $145 for 100.
3. **Automatic gate:** the checker plus the quote check. No API spend.
4. **Human review of decision-critical claims only.** 20% of the sourced ones in my sample needed fixing, so this step isn't optional for them. It can skip everything else. My guess is about 20 minutes a guide, which is about 33 hours for 100. Not measured.
5. **Console attempt only where a claim sets the tier and a free account can test it.**
6. **Fix the prompt, not just the guide.** The next rule from the audit: the quote has to be about the product the claim names.

To keep guides correct, run the quote check weekly. A quote that disappears flags the guide for review instead of serving stale text, and the same run re-checks Composio's managed status and scopes against the API. Decision-critical claims older than 90 days go back to a human. Quotes get checked with a fixed locale.

What I'd measure:
- **Supply:** guides that pass the bar, and the share of Composio OAuth toolkits covered (5 today).
- **Health:** quote-check pass rate (82/82 now), decision-critical claims verified in the last 90 days, and overconfident labels (4 → 0 in the audited sample).
- **North star:** developers who got their own app approved and a first live connection, and how long it took. That's the one this project can't measure yet. I'd add a "did this step work?" button per step and time from guide view to first connected account.

This is also QA on Composio itself. The v1 vs v3 redirect mismatch between the dashboard and the docs is a docs fix this loop found.

## Run it

```bash
npm install
npm run dev                  # http://localhost:3000
npm test                     # 197 tests (1 skipped: the live Redis contract)
```

`.env.local`:

```
ANTHROPIC_API_KEY=            # live generation
COMPOSIO_API_KEY=             # read-only project key is enough
GUIDE_PASSCODE=               # required; without it the endpoint returns 503
DAILY_CAP_USD=5               # defaults to 10
KV_REST_API_URL=              # Upstash Redis (Vercel Marketplace prefix KV);
KV_REST_API_TOKEN=            # UPSTASH_REDIS_REST_URL/_TOKEN also work
```

Without Redis, dev uses an in-memory store. Production refuses to run live generation without Redis, because a per-instance store would break the cache and the spend cap.

```bash
npx tsx --env-file=.env.local scripts/generate.mts "Notion" v1    # writes guides/notion.agent.v1.json
npx tsx --env-file=.env.local scripts/check-quotes.mts            # writes notes/quote-check.json (needs Chrome on macOS)
```

To add a guide to the library, copy the run file to `guides/library/<slug>.json` and register it in `guides/library/index.ts`. A test fails if a file isn't registered, and the build fails if a guide doesn't meet the bar.

## Limitations

- The live generator allows about 2 runs a day at a $5 cap. A run costs $0.77 to $2.60.
- The reservation is $2.50 and the costliest run was $2.60, so two overlapping runs can pass the cap by about 20 cents. I left it, because the Anthropic Console spend limit is the hard stop.
- If a run is killed at the 300 s limit, the lock holds for up to 6 minutes and the reservation isn't refunded.
- There's no per-IP limit. A missing share link shows a not-found page with HTTP 200, and share links last 30 days.
- Mapping a name or URL to a slug is a best guess. "shop ify" and "shopify.com" both work, but unusual names may miss the library.
- Live guides saved in an older format show "made with an older guide format" instead of rendering.
- Only Gmail and Salesforce had the manual audit. GitHub, LinkedIn and Shopify only had the automated quote check.
- The agent uses up its fetch budget on every run, so "fetch the resolve page before writing unknown" doesn't happen yet.
- 4 of the 5 library apps have a Composio managed app. I picked them to span the tiers (Easy to Hard, one Unknown path), and the live generator covers bring-your-own apps like HubSpot.
- Safari may ignore `autocomplete="off"` on the app field.

## Time

About 10 hours against the 6 to 8 budget. I went over on purpose rather than cut the verification work.

| Phase | Hours | What |
|---|---|---|
| Understand the problem | 2.0 | Composio's auth model hands-on (provider OAuth app → auth config → connected accounts). Budget was 1. |
| Guide design | 0.5 | Tier rules, labels, which apps |
| Manual baseline | 0.9 | Shopify guide by hand, then review |
| Agent and live generation | 3.25 | Schema and checker, agent, guide page, Redis, deploy, first live run |
| Library and console test | 1.5 | Prompt v2, 4 library runs, Shopify redirect test |
| Verification | 1.0 | Quote checker, manual audit, corrections |
| README and shipping | ~0.75 | |

## Where things are

```
lib/guide.ts          schema, tier rules, checkGuide (the quality bar)
lib/agent.ts          prompt, Claude call, repair pass, cost accounting
lib/service.ts        live path: passcode → library → cache → lock → reservation → generate
lib/quotes.ts         quote matching for the verification script
components/GuideView  the guide page
guides/library/       the 5 guides (JSON); guides/*.agent.*.json are raw run records
notes/                decisions, sources (every run), verification report, console test log
```
