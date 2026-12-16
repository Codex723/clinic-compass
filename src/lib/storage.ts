export interface Slip{id:string;code:string;clinicSlug:string;clinicName:string;area:string;service:string;landmark:string;createdAt:string;payload:string}
const DB='clinic-compass',V=1;
function open():Promise<IDBDatabase>{return new Promise((res,rej)=>{const r=indexedDB.open(DB,V);r.onupgradeneeded=()=>{['slips','pending','reports'].forEach(s=>{if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:'id'})})};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function tx<T>(store:string,mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{const db=await open();return new Promise((res,rej)=>{const q=fn(db.transaction(store,mode).objectStore(store));q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
export async function idbPut(store:string,value:unknown){try{await tx(store,'readwrite',s=>s.put(value))}catch{const k=`cc-${store}`;const a=JSON.parse(localStorage.getItem(k)||'[]');a.push(value);localStorage.setItem(k,JSON.stringify(a))}}
export async function idbAll<T>(store:string):Promise<T[]>{try{return await tx(store,'readonly',s=>s.getAll()) as T[]}catch{return JSON.parse(localStorage.getItem(`cc-${store}`)||'[]')}}
export async function idbClear(store:string){try{await tx(store,'readwrite',s=>s.clear())}catch{localStorage.removeItem(`cc-${store}`)}}
export function deviceToken(){let t=localStorage.getItem('cc-device');if(!t){t=crypto.randomUUID()+crypto.randomUUID();localStorage.setItem('cc-device',t)}return t}
export async function deviceHash(){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(deviceToken()));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
export async function idbDelete(store:string,id:string){try{await tx(store,'readwrite',s=>s.delete(id))}catch{const k=`cc-${store}`;const a=JSON.parse(localStorage.getItem(k)||'[]') as {id?:string}[];localStorage.setItem(k,JSON.stringify(a.filter(x=>x.id!==id)))}}
