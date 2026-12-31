export const fieldMaterial=(f:any)=>JSON.stringify([f.key,f.section,f.value,f.unit||'',f.visitId,f.page,f.sourceQuote]);
export function dashboardField(doc:any,field:any){return !!field.publication||(!doc.requiresVisitVerification&&['Reviewed against source','Corrected by clinician'].includes(field.status));}
export function protectPublications(previous:any,incoming:any){
 return incoming.map((doc:any)=>{const old=previous.find((d:any)=>d.id===doc.id);if(!old)throw Error('Upload originals before adding extracted documents.');return {...doc,key:old.key,url:old.url,mime:old.mime,name:old.name,requiresVisitVerification:old.requiresVisitVerification,fields:(doc.fields||[]).map((f:any)=>{const prior=old.fields?.find((x:any)=>x.id===f.id);const next={...f};delete next.publication;if(prior?.publication&&['Reviewed against source','Corrected by clinician'].includes(f.status)&&fieldMaterial(prior)===fieldMaterial(f))next.publication=prior.publication;return next;})};});
}
export function approveFields(patient:any,visitId:string,caseId:string,reviewer:string,role:string,corrections:any[]=[],at=new Date().toISOString()){
 const p=structuredClone(patient);const targets=p.documents.flatMap((d:any)=>(d.fields||[]).filter((f:any)=>f.visitId===visitId||!f.visitId&&d.visits?.some((v:any)=>v.id===visitId)));
 if(!targets.length)throw Error('There are no extracted fields to verify.');
 const ids=new Set(targets.map((f:any)=>f.id));if(corrections.some(c=>!ids.has(c.id)))throw Error('A corrected field does not belong to this visit.');if(new Set(corrections.map(c=>c.id)).size!==corrections.length)throw Error('Duplicate corrected fields.');
 for(const f of targets){const correction=corrections.find(c=>c.id===f.id);const from=f.value,unit=f.unit||'';if(correction){f.value=correction.value;f.unit=correction.unit??unit;}const changed=from!==f.value||unit!==(f.unit||'');f.audit=[...(f.audit||[]),{at,from,to:f.value,fromUnit:unit,toUnit:f.unit||'',status:changed?'Corrected by clinician':'Reviewed against source',reviewer,caseId}];f.status=changed?'Corrected by clinician':'Reviewed against source';f.reviewer=reviewer;f.reviewedAt=at;f.publication={caseId,role,reviewer,at};}
 p.revision=(p.revision||0)+1;return p;
}

export function eligibleForStaffVerification(status:string,result:any){return status==='draft'&&result?.match_status==='reference_match'&&!result.requires_doctor&&!result.warnings?.length;}
