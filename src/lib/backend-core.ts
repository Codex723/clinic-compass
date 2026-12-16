import { isBand } from './security';
import type { Area, Clinic, ClosureFlag, Dataset, Hours, QueueReport, Service } from './types';

/** Pure backend boundary: row validation shared by Supabase and Amplify,
 *  plus the Amplify GraphQL client. No env and no SDK imports, so tests
 *  inject a fake fetch and prove every path without an account.
 *
 *  Rows that fail are dropped, never repaired into something plausible.
 *  In particular a bad timestamp used to become "now", which made a broken
 *  report look like a fresh community report, and a missing demo flag used
 *  to read as a real clinic. Both now fail closed. */

export type Row = Record<string, unknown>;
const SERVICES: readonly Service[] = ['GENERAL', 'CHILD', 'MATERNAL', 'DENTAL', 'PHARMACY', 'LAB'];
const SOURCES = ['LIVE', 'OFFLINE_SYNC', 'SEED'] as const;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const coord = (v: unknown, max: number) => { const n = num(v); return n !== null && Math.abs(n) <= max ? n : null; };
export function validIso(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/** A secret key, or a legacy JWT whose role is service_role, must never run
 *  in a browser. The payload is read only to refuse it, never logged. */
export function isSecretLikeKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

function mapArea(r: Row): Area | null {
  const id = str(r.id); const name = str(r.name);
  const lat = coord(r.lat, 90); const lng = coord(r.lng, 180);
  if (!id || !ID.test(id) || !name || lat === null || lng === null) return null;
  return { id, name, lat, lng, sortOrder: num(r.sort_order) ?? 0 };
}

function mapHours(rows: Row[]): Hours[] | null {
  const byDay = new Map<number, Hours>();
  for (const r of rows) {
    const day = num(r.day_of_week);
    const opensAt = typeof r.opens_at === 'string' ? r.opens_at.slice(0, 5) : '';
    const closesAt = typeof r.closes_at === 'string' ? r.closes_at.slice(0, 5) : '';
    if (day === null || !Number.isInteger(day) || day < 0 || day > 6 || byDay.has(day) ||
        !TIME.test(opensAt) || !TIME.test(closesAt) || typeof r.is_closed !== 'boolean') return null;
    byDay.set(day, { dayOfWeek: day, opensAt, closesAt, isClosed: r.is_closed });
  }
  // Open-now needs the whole week. A partial week is not guessed at.
  return byDay.size === 7 ? [...byDay.values()].sort((a, b) => a.dayOfWeek - b.dayOfWeek) : null;
}

function mapClinic(r: Row, hours: Hours[] | null, areas: Set<string>): Clinic | null {
  const id = str(r.id); const slug = str(r.slug); const name = str(r.name);
  const areaId = str(r.area_id); const address = str(r.address); const landmark = str(r.landmark);
  const lat = coord(r.lat, 90); const lng = coord(r.lng, 180);
  const services = Array.isArray(r.services)
    ? [...new Set(r.services.filter((s): s is Service => (SERVICES as readonly unknown[]).includes(s)))]
    : [];
  if (!id || !ID.test(id) || !slug || !name || !areaId || !areas.has(areaId) || !address ||
      !landmark || lat === null || lng === null || !services.length || !hours ||
      typeof r.is_demo !== 'boolean') return null;
  const tempClosedUntil = r.temp_closed_until ? validIso(r.temp_closed_until) : null;
  if (r.temp_closed_until && !tempClosedUntil) return null;
  return { id, slug, name, areaId, services, address, landmark,
    phone: str(r.phone) ?? undefined, lat, lng, isDemo: r.is_demo,
    tempClosedUntil: tempClosedUntil ?? undefined, hours };
}

function mapReport(r: Row): QueueReport | null {
  const id = str(r.id); const clinicId = str(r.clinic_id);
  const reportedAt = validIso(r.reported_at);
  const receivedAt = validIso(r.received_at ?? r.reported_at);
  if (!id || !clinicId || !isBand(r.band) || !reportedAt || !receivedAt ||
      !(SOURCES as readonly unknown[]).includes(r.source)) return null;
  return { id, clinicId, band: r.band, reportedAt, receivedAt,
    source: r.source as QueueReport['source'] };
}

function mapClosure(r: Row): ClosureFlag | null {
  const id = str(r.id); const clinicId = str(r.clinic_id); const reportedAt = validIso(r.reported_at);
  return id && clinicId && reportedAt ? { id, clinicId, reportedAt } : null;
}

const unique = <T extends { id: string }>(rows: (T | null)[]): T[] => {
  const seen = new Set<string>(); const out: T[] = [];
  for (const r of rows) if (r && !seen.has(r.id)) { seen.add(r.id); out.push(r); }
  return out;
};

export interface RawDataset { areas: Row[]; clinics: Row[]; hours: Row[]; reports: Row[]; closures: Row[] }

export function buildDataset(raw: RawDataset, source: 'supabase' | 'amplify'): Dataset | null {
  const areas = unique(raw.areas.map(mapArea)).sort((a, b) => a.sortOrder - b.sortOrder);
  if (!areas.length) return null;
  const areaIds = new Set(areas.map((a) => a.id));
  const hoursByClinic = new Map<string, Row[]>();
  for (const row of raw.hours) {
    const id = str(row.clinic_id); if (!id) continue;
    hoursByClinic.set(id, [...(hoursByClinic.get(id) ?? []), row]);
  }
  const clinics = unique(raw.clinics.map((r) =>
    mapClinic(r, mapHours(hoursByClinic.get(str(r.id) ?? '') ?? []), areaIds)));
  if (!clinics.length) return null;
  const known = new Set(clinics.map((c) => c.id));
  return {
    areas, clinics,
    reports: unique(raw.reports.map(mapReport)).filter((r) => known.has(r.clinicId)),
    closures: unique(raw.closures.map(mapClosure)).filter((c) => known.has(c.clinicId)),
    source, savedAt: new Date().toISOString(),
  };
}

/* Amplify GraphQL, plain fetch.
 * Explicit opt in only: data.ts reaches this solely when the deployment
 * sets NEXT_PUBLIC_BACKEND=amplify with a URL and a public API key. Setting
 * a stray URL changes nothing, and any failure falls back to demo data.
 * Query and mutation names are the ones amplify/data/resource.ts generates;
 * they still need one real sandbox check before anyone calls this live. */

export interface AmplifyConfig { url: string; apiKey: string; fetchFn?: typeof fetch; timeoutMs?: number }
export interface BackendSubmitResult { ok: boolean; queued: boolean; code?: string }

async function graphql(config: AmplifyConfig, query: string, variables: Row = {}) {
  const res = await (config.fetchFn ?? fetch)(config.url, {
    method: 'POST', redirect: 'error',
    signal: AbortSignal.timeout(config.timeoutMs ?? 6_000),
    headers: { 'Content-Type': 'application/json', 'x-api-key': config.apiKey },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`graphql ${res.status}`);
  const body = await res.json();
  if (body?.errors?.length || !body?.data) throw new Error('graphql errors');
  return body.data;
}

async function listAll(config: AmplifyConfig, field: string, fields: string): Promise<Row[]> {
  const query = `query($nextToken:String){ ${field}(limit:1000,nextToken:$nextToken){ items{ ${fields} } nextToken } }`;
  const out: Row[] = []; let nextToken: string | null = null;
  for (let page = 0; page < 20; page++) {
    const data = await graphql(config, query, { nextToken });
    const conn = data[field];
    if (!Array.isArray(conn?.items)) throw new Error('malformed list');
    out.push(...conn.items);
    nextToken = typeof conn.nextToken === 'string' ? conn.nextToken : null;
    if (!nextToken) return out;
  }
  throw new Error('pagination did not end');
}

export async function loadAmplify(config: AmplifyConfig): Promise<Dataset | null> {
  const [areas, clinics, hours, signals] = await Promise.all([
    listAll(config, 'listAreas', 'id name lat lng sortOrder'),
    listAll(config, 'listClinics',
      'id slug name areaId services address landmark phone lat lng isDemo tempClosedUntil'),
    listAll(config, 'listOpeningHours', 'clinicId dayOfWeek opensAt closesAt isClosed'),
    graphql(config, 'query{ recentSignals }'),
  ]);
  const parsed = JSON.parse(signals.recentSignals);
  if (!Array.isArray(parsed?.reports) || !Array.isArray(parsed?.closures)) return null;
  return buildDataset({
    areas: areas.map((r) => ({ ...r, sort_order: r.sortOrder })),
    clinics: clinics.map((r) => ({ ...r, area_id: r.areaId, is_demo: r.isDemo,
      temp_closed_until: r.tempClosedUntil })),
    hours: hours.map((r) => ({ clinic_id: r.clinicId, day_of_week: r.dayOfWeek,
      opens_at: r.opensAt, closes_at: r.closesAt, is_closed: r.isClosed })),
    reports: parsed.reports.map((r: Row) => ({ ...r, clinic_id: r.clinicId,
      reported_at: r.reportedAt, received_at: r.receivedAt })),
    closures: parsed.closures.map((r: Row) => ({ ...r, clinic_id: r.clinicId, reported_at: r.reportedAt })),
  }, 'amplify');
}

export async function submitAmplify(
  config: AmplifyConfig, kind: 'queue' | 'closure', args: Row,
): Promise<BackendSubmitResult> {
  const field = kind === 'queue' ? 'submitQueueReport' : 'submitClosureFlag';
  const declarations = kind === 'queue'
    ? '$clinicId:ID!,$band:String!,$deviceTokenHash:String!,$reportedAt:AWSDateTime,$offline:Boolean'
    : '$clinicId:ID!,$deviceTokenHash:String!,$reportedAt:AWSDateTime,$offline:Boolean';
  const call = kind === 'queue'
    ? 'clinicId:$clinicId,band:$band,deviceTokenHash:$deviceTokenHash,reportedAt:$reportedAt,offline:$offline'
    : 'clinicId:$clinicId,deviceTokenHash:$deviceTokenHash,reportedAt:$reportedAt,offline:$offline';
  try {
    const data = await graphql(config,
      `mutation(${declarations}){ ${field}(${call}){ ok code reportedAt } }`, args);
    const result = data[field];
    if (result?.ok === true) return { ok: true, queued: false, code: 'accepted' };
    const code = typeof result?.code === 'string' ? result.code : 'rejected';
    // The guard being down is transient. Its verdicts are final.
    return { ok: false, queued: code === 'unavailable', code };
  } catch {
    return { ok: false, queued: true, code: 'network_or_server_error' };
  }
}
