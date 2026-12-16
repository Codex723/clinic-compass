import { demoDataset } from './seed';
import { getDeviceTokenHash, isBand, isDeviceTokenHash } from './security';
import type { Area, Band, Clinic, ClosureFlag, Dataset, Hours, QueueReport, Service } from './types';

/**
 * Data access with one hard rule: the core loop never dies with the backend.
 * If Supabase is not configured, is slow, errors, or returns nothing usable,
 * callers get the bundled labelled demo dataset instead.
 *
 * Only the public anon key is ever used here. It is safe in client code
 * because Row Level Security + guarded RPCs decide what it may do (see
 * supabase/migrations). No service-role key, or any other secret, belongs in
 * this file or in any NEXT_PUBLIC_* variable.
 */

const TIMEOUT_MS = 6_000;
const SERVICES: readonly Service[] = ['GENERAL', 'CHILD', 'MATERNAL', 'DENTAL', 'PHARMACY', 'LAB'];
const SOURCES = ['LIVE', 'OFFLINE_SYNC', 'SEED'] as const;

type Row = Record<string, unknown>;

function supabaseConfig(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Current Supabase projects issue a publishable key; older ones call the
  // same public, RLS-bound key "anon". Accept either name, publishable first.
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  // Fail closed if a secret key was pasted into a public variable by mistake.
  if (anonKey.startsWith('sb_secret_')) return null;
  try {
    if (new URL(url).protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return supabaseConfig() !== null;
}

/** Lazy import so the Supabase client is not in the bundle path when unused. */
async function getClient() {
  const config = supabaseConfig();
  if (!config) return null;
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const iso = (v: unknown): string => {
  const d = new Date(str(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

function mapArea(r: Row): Area {
  return { id: str(r.id), name: str(r.name), lat: num(r.lat), lng: num(r.lng), sortOrder: num(r.sort_order) };
}

function mapHours(r: Row): Hours {
  return {
    dayOfWeek: num(r.day_of_week),
    opensAt: str(r.opens_at).slice(0, 5),
    closesAt: str(r.closes_at).slice(0, 5),
    isClosed: r.is_closed === true,
  };
}

function mapClinic(r: Row, hours: Hours[]): Clinic {
  const services = Array.isArray(r.services)
    ? r.services.filter((s): s is Service => (SERVICES as readonly unknown[]).includes(s))
    : [];
  return {
    id: str(r.id),
    slug: str(r.slug),
    name: str(r.name),
    areaId: str(r.area_id),
    services,
    address: str(r.address),
    landmark: str(r.landmark),
    phone: str(r.phone) || undefined,
    lat: num(r.lat),
    lng: num(r.lng),
    isDemo: r.is_demo === true,
    tempClosedUntil: r.temp_closed_until ? iso(r.temp_closed_until) : undefined,
    hours: [...hours].sort((a, b) => a.dayOfWeek - b.dayOfWeek),
  };
}

/** Safe view rows only: the backend never sends device hashes to clients. */
function mapReport(r: Row): QueueReport | null {
  if (!isBand(r.band)) return null;
  const source = (SOURCES as readonly unknown[]).includes(r.source)
    ? (r.source as QueueReport['source'])
    : 'LIVE';
  return {
    id: str(r.id),
    clinicId: str(r.clinic_id),
    band: r.band,
    reportedAt: iso(r.reported_at),
    receivedAt: iso(r.received_at ?? r.reported_at),
    source,
  };
}

function mapClosure(r: Row): ClosureFlag {
  return { id: str(r.id), clinicId: str(r.clinic_id), reportedAt: iso(r.reported_at) };
}

async function loadFromSupabase(): Promise<Dataset | null> {
  const client = await getClient();
  if (!client) return null;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const [areas, clinics, hours, reports, closures] = await Promise.all([
    client.from('areas').select('id,name,lat,lng,sort_order').order('sort_order').abortSignal(signal),
    client
      .from('clinics')
      .select('id,slug,name,area_id,services,address,landmark,phone,lat,lng,is_demo,temp_closed_until')
      .abortSignal(signal),
    client.from('opening_hours').select('clinic_id,day_of_week,opens_at,closes_at,is_closed').abortSignal(signal),
    // public_queue_reports / public_closure_flags are safe projections:
    // no device_token_hash column exists in them, and the base tables have
    // no anon/authenticated SELECT policy at all.
    client.from('public_queue_reports').select('id,clinic_id,band,reported_at,received_at,source').abortSignal(signal),
    client.from('public_closure_flags').select('id,clinic_id,reported_at').abortSignal(signal),
  ]);
  if (areas.error || clinics.error || hours.error || reports.error || closures.error) return null;
  if (!areas.data?.length || !clinics.data?.length) return null;

  const hoursByClinic = new Map<string, Hours[]>();
  for (const row of (hours.data ?? []) as Row[]) {
    const list = hoursByClinic.get(str(row.clinic_id)) ?? [];
    list.push(mapHours(row));
    hoursByClinic.set(str(row.clinic_id), list);
  }
  const mappedClinics = (clinics.data as Row[])
    .map((r) => mapClinic(r, hoursByClinic.get(str(r.id)) ?? []))
    .filter((c) => c.id && c.slug && c.services.length > 0 && c.hours.length > 0);
  if (!mappedClinics.length) return null;

  const known = new Set(mappedClinics.map((c) => c.id));
  return {
    areas: (areas.data as Row[]).map(mapArea).filter((a) => a.id),
    clinics: mappedClinics,
    reports: (reports.data as Row[]).map(mapReport).filter((r): r is QueueReport => !!r && known.has(r.clinicId)),
    closures: (closures.data as Row[]).map(mapClosure).filter((c) => known.has(c.clinicId)),
    source: 'supabase',
    savedAt: new Date().toISOString(),
  };
}

/** Never throws. Any failure or empty backend means labelled demo data. */
export async function loadDataset(now: Date = new Date()): Promise<Dataset> {
  try {
    return (await loadFromSupabase()) ?? demoDataset(now);
  } catch {
    return demoDataset(now);
  }
}

export interface SubmitResult {
  /** Accepted by the backend. */
  ok: boolean;
  /** Not accepted (offline, unconfigured, or transient failure): the caller
   *  should keep it in the local offline queue and retry on reconnect.
   *  False when the server gave a final answer (accepted, rate-limited,
   *  or invalid), so retries do not loop forever. */
  queued: boolean;
  code?: string;
}

export interface QueueReportInput {
  clinicId: string;
  band: Band;
  reportedAt?: string;
  deviceTokenHash?: string;
  offline?: boolean;
}

export interface ClosureFlagInput {
  clinicId: string;
  reportedAt?: string;
  deviceTokenHash?: string;
  offline?: boolean;
}

async function callRpc(fn: string, args: Record<string, unknown>): Promise<SubmitResult> {
  try {
    const client = await getClient();
    if (!client) return { ok: false, queued: true, code: 'not_configured' };
    const { data, error } = await client.rpc(fn, args).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) return { ok: false, queued: true, code: 'network_or_server_error' };
    const result = (data ?? {}) as { ok?: unknown; code?: unknown };
    if (result.ok === true) return { ok: true, queued: false, code: 'accepted' };
    // The RPC returns expected rejections as data, not errors, and they are
    // final: retrying a rate-limited or invalid report cannot succeed.
    return { ok: false, queued: false, code: typeof result.code === 'string' ? result.code : 'rejected' };
  } catch {
    return { ok: false, queued: true, code: 'network_or_server_error' };
  }
}

async function resolveHash(provided?: string): Promise<string | null> {
  if (isDeviceTokenHash(provided)) return provided;
  return getDeviceTokenHash();
}

/**
 * Try the guarded Supabase RPC. Never throws and never writes tables
 * directly — anon has no INSERT policy; the RPC validates the band, checks
 * the clinic exists, clamps the timestamp to server now +/- 10 minutes,
 * sets `source` itself (clients cannot create SEED reports), and enforces
 * one report per device/clinic/30 minutes.
 */
export async function submitQueueReport(input: QueueReportInput): Promise<SubmitResult>;
export async function submitQueueReport(clinicId: string, band: Band, reportedAt?: string): Promise<SubmitResult>;
export async function submitQueueReport(
  input: QueueReportInput | string,
  band?: Band,
  reportedAt?: string,
): Promise<SubmitResult> {
  const args: QueueReportInput = typeof input === 'string' ? { clinicId: input, band: band as Band, reportedAt } : input;
  if (!args.clinicId || !isBand(args.band)) return { ok: false, queued: false, code: 'invalid' };
  const hash = await resolveHash(args.deviceTokenHash);
  if (!hash) return { ok: false, queued: true, code: 'no_device_hash' };
  return callRpc('submit_queue_report', {
    p_clinic_id: args.clinicId,
    p_band: args.band,
    p_device_token_hash: hash,
    p_reported_at: args.reportedAt ?? new Date().toISOString(),
    p_offline: args.offline === true,
  });
}

/** Same contract as submitQueueReport. Two distinct devices within 3 hours
 *  are required before ranking demotes a clinic; the RPC enforces one flag
 *  per device/clinic/3 hours so each visible flag is a distinct device. */
export async function submitClosureFlag(input: ClosureFlagInput): Promise<SubmitResult>;
export async function submitClosureFlag(clinicId: string, reportedAt?: string): Promise<SubmitResult>;
export async function submitClosureFlag(
  input: ClosureFlagInput | string,
  reportedAt?: string,
): Promise<SubmitResult> {
  const args: ClosureFlagInput = typeof input === 'string' ? { clinicId: input, reportedAt } : input;
  if (!args.clinicId) return { ok: false, queued: false, code: 'invalid' };
  const hash = await resolveHash(args.deviceTokenHash);
  if (!hash) return { ok: false, queued: true, code: 'no_device_hash' };
  return callRpc('submit_closure_flag', {
    p_clinic_id: args.clinicId,
    p_device_token_hash: hash,
    p_reported_at: args.reportedAt ?? new Date().toISOString(),
    p_offline: args.offline === true,
  });
}
