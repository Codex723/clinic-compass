# Clinic Compass backends: Supabase preview vs. Amplify submission

## Where things stand (16 Dec 2026)

Supabase/backend connection work was requested on 2026-12-16
for the hackathon. That connection is **not live
yet** as of this update, and nothing below claims otherwise. Until a dedicated
project is created, seeded, configured in the host, redeployed, and verified
from the live site, the app runs with **no live backend at all**: `src/lib/data.ts` falls back to
the bundled, labelled demo dataset (`src/lib/seed.ts`) whenever Supabase is
unconfigured, slow (6 s timeout), erroring, or empty, and report submissions
return `{ ok: false, queued: true }` so the UI keeps them in its local
offline queue. Two backends are written, neither is deployed:

| | Supabase preview | Amplify submission |
|---|---|---|
| Why | Backend on a stack Kelvin already knows | Recorded requirement: frontend on AWS Amplify |
| Code | `supabase/migrations/`, `supabase/seed.sql` | `amplify/` (Gen 2: auth, data, report-guard) |
| App wiring | `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` also accepted) | Not wired; needs `aws-amplify` client + generated outputs |
| Account state | No CLI, no connector, no env vars on this machine | No AWS account step taken; card go/no-go first |
| Cost intent | Free tier, new project only | Free tier; stop before any billing step |

Checked locally on 15 Dec 2026: no `supabase` CLI, no `psql`, no Supabase or
AWS connector, and no Supabase/AWS credential environment variables (names
only were inspected, no values). Existing projects (Naija Chop,
projectbriefing, RemitX) were not touched and must not be reused, Clinic
Compass gets its own project or none.

**Rules caveat, not a rule statement:** the recorded hackathon requirement is
the frontend on AWS Amplify. Whether using Supabase as the backend alongside
an Amplify frontend is compatible with the hackathon, and what disclosure it
requires, must be verified against the current official rules before the
submission architecture is finalised. Do not infer permission from this repo.

Both backends implement the same contract from `product/DATABASE.md`:
public read of areas/clinics/hours, safe report projections with no device
hashes, guarded anonymous writes (enum, clinic exists, timestamp clamped to
server now ±10 min, server-set source, 1 report/device/clinic/30 min,
1 closure flag/device/clinic/3 h), thin own-clinic admin, 7-day signal TTL,
no slips or patient data anywhere. Detail and residuals: `docs/SECURITY.md`.

## Supabase backend: exact setup (not live until every verify step passes)

1. **Check the free-project slot first.** In Kelvin's Supabase account, confirm
   a new free project can actually be created. If there is no slot, stop and
   get Kelvin's decision, do **not** pause, delete, or reuse any existing
   project to make room, and do not reuse Naija Chop / projectbriefing / RemitX.
2. Only if a slot exists, create a **new** free Supabase project for Clinic
   Compass. Note the region. Any database password is Kelvin's / handled only
   through a secure flow, never in chat, git, screenshots, or logs.
3. In the SQL editor, run in this order, waiting for success each time:
   1. `supabase/migrations/20261215000000_clinic_compass_schema.sql`
   2. `supabase/seed.sql`
   (Or install the Supabase CLI, `supabase link`, and `supabase db push` +
   seed.) The seed is 6 areas, 18 fictional demo clinics, 126 opening-hours
   rows, and 24 SEED queue reports. It is idempotent; re-running it right
   before a demo refreshes SEED report ages, which otherwise age out of the
   4-hour window like real reports. It refreshes only SEED signals.
4. Run read-only verification queries (counts, RLS enabled on every table,
   policies, grants, public views containing no `device_token_hash`, and the
   guarded RPCs existing with the intended execute grants) before configuring
   any host. Expected fresh-seed counts: 6 / 18 / 126 / 24 SEED reports.
