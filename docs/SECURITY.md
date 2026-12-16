# Clinic Compass: Security and privacy

Plain status first: the app collects almost nothing, the backends below are
written and reviewed but **not yet deployed or penetration-tested**, and this
file lists what remains. Nothing here claims "fully secure".

## What data exists at all

- **No accounts for care seekers, no patient data, no diagnosis, no symptoms.**
  Care-need is a service category chosen on the device; it is never sent to
  a backend against an identity.
- **Visit slips never leave the device** (IndexedDB/local storage). There is
  no slips table in either backend, so there is nothing to leak.
- **Location is optional** and used on-device for distance; it is not stored
  server-side.
- The only anonymous server writes are a queue band or a closure flag, a
  clinic id, a timestamp, and a **SHA-256 hash of a random device token**
  (`src/lib/security.ts`). The token itself stays in localStorage; clearing
  site data resets it. Signals are deleted after 7 days.

## Threats that actually matter here

1. **Queue spam / gaming**: someone floods "very long" for a rival clinic.
2. **Hash or admin-identifier leakage**: turning a rate-limit token into a
   tracking id.
3. **Admin takeover of another clinic** (IDOR / mass assignment).
4. **Fake freshness**: spoofed timestamps or client-minted `SEED` reports.
5. **Secrets in git or the client bundle.**
6. **Stale data misleading someone ill**: handled in product, not just code:
   freshness everywhere, "Queue unknown", demo labels, emergency disclaimer.

## Controls, by layer

### Client (`src/lib/data.ts`, `src/lib/security.ts`)
Convenience only, a hostile client can bypass all of it, and the server
assumes it did. Only the public Supabase anon key is ever used; no
service-role key or secret exists in the repo, `.env.example`, or any
`NEXT_PUBLIC_*` variable. Supabase URL must be HTTPS. 6-second timeouts, and
any failure/empty response falls back to the bundled labelled demo dataset
instead of an error screen. Security headers/CSP live in `next.config.ts`
(owned by the app, asserted by `scripts/smoke.mjs`).

### Supabase preview (`supabase/migrations/`)
- RLS on every table. `areas`/`clinics`/`opening_hours` are public-read;
  `clinic_admins`, `queue_reports`, `closure_flags` have **no policies at
  all**, and broad default grants are revoked before exact grants are given.
- Ownership is a separate private table, so the publicly readable `clinics`
  row contains no admin identifier. `is_clinic_admin()` is SECURITY DEFINER
  (a policy subquery would otherwise be RLS-filtered to zero rows) and only
  ever answers about the caller's own `auth.uid()`.
- Admin update is **column-level**: own clinic's `services` and
  `temp_closed_until`, own hours' times/closed flag. Not name, slug, demo
  label, coordinates, inserts, or deletes. `WITH CHECK` re-tests the id, so
  a row cannot be moved into another clinic.
- Public report reads are owner-run views (`public_queue_reports`,
  `public_closure_flags`) with a fixed safe projection, no
  `device_token_hash` column exists in them, limited to the 4 h / 3 h
  windows ranking uses. Supabase's linter flags definer views generally;
  here that is the point, and the projection is why it is safe.
- Writes only through `submit_queue_report` / `submit_closure_flag`
  (SECURITY DEFINER, pinned `search_path`, no direct INSERT grant): enum
  check, hash format, clinic exists, timestamp clamped to server now
  ±10 minutes, `source` set server-side so `SEED` cannot be minted, and an
  advisory transaction lock per device+clinic so parallel requests cannot
  both pass the rate limit (1 report/device/clinic/30 min, 1 closure
  flag/device/clinic/3 h, which also makes "two flags" provably two
  distinct devices). Expected rejections return stable codes, not internal
  errors.
- `cleanup_expired_signals()` deletes signals after 7 days; only
  `service_role` may execute it. Scheduling (pg_cron) is documented in the
  migration, not silently enabled.
- Constraints do quiet work: enums, slug/id/time/phone formats, lat/lng
  ranges, 1–6 services, required landmark, foreign keys.

### Amplify submission backend (`amplify/`)
Same shape, AppSync/DynamoDB edition. Public API key reads areas/clinics/
hours only; `adminOwner` has a field-level rule so the API key cannot read
admin identifiers; owner rules limit updates to the admin's own clinic/hours.
`QueueReport`/`ClosureFlag` have **no client authorization at all**: writes
go through the `report-guard` Lambda (same validation, clamp, source and
rate-limit rules), reads through its safe `recentSignals` projection. The
guard's IAM grants are named actions (`GetItem` on clinics;
`Scan`/`Query`/`PutItem` on signals), no delete, no areas/hours/auth.
DynamoDB TTL (7 days) is set on the CloudFormation tables in
`amplify/backend.ts`. Cognito is admins-only, email only, one group.

## Known residuals and decisions needed

- **Not deployed, not tested against a live backend.** RLS/RPC behaviour,
  AppSync rules, wrong-owner and expired-session access all need live tests
  once an account exists (checklist in `docs/BACKEND.md`). Treat every
  control above as reviewed code, not verified behaviour, until then.
- **Offline age vs. anti-spoofing conflict.** DATABASE.md says offline
  reports keep their original timestamp *and* that timestamps clamp to
  server now ±10 minutes. Both backends implement the clamp, so a report
  synced after hours offline lands at now−10 min and looks fresher than it
  is. Product decision needed: keep the strict clamp, or allow past
  timestamps up to 4 hours (future still +10 min) and accept that a spoofer
  can backdate, backdating only ever *reduces* a report's decay weight, so
  the second option is probably safe and more honest. Not changed silently.
- **Device tokens are resettable.** Clearing storage or using another
  browser mints a new device, so rate limits slow abuse, they do not stop a
  determined person. Bands, 45-minute decay, 4-hour window, confidence
  weighting and the two-device closure rule are the real mitigations. No
  fingerprinting was added, that would cost more privacy than it buys.
- **DynamoDB rate-limit race:** fixed in code on 2026-12-16. The guard
  claims a device, clinic and kind lock row conditionally in the same
  transaction as the signal, so a parallel request writes nothing. It
  still needs one real sandbox check, like the rest of Amplify.
- **AppSync owner rules are row-level:** a clinic admin could edit more
  fields of their *own* clinic than the thin UI offers (Supabase prevents
  this with column grants). No other clinic is reachable either way.
- **Cognito self-sign-up** is off in code (`amplify/backend.ts` sets
  AdminCreateUserOnly on the user pool). Verify it in the first sandbox.
- **API key expiry:** set to 90 days; rotate before judging ends. The bundled
  fallback covers a lapse, but live reports would stop.
- **No CAPTCHA/WAF/rate limit by IP.** Deliberate at hackathon scale and for
  low-bandwidth/shared-IP users; revisit before any real launch, along with
  abuse monitoring and a data-deletion contact.
- **Demo data is fictional and labelled** in UI and seed. Seeded device
  hashes are hashes of public labels, not devices.

## Secrets hygiene

`.gitignore` covers `.env*` (except the example), `amplify_outputs.*`, and
local Supabase/Amplify state. CI uses no secrets and read-only permissions;
the build and smoke test must pass with zero backend configuration. Before
publishing the repo, run a secret scan (e.g. `gitleaks detect`) and check
`git log -p` for anything that should never have been committed, a clean
working tree is not proof.
