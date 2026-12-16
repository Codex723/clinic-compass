# Clinic Compass — running costs

> **Assumptions to verify. Not a quote, not a bill, not a guarantee.**
> Every number and every "$0" below is a working assumption made before deployment, based on the product pack researched on 2026-12-15. Free-tier terms, eligibility, allowances, and payment-card requirements change and vary by account, region, and plan. Kelvin must check the current terms in his own AWS account (and Supabase account, for the preview path) before deploying anything, and replace this file's assumptions with observed billing once a real deployment exists. If an assumption turns out to be wrong, stop and correct this file — do not deploy and hope.

## What is being costed

Hackathon scale, as designed:

- Static-first Next.js front end; small traffic (judges and the builder, not a launch).
- About 18 fictional demo clinics across six areas; areas, clinics, and opening hours are tiny, rarely changing tables.
- Queue reports and closure flags with a 7-day TTL, so report storage does not grow without bound.
- Single-digit admin users; no care-seeker accounts at all.
- One small guarded function/resolver for report validation.
- No paid maps, no paid APIs, no SMS, no purchased domain, no RDS or always-on server, no stock photos or large media.

## Assumed cost table (unverified free-tier)

| Item | Assumed cost | Assumption behind it | What to verify |
|---|---|---|---|
| AWS Amplify hosting | $0/month | Static shell, small traffic and build volume fit inside a free allowance | Current Amplify free-tier/plan terms, build minutes, bandwidth and storage allowances, and what happens when an allowance is exceeded |
| AppSync + DynamoDB (Amplify Gen 2 Data) | $0/month | ~18 clinics, reports TTL 7 days, low request volume, on-demand style usage | Current AppSync request and DynamoDB read/write/storage allowances; whether the chosen configuration is actually the free-tier-safe one |
| Cognito | $0/month | Admin users only, single digits | Current monthly-active-user allowance and which features (for example advanced security) are paid and must stay off |
| Guard function | $0/month | Invocations far below any plausible free allowance | Current invocation/compute allowance and log retention costs |
| Domain | $0 | Amplify default domain; no purchase | That the default domain is acceptable under the official hackathon rules |
| Maps / geocoding | $0 | None used: coordinates, haversine distance, landmark text | Nothing — keep it that way |
| SMS / email / push | $0 | None in scope | Nothing — keep it that way |
| QR generation | $0 | Client-side library, on the device | Nothing |
| GitHub repo + CI | $0 assumed | Public repo, small CI runs | Current GitHub Actions allowances for the repo's visibility and account |
| Supabase (preview path only) | $0 assumed | One small preview project, demo data only | Current Supabase free-plan limits, pausing behaviour, and whether a paused project would break anything being shown |
| **Total at hackathon scale** | **$0/month, assumed** | All of the above holding at once | **All of the above, in Kelvin's own accounts, before any billing step** |

## The go/no-go questions (Kelvin, in his own account)

1. Does AWS account creation or Amplify use require a payment card? Zero capital is a real constraint; a card requirement may be a blocker, not a detail.
2. Which free-tier plan/terms actually apply to the account, for how long, and what happens at the end of that period or when an allowance is exceeded — a charge, a throttle, or a shutdown?
3. Are billing alerts/budgets set up before the first deploy, at a threshold that would catch a surprise early?
4. Is anything in the Amplify Gen 2 definitions provisioned by default that is not free-tier-safe (extra environments, paid auth features, long log retention, provisioned capacity)?
5. For the Supabase preview: does the free plan pause inactive projects, and would that matter for anything being demonstrated?
6. Do the official hackathon rules require the live URL to stay up through judging, and does the assumed setup keep it up without paid dependencies that can expire?

No paid APIs, paid maps, purchased domain, RDS, or other service that risks charges gets added to solve a problem in this list without Kelvin deciding it explicitly.

## What would cost money first at scale

Stated as reasoning, not pricing — real figures need current price pages and a real workload:

1. **Hosting bandwidth and build minutes**, if real traffic replaces judge traffic. Low-data mode and a static shell push this day away; they do not remove it.
2. **API requests and database reads/writes**, driven by queue reporting. Success looks like many small writes and many list reads; caching clinic data on the device helps, reports are the irreducible part.
3. **Function invocations and logs**, following report volume.
4. **Auth**, only if admin numbers grow far beyond single digits or paid auth features are switched on.
5. **The things deliberately not bought**: a domain, SMS/USSD, paid maps, support plans. Each is a product decision with a bill attached, and none is needed for the hackathon.

A "cost at 10,000 users" figure is intentionally not invented here. It depends on reports per user, cache hit rates, region, and current prices. If the article or judges need one, build it from current official price pages, state every input, and label it an estimate.

## How to make this file true

- [ ] Kelvin checks the go/no-go questions above and records the answers and the date checked.
- [ ] Billing alert/budget set before first deploy.
- [ ] After deployment: record the actual services provisioned, region, and plan terms.
- [ ] After the first billing period (or a mid-period cost explorer check): replace assumed $0s with observed amounts, including $0.00 if that is what the bill really says.
- [ ] Update the README and article cost sections in the same change, so all three documents agree.
