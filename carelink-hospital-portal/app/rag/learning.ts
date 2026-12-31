import {dangerSigns} from './policy';
import {visitFingerprint} from './visit-policy';
import {z} from 'zod';

// Doctor-selected instructions are separate from the confidential case narrative.
export const guideSchema=z.union([
 z.enum(['fields','source','timing','units','followup']),
 z.object({answer:z.string().trim().min(8).max(320).regex(/^[\p{L}\p{M} ,.!?()'’-]+$/u),confirmed:z.literal(true)}).strict()
]).default('fields');
export function privateAnswer(guide:z.infer<typeof guideSchema>,patient:any,notes:string[]=[]){
 if(typeof guide==='string')return false;
 const answer=normal(guide.answer);
 const names=normal(patient.name).split(/\s+/).filter(s=>s.length>=3);
 return [...names,patient.username,...notes].some(t=>normal(t).length>=3&&answer.includes(normal(t)))||
  /\b(?:prescribe|dosage|diagnose|diagnosis|milligrams|mg|mcg|tablet|tablets|capsules|inject|injection|phone|mobile|address|aadhaar|abha)\b/i.test(answer);
}
const guides={
 fields:'Check the fields used in the reviewed example. Leave anything undocumented blank.',
 source:'Check each entry against its original source and record any discrepancies.',
 timing:'Record when the concern began, its duration and any documented changes.',
 units:'Check the test name, value, unit and report date against the original report.',
 followup:'Check the recorded follow-up instructions and the next appointment date.'
};
export const patternModel='carelink-reviewed-v2';
export const normal=(s:unknown)=>String(s??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const stable=(xs:string[])=>[...new Set(xs.filter(Boolean))].sort();
export function entryPattern(input:any){
 return [input.trimester,input.gestational_week,normal(input.chief_complaint),
  stable((input.symptoms||[]).map(normal)),['bp','pulse','weight'].filter(k=>normal(input.vitals?.[k]))];
}
export function changedRequest(original:any,edited:any){
 return JSON.stringify(entryPattern(original))!==JSON.stringify(entryPattern(edited));
}
export function visitWarnings(input:any){
 const facts=input.facts||[];
 const signs=dangerSigns({chief_complaint:facts.map((f:any)=>f.value).join(' ; ')});
 for(const f of facts)if(/(?:\bbp\b|blood[ _-]*pressure)/i.test(f.key+' '+f.name)){
  const bp=f.value.match(/\d{2,3}\s*\/\s*\d{2,3}/)?.[0];
  signs.push(...dangerSigns({vitals:{bp}}));
 }
 return stable(signs);
}
export function visitRestricted(input:any){
 return !input.facts?.length||input.date_conflict||input.facts.length!==input.total_fields||
  input.facts.some((f:any)=>/diagnos|prescri|medication|treatment|dosage/i.test(f.key+' '+f.name));
}
export async function patternId(kind:'visit'|'entry',input:any){
 const fields=kind==='entry'?entryPattern(input):input.facts.map((f:any)=>
   JSON.stringify([f.key,f.name,f.value,f.unit].map(normal))).sort();
 return 'verified-v2-'+kind+'-'+await visitFingerprint({fingerprint_data:fields});
}
function reviewedFields(form:any){
 const fields=['gestational_week','trimester','chief_complaint','symptoms','observations','tests_followups','next_appointment']
  .filter(k=>normal(form[k]));
 return [...fields,...['bp','pulse','weight'].filter(k=>normal(form.vitals?.[k])).map(k=>'vitals.'+k)];
}
function visitFields(fields:any[]){
 const groups=['history','laboratory','ultrasound','supplements','immunisation'];
 return stable(fields.filter(f=>groups.includes(f.section)&&normal(f.value)).map(f=>f.section));
}
export async function templateFor(data:any){
 const visit=data.kind==='upload_visit', input=data.input, form=data.verified_form;
 if(visit){
  if(data.review?.decision!=='VERIFY'||data.review?.role!=='doctor'||!data.published_fields||
    visitRestricted(input)||visitWarnings(input).length||data.result?.mandatory_review||data.result?.warnings?.length)return null;
  const corrected={facts:data.published_fields};
  if(visitWarnings(corrected).length)return null;
 }else if(!form||!normal(input?.chief_complaint)||dangerSigns(input).length||dangerSigns(data.edited_form||{}).length||dangerSigns(form).length||
   data.suggestion?.mandatory_review||data.suggestion?.danger_signs_detected?.length||
   normal(form.documented_diagnosis)||normal(form.documented_medications))return null;
 const kind=visit?'visit':'entry';
 const fields=visit?visitFields(data.published_fields):reviewedFields(form);
 if(!fields.length)return null;
 const id=await patternId(kind,visit?input:data.edited_form||input);
 const guide=guideSchema.parse(data.template_guide);
 return {id,title:visit?'Doctor-reviewed upload checklist':'Doctor-reviewed entry checklist',
  field_paths:fields,answer:typeof guide==='string'?guides[guide]:guide.answer,source:'doctor_verified',source_review_status:'reviewed_template'};
}
export async function lookup(db:D1Database,kind:'visit'|'entry',input:any){
 const id=await patternId(kind,input);
 const row=await db.prepare('SELECT content FROM rag_documents WHERE id=? AND model=?').bind(id,patternModel).first<{content:string}>();
 if(!row)return null;
 const template=JSON.parse(row.content);
 return {...template,similarity:100,review_status:'reviewed_template'};
}
// Called after a doctor decision only. Never feed reviewed patient text to a model.
export async function indexReview(db:D1Database,data:any){
 const template=await templateFor(data);
 if(!template)return 'review_only';
 const content=JSON.stringify(template);
 await db.prepare('INSERT INTO rag_documents (id,content,metadata,embedding,model) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,metadata=excluded.metadata,model=excluded.model')
  .bind(template.id,content,content,'[]',patternModel).run();
 return 'complete';
}
