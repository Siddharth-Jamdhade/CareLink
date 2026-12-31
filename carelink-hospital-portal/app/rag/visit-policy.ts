import {patientVisits,formatFieldValue} from '../record-model';
export function visitInput(patient:any,visitId:string){
 const visit=patientVisits(patient).find(v=>v.id===visitId);if(!visit||!visit.documents.length)throw Error('This visit has no uploaded documents.');
 if(visit.documents.some((d:any)=>d.extractionStatus!=='complete'))throw Error('Finish or retry AI extraction for every document in this visit before comparing with RAG.');
 const all=visit.fields.filter((f:any)=>['history','laboratory','ultrasound','supplements','immunisation'].includes(f.section)||f.section==='profile'&&f.key==='ga');
 if(!visit.fields.length)throw Error('No readable information was extracted. Review the original documents first.');
 const facts=all.slice(0,120).map((f:any)=>({id:f.id,key:f.key,name:f.name,value:String(f.value||''),unit:f.unit||'',document_id:f.doc.id,page:f.page||1,source_date:f.sourceVisitDate||f.date||null}));
 const symptoms=facts.filter((f:any)=>/symptom|chief_complaint/i.test(f.key));
 const documents=visit.documents.map((d:any)=>({id:d.id,name:d.name,url:d.key&&d.key.startsWith(patient.id+'/')?'/api/portal?file='+encodeURIComponent(d.key):null}));
 const review_fields=visit.fields.map((f:any)=>({id:f.id,key:f.key,section:f.section,name:f.name,value:String(f.value||''),unit:f.unit||'',document_id:f.doc.id,page:f.page||1,sourceQuote:f.sourceQuote||''}));
 return {review_fields,visit_id:visitId,visit_date:visit.date||null,facts,symptoms,documents,total_fields:all.length,date_conflict:!!visit.dateConflict,source_dates:visit.sourceDates||[],fingerprint_data:visit.documents.map((d:any)=>({id:d.id,extractedAt:d.extractedAt,groupVisitId:d.groupVisitId,groupVisitDate:d.groupVisitDate,sourceVisits:d.sourceVisits,visits:d.visits,fields:(d.fields||[]).map((f:any)=>({id:f.id,key:f.key,section:f.section,value:f.value,unit:f.unit,page:f.page,sourceQuote:f.sourceQuote,status:f.status,visitId:f.visitId}))}))};
}
export function matchStatus(similarity:number){return similarity>=.5?'reference_match':'no_close_match';}
export function sourceSummary(input:any){return (input.facts?.length?input.facts:input.review_fields||[]).slice(0,30).map((f:any)=>f.name+': '+formatFieldValue(f)).join('\n');}
export async function visitFingerprint(input:any){const value=JSON.stringify(input.fingerprint_data);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(b=>b.toString(16).padStart(2,'0')).join('');}
