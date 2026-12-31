// Upload grouping is deliberate encounter membership. Original source dates are
// retained separately, even when several dates appear in the selected pages.
export function bindUploadVisits(doc:any,sourceVisits:any[],sourceFields:any[]){
 const source=sourceVisits.map((v:any)=>({...v,id:crypto.randomUUID()}));
 if(!doc.groupVisitId){const visits=source.map((v:any,i:number)=>({...v,id:doc.linkedVisitId&&i===0?doc.linkedVisitId:v.id,dateSource:'Source document'}));return {visits,sourceVisits:source,fields:sourceFields.map((f:any)=>{const {visitIndex,...rest}=f;return {...rest,visitId:visits[visitIndex].id};})};}
 const dates=[...new Set(source.map((v:any)=>v.date).filter(Boolean))];
 const unique=(key:string)=>{const values=[...new Set(source.map((v:any)=>v[key]).filter(Boolean))];return values.length===1?values[0]:null;};
 const visits=[{id:doc.groupVisitId,date:doc.groupVisitDate||(dates.length===1?dates[0]:null),facility:doc.groupFacility||unique('facility'),provider:doc.groupProvider||unique('provider'),documentType:doc.category,dateSource:'Upload group — one visit',uploadGrouped:true}];
 return {visits,sourceVisits:source,fields:sourceFields.map((f:any)=>{const {visitIndex,...rest}=f;return {...rest,visitId:doc.groupVisitId,sourceVisitId:source[visitIndex].id,sourceVisitDate:source[visitIndex].date,sourceVisit:source[visitIndex]};})};
}
