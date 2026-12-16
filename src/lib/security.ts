import type { Band } from './types';

/**
 * Client-side helpers only. These are convenience/UX guards — the real
 * enforcement is server-side (Supabase RPCs in supabase/migrations, and the
 * Amplify report-guard function). A hostile client can bypass everything in
 * this file, so nothing here is trusted by the backend.
 */

export const BANDS: readonly Band[] = ['SHORT', 'MODERATE', 'LONG', 'VERY_LONG'];

export function isBand(value: unknown): value is Band {
  return typeof value === 'string' && (BANDS as readonly string[]).includes(value);
}

/** Returns the band if valid, otherwise null. Never throws. */
export function validateBand(value: unknown): Band | null {
  return isBand(value) ? value : null;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

/**
 * Clamp a device timestamp to server-now +/- 10 minutes, per DATABASE.md.
 * Invalid input falls back to `now`. The server repeats this clamp with its
 * own clock; this copy only keeps optimistic UI honest.
 *
 * Known trade-off (see docs/SECURITY.md): a report queued offline for more
 * than 10 minutes is pulled to now-10min by this rule, so its original age
 * is not fully preserved. That is the spec's anti-spoofing rule winning over
 * offline fidelity — flagged for a product decision, not silently changed.
 */
export function clampTimestamp(input: string | Date | number, now: Date = new Date()): Date {
  const t = input instanceof Date ? input.getTime() : new Date(input).getTime();
  if (!Number.isFinite(t)) return new Date(now.getTime());
  const lo = now.getTime() - TEN_MINUTES_MS;
  const hi = now.getTime() + TEN_MINUTES_MS;
  return new Date(Math.min(hi, Math.max(lo, t)));
}

/** SHA-256 hex digest via WebCrypto. Returns null where unavailable. */
export async function sha256Hex(text: string): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

const DEVICE_TOKEN_KEY = 'clinic-compass:device-token';

/**
 * Random per-device token, generated once and kept in localStorage.
 * It is not an identity: it carries no name, account, or health data, and
 * only its SHA-256 hash ever leaves the device. Clearing site data resets it.
 */
export function getOrCreateDeviceToken(): string | null {
  try {
    if (typeof window === 'undefined' || typeof crypto === 'undefined') return null;
    const existing = window.localStorage.getItem(DEVICE_TOKEN_KEY);
    if (existing && /^[a-f0-9]{32,}$/i.test(existing)) return existing;
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(DEVICE_TOKEN_KEY, token);
    return token;
  } catch {
    return null; // private mode / storage disabled: reports still work locally
  }
}

/** Hash to send to the backend for rate limiting. Null if unavailable. */
export async function getDeviceTokenHash(): Promise<string | null> {
  const token = getOrCreateDeviceToken();
  return token ? sha256Hex(token) : null;
}

export function isDeviceTokenHash(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
