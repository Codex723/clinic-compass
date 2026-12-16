export type Service='GENERAL'|'CHILD'|'MATERNAL'|'DENTAL'|'PHARMACY'|'LAB';
export type Band='SHORT'|'MODERATE'|'LONG'|'VERY_LONG';
export interface Area{id:string;name:string;lat:number;lng:number;sortOrder:number}
export interface Hours{dayOfWeek:number;opensAt:string;closesAt:string;isClosed:boolean}
export interface Clinic{id:string;slug:string;name:string;areaId:string;services:Service[];address:string;landmark:string;phone?:string;lat:number;lng:number;isDemo:boolean;tempClosedUntil?:string;hours:Hours[]}
export interface QueueReport{id:string;clinicId:string;band:Band;reportedAt:string;receivedAt:string;source:'LIVE'|'OFFLINE_SYNC'|'SEED';deviceTokenHash?:string}
export interface ClosureFlag{id:string;clinicId:string;reportedAt:string;deviceTokenHash?:string}
export interface Dataset{areas:Area[];clinics:Clinic[];reports:QueueReport[];closures:ClosureFlag[];source:'supabase'|'amplify'|'demo';savedAt:string}
export const SERVICES:{id:Service;label:string}[]=[{id:'GENERAL',label:'General'},{id:'CHILD',label:'Child health'},{id:'MATERNAL',label:'Maternal'},{id:'DENTAL',label:'Dental'},{id:'PHARMACY',label:'Pharmacy'},{id:'LAB',label:'Lab tests'}];
export const serviceLabel=(s:Service)=>SERVICES.find(x=>x.id===s)?.label??s;
