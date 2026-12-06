# Shopify: OAuth app guide (manual baseline, P2)
<!-- Timer start: 16:15  Timer end: 17:15 --> (Had to take a 10-15 minutes break in between, so around 45 mins)
<!-- After each answer add: [label | source | date | DC]. See the example in Q1. -->

Imagine a developer asking you these questions before building a Shopify integration. Answer each in 1–2 lines.

## Part 1: Should I commit, and what am I in for?

**Q1. Do I have to create my own Shopify app, or can I use Composio's?**
Yes. Composio has no managed OAuth app for Shopify, so you must create your own. [sourced | https://docs.composio.dev/toolkits/managed-auth.md | 2026-12-06 | DC]

**Q2. Will Shopify review my app before other stores can use it? Which of our 4 levels is that, and why?**
Hard. Q1 Gated? No. Q2 reviews data handling? Yes: Composio's default scopes include customers and orders, which are protected customer data and need their own review.
Bundles: without customer data → Moderate (App Store review); custom distribution → no review, one store only. [sourced | https://shopify.dev/docs/apps/launch/protected-customer-data + https://docs.composio.dev/toolkits/shopify.md | 2026-12-06 | DC]

**Q3. Is there a way to avoid the review? What do I give up?**
Yes. By using custom distribution. However, can only install on a single Shopify store, or on multiple stores belonging to the same Plus organization or on dev stores. [sourced | https://shopify.dev/docs/apps/launch/distribution | 2026-12-06 | DC]

**Q4. How many hours of my own work is setup?** Budget roughly 8–20 hours of your own work for submission setup—if the app is already built, deployed, and compliant. This is a planning estimate, not Shopify’s official estimate. [inferred | 2026-12-06 | DC]

**Q5. How long might I wait for Shopify's approval?**
Shopify publishes no review timeline [sourced | https://shopify.dev/docs/apps/launch/app-store-review/review-process | 2026-12-06 | DC]. Estimate 1–2 weeks [inferred | Shopify docs assistant; no page states it | 2026-12-06].

**Q6. Does each merchant have to do something before their store can connect?**
Yes, they need to install the app. [sourced | https://shopify.dev/docs/apps/build/authentication-authorization | 2026-12-06 | DC]

**Q7. Is there anything I must redo every year, or keep paying for?**
No yearly reconnection or annual connection fee is normally required. [sourced | https://shopify.dev/docs/apps/launch/distribution/revenue-share | https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens | 2026-12-06 | DC]

**Q8. What could stop me launching on my date? Say what triggers each one.**
The biggest date risks are Shopify approval, missing data permissions, and merchant setup. Which apply depends on whether you’re launching publicly or for one merchant. Potential blocker	What triggers it
App Store review and required fixes	You distribute a public app. Review must finish before launch; failed checks, bugs, incomplete reviewer credentials, or requested changes can delay approval. Don’t assume a guaranteed approval date.
Wrong distribution method	You choose custom distribution but need installations across unrelated merchants. Custom distribution supports one store or multiple stores in the same Shopify Plus organization—not general public distribution.
Customer-data approval	Your public app needs protected customer data, especially names, emails, addresses, or phone numbers. Required access must be approved; having API scopes alone isn’t enough.
Special API-access approval	Your functionality uses restricted capabilities—for example, certain subscription or purchase-option APIs. Those requests can introduce another approval dependency.
Security, privacy, or billing failures	Your App Store submission lacks required privacy handling, requests unnecessary permissions, or has broken/noncompliant billing. These can prevent approval.
Merchant hasn’t completed setup	The store owner or authorized staff member hasn’t installed the app, granted required permissions, or approved a charge where applicable. This blocks that store, even if your app is otherwise launched.
Production integration fails 
[sourced | https://shopify.dev/docs/apps/launch/protected-customer-data | https://shopify.dev/docs/apps/launch/app-store-review/pass-app-review | https://shopify.dev/docs/apps/launch/distribution/select-distribution-method | 2026-12-06 | DC]

**Q9. So what should I do?** Resolve approval dependencies first, then work backward from your launch date.

Confirm who will install it. For unrelated merchants, plan on public distribution and App Store review. For one merchant—or stores within one Plus organization—custom distribution may fit. Don’t choose casually: the distribution method can’t be changed afterward. Compare distribution options.

List the exact data and features you need. Request only necessary permissions. If you need protected customer data, configure that request before submitting for app review. Remove nonessential data-dependent features from the first release if necessary. Customer-data requirements.

Prove the complete installation flow. Test installation, authorization, your core feature, billing if applicable, and uninstall/reinstall using your deployed app—not just your local environment.

Submit a complete review package early. Include working test credentials, setup instructions, a demonstration, privacy handling, and required webhooks. Leave room for fixes; don’t promise a launch date that assumes immediate approval. Submission checklist.

Schedule merchant onboarding. Have an authorized merchant contact ready to install and approve permissions and any charges.

Before you can share your app, select a distribution method. You can't change the method after you select it, so review the capabilities and requirements before continuing.

[sourced | https://shopify.dev/docs/apps/launch/app-store-review/submit-app-for-review| https://shopify.dev/docs/apps/launch/protected-customer-data | https://shopify.dev/docs/apps/launch/distribution | https://shopify.dev/docs/apps/launch/distribution/select-distribution-method | 2026-12-06 | DC]

## Part 2: While I wait for review

**Q10. What should I prepare before submitting?** For Shopify App Store review, prepare this checklist:

App ready to test

 Deploy a stable, production-ready app—not a beta.
 Test fresh installation, permissions, core features, and uninstall/reinstall.
 Test billing if you charge merchants.
 Request only necessary permissions and configure any protected customer-data request before submission.
 Implement and verify all three mandatory privacy webhooks—even if you don’t collect customer data.
Reviewer package

 Step-by-step instructions: setup, each core feature, and its expected result.
 Demo video: show onboarding and advertised features, in English or with English subtitles.
 Working test credentials: include any third-party accounts needed for full access. Avoid blocking reviewers with OTP, 2FA, or SSO; follow Shopify’s test-account requirements.
 Supply any sample data or configuration needed to reproduce the demo.
See the review preparation requirements.

Listing and contact details

 Accurate description, screenshots, pricing, and support information.
 A privacy-policy URL.
 A 1200 × 1200 PNG or JPEG app icon.
 A monitored submission email and emergency developer contact.
Final submission checks

 Pass the automated checks on the App Store review page.
 Confirm your organization is eligible to submit another new app.
 Have someone follow your reviewer instructions from scratch without your help.
Prioritize credentials, instructions, and a working installation flow: if reviewers cannot access and test the app, review stalls. Use Shopify’s submission checklist for the final pass.
[sourced | https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements#app-review-preparation | https://shopify.dev/docs/apps/launch/app-store-review/submit-app-for-review | 2026-12-06 | DC]

**Q11. Why do apps usually get rejected?** Common rejection reasons are broken flows, billing issues, and reviewers being unable to test the app.  [sourced | https://shopify.dev/docs/apps/launch/app-store-review/pass-app-review | 2026-12-06 | DC]

**Q12. What can I do while I wait?** While waiting for App Store review, focus on launch readiness—not new features. [inferred | 2026-12-06 | DC]

**Q13. If I'm rejected, what then?** You fix the issues and continue review—not start from scratch. [inferred | 2026-12-06 | DC]

## Part 3: Setting it up (only what Shopify's own docs leave out)

**Q14. Link to Shopify's official setup page.** https://shopify.dev/docs/apps/build

**Q15. What's different because I'm using Composio?**
set the redirect URL to https://backend.composio.dev/api/v1/auth-apps/add, then click Release before copying the client ID and secret. Label: sourced, from docs.composio.dev/toolkits/shopify.md.

**Q16. Any traps that would waste my time?** the trap is that this redirect URL is an older path that differs from Composio's generic callback (/api/v3/toolkits/auth/callback), so copying the generic one will fail. Labeled inferred: I'm reading the failure from the path mismatch, and no page says it in those words. A console attempt in P4 can make it tested.

## Part 4: What can an agent do for me?

**Q17. Which setup steps could an agent do, and where must I take over? Why?** An agent can do most preparation and technical testing. You should retain control of identity, consent, spending, and final production decisions. That’s a recommended handoff—not a Shopify rule that every dashboard click must be manual.

## Your notes (for the baseline, not the guide)
**What was hard to find:** Initially, I was trying to browse through the docs for a specifc question, once i discovered the built in AI assistant towards the top of the dev docs page, my speed increased.
**What I had to look up beyond sources.md:** A lot of things, mostly asked the assistant on the page and verified the answers.