5. Copy the Project URL + **publishable** key into `.env.local` for local work
   and into the hosting project's environment, using exactly
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   The legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` name is also accepted by the app
   for older projects; prefer the publishable-key variable and never set both
   to different values. **Never** use a service-role key, secret key, or
   database password in the app, a `NEXT_PUBLIC_*` variable, chat, or git.
6. Redeploy after setting host env vars, `NEXT_PUBLIC_*` values are baked in
   at build time, so an old deployment does not pick them up.
7. Verify before trusting it, from the live site and with the publishable key
   only:
   - The app shows data sourced from Supabase (not the bundled fallback), with
     demo labels still intact, because the seeded clinics are fictional.
   - Anon REST access to `queue_reports` / `closure_flags` / `clinic_admins`
     is denied or returns nothing; `public_queue_reports` and
     `public_closure_flags` return rows **without** `device_token_hash`.
   - Direct anon INSERT/UPDATE/DELETE on any table fails;
     `submit_queue_report` accepts one report, then returns `rate_limited`
     for the same device/clinic within 30 minutes; bad band/clinic/hash return
     stable codes; a client asking for `SEED` is impossible (no such
     parameter); `cleanup_expired_signals` is not executable by anon.
   - If/when admin is exercised: create one Auth admin user, insert their
     `clinic_admins` row in SQL, confirm they can update only their clinic's
     services/closure/hours and get denied on another clinic and on
     name/slug columns.
   - Supabase advisors/linter: expect the definer-view notice explained in
     `docs/SECURITY.md`; fix or explicitly record anything else.
8. Optional: enable pg_cron and schedule `cleanup_expired_signals()` daily
   (exact snippet is in the migration). Until then, run it manually as owner.

If any step cannot be observed, say "not connected yet" plainly. A configured
env var, a created project, or a successful SQL paste alone is not a live
connection.

Free-tier reality: projects pause after inactivity. The bundled fallback
means a paused preview degrades to demo data instead of dying, but check
it is awake before showing anyone.

## Amplify submission: exact setup (blocked on the day-1 go/no-go)

**First:** verify whether AWS/Amplify requires a payment card or could charge
Kelvin (zero capital). Stop and decide before any billing step; if it blocks,
the product pack's backup plan applies and only this layer changes. Also
recheck the current official hackathon rules (Amplify version expectations,
AWS Agent Toolkit Amplify skill proof, AI-use disclosure), AWS docs now
point new apps at "Amplify Gen 3", while this code is Gen 2 as specified in
the product pack, so confirm what the rules actually require before
deploying.

Then, in order:

1. Install backend deps (not in `package.json` yet, and `amplify/` is
   excluded from the app tsconfig and eslint ignores, so the Next build never needs them; deliberately not added 2026-12-16 - add only with a verified install at deploy time):
   `npm i -D @aws-amplify/backend @aws-amplify/backend-cli aws-cdk-lib constructs`
   and `npm i @aws-sdk/client-dynamodb @aws-sdk/lib-dynamodb aws-amplify`.
2. `npx ampx sandbox`: expect small first-deploy fixes; this code is
   reviewed, not sandbox-verified. Likely friction points: enum-array
   (`a.ref('Service').array()`), datetime sort keys on GSIs, field-level
   auth on `adminOwner`, and the generated GSI names (the guard uses
   filtered scans until those are known).
3. Turn OFF Cognito self-sign-up (AdminCreateUserOnly). Create admin users
   yourself, add them to `clinic-admins`, set `adminOwner` to their sub on
   their Clinic + OpeningHours rows.
4. Seed with `scripts/seed-amplify.mjs` (prepared 2026-12-16, **dry-run
   verified only, never run against AWS**). It imports `src/lib/seed.ts`
   directly, 6 areas, 18 fictional `isDemo` clinics, 126 hours, 24 SEED
   reports, 0 closures, with deterministic ids, so re-runs overwrite demo
   rows only and never touch LIVE/OFFLINE_SYNC reports or flags;
   `--reports-only` refreshes SEED ages without resetting clinic/hours.
   Default is dry run; `--apply` needs the deploy-generated `AREA_TABLE` /
   `CLINIC_TABLE` / `OPENING_HOURS_TABLE` / `QUEUE_REPORT_TABLE` env vars
   and the owner's own credentials. Verify counts afterwards.
5. Wire the app: add an Amplify adapter beside the Supabase one in
   `src/lib/data.ts` (public reads + `recentSignals` + guarded mutations),
   keeping the demo fallback and the `{ ok, queued }` contract. Do not rip
   out the fallback for the submission, a live URL that survives a backend
   lapse is a judging requirement in spirit.
6. Live security tests, same list as Supabase step 4, plus: API key cannot
   read `adminOwner`, QueueReport/ClosureFlag models are unreachable from
   any client, TTL is enabled on both signal tables, wrong-owner and
   expired-session updates are denied.
7. Deploy hosting from the public GitHub repo, check the live URL in
   incognito with no account, confirm the API key expiry (90 days) covers
   judging, and set an AWS budget alert at the smallest amount allowed.

### Who does what (Amplify)

**Kelvin only, Muse cannot and will not do these:** create/verify his own
AWS account and identity; decide on and enter any payment card if AWS
requires one (billing/card state is **unverified** as of 2026-12-16, no
account has been checked); accept AWS terms; set a budget/billing alert at
the smallest amount allowed and check what free-tier plan actually applies;
approve the IAM/Amplify GitHub connection (Amplify GitHub App authorization
for the repo) and any IAM role creation the console asks for; enter any
password, MFA, tax or payout detail. Costs caution: "free tier" is not a
promise of $0, allowances, expiry, card requirements and overage charges
must be read in his account at deploy time, a budget alert set *before* the
first deploy, and billing checked after deploy and during judging. Stop
before any charge he has not explicitly approved. Do not create a second
AWS or Supabase account to get around a limit, and do not pause/delete
existing projects to make room without his explicit decision.

**Muse can do after Kelvin confirms the account/billing/GitHub steps:**
install the Amplify devDependencies in the repo (verified install first),
fix first-sandbox syntax friction, run the seed dry run and, with his
approved access, the apply + count verification, wire the Amplify client
adapter beside Supabase keeping the bundled demo fallback, run the live
authorization/rate-limit tests listed above, and update docs to observed
reality. Secrets still never go in chat, git or logs.

Audit note (2026-12-16): `amplify/` mirrors the Supabase schema, Area /
Clinic / OpeningHours public API-key read, owner-only admin update
(`adminOwner`, field-hidden from the public key; confirm the exact Cognito
owner-claim format in the sandbox before seeding admins), QueueReport /
ClosureFlag with **no client authorization at all** (no direct public
writes or reads), guarded custom mutations + `recentSignals` safe
projection (now with the same 4h/3h windows and +10-minute upper bound as
the Supabase views), 7-day TTL, server-set source, 30m/3h rate limits.
Residuals vs Supabase: no DB check constraints (lat/lng, HH:MM, day 0-6 are
seed/UI-enforced only), row- not column-level admin updates, parallel-request
rate-limit race, filtered scans at hackathon scale. Pure guard logic lives
in `amplify/functions/report-guard/guard-core.ts` and is unit-tested locally
(`tests/amplify-guard.test.ts`); the handler/schema themselves are **not**
sandbox-verified. No diagnosis/triage anywhere; the QR slip is device-only
and is not an appointment, in either backend.

## CI

`.github/workflows/ci.yml`: `npm ci`, typecheck, lint, unit tests,
production build with **no backend env**, then `npm run smoke`
(`scripts/smoke.mjs` boots the build, fetches `/`, checks Clinic Compass /
Demo data / Not for emergencies, security headers, and the manifest).
`npm audit --audit-level=high` is a separate, non-required job: a new
transitive advisory is real information but not a regression in the commit
under test, and blocking the build on it teaches people to ignore red CI.
It still fails loudly, fix it deliberately.

## Remaining blockers, plainly

- Supabase: confirm a free slot first (no pausing/deleting/reusing existing projects without Kelvin's decision), then new project + migration + seed + read-only verification + publishable-key env vars + redeploy + live read/report/rate-limit/anon-denial checks. Not live as of 2026-12-16.
- Rules: verify Supabase-backend compatibility and required disclosure against the current official hackathon rules; the recorded requirement is the frontend on Amplify.
- Amplify: card/billing go-no-go, rules recheck (Gen 2 vs. Gen 3, skill
  proof), dependency install, first sandbox deploy, seed script apply+verify
  (script itself is written, dry-run only), client adapter, live auth tests.
- Product decision: offline timestamp clamp vs. original age
  (`docs/SECURITY.md`).
- Nothing above blocks the demo: the bundled dataset is the default path.

## Backend hardening, 2026-12-16 (code only, still not live)

- Row validation is shared by both backends in `src/lib/backend-core.ts` and
  fails closed. A bad timestamp is dropped instead of becoming a fresh
  community report, a missing demo flag is never read as a real clinic, and
  a partial opening week, unknown area or impossible coordinate drops the
  clinic. Secret and legacy service role keys are refused in the browser.
- `supabase/migrations/20261216120000_backend_hardening.sql` is additive:
  two indexes, a clinic shape trigger (distinct services, temporary closure
  at most 30 days), NOT VALID timestamp checks, security barrier views, and
  trigger helpers revoked from the API. No policy or grant is widened and
  no row is deleted or relabelled.
- CI now runs the real migrations, seed and `supabase/tests/backend.sql` on
  throwaway Postgres: counts, demo labels, guarded RPCs, rate limits, anon
  denials, thin admin. The same files passed locally on throwaway Postgres
  before this note was written. That is not a live Supabase connection.
- The Amplify adapter exists in code and is explicit opt in only:
  `NEXT_PUBLIC_BACKEND=amplify` plus the GraphQL URL and public API key.
  Any failure keeps the labelled demo fallback. The report guard claims a
  rate lock row and writes the signal in one DynamoDB transaction, Cognito
  self sign-up is off in code, and `amplify.yml` builds hosting only, with
  no backend phase, so connecting hosting creates no AWS resources.
- Still unverified and still Kelvin or provider steps: AWS registration is
  paused for Kelvin, no sandbox deploy has run, generated GraphQL names and
  the Cognito owner claim need one real sandbox check, no Supabase project
  is connected, and the offline timestamp clamp remains a product decision.
  Community reported, never a live queue. No diagnosis or triage. The slip
  is not an appointment.
- Dependency state after this pass: `@aws-sdk/client-dynamodb` and
  `@aws-sdk/lib-dynamodb` are installed and the report guard typechecks
  against the real SDK in CI. `@aws-amplify/backend` and its CLI are still
  not dependencies. A local install timed out in this network, so nothing
  half installed was kept and the Amplify schema remains not typechecked
  against the real backend package.
