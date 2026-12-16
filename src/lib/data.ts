import { demoDataset } from './seed';
import { getDeviceTokenHash, isBand, isDeviceTokenHash } from './security';
import {
  buildDataset, isSecretLikeKey, loadAmplify, submitAmplify,
  type AmplifyConfig, type Row,
} from './backend-core';
import type { Band, Dataset } from './types';

/**
 * Data access with one hard rule: the core loop never dies with the backend.
 * If the backend is not configured, is slow, errors, or returns nothing
 * usable, callers get the bundled labelled demo dataset instead.
 *
 * Supabase is the default when its public variables are set. Amplify is
 * explicit opt in: NEXT_PUBLIC_BACKEND=amplify plus its URL and public API
 * key, so no stray variable can quietly move writes to a new backend.
 * Only public, RLS or API key bound credentials belong here. A secret or
 * service role key is refused, and row validation lives in backend-core.ts.
 */

const TIMEOUT_MS = 6_000;

function httpsUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? raw : null;
  } catch {
    return null;
  }
}

function supabaseConfig(): { url: string; anonKey: string } | null {
  const url = httpsUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  // Current Supabase projects issue a publishable key; older ones call the
  // same public, RLS-bound key "anon". Accept either name, publishable first.
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey || isSecretLikeKey(anonKey)) return null;
  return { url, anonKey };
}

function amplifyConfig(): AmplifyConfig | null {
  if (process.env.NEXT_PUBLIC_BACKEND !== 'amplify') return null;
  const url = httpsUrl(process.env.NEXT_PUBLIC_AMPLIFY_GRAPHQL_URL);
  const apiKey = process.env.NEXT_PUBLIC_AMPLIFY_API_KEY;
  return url && apiKey ? { url, apiKey, timeoutMs: TIMEOUT_MS } : null;
}

export function isSupabaseConfigured(): boolean {
  return supabaseConfig() !== null;
}
export function isAmplifyConfigured(): boolean {
  return amplifyConfig() !== null;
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

async function loadFromSupabase(): Promise<Dataset | null> {
  const client = await getClient();
  if (!client) return null;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const [areas, clinics, hours, reports, closures] = await Promise.all([
    client.from('areas').select('id,name,lat,lng,sort_order').order('sort_order').limit(500).abortSignal(signal),
    client.from('clinics')
      .select('id,slug,name,area_id,services,address,landmark,phone,lat,lng,is_demo,temp_closed_until')
      .order('id').limit(1000).abortSignal(signal),
    client.from('opening_hours').select('clinic_id,day_of_week,opens_at,closes_at,is_closed')
      .order('clinic_id').limit(1000).abortSignal(signal),
    // Safe projections only, newest first so a row cap can never keep stale
    // reports and drop the fresh community reports ranking needs.
    client.from('public_queue_reports').select('id,clinic_id,band,reported_at,received_at,source')
      .order('reported_at', { ascending: false }).limit(1000).abortSignal(signal),
    client.from('public_closure_flags').select('id,clinic_id,reported_at')
      .order('reported_at', { ascending: false }).limit(1000).abortSignal(signal),
  ]);
  if (areas.error || clinics.error || hours.error || reports.error || closures.error) return null;
  return buildDataset({
    areas: (areas.data ?? []) as Row[], clinics: (clinics.data ?? []) as Row[],
    hours: (hours.data ?? []) as Row[], reports: (reports.data ?? []) as Row[],
    closures: (closures.data ?? []) as Row[],
  }, 'supabase');
}

/** Never throws. Any failure or empty backend means labelled demo data. */
export async function loadDataset(now: Date = new Date()): Promise<Dataset> {
  try {
    const amplify = amplifyConfig();
    const loaded = amplify ? await loadAmplify(amplify) : await loadFromSupabase();
    return loaded ?? demoDataset(now);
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
  clinicId: string; band: Band; reportedAt?: string; deviceTokenHash?: string; offline?: boolean;
}
export interface ClosureFlagInput {
  clinicId: string; reportedAt?: string; deviceTokenHash?: string; offline?: boolean;
}

async function callRpc(fn: string, args: Record<string, unknown>): Promise<SubmitResult> {
  try {
    const client = await getClient();
    if (!client) return { ok: false, queued: true, code: 'not_configured' };
    const { data, error } = await client.rpc(fn, args).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) return { ok: false, queued: true, code: 'network_or_server_error' };
    const result = (data ?? {}) as { ok?: unknown; code?: unknown };
    if (result.ok === true) return { ok: true, queued: false, code: 'accepted' };
    return { ok: false, queued: false, code: typeof result.code === 'string' ? result.code : 'rejected' };
  } catch {
    return { ok: false, queued: true, code: 'network_or_server_error' };
  }
}

async function resolveHash(provided?: string): Promise<string | null> {
  return isDeviceTokenHash(provided) ? provided : getDeviceTokenHash();
}

/**
 * Guarded write only, on either backend. Never throws and never writes a
 * table directly: the server validates the band, checks the clinic exists,
 * clamps the timestamp, sets source itself so clients cannot create SEED
 * reports, and enforces one report per device, clinic and 30 minutes.
 */
export async function submitQueueReport(input: QueueReportInput): Promise<SubmitResult>;
export async function submitQueueReport(clinicId: string, band: Band, reportedAt?: string): Promise<SubmitResult>;
export async function submitQueueReport(
  input: QueueReportInput | string, band?: Band, reportedAt?: string,
): Promise<SubmitResult> {
  const args: QueueReportInput = typeof input === 'string' ? { clinicId: input, band: band as Band, reportedAt } : input;
  if (!args.clinicId || !isBand(args.band)) return { ok: false, queued: false, code: 'invalid' };
  const hash = await resolveHash(args.deviceTokenHash);
  if (!hash) return { ok: false, queued: true, code: 'no_device_hash' };
  const at = args.reportedAt ?? new Date().toISOString();
  const amplify = amplifyConfig();
  if (amplify) return submitAmplify(amplify, 'queue', { clinicId: args.clinicId, band: args.band,
    deviceTokenHash: hash, reportedAt: at, offline: args.offline === true });
  return callRpc('submit_queue_report', { p_clinic_id: args.clinicId, p_band: args.band,
    p_device_token_hash: hash, p_reported_at: at, p_offline: args.offline === true });
}

/** Same contract as submitQueueReport. Two distinct devices within 3 hours
 *  are required before ranking demotes a clinic. */
export async function submitClosureFlag(input: ClosureFlagInput): Promise<SubmitResult>;
export async function submitClosureFlag(clinicId: string, reportedAt?: string): Promise<SubmitResult>;
export async function submitClosureFlag(
  input: ClosureFlagInput | string, reportedAt?: string,
): Promise<SubmitResult> {
  const args: ClosureFlagInput = typeof input === 'string' ? { clinicId: input, reportedAt } : input;
  if (!args.clinicId) return { ok: false, queued: false, code: 'invalid' };
  const hash = await resolveHash(args.deviceTokenHash);
  if (!hash) return { ok: false, queued: true, code: 'no_device_hash' };
  const at = args.reportedAt ?? new Date().toISOString();
  const amplify = amplifyConfig();
  if (amplify) return submitAmplify(amplify, 'closure', { clinicId: args.clinicId,
    deviceTokenHash: hash, reportedAt: at, offline: args.offline === true });
  return callRpc('submit_closure_flag', { p_clinic_id: args.clinicId,
    p_device_token_hash: hash, p_reported_at: at, p_offline: args.offline === true });
}
