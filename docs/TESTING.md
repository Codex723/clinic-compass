# Clinic Compass — testing and CI

This file describes what is tested and how to run it. It deliberately contains **no pass counts, coverage figures, timings, bundle sizes, or Lighthouse scores**, because none of those should be written down by anyone who has not just observed them. The results section at the end is a template to fill in from real runs, with the date and commit attached.

## Run everything locally

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm test            # vitest run
npm run build       # next build (production)
```

`npm run dev` serves the app for manual checks; `npm run start` serves the production build, which is the one to use for offline, service-worker, and performance checks. A successful build alone is not proof the product works.

## What the automated tests cover (and what is still a gap)

Vitest, aimed at the logic judges should probe — the ranking is a pure function precisely so it can be tested without a browser, a backend, or a clock you cannot control. Time is passed in (`now`), never read secretly inside the logic.

**Queue decay and ranking**

- Decay halving: a report's weight halves every 45 minutes.
- Only reports from the last 4 hours count; older reports do not leak into the score.
- Conflicting reports resolve by decay-weighted mean, so a fresh "Very long" outweighs a stale "Short".
- No fresh report ⇒ `UNKNOWN`, displayed as "Queue unknown", ordered with the neutral 2.5 and never presented as a real queue.
- Confidence: thin evidence is penalised lightly; two fresh reports reach full confidence.
- Closing within 45 minutes applies the closing-soon penalty and badge condition.
- Trip cost combines distance, queue, closing-soon, and confidence with the published constants (see the README formula). If a constant changes, the test, README, and article change together.
- A fresh very-long report increases a clinic's trip cost (the re-ranking mechanism).
- Still to add / verify manually: empty-result states and full list re-ordering in the UI.

**Opening hours (Africa/Lagos)**

- Open now / closed now at ordinary hours.
- Overnight hours, where closes-at is earlier than opens-at, including wrap-around after midnight.
- Closed days, temporary closure, and closing-soon boundaries.
- Times interpreted in Africa/Lagos regardless of the device timezone.

**Reports and offline handling**

- Not yet in the unit suite as of this writing, so do not claim them: invalid-band rejection, offline queue/replay (including the ±10-minute server clamp trade-off noted in `src/lib/security.ts`), and rate-limit / reported-closed enforcement. Those rules live in client helpers and backend definitions (Supabase RPCs, Amplify report guard); server-side enforcement must be tested in whichever backend is actually deployed — a unit test would not prove a deployed policy anyway.

**Seed and fallback**

- Bundled demo seed is well-formed, fictional, and labelled demo; the core loop has data with no backend configured.

If a test named here does not exist in the repo yet, that is a gap to close or a line to correct in this file — not a detail to leave standing.

## CI

The intended GitHub Actions workflow (check `.github/workflows/` in your checkout — do not quote CI until the workflow and a real run exist), on pushes and pull requests, in this order:

1. Check out the repo and set up Node.js with npm caching.
2. `npm ci` — exact lockfile install, no floating versions.
3. `npm run typecheck`
4. `npm run lint`
5. `npm test`
6. `npm run build`

CI needs no secrets and no backend: the local demo seed fallback is what makes that possible, and it should stay that way. A red CI run blocks deployment claims; fix the failure or record it honestly below. Do not weaken a test, skip a suite, or loosen lint/type rules just to get a green tick for a screenshot.

## Manual checks (not automated, still required)

Run against the production build locally, and again against the live URL if and when one exists:

- [ ] Core loop in incognito with no account: area + service → ranked list → detail → QR slip → report → visible re-ranking.
- [ ] Airplane mode / offline after first load: shell, cached list with saved-at timestamp, saved slip, offline report queued and synced on reconnect with its original timestamp.
- [ ] Low-data mode: numbered text list, same ranking and freshness as the normal list.
- [ ] Slow network throttling: cached content first, no spinner over content, no dead end.
- [ ] Phone widths 390px and 320px, plus desktop column; no overflow, 48px targets, one primary action per screen.
- [ ] Keyboard only: visible focus, logical order, every action reachable.
- [ ] Screen-reader basics: headings, labels, queue announced as word + age, pulse bars not read as noise.
- [ ] 200% text zoom and `prefers-reduced-motion`.
- [ ] Location denied or timed out: area picker path works without a block or an error screen.
- [ ] Honest states visible: "Demo data", "Queue unknown", closing soon, "Not for emergencies" on home/detail/slip, "This slip does not book an appointment."
- [ ] Admin: signed-out, wrong-owner, and expired-session access refused server-side, in the deployed backend — not just hidden in the UI.
- [ ] Backend negative cases, once a backend exists: client `SEED` report, device-hash read, report update/delete, editing another clinic, malformed band, and out-of-range timestamps all refused or clamped as designed.
- [ ] Lighthouse (mobile) and bundle-size measurement, if performance numbers are going to be claimed anywhere. The pack's budgets — core route at most 200 KB gzipped, low-data at most 50 KB where feasible — are targets until measured.

## Results — fill in from real runs only

Copy this block per run. Paste or link the actual output; do not summarise from memory.

```text
Date/time (Africa/Lagos):
Commit:
Environment: local production build / CI run URL / live URL
Node / npm versions:

npm ci:            not run yet
npm run typecheck: not run yet
npm run lint:      not run yet
npm test:          not run yet   (record suites/tests exactly as Vitest printed them)
npm run build:     not run yet

Manual checks done:
Manual checks not done:
Measured sizes / Lighthouse (only if measured, with tool and settings):
Failures, flakes, and known gaps:
```

**Current results: none recorded yet.** As of this writing no test, CI, build, performance, or deployed-backend result has been entered in this file, and no result should be quoted from it until a real run is recorded above.
