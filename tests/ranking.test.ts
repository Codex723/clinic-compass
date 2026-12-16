import { describe, expect, it } from 'vitest';
import { openState, queueState, rankClinics, reportWeight } from '../src/lib/ranking';
import { demoDataset } from '../src/lib/seed';
import type { QueueReport } from '../src/lib/types';
const now=new Date('2026-12-15T18:00:00Z'); // 19:00 Lagos
const rep=(band:QueueReport['band'],age:number,clinicId='clinic-1'):QueueReport=>({id:crypto.randomUUID(),clinicId,band,reportedAt:new Date(now.getTime()-age*60000).toISOString(),receivedAt:now.toISOString(),source:'LIVE'});
describe('queue decay',()=>{
 it('halves after 45 minutes',()=>expect(reportWeight(rep('SHORT',45),now)).toBeCloseTo(.5));
 it('fresh report wins conflicts',()=>expect(queueState([rep('VERY_LONG',180),rep('SHORT',2)],now).band).toBe('SHORT'));
 it('never guesses unknown or stale',()=>{expect(queueState([],now).band).toBe('UNKNOWN');expect(queueState([rep('SHORT',241)],now).band).toBe('UNKNOWN')});
});
describe('open now Africa/Lagos',()=>{
 const d=demoDataset(now);
 it('24 hour clinic open',()=>expect(openState(d.clinics[0],now).open).toBe(true));
 it('closing soon within 45m',()=>{const c={...d.clinics[2],hours:d.clinics[2].hours.map(h=>({...h,opensAt:'08:00',closesAt:'19:30'}))};expect(openState(c,now).closingSoon).toBe(true)});
 it('overnight wrap-around',()=>{const c={...d.clinics[2],hours:d.clinics[2].hours.map(h=>({...h,opensAt:'20:00',closesAt:'04:00'}))};expect(openState(c,new Date('2026-12-15T01:00:00Z')).open).toBe(true)});
 it('at least five demo clinics open at any sampled hour',()=>{for(let h=0;h<24;h++){const t=new Date(Date.UTC(2026,11,15,h));expect(d.clinics.filter(c=>openState(c,t).open).length).toBeGreaterThanOrEqual(5)}});
});
describe('ranking',()=>{
 it('ranks open short queue and explains it',()=>{const d=demoDataset(now);const r=rankClinics(d.clinics,d.reports,now,d.areas[0]);expect(r[0].open.open).toBe(true);expect(r[0].reason.length).toBeGreaterThan(10)});
 it('a very long report can move ranking',()=>{const d=demoDataset(now);const before=rankClinics([d.clinics[0],d.clinics[3]],d.reports,now,d.areas[0]);const after=rankClinics([d.clinics[0],d.clinics[3]],[...d.reports,rep('VERY_LONG',0),rep('VERY_LONG',1)],now,d.areas[0]);expect(after.find(x=>x.clinic.id==='clinic-1')!.tripCost).toBeGreaterThan(before.find(x=>x.clinic.id==='clinic-1')!.tripCost)});
 it('seed is labelled fictional scale',()=>{const d=demoDataset(now);expect(d.clinics).toHaveLength(18);expect(d.areas).toHaveLength(6);expect(d.clinics.every(c=>c.isDemo&&c.name.includes('Demo'))).toBe(true)});
});
