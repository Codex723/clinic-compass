import { describe, expect, it } from 'vitest';
import {
  clampTimestamp, isRateLimited, projectClosure, projectReport,
  rateWindowMinutes, serverSource, signalWindow, validateArgs,
} from '../amplify/functions/report-guard/guard-core';

const hash = 'a'.repeat(64);
const now = new Date('2026-12-16T12:00:00Z');

describe('amplify report guard (pure core, no AWS)', () => {
  it('validates clinic, band and device hash', () => {
    expect(validateArgs({ clinicId: 'clinic-1', band: 'SHORT', deviceTokenHash: hash }, 'queue')).toBeNull();
    expect(validateArgs({ clinicId: 'clinic-1', band: 'SEED', deviceTokenHash: hash }, 'queue')).toBe('invalid_band');
    expect(validateArgs({ clinicId: '', band: 'SHORT', deviceTokenHash: hash }, 'queue')).toBe('unknown_clinic');
    expect(validateArgs({ clinicId: 'clinic-1', deviceTokenHash: 'nope' }, 'closure')).toBe('invalid_device');
  });
  it('clamps timestamps and sets source server-side only', () => {
    expect(clampTimestamp('2027-01-01T00:00:00Z', now).toISOString()).toBe('2026-12-16T12:10:00.000Z');
    expect(clampTimestamp('2020-01-01T00:00:00Z', now).toISOString()).toBe('2026-12-16T11:50:00.000Z');
    expect(serverSource(true)).toBe('OFFLINE_SYNC');
    expect(serverSource('SEED')).toBe('LIVE');
  });
  it('rate limits 1/device/clinic/30m queue, 3h closure', () => {
    expect(rateWindowMinutes('queue')).toBe(30);
    expect(rateWindowMinutes('closure')).toBe(180);
    expect(isRateLimited(['2026-12-16T11:45:00Z'], now, 30)).toBe(true);
    expect(isRateLimited(['2026-12-16T11:29:00Z'], now, 30)).toBe(false);
    expect(isRateLimited(['2026-12-16T10:00:00Z'], now, 180)).toBe(true);
  });
  it('signal windows match Supabase views incl. +10m upper bound', () => {
    expect(signalWindow('queue', now)).toEqual({ since: '2026-12-16T08:00:00.000Z', until: '2026-12-16T12:10:00.000Z' });
    expect(signalWindow('closure', now).since).toBe('2026-12-16T09:00:00.000Z');
  });
  it('projections never leak device hashes and drop bad rows', () => {
    const r = projectReport({ id: '1', clinicId: 'clinic-1', band: 'LONG', source: 'SEED', reportedAt: 'x', receivedAt: 'y', deviceTokenHash: hash });
    expect(r).not.toHaveProperty('deviceTokenHash');
    expect(projectReport({ band: 'LONG', source: 'HACKED' })).toBeNull();
    expect(projectClosure({ id: '2', clinicId: 'c', reportedAt: 'x', deviceTokenHash: hash }))
      .toEqual({ id: '2', clinicId: 'c', reportedAt: 'x' });
  });
});
