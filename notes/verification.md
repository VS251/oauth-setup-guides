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

## 2. Manual audit: decision-critical claims, Gmail + Salesforce (sample of 2 of 5)
For each DC claim: does the quote (or, for inferred/unknown, the reasoning) support the claim as worded, and is the label no stronger than the evidence? Checked against the live pages (Salesforce Help rendered in headless Chrome) and the live Composio API.

| Guide | DC claims | Sourced: verified | Sourced: corrected | Inferred/unknown: label appropriate | Inferred: unverified |
|---|---|---|---|---|---|
| Gmail | 17 | 11 | 1 | 5 | 0 |
| Salesforce | 19 | 5 | 3 | 10 | 1 |
| **Total** | **36** | **16** | **4** | **15** | **1** |

**Corrections (4 of 20 sourced DC claims, 20%: each stated more firmly than its quote supported; no tier, gate or recommendation changed):**
1. Gmail `otherBundles.0.blocker` (Internal path): the quote "Under User type, select Internal, and then click Save." is a setup instruction and doesn't support "only your org's users can connect". Re-sourced to Google's Manage App Audience page, which also says restricted Gmail scopes "might require additional configuration by your organization's administrators", a caveat the guide had missed. Claim updated.
2. Salesforce `headline.blocker` and 3. `customerGate`: the quotes come from Salesforce's notice on uninstalled *classic connected apps*; the guide recommends *External Client Apps*, which that page never mentions (checked: 0 hits for "external client"). The conclusion (each customer admin installs the package) matches a third-party setup guide (Merge), so both are relabelled **inferred** with that source, and the "Approve Uninstalled Connected Apps" bypass is scoped to connected apps.
4. Salesforce `launchRisks.0`: same scope problem; reworded to say the OAUTH_APPROVAL_ERROR_GENERIC block is documented for connected apps, quote replaced with the sentence naming the error.

**Strengthened (verified, better evidence):** Gmail and Salesforce `needOwnApp` quoted only that a managed OAuth2 scheme exists; the live API shows the managed app covers every default scope (Gmail 11/11 including `https://mail.google.com/`; Salesforce `full, refresh_token, openid`), so the quotes now carry those values and the checker verifies them.

**Inferred claims confirmed by the third-party source they cite (labels kept as inferred, since the source isn't Salesforce):** Salesforce approval wait (10-minute provisioning), Distribution State can't be changed, released package promotion can't be reversed, don't delete the app from its home org: all four are stated on the Merge page.

**Unverified (1):** Salesforce `otherBundles.0.questions.dataReview` says "third-party guides report this takes weeks" without citing one. Left as inferred; the path's tier is already Unknown.

**Zero-overconfidence check:** after corrections, 0 of 36 sampled DC claims carry a label stronger than their evidence. Before the audit: 4. No sampled claim was factually wrong in its conclusion.

Re-run of step 1 after the corrections: 82/82 sourced quotes found (46/46 DC). Found and fixed a matcher bug on the way ("sentence. ... next" collapsed to four dots); regression test added.

Not done (time): the other 3 guides' DC claims (GitHub 11, LinkedIn 15, Shopify 22) only had step 1; feeding these findings into the prompt (e.g. "a quote must be about the same product you name in the claim") and re-running.
