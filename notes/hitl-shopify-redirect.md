# HITL: Shopify redirect URI test (2026-12-07)

Question: Composio's Shopify auth config defaults to `/api/v1/auth-apps/add`; Composio's generic docs say `/api/v3/toolkits/auth/callback`. Does registering only the v3 URL on the Shopify app break the connection? (shopify.manual.md Q16, labelled inferred.)

Setup (Varun's own accounts): Shopify dev store (Basic plan, no test data); Dev Dashboard app `redirect-test`, not embedded (App URL = Shopify default app home), legacy install flow off, scope `read_products` only, version released. Composio auth config: OAuth 2.0 with own credentials, scope `read_products`. No credentials recorded.

Observed in the Composio form: the Redirect URI field defaults to `https://backend.composio.dev/api/v1/auth-apps/add`, labelled "Add this Redirect URL to your app's OAuth allow list." and editable (pencil icon).

| # | Shopify allowlist | Composio redirect | Result |
|---|---|---|---|
| A | v3 only | v1 (default) | Shopify error page: "Oauth error invalid_request: The redirect_uri is not whitelisted". No install screen. |
| B | v3 only | v3 | Shopify accepted the redirect: install screen shown (access listed: "View staff and contributor data: Store owner" and "View store data: Products"; the first was not requested). After Install, Composio page: "Connection failed. OAuth provider rejected the token exchange: Request failed with status code 400". |
| C | v3 + v1 (new version released; app uninstalled from the store first) | v1 | Install screen shown; after Install, connected account Failed: "OAuth callback failed during token exchange (provider_error: invalid_request; http_status: 400)". Same failure as B. |

Composio's connected-accounts list for the auth config after A–C: 1 Dropped (A: never returned from Shopify), 3 Failed (token exchange 400).

Reading so far: A is conclusive (Shopify rejects a redirect that isn't allowlisted, before any install screen). B vs C is not: both fail at the token exchange with the same 400, so the redirect path is not what breaks it. Remaining suspects, cheapest first: client secret pasted wrong; "Use legacy install flow" off (Shopify-managed install).

Cause of the B and C failures: the client ID had been pasted into both the client ID and client secret fields of the Composio auth config (operator error). Shopify's token endpoint answered 400 invalid_request; neither Shopify nor Composio said "wrong secret". So B and C tested nothing about redirects.

| # | Shopify allowlist | Composio redirect | Result |
|---|---|---|---|
| C2 | v3 + v1 | v1 | Secret fixed. Connected account Active. Legacy install flow still off, so Shopify's default install flow works with Composio. |
| B2 | v3 + v1 | v3 | Secret fixed, app uninstalled first. "Connected successfully"; connected account Active. |

## Conclusion
- Shopify matches the redirect exactly: a URL that isn't on the app's allowlist is refused before the install screen (A).
- Both Composio callbacks work for Shopify (C2 with v1, B2 with v3). What matters is that the URL in the Composio auth config is on the Shopify app's allowlist. shopify.manual.md Q16 ("copying the generic one will fail") is wrong as written: it fails only if the auth config still holds the default v1 URL.
- Caveat: B2 ran with both URLs on the allowlist; the clean "v3 only" run (B) was spoiled by the secret mix-up. Since A shows Shopify matches exactly, v1's presence shouldn't matter, but that one combination wasn't rerun.
- Shopify's default (non-legacy) install flow works with Composio's own-credentials OAuth.
- A wrong client secret surfaces only as "token exchange 400 invalid_request"; nothing names the secret.
- The install screen listed "View staff and contributor data: Store owner" though only read_products was requested.

Cleanup: pending (connected accounts + auth config in Composio; uninstall from store; delete app in Dev Dashboard).

## What changed in the guide (A12)
`guides/library/shopify.json` setup step 1: sourced → **tested** (`attempt:shopify-redirect`). Text now says to allowlist the URL shown in the auth config, that Shopify refuses any other, and that the v3 callback also works. The raw agent record (`guides/shopify.agent.v2.json`) is left as generated, so the hand edit stays visible. `shopify.manual.md` is left as the baseline; its Q16 is the claim this attempt overturned.
