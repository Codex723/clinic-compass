# Clinic Compass

**Find an open clinic near you, see how long the queue really is, and arrive with a QR visit slip — built for low bandwidth.**

Clinic Compass is a mobile-first web app for the AWS Amplify Your Ideas hackathon, Social Good category (`#social-good`). It answers three questions in under a minute, with no account: *Is this clinic open now? Does it offer the service I need? How bad is the queue, and how fresh is that report?*

> **Status, stated plainly:** this repository is a work in progress. A free Vercel preview is live at https://clinic-compass-five.vercel.app (bundled labelled demo seed; the Amplify submission deploy is separate). Backend connection work was requested on 2026-12-16, but it has **not** been submitted to the hackathon and is **not yet connected to a live Supabase/Amplify backend** as of that date. A Supabase preview path and AWS Amplify Gen 2 definitions are included in the repo as the intended next steps — see [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) for what still has to happen in real accounts before any of that can be claimed.
>
> **Not for emergencies.** Clinic Compass does not diagnose, triage, or give medical advice. Queue information is community-reported and can be wrong or out of date. All clinic data in the demo is fictional and labelled "Demo data".

## The problem

In Abuja, choosing a clinic is often a blind trip: you travel, find it closed, full, or not offering the service you need, then start again — with transport money, time, and mobile data already spent. Directories list addresses. They do not answer the questions that matter at the moment of leaving home: is it open *now*, does it offer *this* service, and how bad is the queue *right now* — and how fresh is that information?

The nearest clinic is often the wrong answer. A clinic 1 km away with a very long queue, closing in 30 minutes, can cost more of your day than a clinic 3 km away with a short queue reported six minutes ago. Clinic Compass ranks by the real cost of the trip, not distance alone, and it shows its working.

## Features

