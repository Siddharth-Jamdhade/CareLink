import test from 'node:test';
import assert from 'node:assert/strict';
import {patientVisits,sectionFields,documentStatus} from '../app/record-model.ts';
test('multiple source visits are chronologically numbered and retain only their own facts',()=>{
 const p={documents:[{id:'anc',date:'2026-11-06',visits:[{id:'v2',date:'2026-10-20'},{id:'v1',date:'2026-08-14'}],fields:[{key:'ga',value:'12',visitId:'v1'},{key:'ga',value:'22',visitId:'v2'}]}],notes:[]};
 const v=patientVisits(p);assert.deepEqual(v.map(x=>[x.id,x.number,x.fields[0].value]),[['v1',1,'12'],['v2',2,'22']]);
});
test('explicitly linked documents and notes share one visit without duplication',()=>{
 const p={documents:[{id:'d1',visits:[{id:'v1',date:'2026-10-01'}],fields:[]},{id:'d2',visits:[{id:'v1',date:'2026-10-01'}],fields:[]}],notes:[{visitId:'v1',text:'Clinician entry'}]};
 const v=patientVisits(p);assert.equal(v.length,1);assert.equal(v[0].documents.length,2);assert.equal(v[0].notes[0].text,'Clinician entry');
});
test('unknown dates stay unknown; document dates are explicitly unconfirmed',()=>{
 const v=patientVisits({documents:[{id:'d1',date:null,fields:[]}],notes:[]});assert.equal(v[0].date,null);assert.equal(v[0].dateSource,'Document date — visit unconfirmed');
});
test('reviewing one field does not mark an entire record reviewed',()=>{
 const doc={extractionStatus:'complete',fields:[{status:'Reviewed against source'},{status:'AI extracted — not reviewed'}]};
 assert.equal(documentStatus(doc),'AI extracted — not reviewed');doc.fields[1].status='Corrected by clinician';assert.equal(documentStatus(doc),'Reviewed against source');doc.fields[1].status='Conflicting information';assert.equal(documentStatus(doc),'Conflicting information');
});
test('dashboard reads corrected source values, units, categories and source visit dates',()=>{
 const doc={id:'d',date:'2026-11-06',visits:[{id:'v',date:'2026-10-15'}],fields:[{section:'laboratory',key:'hb',labCategory:'CBC',original:'10.8',value:'11.2',unit:'g/dL',visitId:'v',status:'Corrected by clinician'}]};
 const facts=sectionFields({documents:[doc]},'laboratory','CBC');assert.equal(facts[0].value,'11.2');assert.equal(facts[0].original,'10.8');assert.equal(facts[0].date,'2026-10-15');assert.equal(facts[0].doc.id,'d');assert.equal(sectionFields({documents:[doc]},'laboratory','Thyroid').length,0);
});
