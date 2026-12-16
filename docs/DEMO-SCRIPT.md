# Clinic Compass — demo script (under 3 minutes)

Target runtime: **2:50**, hard limit under 3:00. Kelvin narrates. Record the real running app only — no mockups passed off as the product, no sped-up loading presented as real time, no invented users, clinics, or numbers. Demo data stays labelled on screen, and the script says so out loud.

## Before recording

- [ ] Use the real app in the state being submitted (live URL if deployed by then; if not, do not record a "live" claim — fix the deployment or fix the script).
- [ ] Phone-sized viewport (390px), incognito/clean profile, no account signed in for the care-seeker loop.
- [ ] Check the seeded demo state at the actual recording hour: at least one open match for the chosen area + service, one closing-soon or unknown card visible, and a top clinic whose ranking will visibly change after a "Very long" report. Rehearse the exact taps once.
- [ ] Clear notifications; hide bookmarks, email, tokens, and account details. No secrets on screen, ever.
- [ ] Decide how offline is shown (airplane mode on a phone, or browser offline toggle) and test that the slip and cached list really open.
- [ ] Amplify skill proof and cost slide/screen ready only if they are real and verified by recording day. If proof or costs are not verified, say "assumptions to verify" on screen or cut the claim — do not narrate an unverified $0 as fact.

## Timed script

### 0:00–0:20 — The problem (20s)

**On screen:** Kelvin to camera, or the app home screen held still. No stock footage of patients.

**Say:** "In Abuja, choosing a clinic is often a blind trip. You pay for transport, you arrive, and it's closed, or full, or it doesn't offer what you need. Directories give you an address. They don't tell you if it's open now, or how bad the queue is. This is Clinic Compass. The clinics you'll see are labelled demo data."

### 0:20–1:30 — The core loop, live (70s)

**On screen:** Home → pick area + service → ranked results → top clinic detail → QR slip.

- **0:20–0:35** Pick an area and a service category (for example Child health). **Say:** "No account. Pick an area — location is optional — and a service. Categories only, never symptoms. This is not for emergencies, and the app says so."
- **0:35–0:55** Scroll the ranked cards slowly enough to read one. Point at queue word, pulse, report age, closes-at, and the one-sentence reason. **Say:** "Open clinics first, ranked by the real cost of the trip, not distance alone. Every queue shows how fresh the report is. This one was reported minutes ago. That one says 'Queue unknown' — because nobody has reported it, and the app won't guess."
- **0:55–1:15** Open the top clinic. **Say:** "Queue and report age first, the last four hours of reports, today's hours in Abuja time, services, and directions by landmark — how people actually navigate."
- **1:15–1:30** Make the QR visit slip. Hold on the human code and the disclaimer. **Say:** "One tap makes a visit slip, generated on the phone and saved offline. And it says exactly what it is: this slip does not book an appointment."

### 1:30–2:00 — A report changes the ranking (30s)

**On screen:** Back to the clinic → Report the queue → tap "Very long" → results re-order.

**Say:** "Here's the part that matters. Queues are bands, not fake-precise minutes, and reports decay with a 45-minute half-life — only the last four hours count. So if I arrive and the queue is very long, one tap… and the ranking changes in front of you. The next person gets the truth while it's still true. The formula is published in the README, constants and all."

*Let the re-ranking animation finish in silence for a beat. Do not talk over the demo moment.*

### 2:00–2:20 — Offline and low-data (20s)

**On screen:** Go offline → open the saved slip and cached list with its saved-at timestamp → low-data mode.

**Say:** "Network drops on the way? The slip and the last list still open, timestamped, so stale data looks stale. And low-data mode is a numbered text list — same ranking, same freshness, almost no data."

### 2:20–2:45 — Stack, Amplify, cost (25s)

**On screen:** Repo/README briefly, then real Amplify skill proof and the cost table — only in their verified form.

**Say (adjust to what is actually true on recording day):** "Next.js and TypeScript, ranking as one pure tested function on the device, Amplify for hosting and backend, Cognito only for a thin clinic admin. No paid maps, no SMS, no patient data at all. At this scale the running cost assumption is free tier — the assumptions are written down in the repo, because a cost claim should be checkable."

*If deployment, skill proof, or cost verification is not done, this section must say what is done and what is not. Never narrate a plan in the past tense.*

### 2:45–2:50 — Close (5s)

**On screen:** Home screen, demo label visible.

**Say:** "Somebody just left that clinic. Clinic Compass passes what they know to the next person, before it expires."

## Cuts if it runs long

In this order: shorten the detail-page narration, drop the repo shot in 2:20–2:45, tighten the opening to 15 seconds. Never cut: the demo-data label, "not for emergencies", "Queue unknown", "does not book an appointment", the live re-ranking, or offline. If a take needs a claim that is not true yet, the take is wrong, not the facts.

## After recording

- [ ] Runtime checked: under 3:00 including any intro/outro.
- [ ] Watched once with sound off (is the loop legible?) and once without looking (is every claim true?).
- [ ] No secret, email, token, or account detail in any frame.
- [ ] Captions/subtitles added if the platform allows; title and description say demo data and link the real repo/URL only once they exist.