- **Find, with no account.** Area picker by default, optional location. Service categories only — General, Child health, Maternal, Dental, Pharmacy, Lab tests — never symptoms or diagnosis. Open clinics are ranked first, with a show-closed option and empty states that offer an alternative instead of a dead end.
- **Queue-freshness ranking.** Queues are reported as bands (Short / Moderate / Long / Very long), never fake-precise minutes. Reports decay with a 45-minute half-life; only reports from the last 4 hours count; no fresh report means "Queue unknown", never a guess. Clinics closing within 45 minutes are penalised and badged. Every card explains its ranking in one plain sentence.
- **Clinic detail.** Queue and report age first, 4-hour report history, today's and weekly hours (Africa/Lagos), services, address and landmark directions in words, a call button only if a number exists, and the emergency / community-reported disclaimer.
- **QR visit slip, offline.** Generated on the device, saved in IndexedDB, available offline, shareable and printable, with a short human code (for example `CC-7K2P`). It says exactly what it is: **"This slip does not book an appointment."** Slips never go in a database.
- **One-tap queue report.** Four large band buttons plus a quiet "clinic was closed" flag, no account, no text required. Reports made offline are queued on the device with their original timestamp (note the server-side ±10-minute anti-spoofing clamp described under Security — a long-offline report's age is not fully preserved by that rule, a trade-off flagged in the code), and the ranking visibly updates after a report.
- **Thin clinic admin.** Hours, services, and temporary closure, nothing else — there is no patient data to see, because none exists. In the local demo this is a clearly labelled browser-session preview with no fake login; a production admin requires an authenticated clinic owner (Supabase Auth or Cognito) and server-side owner rules, which still have to be deployed and tested.
- **Offline and low-data mode.** A service worker caches the shell, the last clinic list, and slips, with saved-at timestamps so stale data looks stale. Low-data mode is a numbered, text-only list with the same ranking and the same freshness labels.
- **Labelled demo data.** About 18 fictional Abuja-area clinics across six areas, with staggered report ages including unknown, and "Demo data" on the required surfaces. See the disclosure below.

Explicit non-goals: diagnosis, symptoms, triage, medical advice, telemedicine, payments, bookings or appointments, patient records, chat, SMS, native apps, GPS tracking, insurance, and a multi-city launch.

## How the ranking works

Ranking lives in one pure, unit-tested function. There is no hidden model and no stored score that can go stale silently — it is computed from the reports every time. The formula, published in full:

```ts
const BAND_VALUE = { SHORT: 1, MODERATE: 2, LONG: 3, VERY_LONG: 4 };

weight(report, now) = 0.5 ** ((now - reportedAt) / 45min)   // half-life 45 min
queueScore = Σ(weight × bandValue) / Σ(weight)              // reports ≤ 4h old only
confidence = min(1, Σ(weight) / 2)                           // 2 fresh reports = full
displayBand = round(queueScore);  // no reports ⇒ UNKNOWN

tripCost = distanceKm × 1.0
         + (queueScore ?? 2.5) × 1.6
         + (closingWithin45min ? 3 : 0)
         + (confidence < 0.3 ? 0.5 : 0)
         + (reportedClosedBy2PlusDevicesWithin3h ? 10 : 0)
         + (closed ? 100 : 0)
```

In plain words:

- A queue report is worth half as much every 45 minutes. A "short queue" from three hours ago barely counts; one from six minutes ago counts almost fully.
- Only reports from the last 4 hours count at all. After that, the honest answer is "Queue unknown".
- An unknown queue uses a neutral 2.5 for ordering only. It is always *displayed* as unknown — the app never invents a queue.
- Queue is weighted more heavily than distance (1.6 per band point against 1.0 per kilometre), because a longer trip to a short queue is often the shorter day.
- Closing within 45 minutes adds a heavy penalty, thin evidence (low confidence) adds a small one, two distinct devices reporting a clinic closed within 3 hours demote it hard, and a closed clinic is pushed to the bottom.
- Open/closed logic is in Africa/Lagos time and handles overnight hours, where a clinic closes after midnight.

Queue is never shown by colour alone: always a word, pulse bars, and the report age.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Front end | Next.js (App Router), TypeScript, Tailwind CSS | Mobile-first at 390px, usable to 320px |
| Local demo | Bundled seed fallback | The core loop works with no backend and no account |
| Preview backend | Supabase (migrations in `supabase/`) | Preview path only; not a connected production backend as of this writing |
| Hackathon backend | AWS Amplify Gen 2 definitions in `amplify/` (Data, Cognito for admin only, a guarded report function) | Definitions in the repo; deployment still to be done and verified in a real AWS account |
| QR | Client-side generation | No account, works offline |
| Offline | Service worker + IndexedDB | Slips and offline reports stay on the device |
| Maps | None paid | Coordinates, haversine distance, landmark text |
| Tests / CI | Vitest, TypeScript, ESLint, GitHub Actions | See [docs/TESTING.md](docs/TESTING.md) |

## Run it locally

Requirements: Node.js 20 or newer and npm.

```bash
npm ci
npm run dev
```

Then open the local URL Next.js prints (by default `http://localhost:3000`).

No environment variables are needed for the local demo: with no backend configured, the app falls back to the bundled, labelled demo seed so the whole loop — find, rank, detail, QR slip, report, re-rank, offline, low-data — can be tried end to end.

Other commands:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm test            # vitest run
npm run build       # production build
npm run start       # serve the production build
```

## Environment variables

Copy `.env.example` to `.env.local` if that file is present in your checkout, and treat it as the source of truth for exact names. The intended variables are:

| Variable | Purpose | Required for local demo? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL for the preview backend path | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (public by design; row-level security and guarded RPCs do the real work) | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Legacy name also accepted for older projects; prefer the publishable-key variable, never set both to different values | No |

Rules that do not change: no Supabase service-role key, secret key, database password, token, or other secret ever goes in client code, a `NEXT_PUBLIC_*` variable, Git, chat, screenshots, or logs. With no Supabase variables set — or if Supabase is slow, erroring, or empty — the app serves the bundled, clearly labelled demo dataset; that fallback must never be presented as a live backend. Amplify backend outputs are generated by the Amplify tooling at deploy time and are not hand-edited or committed as secrets. If a variable name in the code differs from this table, the code and `.env.example` win — please fix this table in the same change.

## Supabase setup (summary — not live yet)

Full detail: [docs/BACKEND.md](docs/BACKEND.md). As of 2026-12-16 this is not a connected or populated live project, and nothing here should be read as claiming one exists.

1. Check that a free Supabase project slot actually exists first. If there is no slot, stop for Kelvin's decision — do not pause, delete, or reuse any existing project.
2. Only if a slot exists, create a new, dedicated Clinic Compass project. Check the current free-tier terms yourself; do not add a payment method on the strength of this README. Any database password stays in a secure flow / with Kelvin, never in chat or Git.
3. Run `supabase/migrations/20261215000000_clinic_compass_schema.sql`, then `supabase/seed.sql`, in that order (SQL editor, or Supabase CLI). Expected fresh seed: 6 areas, 18 fictional demo clinics, 126 opening-hours rows, 24 SEED queue reports.
4. Verify read-only before configuring a host: row-level security enabled on every table, intended policies and grants, public report views with no `device_token_hash`, and the guarded RPCs present. Public read is areas/clinics/hours plus safe views only; public writes go only through the guarded RPCs.
5. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` also accepted) in `.env.local` and/or the host, then redeploy — `NEXT_PUBLIC_*` values are build-time. Never a service-role or secret key.
6. Verify from the live site that data is coming from Supabase rather than the labelled demo fallback, submit one report, confirm the same device/clinic is then rate-limited, and test the negative cases: direct table writes, reading device hashes or base report tables, creating a `SEED` report, and running cleanup as anon should all be refused. Check Supabase advisors too.

