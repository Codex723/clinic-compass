import type { Area, Band, Clinic, Dataset, Hours, QueueReport, Service } from './types';
export const AREAS:Area[]=[
 {id:'gwarinpa',name:'Gwarinpa',lat:9.106,lng:7.405,sortOrder:1},{id:'kubwa',name:'Kubwa',lat:9.165,lng:7.325,sortOrder:2},
 {id:'nyanya',name:'Nyanya',lat:9.027,lng:7.568,sortOrder:3},{id:'wuse',name:'Wuse',lat:9.068,lng:7.47,sortOrder:4},
 {id:'garki',name:'Garki',lat:9.033,lng:7.491,sortOrder:5},{id:'lugbe',name:'Lugbe',lat:8.98,lng:7.37,sortOrder:6}];
const hours=(o:string,c:string):Hours[]=>Array.from({length:7},(_,dayOfWeek)=>({dayOfWeek,opensAt:o,closesAt:c,isClosed:false}));
type Row=[string,string,string,Service[],string,string,string,string,number,number,string?];
// slug,name,area,services,address,landmark,opens,closes,lat,lng,phone — all fictional demo facilities
const ROWS:Row[]=[
['gwarinpa-community-demo','Gwarinpa Community Clinic — Demo','gwarinpa',['GENERAL','CHILD','LAB'],'3rd Avenue, Gwarinpa','Beside the big mosque, second gate after the junction','00:00','00:00',9.109,7.409,'+234 800 000 0101'],
['sunrise-family-demo','Sunrise Family Clinic — Demo','gwarinpa',['GENERAL','CHILD','MATERNAL'],'1st Avenue, Gwarinpa','Opposite the blue water tank, before the filling station','07:00','23:00',9.098,7.392],
['gwarinpa-dental-demo','Gwarinpa Dental Room — Demo','gwarinpa',['DENTAL','GENERAL'],'5th Avenue, Gwarinpa','Above the pharmacy at the estate gate','08:00','20:00',9.114,7.418],
['kubwa-night-demo','Kubwa Night Clinic — Demo','kubwa',['GENERAL','CHILD','PHARMACY'],'Phase 2, Kubwa','Two streets after the main market entrance','00:00','00:00',9.168,7.329,'+234 800 000 0102'],
['kubwa-maternal-demo','Kubwa Maternal Centre — Demo','kubwa',['MATERNAL','CHILD','LAB'],'Phase 3, Kubwa','Next to the yellow school fence','07:00','22:00',9.158,7.314],
['kubwa-lab-demo','Kubwa Quick Lab — Demo','kubwa',['LAB','PHARMACY'],'Arab Road, Kubwa','Ground floor, beside the bus stop kiosk','08:00','21:00',9.172,7.338],
['nyanya-community-demo','Nyanya Community Clinic — Demo','nyanya',['GENERAL','CHILD','MATERNAL'],'Nyanya Phase 1','After the bridge, first turning by the mango tree','00:00','00:00',9.03,7.572,'+234 800 000 0103'],
['nyanya-pharmacy-demo','Nyanya Care Pharmacy — Demo','nyanya',['PHARMACY','GENERAL'],'Nyanya Market Road','Facing the market car park','07:00','23:00',9.021,7.559],
['nyanya-dental-demo','Nyanya Dental Point — Demo','nyanya',['DENTAL','LAB'],'Nyanya Phase 4','Beside the community hall steps','09:00','19:00',9.036,7.581],
['wuse-central-demo','Wuse Central Clinic — Demo','wuse',['GENERAL','LAB','PHARMACY'],'Zone 4, Wuse','Behind the post office, green gate','00:00','00:00',9.07,7.473,'+234 800 000 0104'],
['wuse-child-demo','Wuse Child Health — Demo','wuse',['CHILD','GENERAL'],'Zone 2, Wuse','Corner house with the lime-green sign','07:00','22:00',9.062,7.461],
['wuse-maternal-demo','Wuse Maternal Clinic — Demo','wuse',['MATERNAL','LAB'],'Zone 5, Wuse','Next to the small garden and taxi rank','08:00','21:00',9.077,7.482],
['garki-night-demo','Garki Night Clinic — Demo','garki',['GENERAL','CHILD','LAB'],'Area 3, Garki','Opposite the football pitch entrance','00:00','00:00',9.036,7.494,'+234 800 000 0105'],
['garki-dental-demo','Garki Dental Studio — Demo','garki',['DENTAL','GENERAL'],'Area 8, Garki','First floor above the bookshop','08:00','20:00',9.027,7.484],
['garki-pharmacy-demo','Garki Care Pharmacy — Demo','garki',['PHARMACY','LAB'],'Area 1, Garki','Beside the roundabout newspaper stand','07:00','23:00',9.041,7.5],
['lugbe-community-demo','Lugbe Community Clinic — Demo','lugbe',['GENERAL','MATERNAL','CHILD'],'Federal Housing, Lugbe','Second street after the primary school','00:00','00:00',8.983,7.374,'+234 800 000 0106'],
['lugbe-lab-demo','Lugbe Lab and Care — Demo','lugbe',['LAB','GENERAL','PHARMACY'],'Airport Road side, Lugbe','By the pedestrian bridge stairs','07:00','22:00',8.973,7.361],
['lugbe-dental-demo','Lugbe Dental Room — Demo','lugbe',['DENTAL','CHILD'],'Lugbe Phase 2','Next to the bakery with the red awning','09:00','20:00',8.989,7.383]];
export const CLINICS:Clinic[]=ROWS.map(([slug,name,areaId,services,address,landmark,o,c,lat,lng,phone],i)=>({id:`clinic-${i+1}`,slug,name,areaId,services,address,landmark,lat,lng,phone,isDemo:true,hours:hours(o,c)}));
const PATTERNS:([Band,number][]|null)[]=[
[['SHORT',6],['SHORT',38],['MODERATE',120]],[['MODERATE',18],['MODERATE',80]],[['LONG',25]],
[['MODERATE',12],['SHORT',95]],[['SHORT',44]],null,
[['LONG',9],['MODERATE',70]],[['SHORT',20]],[['MODERATE',180]],
[['SHORT',15],['SHORT',60]],[['VERY_LONG',11],['LONG',75]],null,
[['MODERATE',7],['MODERATE',55]],[['SHORT',130]],[['LONG',30]],
[['SHORT',10],['MODERATE',100]],null,[['MODERATE',48]]];
export function demoDataset(now=new Date()):Dataset{
 const reports:QueueReport[]=[];
 PATTERNS.forEach((p,i)=>p?.forEach(([band,age],j)=>{const t=new Date(now.getTime()-age*60000).toISOString();reports.push({id:`seed-${i+1}-${j+1}`,clinicId:`clinic-${i+1}`,band,reportedAt:t,receivedAt:t,source:'SEED'});}));
 return{areas:AREAS,clinics:CLINICS,reports,closures:[],source:'demo',savedAt:now.toISOString()};
}
