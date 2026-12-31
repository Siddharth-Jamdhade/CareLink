import {patientVisits} from './record-model';
export function deletePatientData(patient:any,kind:string,targetId:string,at=new Date().toISOString()){
 const p=structuredClone(patient);const documents=p.documents||[],notes=p.notes||[];
 let removedDocuments:any[]=[],removedNotes:any[]=[],label='';
 if(kind==='patient'){p.deletedAt=at;return p;}
 if(kind==='history'){removedDocuments=documents;removedNotes=notes;label='Complete record & visit history';if(!documents.length&&!notes.length)throw Error('There is no history to delete.');p.documents=[];p.notes=[];}
 else if(kind==='document'){const doc=documents.find((d:any)=>d.id===targetId);if(!doc)throw Error('Document not found. Refresh the patient.');removedDocuments=[doc];p.documents=documents.filter((d:any)=>d.id!==targetId);label=doc.name;}
 else if(kind==='note'){const note=notes.find((n:any,i:number)=>(n.id||'note-index-'+i)===targetId);if(!note)throw Error('Consultation note not found. Refresh the patient.');removedNotes=[note];p.notes=notes.filter((n:any)=>n!==note);label='Consultation note · '+(note.date||'date not recorded');}
 else if(kind==='visit'){
  const visit=patientVisits(p).find(v=>v.id===targetId);if(!visit)throw Error('Visit not found. Refresh the patient.');label='Visit '+visit.number+' · '+(visit.date||'date not recorded');
  removedNotes=visit.notes;p.notes=notes.filter((n:any)=>!visit.notes.includes(n));
  p.documents=documents.flatMap((doc:any)=>{
   if(!visit.documents.some((d:any)=>d.id===doc.id))return [doc];
   if(!doc.visits?.length||doc.visits.length===1){removedDocuments.push(doc);return [];}
   const removedVisits=doc.visits.filter((v:any)=>v.id===targetId),removedFields=(doc.fields||[]).filter((f:any)=>f.visitId===targetId);
   removedDocuments.push({...doc,visits:removedVisits,fields:removedFields});
   return [{...doc,visits:doc.visits.filter((v:any)=>v.id!==targetId),fields:(doc.fields||[]).filter((f:any)=>f.visitId!==targetId)}];
  });
 }else throw Error('Unknown deletion type.');
 if(removedDocuments.some((d:any)=>d.extractionStatus==='processing'&&Date.now()-Date.parse(d.extractionStarted||'')<150000))throw Error('An affected document is being extracted. Wait for extraction to finish, then retry.');
 p.trash=[...(p.trash||[]),{id:crypto.randomUUID(),kind,label,deletedAt:at,documents:removedDocuments,notes:removedNotes}];return p;
}
export function restorePatientData(patient:any,trashId:string){
 const p=structuredClone(patient);const item=(p.trash||[]).find((t:any)=>t.id===trashId);if(!item)throw Error('Deleted item not found. Refresh the trash.');
 p.documents=p.documents||[];p.notes=p.notes||[];
 for(const doc of item.documents||[]){const existing=p.documents.find((d:any)=>d.id===doc.id);if(!existing)p.documents.push(doc);else{existing.visits=[...(existing.visits||[]),...(doc.visits||[]).filter((v:any)=>!existing.visits?.some((x:any)=>x.id===v.id))];existing.fields=[...(existing.fields||[]),...(doc.fields||[]).filter((f:any)=>!existing.fields?.some((x:any)=>(x.id||x.name)===(f.id||f.name)))];}}
 for(const note of item.notes||[]){if(!p.notes.some((n:any)=>note.id?n.id===note.id:n.date===note.date&&n.text===note.text))p.notes.push(note);}
 p.trash=p.trash.filter((t:any)=>t.id!==trashId);return p;
}

// Assemble the retained cloud record for NFC/direct-link reading without
// restoring anything to the hospital's active patient directory or history.
export function cloudPatientData(patient:any){
 let cloud=structuredClone(patient);
 for(const item of patient.trash||[])cloud=restorePatientData(cloud,item.id);
 return {...cloud,cloudReadOnly:true,hiddenFromPortal:!!patient.deletedAt,archivedItemCount:(patient.trash||[]).length};
}
