#!/usr/bin/env node
/**
 * Owner-only Amplify/DynamoDB demo seed. NOT run by the app, NOT live-tested
 * (no AWS account step has been taken; see docs/BACKEND.md).
 *
 * Data comes from src/lib/seed.ts itself, so bundled fallback, Supabase seed
 * and Amplify seed cannot drift: 6 areas, 18 FICTIONAL isDemo clinics,
 * 126 opening-hours rows, 24 SEED queue reports, 0 closures. Deterministic
 * ids (gwarinpa, clinic-1, clinic-1-0, seed-1-1) make re-runs idempotent
 * PutItem overwrites of demo rows only; LIVE/OFFLINE_SYNC reports and closure
 * flags have random ids and are never touched or deleted here. A full re-run
 * does reset demo clinic/hours fields (incl. any admin edit/temp closure on
 * them); use --reports-only to just refresh SEED report ages before a demo.
 *
 * Default is DRY RUN (prints counts, needs no AWS SDK or credentials):
 *   node scripts/seed-amplify.mjs
 * Apply (only after a verified sandbox/production deploy, with the owner's
 * own AWS credentials in the environment/SSO - never committed or pasted):
 *   npm i @aws-sdk/client-dynamodb @aws-sdk/lib-dynamodb   # if not yet
 *   AREA_TABLE=... CLINIC_TABLE=... OPENING_HOURS_TABLE=... \
 *   QUEUE_REPORT_TABLE=... node scripts/seed-amplify.mjs --apply
 * Table names are deploy-generated; read them from the Amplify/AWS console.
 * Requires a Node version that can import TypeScript (22.6+/24) for seed.ts.
 */
import { createHash } from 'node:crypto';
import { AREAS, CLINICS, demoDataset } from '../src/lib/seed.ts';

const now = new Date();
export function buildItems(at = now) {
  const t = at.toISOString();
  const s = (o) => ({ ...o, createdAt: t, updatedAt: t });
  const areas = AREAS.map((a) => s({ __typename: 'Area', ...a }));
  const clinics = CLINICS.map(({ hours, phone, tempClosedUntil, ...c }) =>
    s({ __typename: 'Clinic', ...c, isDemo: true, ...(phone ? { phone } : {}) }));
  const hours = CLINICS.flatMap((c) => c.hours.map((h) =>
    s({ __typename: 'OpeningHours', id: `${c.id}-${h.dayOfWeek}`, clinicId: c.id, ...h })));
  const reports = demoDataset(at).reports.map((r) => s({
    __typename: 'QueueReport', ...r, source: 'SEED',
    // Hash of a public seed label, not a device; never exposed by the API.
    deviceTokenHash: createHash('sha256').update(`clinic-compass-seed:${r.id}`).digest('hex'),
    ttl: Math.floor(at.getTime() / 1000) + 7 * 24 * 60 * 60,
  }));
  return { areas, clinics, hours, reports };
}

const items = buildItems();
const reportsOnly = process.argv.includes('--reports-only');
const sets = reportsOnly
  ? [['QUEUE_REPORT_TABLE', items.reports]]
  : [['AREA_TABLE', items.areas], ['CLINIC_TABLE', items.clinics],
     ['OPENING_HOURS_TABLE', items.hours], ['QUEUE_REPORT_TABLE', items.reports]];
console.log(`areas=${items.areas.length} clinics=${items.clinics.length} ` +
  `hours=${items.hours.length} seedReports=${items.reports.length} closures=0 ` +
  `(all fictional demo, isDemo=true)`);
if (!process.argv.includes('--apply')) {
  console.log('DRY RUN: nothing written. Pass --apply with table env vars after a verified deploy.');
  process.exit(0);
}
for (const [name] of sets) if (!process.env[name]) { console.error(`Missing ${name}`); process.exit(1); }
const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand } = await import('@aws-sdk/lib-dynamodb');
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
for (const [name, rows] of sets) {
  for (const Item of rows) await db.send(new PutCommand({ TableName: process.env[name], Item }));
  console.log(`${name}: put ${rows.length}`);
}
console.log('Done. Verify counts/labels in the console and via the public API before claiming it live.');
