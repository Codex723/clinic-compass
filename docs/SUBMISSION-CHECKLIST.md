# Clinic Compass — submission checklist

Mapped to the product pack (`TEMPLATE.md`, `PRD.md`, `USER-JOURNEY.md`, `UI-UX.md`, `DATABASE.md`, `ARCHITECTURE.md`, and the build prompt), which was researched from official pages on 2026-12-15. **The pack is not the rules.** Nothing in this checklist replaces reading the current official hackathon rules in full.

**Honest status as of this writing:** not deployed, not submitted, not connected to a live production backend. A local demo with bundled seed fallback, a Supabase preview path, and Amplify Gen 2 definitions are the build in progress. Tick a box only when the thing has been observed, not when it is planned, coded, or believed.

Deadline in the pack: **16 January 2027, 08:59 WAT** (15 Jan 2027 11:59pm PT), work deadline **12–13 January 2027**, 14 January buffer only. Recheck both against the official rules.

## 1. Kelvin must check these himself, before submitting

These cannot be delegated to a document, an agent, or an assumption. Each one needs Kelvin, his own accounts, and the current official text.

- [ ] **Official AI-use / disclosure rules.** Read what the current rules say about AI assistance in code, design, docs, article, and video; disclose exactly what they ask for, in the form they ask for it. If the rules restrict any part of how this was built, that changes the submission — find out before submitting, not after.
- [ ] **Eligibility.** Age (18+ in the pack), Nigeria residence not excluded, builder.aws.com profile truthful and complete, solo/team size, one entry, "void where prohibited", and any employment/conflict or prior-work conditions — all rechecked against the current rules, not the 2026-12-15 snapshot.
- [ ] **Amplify skill proof.** What proof of use of the Amplify skill in the AWS Agent Toolkit the rules actually require, in what form, and whether the proof captured during the build satisfies it. Capture it as the work happens; do not reconstruct it afterwards.
- [ ] **Supabase backend compatibility and disclosure.** The recorded requirement is the frontend on AWS Amplify. Verify against the current official rules whether a Supabase backend alongside it is compatible and exactly what must be disclosed; do not infer permission from this repo. As of 2026-12-16 no live Supabase connection is claimed.
- [ ] **AWS card / free tier.** Whether AWS account creation or Amplify requires a payment card, which free-tier terms apply to Kelvin's account, what could actually be charged and when, and whether billing alerts are set. See [COSTS.md](COSTS.md). No billing step on assumptions; zero capital is the constraint.
- [ ] **Payout and tax.** Exact payout rail, identity/tax forms, currency and country support, and any deadlines for claiming a prize. The pack states cash prizes but did not verify the payout method or tax forms. Kelvin enters any identity, tax, or payment details himself — never in chat, never in this repo.
- [ ] **Previously unpublished.** Confirm the current wording and that this project satisfies it: new code, new repo, no client code, data, or records reused from Kelvin's hospital work.
- [ ] **Submission mechanics.** Required fields, category selection (Social Good, `#social-good`), video host/length rules, article host/word count, repo visibility, live-URL availability through judging, feedback/revision week obligations, and the exact deadline in WAT.

## 2. Requirements map (from the pack)

| Pack requirement | Where it lives | Status |
|---|---|---|
| Previously unpublished web app | New repo, new code | Build in progress; Kelvin confirms rule wording (§1) |
| AWS Amplify front end, free tier | Amplify definitions in `amplify/`; path in README | **Not deployed.** Account, card/free-tier check, deploy all remaining |
| Amplify skill in AWS Agent Toolkit, with proof | Proof to be captured during deploy | **Not done.** Kelvin checks required form (§1) |
| Live public URL, no account needed | — | **Does not exist yet** |
| GitHub repo + README | `README.md` | README written; repo publication and secret scan remaining |
| Demo video under 3 minutes | [DEMO-SCRIPT.md](DEMO-SCRIPT.md) | Script written; **video not recorded** |
| 500+ word article incl. running cost | [ARTICLE.md](ARTICLE.md), [COSTS.md](COSTS.md) | Draft written (700+ words); costs are unverified assumptions; needs real URL and a rules check before publishing |
| Category: Social Good (`#social-good`) | README, article | Stated; select correctly at submission |
| Screenshots of the real app | `docs/screenshots/` shot list in README | **Not captured yet** |
| Tests / CI | Vitest, CI, [TESTING.md](TESTING.md) | Described; results to be filled in from real runs |
| Demo data labelled; no medical claims | UI, README, article, script | Built into docs; verify on every UI surface before submitting |
| Submit 12–13 Jan 2027; deadline 16 Jan 08:59 WAT | §5 below | Recheck against official rules |

Judging in the pack, 25% each — technical innovation/originality, craft/execution, usefulness/impact, creativity/storytelling. Innovation: queue-freshness decay, offline-first, low-data mode, no-account QR slip. Craft: mobile-first UI, honest states, accessibility, tested ranking. Usefulness: a real blind-trip problem, claims stated only as labelled estimates. Storytelling: Abuja context, published formula, checkable cost assumptions. No win is guaranteed; most entrants win nothing, and the pack says so.

