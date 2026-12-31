import test from 'node:test';
import assert from 'node:assert/strict';
import {bindUploadVisits} from '../app/upload-visits';
import {patientVisits} from '../app/record-model';
import {visitInput,visitFingerprint,matchStatus} from '../app/rag/visit-policy';
const source=(date='2026-11-07')=>[{date,facility:'Fictional QA hospital',provider:'Test provider',documentType:'ANC'}];
const field=(id:string,value='Nausea')=>({id,key:'symptoms',section:'history',name:'Documented symptoms',value,visitIndex:0,status:'AI extracted — not reviewed'});
function fixture(){return {id:'qa-patient',documents:[1,2,3].map(n=>{const doc={id:'doc-'+n,groupVisitId:'batch-one',category:'Other',name:'Page '+n,key:'qa-patient/'+n,extractionStatus:'complete'};return {...doc,...bindUploadVisits(doc,source(),[field('f'+n)])};}),notes:[]};}
test('three selected files form exactly one visit before and after extraction',()=>{
 const p=fixture();const pending={...p,documents:p.documents.map(d=>({...d,visits:[],fields:[],extractionStatus:'pending'}))};assert.equal(patientVisits(pending).length,1);
 const visits=patientVisits(p);assert.equal(visits.length,1);assert.equal(visits[0].documents.length,3);assert.equal(visits[0].fields.length,3);assert.equal(visits[0].number,1);
});
test('separate batches create distinct visits; explicit links add to an existing visit',()=>{
 const p=fixture();p.documents[2]={...p.documents[2],...bindUploadVisits({...p.documents[2],groupVisitId:'second'},source(),[field('f3')])};assert.equal(patientVisits(p).length,2);
 p.documents[2]={...p.documents[2],groupVisitId:'batch-one',...bindUploadVisits({...p.documents[2],groupVisitId:'batch-one'},source(),[field('f3')])};assert.equal(patientVisits(p).length,1);
});
test('multiple original encounters and differing source dates are retained within the grouped visit',()=>{
 const doc={id:'x',groupVisitId:'one'};const bound=bindUploadVisits(doc,[...source('2026-10-01'),...source('2026-11-07')],[field('f1'),{...field('f2'),visitIndex:1}]);
 assert.equal(bound.visits.length,1);assert.equal(bound.sourceVisits.length,2);assert.equal(bound.fields[1].sourceVisitDate,'2026-11-07');assert.equal(bound.fields[1].visitId,'one');
 const v=patientVisits({documents:[{...doc,...bound}],notes:[]})[0];assert.equal(v.date,null);assert.equal(v.dateConflict,true);assert.deepEqual(v.sourceDates,['2026-10-01','2026-11-07']);
});
test('legacy extraction still preserves its independent encounters',()=>{assert.equal(bindUploadVisits({},[...source(),...source('2026-10-01')],[field('f')]).visits.length,2)});
test('RAG input combines all source facts but never invents possible symptoms',()=>{
 const p=fixture(),input=visitInput(p,'batch-one');assert.equal(input.documents.length,3);assert.equal(input.facts.length,3);assert.equal(input.symptoms.length,3);
 p.documents.forEach(d=>d.fields.forEach(f=>f.key='medications'));assert.equal(visitInput(p,'batch-one').symptoms.length,0);
});
test('incomplete extraction cannot receive a completed visit RAG comparison',()=>{const p=fixture();p.documents[1].extractionStatus='failed';assert.throws(()=>visitInput(p,'batch-one'),/every document/)});
test('source corrections invalidate a previous fingerprint; low similarity is unmatched, never verified',async()=>{const p=fixture(),first=await visitFingerprint(visitInput(p,'batch-one'));p.documents[0].fields[0].value='Corrected source text';assert.notEqual(await visitFingerprint(visitInput(p,'batch-one')),first);assert.equal(matchStatus(.49),'no_close_match');assert.equal(matchStatus(.8),'reference_match');});

test('identity-only uploads can be reviewed without inventing clinical facts',()=>{const p=fixture();for(const d of p.documents)for(const f of d.fields){f.section='identity';f.key='abha';f.value='masked ending 1234';}const input=visitInput(p,'batch-one');assert.equal(input.facts.length,0);assert.equal(input.review_fields.length,3);assert.equal(input.symptoms.length,0);});
