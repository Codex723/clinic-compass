import { describe, expect, it } from 'vitest';
import { buildDataset, isSecretLikeKey, loadAmplify, submitAmplify, type RawDataset } from '../src/lib/backend-core';
import { rateLockExpiry, rateLockId } from '../amplify/functions/report-guard/guard-core';

const hours = (id = 'clinic-1') => Array.from({ length: 7 }, (_, day_of_week) =>
  ({ clinic_id: id, day_of_week, opens_at: '08:00', closes_at: '20:00', is_closed: false }));
const raw = (over: Partial<RawDataset> = {}): RawDataset => ({
  areas: [{ id: 'wuse', name: 'Wuse', lat: 9.07, lng: 7.47, sort_order: 1 }],
  clinics: [{ id: 'clinic-1', slug: 'demo-one', name: 'Demo One', area_id: 'wuse',
    services: ['GENERAL', 'GENERAL'], address: 'A street', landmark: 'A gate',
    lat: 9.07, lng: 7.47, is_demo: true, temp_closed_until: null }],
  hours: hours(),
  reports: [{ id: 'r1', clinic_id: 'clinic-1', band: 'SHORT', source: 'SEED',
    reported_at: '2026-12-16T10:00:00Z', received_at: '2026-12-16T10:00:00Z' }],
  closures: [],
  ...over,
});

describe('backend row validation', () => {
  it('keeps labelled demo data and dedupes services', () => {
    const d = buildDataset(raw(), 'supabase');
    expect(d?.clinics[0].isDemo).toBe(true);
    expect(d?.clinics[0].services).toEqual(['GENERAL']);
    expect(d?.reports).toHaveLength(1);
  });
  it('a bad timestamp is dropped, never turned into a fresh report', () => {
    const d = buildDataset(raw({ reports: [
      { id: 'bad', clinic_id: 'clinic-1', band: 'SHORT', source: 'LIVE', reported_at: 'not a date' },
      { id: 'bad2', clinic_id: 'clinic-1', band: 'SHORT', source: 'HACKED', reported_at: '2026-12-16T10:00:00Z' },
    ] }), 'supabase');
    expect(d?.reports).toEqual([]);
  });
  it('a missing demo flag, partial week or unknown area fails closed', () => {
    expect(buildDataset(raw({ clinics: [{ ...raw().clinics[0], is_demo: undefined }] }), 'supabase')).toBeNull();
    expect(buildDataset(raw({ hours: hours().slice(0, 6) }), 'supabase')).toBeNull();
    expect(buildDataset(raw({ clinics: [{ ...raw().clinics[0], area_id: 'nowhere' }] }), 'supabase')).toBeNull();
    expect(buildDataset(raw({ clinics: [{ ...raw().clinics[0], lat: 999 }] }), 'supabase')).toBeNull();
  });
  it('refuses secret and service role keys', () => {
    const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`;
    expect(isSecretLikeKey('sb_secret_test')).toBe(true);
    expect(isSecretLikeKey(jwt('service_role'))).toBe(true);
    expect(isSecretLikeKey(jwt('anon'))).toBe(false);
    expect(isSecretLikeKey('sb_publishable_test')).toBe(false);
  });
});

describe('amplify adapter (fake fetch, no AWS)', () => {
  const json = (data: unknown) => new Response(JSON.stringify({ data }),
    { headers: { 'Content-Type': 'application/json' } });
  it('loads and validates a full dataset', async () => {
    const fetchFn = async (_u: unknown, init: { body: string }) => {
      const { query } = JSON.parse(init.body);
      if (query.includes('listAreas')) return json({ listAreas: { items: [
        { id: 'wuse', name: 'Wuse', lat: 9.07, lng: 7.47, sortOrder: 1 }], nextToken: null } });
      if (query.includes('listClinics')) return json({ listClinics: { items: [
        { id: 'clinic-1', slug: 'demo-one', name: 'Demo One', areaId: 'wuse', services: ['GENERAL'],
          address: 'A street', landmark: 'A gate', lat: 9.07, lng: 7.47, isDemo: true,
          tempClosedUntil: null }], nextToken: null } });
      if (query.includes('listOpeningHours')) return json({ listOpeningHours: { items:
        hours().map((h) => ({ clinicId: h.clinic_id, dayOfWeek: h.day_of_week, opensAt: h.opens_at,
          closesAt: h.closes_at, isClosed: false })), nextToken: null } });
      return json({ recentSignals: JSON.stringify({ reports: [
        { id: 'r1', clinicId: 'clinic-1', band: 'LONG', source: 'SEED',
          reportedAt: '2026-12-16T10:00:00Z', receivedAt: '2026-12-16T10:00:00Z' }], closures: [] }) });
    };
    const d = await loadAmplify({ url: 'https://example.amazonaws.com/graphql', apiKey: 'public',
      fetchFn: fetchFn as typeof fetch });
    expect(d?.source).toBe('amplify');
    expect(d?.clinics[0].isDemo).toBe(true);
    expect(d?.reports[0].band).toBe('LONG');
  });
  it('guard verdicts are final, outages stay queued', async () => {
    const config = (result: unknown) => ({ url: 'https://example.amazonaws.com/graphql', apiKey: 'public',
      fetchFn: (async () => json({ submitQueueReport: result })) as typeof fetch });
    expect(await submitAmplify(config({ ok: true, code: 'accepted' }), 'queue', {}))
      .toMatchObject({ ok: true, queued: false });
    expect(await submitAmplify(config({ ok: false, code: 'rate_limited' }), 'queue', {}))
      .toMatchObject({ ok: false, queued: false, code: 'rate_limited' });
    expect(await submitAmplify(config({ ok: false, code: 'unavailable' }), 'queue', {}))
      .toMatchObject({ ok: false, queued: true });
  });
  it('rate locks are per device, clinic and kind', () => {
    expect(rateLockId('queue', 'clinic-1', 'a'.repeat(64))).not.toBe(rateLockId('closure', 'clinic-1', 'a'.repeat(64)));
    const now = new Date('2026-12-16T12:00:00Z');
    expect(rateLockExpiry('queue', now) - now.getTime() / 1000).toBe(1800);
    expect(rateLockExpiry('closure', now) - now.getTime() / 1000).toBe(10800);
  });
});
