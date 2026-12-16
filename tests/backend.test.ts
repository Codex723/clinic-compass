import { afterEach, describe, expect, it } from 'vitest';
import { isSupabaseConfigured, loadDataset, submitClosureFlag, submitQueueReport } from '../src/lib/data';
import { clampTimestamp, isDeviceTokenHash, sha256Hex, validateBand } from '../src/lib/security';

afterEach(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
});

describe('data access fallback', () => {
  it('serves the labelled demo dataset with no backend configured', async () => {
    const d = await loadDataset();
    expect(d.source).toBe('demo');
    expect(d.areas).toHaveLength(6);
    expect(d.clinics).toHaveLength(18);
    expect(d.clinics.every((c) => c.isDemo)).toBe(true);
  });

  it('refuses a non-HTTPS backend and still falls back', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://example.com';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
    expect(isSupabaseConfigured()).toBe(false);
    expect((await loadDataset()).source).toBe('demo');
  });

  it('accepts the current publishable-key name and refuses a secret key', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    expect(isSupabaseConfigured()).toBe(true);
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_secret_test';
    expect(isSupabaseConfigured()).toBe(false);
  });

  it('queues submissions locally instead of throwing when unconfigured', async () => {
    const hash = 'a'.repeat(64);
    expect(await submitQueueReport({ clinicId: 'clinic-1', band: 'SHORT', deviceTokenHash: hash }))
      .toMatchObject({ ok: false, queued: true });
    expect(await submitClosureFlag({ clinicId: 'clinic-1', deviceTokenHash: hash }))
      .toMatchObject({ ok: false, queued: true });
  });

  it('rejects invalid input finally, so the offline queue cannot loop', async () => {
    // @ts-expect-error deliberately invalid band
    expect(await submitQueueReport({ clinicId: 'clinic-1', band: 'NOPE' }))
      .toMatchObject({ ok: false, queued: false });
  });
});

describe('security helpers', () => {
  it('clamps timestamps to server now +/- 10 minutes', () => {
    const now = new Date('2026-12-15T12:00:00Z');
    expect(clampTimestamp('2027-01-01T00:00:00Z', now).toISOString()).toBe('2026-12-15T12:10:00.000Z');
    expect(clampTimestamp('2020-01-01T00:00:00Z', now).toISOString()).toBe('2026-12-15T11:50:00.000Z');
    expect(clampTimestamp('not a date', now).toISOString()).toBe(now.toISOString());
  });

  it('validates bands and hashes', async () => {
    expect(validateBand('VERY_LONG')).toBe('VERY_LONG');
    expect(validateBand('SEED')).toBeNull();
    const hash = await sha256Hex('clinic-compass');
    expect(isDeviceTokenHash(hash)).toBe(true);
    expect(isDeviceTokenHash('xyz')).toBe(false);
  });
});