## 3. Product acceptance (PRD) — verify in the running app

- [ ] Find: area picker default, optional location, six service categories only, open first, show-closed, useful empty states.
- [ ] Ranking: bands not minutes, 45-minute half-life, last 4 hours only, "Queue unknown", closing-within-45-minutes penalty and badge, one plain sentence per card.
- [ ] Detail: queue and age first, 4-hour history, today/weekly hours (Africa/Lagos), services, landmark directions, call only if a number exists, disclaimer.
- [ ] QR slip: on-device, IndexedDB, offline, shareable/printable, human code, "This slip does not book an appointment."
- [ ] Report: four large bands + closed flag, no account, offline queueing with original timestamp, visible re-ranking.
- [ ] Admin thin: authenticated only, own hours/services/temporary closure, nothing else.
- [ ] Offline/low-data: service worker, cached shell/data/slips, saved-at timestamps, numbered text-only mode with the same ranking.
- [ ] Demo data: about 18 fictional clinics, six areas, staggered report ages including unknown, some open at any hour, "Demo data" on required surfaces.
- [ ] "Not for emergencies" on home, detail, and slip. No diagnosis, triage, medical advice, bookings, payments, patient records, chat, SMS, or GPS tracking anywhere.
- [ ] Accessibility pass: WCAG AA contrast, queue never colour alone, 48px targets, visible focus, labels, screen-reader text, 200% text zoom, reduced motion, 320px width.
- [ ] No placeholder buttons, dead links, or fake data presented as real.

## 4. Remaining account, deploy, and video steps

**Accounts (Kelvin's, Kelvin does them):**

- [ ] builder.aws.com profile complete and truthful; hackathon entry started under the correct category.
- [ ] AWS account go/no-go: card requirement, free-tier terms, billing alert/budget before first deploy.
- [ ] AWS Agent Toolkit with the Amplify skill installed; proof capture started.
- [ ] GitHub repo created (new, public if the rules require it); Supabase project only if the preview path is actually used.
- [ ] Payout/tax requirements understood (§1); no identity or payment detail in chat or Git.

**Deploy:**

- [ ] Secret scan of the full repo and history; `.env.example` safe; no keys in client code, screenshots, or logs.
- [ ] CI green on the commit being deployed; results recorded in [TESTING.md](TESTING.md) from that run.
- [ ] Front end deployed to Amplify Hosting from the repo, default domain, no paid add-ons.
- [ ] Amplify Gen 2 backend deployed (Data, Cognito admin only, guarded report function); demo seed applied idempotently; `isDemo` true everywhere. (Local prep done 2026-12-16: schema audited vs Supabase, guard core unit-tested, `scripts/seed-amplify.mjs` dry-run 6/18/126/24 — still **no live Amplify**, AWS billing/card unverified. Kelvin: AWS account, card if required + billing alert, IAM/Amplify GitHub authorization. Muse after that: deps, sandbox fixes, seed apply/verify, client adapter, live auth tests. Verify official rules/disclosure first; costs are not assumed $0.)
- [ ] Authorization tested in the deployed backend: public read of safe fields only, guarded create, no client `SEED` reports, no device-hash reads, no report update/delete, wrong-owner and expired-session admin attempts refused.
- [ ] Live URL tested in incognito with no account: full loop, phone viewport, offline after first load, low-data, slow network, and the bundled seed fallback if the backend is unavailable.
- [ ] Real measured performance numbers recorded (or the budgets left explicitly unclaimed).
- [ ] Billing checked after deploy and again before submitting; [COSTS.md](COSTS.md), README, and article updated to match observed reality.

**Video, article, screenshots:**

- [ ] Screenshots captured from the real app: `docs/screenshots/home.png`, `detail.png`, `slip.png`, `report.png`, `low-data.png`, `admin.png` — demo labels visible, no secrets or account details.
- [ ] Demo video recorded from [DEMO-SCRIPT.md](DEMO-SCRIPT.md), real app only, runtime verified under 3:00, captions if the platform allows.
- [ ] Article updated with the real live URL, real deployment facts, and verified-or-labelled costs; AI-use disclosure added if the rules require it; then published where the rules say.
- [ ] README status section updated in the same change that makes deployment true — not before.

## 5. Final submission

- [ ] Full official rules re-read end to end, close to submission, including anything that changed since 2026-12-15.
- [ ] Every box in §1 checked by Kelvin personally.
- [ ] Live URL, repo, video, and article links opened from a clean/incognito session and confirmed to be the intended, public versions.
- [ ] One entry, correct category, all required fields, disclosures included.
- [ ] Submitted by the 12–13 January 2027 work deadline; confirmation saved. 14 January is buffer, 16 January 08:59 WAT is not the work deadline.
- [ ] Live URL kept up through judging; billing and free-tier usage checked during judging; feedback/revision week watched for, if the rules include one.

## Honesty rules for every step above

No invented users, testimonials, metrics, clinics, partnerships, or results. No medical claims. Personas in the pack are illustrative, not interviewed people; real quotes only from real testers, with permission. Time saved stated only as a labelled estimate with assumptions. If something is not done, the submission says so plainly or waits until it is.
