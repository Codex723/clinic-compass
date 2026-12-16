import type { Band, Clinic, ClosureFlag, QueueReport } from './types';
export const BAND_VALUE:Record<Band,number>={SHORT:1,MODERATE:2,LONG:3,VERY_LONG:4};
export const BAND_LABEL:Record<Band|'UNKNOWN',string>={SHORT:'Short',MODERATE:'Moderate',LONG:'Long',VERY_LONG:'Very long',UNKNOWN:'Queue unknown'};
export const HALF_LIFE_MIN=45, REPORT_WINDOW_MIN=240;
export function lagosParts(now:Date){const p=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Lagos',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);const g=(t:string)=>p.find(x=>x.type===t)?.value??'';const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];return{day:days.indexOf(g('weekday')),minutes:Number(g('hour'))*60+Number(g('minute'))};}
const mins=(s:string)=>{const[a,b]=s.split(':').map(Number);return a*60+b};
export interface OpenState{open:boolean;closingSoon:boolean;closesAt?:string;opensAt?:string;label:string}
export function openState(clinic:Clinic,now=new Date()):OpenState{
 if(clinic.tempClosedUntil&&new Date(clinic.tempClosedUntil)>now)return{open:false,closingSoon:false,label:'Temporarily closed'};
 const{day,minutes}=lagosParts(now);const today=clinic.hours.find(h=>h.dayOfWeek===day);const yest=clinic.hours.find(h=>h.dayOfWeek===(day+6)%7);
 const finish=(closesAt:string,left:number):OpenState=>({open:true,closingSoon:left<=45,closesAt,label:left<=45?`Closing soon · ${closesAt}`:`Open to ${closesAt}`});
 if(today&&!today.isClosed){const o=mins(today.opensAt),c=mins(today.closesAt);
  if(o===c)return{open:true,closingSoon:false,label:'Open 24 hours'};
  if(c>o&&minutes>=o&&minutes<c)return finish(today.closesAt,c-minutes);
  if(c<o&&minutes>=o)return finish(today.closesAt,1440-minutes+c);}
 if(yest&&!yest.isClosed){const o=mins(yest.opensAt),c=mins(yest.closesAt);if(c<o&&minutes<c)return finish(yest.closesAt,c-minutes);}
 return{open:false,closingSoon:false,opensAt:today&&!today.isClosed?today.opensAt:undefined,label:today&&!today.isClosed?`Opens ${today.opensAt}`:'Closed today'};
}
export function haversineKm(a:{lat:number;lng:number},b:{lat:number;lng:number}){const R=6371,d=(x:number)=>x*Math.PI/180;const x=Math.sin(d(b.lat-a.lat)/2)**2+Math.cos(d(a.lat))*Math.cos(d(b.lat))*Math.sin(d(b.lng-a.lng)/2)**2;return 2*R*Math.asin(Math.sqrt(x));}
export const reportWeight=(r:QueueReport,now:Date)=>0.5**(((now.getTime()-new Date(r.reportedAt).getTime())/60000)/HALF_LIFE_MIN);
export interface QueueState{band:Band|'UNKNOWN';score:number|null;confidence:number;latest?:QueueReport;count:number}
export function queueState(reports:QueueReport[],now=new Date()):QueueState{
 const fresh=reports.filter(r=>{const age=(now.getTime()-new Date(r.reportedAt).getTime())/60000;return age>=-10&&age<=REPORT_WINDOW_MIN}).sort((a,b)=>+new Date(b.reportedAt)-+new Date(a.reportedAt));
 if(!fresh.length)return{band:'UNKNOWN',score:null,confidence:0,count:0};
 let w=0,s=0;for(const r of fresh){const x=reportWeight(r,now);w+=x;s+=x*BAND_VALUE[r.band];}
 const score=s/w;const bands:Band[]=['SHORT','MODERATE','LONG','VERY_LONG'];
 return{band:bands[Math.min(3,Math.max(0,Math.round(score)-1))],score,confidence:Math.min(1,w/2),latest:fresh[0],count:fresh.length};
}
export function ageLabel(iso?:string,now=new Date()){if(!iso)return'no fresh report';const m=Math.max(0,Math.round((now.getTime()-new Date(iso).getTime())/60000));return m<1?'just now':m<60?`${m} min ago`:`${Math.floor(m/60)}h ${m%60}m ago`;}
export interface Ranked{clinic:Clinic;distanceKm:number;queue:QueueState;open:OpenState;tripCost:number;reason:string;reportedClosed:number}
export function rankClinics(clinics:Clinic[],reports:QueueReport[],now=new Date(),origin={lat:9.106,lng:7.405},closures:ClosureFlag[]=[]):Ranked[]{
 return clinics.map(clinic=>{
  const q=queueState(reports.filter(r=>r.clinicId===clinic.id),now),o=openState(clinic,now),distanceKm=haversineKm(origin,clinic);
  const recentClosures=closures.filter(c=>c.clinicId===clinic.id&&now.getTime()-new Date(c.reportedAt).getTime()<=3*3600e3);
  const distinct=new Set(recentClosures.map(c=>c.deviceTokenHash||c.id)).size;
  const tripCost=distanceKm+(q.score??2.5)*1.6+(o.closingSoon?3:0)+(q.confidence<0.3?0.5:0)+(distinct>=2?10:0)+(!o.open?100:0);
  const near=distanceKm<2?'Close to you':distanceKm<6?'A short trip':'Farther away';
  const reason=!o.open?`${o.label} · ${q.band==='UNKNOWN'?'queue unknown':`${BAND_LABEL[q.band].toLowerCase()} queue, reported ${ageLabel(q.latest?.reportedAt,now)}`}`:distinct>=2?'Two people reported this closed recently':o.closingSoon?`${near}, but closing within 45 minutes`:q.band==='UNKNOWN'?`${near} · queue unknown, so we do not guess`:`${near} · ${BAND_LABEL[q.band].toLowerCase()} queue, reported ${ageLabel(q.latest?.reportedAt,now)}`;
  return{clinic,distanceKm,queue:q,open:o,tripCost,reason,reportedClosed:distinct};
 }).sort((a,b)=>a.tripCost-b.tripCost||a.distanceKm-b.distanceKm);
}
