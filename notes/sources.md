# Sources (P0), read 2026-12-05

Composio docs (all `sourced`):
- Glossary: https://docs.composio.dev/reference/glossary.md
- Authentication: https://docs.composio.dev/docs/authentication.md
- Custom app vs managed app: https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app.md
- White-labeling: https://docs.composio.dev/docs/authentication/white-labeling-authentication.md
- Managed OAuth app directory: https://docs.composio.dev/toolkits/managed-auth.md
  - Headings: "Composio-managed OAuth available (139)", "Bring your own OAuth app (548)" (page's own counts, rows not counted)
  - Check per toolkit: `composio_managed_auth_schemes` on `GET https://backend.composio.dev/api/v3.1/toolkits/<slug>`
- Avoid rate limits: https://docs.composio.dev/docs/poc-to-prod/avoid-rate-limits.md

Key facts:
- Auth config = per-toolkit blueprint: auth method, scopes, credentials (yours or Composio managed). `ac_` ids.
- Connected account = one user's stored tokens, linked to the developer's userID. `ca_` ids. Composio refreshes tokens; revoked → `EXPIRED` + webhook.
- Managed app = Composio's OAuth app, shared across customers. "Works in production". Shared provider rate limits.
- Reasons for your own app (Composio's list): dedicated rate limits, your name on consent screen, scopes outside Composio's set, faster polling triggers, custom instances; plus toolkits with no managed app.
- Your own app's redirect URI: `https://backend.composio.dev/api/v3/toolkits/auth/callback`.
- Switching managed → own: existing tokens can't move; **existing users must reconnect**.
- White-label theme does NOT change the provider consent screen; that identity comes from the OAuth credentials.
- Composio's only review guidance: "Complete any provider verification or publishing requirements before offering it to customers" + test with an account outside your team. **No per-provider review/timeline info. This is the gap the take-home fills.**

Not read yet: controlling-scopes, programmatic-auth-configs, managed-to-own-app migration guide, Slack managed apps section, rate-limits reference.

## GitHub (P0 hands-on, Varun, 6 Dec)
- Creating an OAuth app: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app
  - "production" not found on page; no review step in setup.
  - Note on page: "Consider building a GitHub App instead of an OAuth app." Which type Composio's custom auth config expects: `unknown`.
  - "A user or organization can own up to 100 OAuth apps."
  - "Starting January 5, 2027, newly registered GitHub Apps and OAuth apps on GitHub.com will only support expiring user access tokens." (`sourced`). Expiry durations (~8h access / ~6mo refresh): `inferred`, verify.
- About GitHub Marketplace for apps: https://docs.github.com/en/apps/github-marketplace/github-marketplace-overview/about-github-marketplace-for-apps
  - Says "you can share it with other users by publishing it to GitHub Marketplace". Neither says listing is required nor optional.
  - Likely agent misreading: "publishing required". Add to P5 verification set.
- Tier "GitHub = low": `inferred`. Upgrade to `tested`: authorize the unlisted app from a second, unaffiliated account via a real OAuth link; screenshot consent screen.

## Claims raised in P1 schema design, NOT yet verified (all `inferred` until checked)
- Salesforce: since ~Sept 2025, users can't authorize a connected app unless an admin has installed it in their org.
- Gmail: `gmail.send` is a sensitive scope; reading/modifying mail is restricted (security assessment).
- Slack: Marketplace review checks function/identity; timeline not guaranteed.
- GitHub orgs can restrict OAuth app access (org owner approval); Google Workspace admins can allowlist apps.
- Composio has an endpoint returning the scopes required for given tools. (Not in any page read so far.)

## P1 research pass (agents, 2026-12-06). Verdicts replace the "inferred" list above where stated.

### Composio
- Managed status (managed-auth.md): GitHub, Gmail, Salesforce, **LinkedIn = managed**; **Shopify = BYO**. Caveat: listed as managed if at least one OAuth method is managed.
- Scope mapping endpoint EXISTS, **experimental**: `POST /api/v3.1/toolkits/{slug}/scopes/recommended` body `{"tools":[...]}` → `scopes.least_privilege`, `fewest`, `conditional`. SDK `composio.toolkits.recommend_scopes("gmail", tools=[...])`. https://docs.composio.dev/reference/api-reference/toolkits/recommendToolkitScopes . Old `POST /api/v3.1/tools/scopes/required` deprecated.
- Gmail default auth config requests `https://mail.google.com/` (full mailbox), userinfo, contacts read. https://docs.composio.dev/toolkits/gmail.md . Default scopes ≠ scopes Google approved for Composio's managed app (controlling-scopes.md).
- Salesforce (toolkits/salesforce.md): new orgs use External Client Apps, older orgs Connected Apps; ~10 min to provision a new Connected App; error guidance "Ask a Salesforce org admin to approve or install the connected app"; **only five active refresh tokens per user per connected app** (trap); default scopes `full refresh_token openid`.
- LinkedIn (toolkits/linkedin.md): default scopes `openid profile email w_member_social`; `w_member_social` and `r_organization_admin` cannot be combined.
- Shopify (toolkits/shopify.md): create in Dev Dashboard, redirect `https://backend.composio.dev/api/v1/auth-apps/add` (legacy path, differs from generic v3 callback), click **Release** before copying credentials; "default Shopify OAuth app may be under review or expired".

### Google (sourced)
- `gmail.send` = sensitive; `gmail.readonly`, `gmail.modify` = restricted. https://developers.google.com/workspace/gmail/api/auth/scopes
- Security assessment required if restricted-scope data is stored on or transmitted through servers; reassessment at least every 12 months. https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
- Unverified apps with sensitive/restricted scopes: 100 new users cap. Timelines: restricted verification "can potentially take several weeks"; "might require several months"; brand verification "typically 2-3 business days". https://support.google.com/cloud/answer/13463073 , /7454865 , /13464321

### Shopify (sourced)
- Public distribution: approval required; custom distribution: no approval, single store / same Plus org / dev stores, no app billing. https://shopify.dev/docs/apps/launch/distribution
- Protected customer data level 1 and 2 require review for public apps. https://shopify.dev/docs/apps/launch/protected-customer-data
- Review timelines: NOT FOUND.

### LinkedIn (sourced)
- Self-serve: OIDC sign-in (profile, email), Share on LinkedIn (`w_member_social`). Advertising API needs approval; Sales (SNAP), Talent need partner programs; Compliance closed. https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access
- Company Page requirement, `r_organization_social`: NOT FOUND.

### GitHub (sourced)
- Expiring tokens: access 8h (`expires_in=28800`), refresh 6 months without use. https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens
- Marketplace required? Org owner approval? NOT FOUND (org restriction page 404).

### Still unverified
- Salesforce admin-install requirement since ~Sept 2025 (help.salesforce.com is JS-rendered, developer.salesforce.com 403). Needs a real browser or the release notes.

## Composio live API spike (2026-12-06, project key, read-only) → fixtures in tests/fixtures/composio/
All `tested` (observed in live responses).
- `GET /api/v3.1/toolkits/{slug}`: `composio_managed_auth_schemes` = `["OAUTH2"]` for gmail, linkedin; `[]` for shopify.
- Gmail managed app `composio_managed_auth[0].scopes.available` lists `https://mail.google.com/` + profile/contacts scopes, **but not `gmail.send` or `gmail.readonly`**.
- `POST /toolkits/gmail/scopes/recommended {"tools":["GMAIL_SEND_EMAIL"]}` → least_privilege = gmail.readonly + gmail.send + profile.agerange.read; fewest = gmail.modify + agerange. `gmail.readonly` appears as conditional on `param.from_email` both truthy and falsy (i.e. always).
  - Implication (`inferred`): Composio's send tool needs a **restricted** scope (gmail.readonly), so a "send-only" Gmail integration through Composio still faces restricted-scope verification + annual assessment. Least-privilege scopes aren't on the managed app → least privilege requires your own app.
- Shopify OAUTH2 auth config: required `client_id`, `client_secret`; default `oauth_redirect_uri` = `https://backend.composio.dev/api/v1/auth-apps/add`; default scopes include read/write customers and orders (protected customer data). Also offers `S2S_OAUTH2`.
- Unknown toolkit → HTTP 404, body `error.slug = "Toolkit_ToolkitNotFound"` but `error.code = 401`. **Branch on HTTP status / slug, never `error.code`.**
- `all_scopes` is a list for gmail, `null` for shopify; `auth_guide_url` null for shopify.

## Claude API spike (2026-12-06, `tested`)
- Web search/fetch server tools + `output_config.format` (json_schema) in ONE call: accepted (no citations-conflict 400). Spike A: 1 search, 29.7k in / 586 out, ~$0.14, 15s.
- Structured-output limits hit live, not in the docs we read: max 16 union-typed params (nullable counts; we had 58) → 400; inlined schema → 400 "compiled grammar is too large". Fix: "" for none, `$defs`/`$ref` reuse (11.4 KB → 3.4 KB). Both pinned by tests.
- Spike B (full schema, minimal prompt, effort low, GitHub): 28s, ~$0.07, **0 searches** (wrote from memory, all `inferred`); checkGuide flagged 5 DC_REQUIRED errors. → 2b prompt must require research.

## First live agent run: Shopify (2026-12-06, `tested`)
- `guides/shopify.agent.v1.json`. Met the bar on attempt 1; 112s; 236k in / 9.5k out; 5 searches, 8 fetches; $1.19.
- Quote check (curl + normalize): 13/13 Shopify quotes found verbatim on the cited pages (2 needed markdown `**` stripped → P5 checker must strip markdown).
- New vs manual baseline: Shopify rule "Starting November 20, 2026, a custom app needs an IP allowlist before you can install it on a store outside your organization" (select-distribution-method). Resolves P5 carry-over: "You can't change the distribution method after you select it" (distribution page). Setup link is the Dev Dashboard create-apps page (baseline Q14 was generic).
- Weak spots: approvalWait (`unknown`) mentions "community threads report more than 2 weeks" with no source (a number with no page sentence); 2nd irreversible choice isn't truly irreversible.

## Live HubSpot run on the deployed site (2026-12-07, `tested`)
- Run record `og:guide:fSJH9cxYV8b2iUL2` (Upstash). Met the bar on attempt 1; 136s; 353k in / 12.9k out; 6 searches, 8 fetches (limit hit); $1.73.
- Overturned my hypothesis "Marketplace listing optional": 25-install cap until Ecosystem Quality review; listing needs 3 active installs; initial review ≤10 business days (all quoted). Found: legacy public apps can't be created since June 23, 2026.
- Weak spots: customer-gate quote is a lead-in ("The following users can install an app…"); sensitive-scope path from a search snippet after the fetch limit.

## Shopify v1 → v2 (prompt v2a + v2b paths), 2026-12-07, `tested`
- `guides/shopify.agent.v2.json` (now the library entry). Met the bar on attempt 1, 0 issues; 149s; 374k in / 11.8k out; 6 searches, 10 fetches (limit hit again); $1.79.
- Review items, v1 → v2:
  - Fork table with the IP-allowlist caveat: FIXED. 3 paths: Hard (public, default scopes), Easy (custom; blocker = Nov 20, 2026 IP-allowlist rule, quoted), Moderate (public, no customer data).
  - Customer gate: FIXED. per_org_install → none (merchant approves on their own store).
  - Recommendation names its unknowns: FIXED ("egress IPs … still unknown", "review time is unknown"); no longer contradicts its own risk.
  - Unsourced "community >2 weeks": FIXED (removed).
  - First person, step-number references: FIXED (0 checker warnings; v1 had 1 each).
  - Weak 2nd irreversible choice: IMPROVED (now "create under a Partner org", with a quote that the Distribution card only exists there).
  - Fetch resolveBy URLs before "unknown": NOT FIXED. approvalWait and the Moderate path's blocker still point at an unfetched submit-app-for-review URL; the 10-fetch limit was used up.
  - Quotes must state the claim: PARTLY. One non-DC risk (client credentials) quotes a lead-in ending in ":" that lacks the "24 hours" figure. Feeds the P5 quote checker.
- New findings vs v1: write_themes needs an exemption for public apps; read_orders covers only 60 days; new scopes need each merchant's manual approval.

## Library runs, prompt v2b (2026-12-07)

`scripts/generate.mts <app> v2`, sequential. Raw records: `guides/<app>.agent.v2.json`.

| App | Paths (tier · name) | Gate | Attempts | Time | Cost | Searches / fetches |
|---|---|---|---|---|---|---|
| GitHub | Easy · public OAuth app | org_approval | 2 | 119s | $0.90 | 5 / 10 |
| Gmail | Hard · public, default scopes; Easy · internal Workspace app | none | 1 | 90s | $0.77 | 7 / 6 |
| Salesforce | Easy · packaged External Client App; Unknown · AppExchange listing | per_org_install | 2 | 182s | $2.60 | 7 / 8 |
| LinkedIn | Easy · self-serve sign-in + share; Hard · Community Management API | none | 2 | 140s | $1.19 | 6 / 6 |

Total $5.46. Not yet audited (P5). Things to check in the audit:
- Salesforce: "Easy" tier sits next to a per-org install gate; the tier rubric measures provider review only, so a reader may read "Easy" as "easy to roll out".
- Salesforce approval wait leans on a third-party guide (labelled inferred, correctly).
- Gmail gate "none": Workspace admins can restrict third-party apps; check whether that should be org_approval for Workspace customers.
- Salesforce $2.60 is above RESERVE_USD (2.5).