## Amplify submission path

The hackathon pack this was built from requires, among other things, an AWS Amplify front end, proof of use of the Amplify skill in the AWS Agent Toolkit, a live public URL, a GitHub repo, a demo video under 3 minutes, and a 500+ word article including running cost. Those requirements were researched on 2026-12-15 and **must be rechecked against the current official rules** before submitting — rules change, and this README is not the rules.

In particular: the recorded requirement is the **frontend on AWS Amplify**. Whether Supabase as the backend alongside an Amplify frontend is compatible with the hackathon, and what must be disclosed about it, has to be verified against the current official rules before the submission architecture is finalised. This repo does not invent or infer that rule.

The intended path, none of which is done yet:

1. **Go/no-go first.** Kelvin verifies in his own AWS account whether a payment card is required and what could actually be charged. No billing step happens on assumptions. Zero capital is a real constraint, not a slogan.
2. Install the Amplify skill in the AWS Agent Toolkit and capture proof of use as the work happens, in whatever form the official rules ask for.
3. Deploy the Next.js front end to Amplify Hosting from the GitHub repo, on the Amplify default domain. No purchased domain, no paid APIs, no paid maps, no RDS.
4. Deploy the Amplify Gen 2 definitions in `amplify/` — Data (AppSync + DynamoDB), Cognito for admin only, and one guarded function/resolver for queue reports and closure flags — then seed the labelled demo data idempotently (`scripts/seed-amplify.mjs`, written and dry-run verified locally 2026-12-16, never run against AWS). AWS billing/card state is unverified; Kelvin alone does account, card/billing-alert, terms and IAM/GitHub-authorization steps — see docs/BACKEND.md 'Who does what'. No second account to evade limits, nothing paused or deleted to make room.
5. Verify least-privilege authorization in the deployed backend, not just in the definitions: public read of safe fields only, guarded public create, admin owner updates only their clinic, nobody reads device hashes or edits reports.
6. Test the live URL in incognito with no account, on a phone-sized screen, offline after first load, and in low-data mode. Keep the bundled seed fallback so the core loop survives a backend failure during judging.
7. Record the demo video from the real app ([docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md)), publish the article ([docs/ARTICLE.md](docs/ARTICLE.md)), and work through [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) line by line.

Deadline in the pack: 16 January 2027, 08:59 WAT, with a work deadline of 12–13 January 2027. Recheck both against the official rules.

## Demo data disclosure

- Every clinic in the demo is **fictional**. Names are plausible Abuja-area names chosen not to impersonate real facilities, across six areas, with varied hours and services, staggered seeded report ages (minutes old, tens of minutes old, hours old, and none) so decay and "Queue unknown" are visible immediately, and hours arranged so some clinics are open at any hour.
- Seeded queue reports are demo signals, not reports from real people. There are no real users, patients, testimonials, partnerships, or usage metrics behind this project, and none are claimed anywhere in these docs.
- "Demo data" is labelled in the UI, and `isDemo` is a real field in the data model, not a cosmetic badge.
- Personas mentioned in the product pack are illustrative design personas, not interviewed people.
- Do not use the demo to decide where to seek care. It does not describe real clinics.

## Limitations

- **Not deployed, not submitted, not connected** to a live production backend as of this writing. The local demo and the definitions in the repo are what exist.
- Queue bands are community-reported. They can be stale, sparse, conflicting, or wrong. Decay and confidence reduce that risk; they do not remove it.
- A cold start has no reports at all, so most queues would honestly read "Queue unknown" until real reporting exists. That is the hardest product problem here, and a hackathon demo does not solve it.
- Distance is straight-line (haversine) from an area centroid or optional device location. It is not travel time, traffic, transport cost, or road distance.
- Hours are only as good as whoever maintains them. The thin admin and the two-device reported-closed rule help, but nothing verifies a clinic's real hours.
- The QR slip is a visit summary saved on your device. It does not book an appointment, reserve a place, or guarantee being seen, and no clinic system reads it today.
- Abuse controls (rate limits, timestamp clamping, device-token hashing) are designed to make casual gaming hard, not to defeat a determined attacker. Server-side enforcement has to be verified in whichever backend is actually deployed.
- One city, service categories only, English UI. No diagnosis, triage, or medical advice, by design.
- Performance budgets in the product pack (core route and low-data size) are targets. Real measured numbers belong in [docs/TESTING.md](docs/TESTING.md) once someone has actually measured them; they are not claimed here.

