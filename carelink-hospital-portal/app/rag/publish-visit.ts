import {config} from './server';
import {templateFor,patternModel} from './learning';
import {approveFields} from '../verification';
import {visitInput,visitFingerprint,sourceSummary} from './visit-policy';
export async function publishVisit(row:any,data:any,user:any,role:'staff'|'doctor',corrections:any[]=[],followUp?:{assigned_to:string;actionable:boolean}){
 const db=config().DB,patientRow=await db.prepare('SELECT data FROM patients WHERE id=?').bind(row.patient_id).first<{data:string}>();if(!patientRow)throw Error('Patient not found.');const p=JSON.parse(patientRow.data);if(p.deletedAt)throw Error('Restore the patient before verification.');
 const before=visitInput(p,data.visit_id);if(await visitFingerprint(before)!==(data.verified_source_fingerprint||data.source_fingerprint))throw Error('Sources changed. Compare the visit again before verification.');
 const updated=approveFields(p,data.visit_id,row.id,user.displayName,role,corrections);if(followUp){
  updated.notes=[...(updated.notes||[]),{id:'follow-up-'+row.id,visitId:data.visit_id,date:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),text:'Follow-up assigned during review.',author:user.displayName,type:'Doctor-reviewed follow-up',structured_form:followUp}];
 }
 const after=visitInput(updated,data.visit_id);data.verified_source_fingerprint=await visitFingerprint(after);data.published_fields=after.review_fields;data.review.reviewed_text=data.review.summary;data.review.summary=sourceSummary(after);data.review.role=role;data.review.reviewer=user.displayName;data.published_at=new Date().toISOString();
 const encoded=JSON.stringify(updated),status=role==='doctor'?'approved':'confirmed';
 const template=role==='doctor'?await templateFor(data):null;
 if(role==='doctor')data.feedback_status=template?'complete':'review_only';
 // Publish the pattern only if this exact decision and source revision won the write.
 const learning=template?[db.prepare(`INSERT INTO rag_documents (id,content,metadata,embedding,model)
  SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM rag_cases WHERE id=? AND data=? AND status='approved' AND reviewed_by=?)
  ON CONFLICT(id) DO UPDATE SET content=excluded.content,metadata=excluded.metadata,model=excluded.model`)
  .bind(template.id,JSON.stringify(template),JSON.stringify(template),'[]',patternModel,row.id,JSON.stringify(data),user.userId)]:[];
 const result=await db.batch([
  db.prepare('UPDATE patients SET data=? WHERE id=? AND data=? AND EXISTS (SELECT 1 FROM rag_cases WHERE id=? AND status=? AND data=?)').bind(encoded,p.id,patientRow.data,row.id,row.status,row.data),
  db.prepare('UPDATE rag_cases SET data=?,status=?,reviewed_by=? WHERE id=? AND status=? AND data=? AND EXISTS (SELECT 1 FROM patients WHERE id=? AND data=?)').bind(JSON.stringify(data),status,user.userId,row.id,row.status,row.data,p.id,encoded),
  ...learning
 ]);
 if(!result[0].meta.changes||!result[1].meta.changes)throw Error('This visit changed during verification. Refresh before retrying.');
 return {patient:updated,status,data};
}
