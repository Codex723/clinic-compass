/** Pure report-guard logic: no AWS imports, so tests/amplify-guard.test.ts
 *  exercises it locally without @aws-sdk/* installed or any AWS account.
 *  Mirrors the Supabase RPCs/views in supabase/migrations/. */
export const BANDS = ['SHORT', 'MODERATE', 'LONG', 'VERY_LONG'] as const;
export type Band = (typeof BANDS)[number];
export const SOURCES = ['LIVE', 'OFFLINE_SYNC', 'SEED'] as const;
export const isBand = (v: unknown): v is Band =>
  typeof v === 'string' && (BANDS as readonly string[]).includes(v);
export const isSource = (v: unknown): v is (typeof SOURCES)[number] =>
  typeof v === 'string' && (SOURCES as readonly string[]).includes(v);
export const isDeviceTokenHash = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const MINUTE = 60_000;
export function clampTimestamp(input: unknown, now = new Date()): Date {
  const t = typeof input === 'string' ? new Date(input).getTime() : NaN;
  if (!Number.isFinite(t)) return now;
  return new Date(Math.min(now.getTime() + 10 * MINUTE, Math.max(now.getTime() - 10 * MINUTE, t)));
}
export interface GuardArgs { clinicId?: unknown; band?: unknown; deviceTokenHash?: unknown; reportedAt?: unknown; offline?: unknown }
export type GuardResult = { ok: boolean; code: string; reportedAt?: string };
export function validateArgs(args: GuardArgs, kind: 'queue' | 'closure'): string | null {
  if (typeof args.clinicId !== 'string' || !args.clinicId || args.clinicId.length > 128) return 'unknown_clinic';
  if (kind === 'queue' && !isBand(args.band)) return 'invalid_band';
  if (!isDeviceTokenHash(args.deviceTokenHash)) return 'invalid_device';
  return null;
}
export function isRateLimited(receivedAts: string[], now: Date, windowMinutes: number): boolean {
  return receivedAts.some((iso) => {
    const t = new Date(iso).getTime();
    return Number.isFinite(t) && t > now.getTime() - windowMinutes * MINUTE;
  });
}
export const rateWindowMinutes = (kind: 'queue' | 'closure') => (kind === 'queue' ? 30 : 180);
/** Server-set only; a client can never mint SEED (no source argument exists). */
export const serverSource = (offline: unknown) => (offline === true ? 'OFFLINE_SYNC' : 'LIVE');
/** Same windows as the Supabase public views, upper bound included:
 *  reports last 4h, closures last 3h, nothing beyond now + 10 minutes. */
export function signalWindow(kind: 'queue' | 'closure', now = new Date()) {
  return {
    since: new Date(now.getTime() - (kind === 'queue' ? 240 : 180) * MINUTE).toISOString(),
    until: new Date(now.getTime() + 10 * MINUTE).toISOString(),
  };
}
/** Safe projections: device hashes (and any other stored field) never leave. */
export function projectReport(r: Record<string, unknown>) {
  if (!isBand(r.band) || !isSource(r.source)) return null;
  return { id: r.id, clinicId: r.clinicId, band: r.band, reportedAt: r.reportedAt, receivedAt: r.receivedAt, source: r.source };
}
export const projectClosure = (c: Record<string, unknown>) =>
  ({ id: c.id, clinicId: c.clinicId, reportedAt: c.reportedAt });

/** One lock row per device, clinic and kind. Claiming it conditionally in
 *  the same DynamoDB transaction as the signal is what closes the parallel
 *  request race a scan-then-put check cannot. Lock rows carry no
 *  reportedAt, so signal windows and projections never see them. */
export const rateLockId = (kind: 'queue' | 'closure', clinicId: string, deviceTokenHash: string) =>
  `rate#${kind}#${clinicId}#${deviceTokenHash}`;
export const rateLockExpiry = (kind: 'queue' | 'closure', now: Date) =>
  Math.floor(now.getTime() / 1000) + rateWindowMinutes(kind) * 60;
