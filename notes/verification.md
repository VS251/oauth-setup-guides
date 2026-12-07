# P5 verification (2026-12-07)

## 1. Quote check, all 5 library guides (automated)
`npx tsx --env-file=.env.local scripts/check-quotes.mts` → `notes/quote-check.json`. Fetches each sourced claim's page and checks the quote is on it (normalised text; "..." parts in order). Composio API claims quote JSON fields, so their values are checked against the live API JSON instead. JS-rendered pages (Salesforce Help) are rendered in headless Chrome.

| Run | Found | Missing | Couldn't fetch |
|---|---|---|---|
| First pass (plain fetch) | 48 / 84 | 14 | 22 (Composio API 401, Salesforce Help JS shell) |
| Tooling fixed (API key, Chrome render, punctuation spacing, en-US) | 83 / 84 | 1 | 0 |
| After correcting the one real miss | **84 / 84** (48 / 48 decision-critical) | 0 | 0 |

The one real miss: GitHub `decision.irreversibleChoices.1` quoted "Enabling this feature does not cause existing tokens to expire—they will continue to be long-lived.", which is not on the cited page (nor on three neighbouring GitHub docs pages). The claim itself is right: the cited page says "This change does not affect existing tokens. To replace a non-expiring token, have the user sign in again." Quote replaced with that sentence. So 1 of 84 agent quotes (1.2%) was a paraphrase presented as a quote; 0 claims were wrong.

Finding: Google serves different wording by locale. The en-US sensitive-scope page has the Gmail customer-gate quote verbatim; without an English Accept-Language header the same URL returned different English wording ("before any Google Account can grant access. Google Workspace organization administrators might restrict access…"), and the brand-verification page came back in Italian. A reader outside the US may not find a quote word for word.

What this does not check: whether a quote supports its claim. That is step 2.
