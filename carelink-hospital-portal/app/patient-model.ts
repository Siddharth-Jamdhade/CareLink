import {dashboardField} from './verification';
import {cloudPatientData} from './deletion';
import {patientVisits,sectionFields,reviewed} from './record-model';
const DAY=86400000;
function day(value:any){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const n=Date.parse(value+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value?n:null;}
const text=(v:any)=>typeof v==='string'||typeof v==='number'?String(v):'';
export function pregnancyDating(p:any,now=new Date()){
 const today=Date.parse(now.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})),edd=day(p.edd),registration=day(p.registered);
 let elapsed:number|null=null,source='Not recorded',estimatedDueDate=edd===null?null:new Date(edd).toISOString().slice(0,10);
 if(edd!==null){elapsed=280+Math.floor((today-edd)/DAY);source='Hospital-recorded EDD';}
 else if(registration!==null&&Number.isFinite(Number(p.ga))&&p.ga!==''&&p.ga!==null&&Number(p.ga)>=0&&Number(p.ga)<=45){elapsed=Math.floor(Number(p.ga)*7)+Math.floor((today-registration)/DAY);source='Estimated from gestational age at registration';estimatedDueDate=new Date(registration+(280-Math.floor(Number(p.ga)*7))*DAY).toISOString().slice(0,10);}
 const valid=elapsed!==null&&elapsed>=0&&elapsed<=315;
 return {edd:estimatedDueDate,recordedEdd:edd!==null,source,weeks:valid?Math.floor(elapsed!/7):null,days:valid?elapsed!%7:null,trimester:valid?(elapsed!<98?1:elapsed!<196?2:3):null,progress:valid?Math.min(100,Math.round(elapsed!/280*100)):null,daysToDue:estimatedDueDate?Math.ceil((Date.parse(estimatedDueDate)-today)/DAY):null};
}
// Explicit patient projection: never return password hashes, salts, trash internals,
// staff review queues, retrieval prompts or the hospital patient directory.
export function patientView(raw:any,now=new Date()){
 const p=cloudPatientData(raw),visits=patientVisits(p);
 const fields=(section:string)=>sectionFields(p,section).filter((f:any)=>dashboardField(f.doc,f)).map((f:any)=>({id:f.id,key:f.key,name:f.name,value:text(f.value),unit:text(f.unit),date:f.date,status:f.status,reviewed:reviewed(f),documentId:f.doc.id}));
 const history=visits.map(v=>({id:v.id,number:v.number,date:v.date,provider:v.provider,facility:v.facility,status:v.status,
  fields:v.fields.map((f:any)=>({id:f.id,name:f.name,key:f.key,value:text(f.value),unit:text(f.unit),status:f.status,reviewed:reviewed(f),documentId:f.doc.id})),
  notes:v.notes.map((n:any)=>({id:n.id,date:n.date,text:n.text,author:n.author,type:n.type})),
  documents:v.documents.map((d:any)=>({id:d.id,name:d.name,category:d.category,mime:d.mime}))}));
 const appointments:any[]=[];
 for(const v of visits){for(const f of v.fields){if(/next_?appointment|follow_?up_?date|next_?visit/i.test(f.key||''))appointments.push({id:f.id,date:text(f.value),facility:v.facility,provider:v.provider,reviewed:reviewed(f),documentId:f.doc.id});}
  for(const n of v.notes){const f=n.structured_form;const next=f?.next_appointment||f?.follow_up_date;if(next)appointments.push({id:n.id,date:next,facility:f.facility||v.facility,time:f.appointment_time||null,provider:n.author,reviewed:n.type==='Clinician entered'||n.type?.startsWith('Doctor-reviewed'),noteId:n.id});}}
 for(const a of p.appointments||[])appointments.push({id:a.id,date:a.date,time:a.time,facility:a.facility||a.hospital,provider:a.provider||a.doctor,reviewed:true});
 const attendedDates=new Set((p.notes||[]).filter((note:any)=>note.structured_form?.attended===true)
  .map((note:any)=>note.type==='auto_attendance'?note.structured_form.matched_appointment:note.structured_form.next_appointment));
 for(const appointment of appointments)appointment.attended=attendedDates.has(appointment.date);
 const plans:any[]=[];
 for(const v of visits)for(const n of v.notes){const f=n.structured_form;if(!f)continue;for(const key of ['plan','advice','treatment','medications','documented_medications','tests_followups','prescription','diet_plan','diet','next_steps'])if(f[key])plans.push({id:n.id+'-'+key,title:key.replaceAll('_',' '),value:text(f[key]),date:n.date,source:n.type||'Recorded care note',reviewed:n.type==='Clinician entered'||n.type?.startsWith('Doctor-reviewed')||false});}
 if(p.carePlan)plans.push({id:'care-plan',title:'Care plan',value:text(p.carePlan),source:'Hospital record',reviewed:true});
 if(p.dietPlan)plans.push({id:'diet-plan',title:'Diet plan',value:text(p.dietPlan),source:'Hospital record',reviewed:true});
 return {id:p.id,name:p.name,username:p.username,age:p.age,weight:p.weight,blood:p.blood,address:p.address,gpl:p.gpl,registered:p.registered,photo:typeof p.photo==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(p.photo)?p.photo:null,mobile:p.mobile,
  clinician:p.clinician||p.assignedClinician||null,emergencyName:p.emergencyName,emergencyPhone:p.emergencyPhone,carePhone:p.carePhone,
  dating:pregnancyDating(p,now),visits:history,appointments,plans,supplements:fields('supplements'),immunisation:fields('immunisation'),laboratory:fields('laboratory'),ultrasound:fields('ultrasound'),
  documents:(p.documents||[]).map((d:any)=>({id:d.id,name:d.name,category:d.category,date:d.date,mime:d.mime})),syncedAt:now.toISOString()};
}