## Testing and CI

Vitest covers the logic judges should probe first: decay halving, conflicting reports, unknown/stale queues, open-now in Africa/Lagos including 24-hour, closing-soon and overnight wrap-around, ranking explanations and re-ranking after a very-long report, and the labelled 18-clinic / 6-area demo seed. CI in `.github/workflows/ci.yml` runs lockfile install, typecheck, lint, tests, production build, smoke test, plus a separate high-severity dependency audit job — check the actual run before quoting its status.

Run them yourself:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

[docs/TESTING.md](docs/TESTING.md) describes what is covered and leaves the results section to be filled in from a real run. No pass counts are stated in these docs, because a number nobody just observed is not evidence.

## Security and privacy

- **Minimum data.** No patient records, no personal health data, no identity in the care-seeker path. The care-need category is never stored against an identity. Visit slips live only on the device.
- **Device tokens.** Rate limiting uses a SHA-256 hash of a random device token. Hashes, tokens, admin identifiers, and internal errors are never exposed to the client.
- **Guarded writes, by design.** Queue reports and closure flags are the only public creates: band enum validated, clinic must exist, timestamp clamped to server now ±10 minutes, source controlled by the server (clients can never create `SEED` reports), one report per device per clinic per 30 minutes, and two distinct devices within 3 hours before a reported-closed demotion. Reports carry a 7-day TTL — they are signals, not records.
- **Admin.** Authenticated, owner-scoped, protected server-side rather than by hiding UI, and limited to hours, services, and temporary closure.
- **Secrets.** None in Git, client code, screenshots, or logs; a safe `.env.example`; scan the repo before publishing.
- **Location.** Optional, an enhancement over the area picker, and not stored against an identity.
- **Honesty.** This is a design and a local implementation, not an audited system. Nobody should call it "fully secure". Whatever backend is deployed needs its authorization tested in place — unauthorized, wrong-owner, and expired-session cases included — and the findings written down, including what remains.

## Running cost: assumptions, unverified

**Everything in this section is an assumption to verify, not a quote and not a bill.** Free-tier terms, eligibility, and card requirements change and vary by account. Kelvin must check the current AWS (and, for the preview path, Supabase) terms in his own account before deploying anything. The full table, with what would cost money first at scale, is in [docs/COSTS.md](docs/COSTS.md).

At hackathon scale — a static-first front end, about 18 demo clinics, queue reports expiring after 7 days, single-digit admin users, no paid maps, no paid APIs, no purchased domain, no SMS — the working assumption is that Amplify hosting, AppSync + DynamoDB, Cognito, and one guard function fit inside free-tier allowances, for an assumed **$0/month**. That assumption is **unverified**: whether AWS account creation requires a payment card, which free-tier plan applies, and what happens when an allowance is exceeded all have to be confirmed by Kelvin before any billing step. If the assumption turns out to be wrong, the honest move is to stop and say so, not to deploy and hope.

## Screenshots

Screenshots are to be captured from the real running app — not mockups passed off as the product — and saved with exactly these names. Until those files exist, this section is a shot list, and the images below will not render.

| Screen | File |
|---|---|
| Home / ranked results | `docs/screenshots/home.png` |
| Clinic detail | `docs/screenshots/detail.png` |
| QR visit slip | `docs/screenshots/slip.png` |
| One-tap queue report | `docs/screenshots/report.png` |
| Low-data mode | `docs/screenshots/low-data.png` |
| Clinic admin | `docs/screenshots/admin.png` |

![Home and ranked results](docs/screenshots/home.png)
![Clinic detail](docs/screenshots/detail.png)
![QR visit slip](docs/screenshots/slip.png)
![One-tap queue report](docs/screenshots/report.png)
![Low-data mode](docs/screenshots/low-data.png)
![Clinic admin](docs/screenshots/admin.png)

Before publishing any screenshot: check it shows the demo-data label where required, contains no secret, token, email, or account detail, and shows a state the app really produces.

## More docs

- [docs/ARTICLE.md](docs/ARTICLE.md) — hackathon article draft, including running-cost assumptions
- [docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md) — timed demo script, under 3 minutes
- [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) — requirements mapped to what is done, what Kelvin must check himself, and what remains
- [docs/COSTS.md](docs/COSTS.md) — cost assumptions to verify
- [docs/TESTING.md](docs/TESTING.md) — tests, CI, and a results section to fill in from real runs

## Honesty, in one place

No invented users, testimonials, metrics, clinics, partnerships, or results. No medical claims. Not for emergencies. Demo data labelled. Not deployed or submitted yet. If something in this README stops being true, fix the README in the same change that makes it untrue.
