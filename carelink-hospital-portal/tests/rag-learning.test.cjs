// Run with Node 22+ from the portal root. All case data is synthetic.
const test=require('node:test'),assert=require('node:assert/strict'),esbuild=require('esbuild');
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),path=require('node:path');
const seed=require('../app/rag/seed-index.json');
test('known, unknown, approved, repeated, corrected and protected entries',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const n of fs.readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())db.exec(fs.readFileSync('drizzle/'+n,'utf8'));
 function prepare(sql){
  const stmt=db.prepare(sql);
  const bind=(...args)=>({first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})});
  return {bind,...bind()};
 }
 const DB={prepare,batch:ops=>{db.exec('BEGIN');try{const out=ops.map(o=>o.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const staff={email:'staff@example.invalid',displayName:'Example staff',userId:'staff'};
 const doctor={email:'doc@example.invalid',displayName:'Example doctor',userId:'doctor'};
 const env={DB,CARELINK_DOCTOR_EMAILS:doctor.email,GEMINI_API_KEY:'fake'};
 let user=staff,calls=0,covered=false;
 const code=esbuild.buildSync({stdin:{contents:"export * from './app/rag/api';export {bindUploadVisits} from './app/upload-visits';",resolveDir:path.resolve('.')},
  external:['cloudflare:workers','../hospital-access'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
 const mod={exports:{}};
 async function provider(url,init){
  calls++;
  if(url.endsWith('embedContent'))return Response.json({embedding:{values:seed.documents.find(d=>d.id==='ANC-T2-ROUTINE').embedding}});
  const selection={matched_template:'ANC-T2-ROUTINE',matched_source_id:'ANC-T2-ROUTINE',covers_input:covered,suggested_fields:['chief_complaint'],fields_to_review:['chief_complaint']};
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(selection)}]}}]});
 }
 new Function('module','require','fetch',code)(mod,n=>n==='cloudflare:workers'?{env}:n==='../hospital-access'?{hospitalUser:async()=>user}:require(n),provider);
 const {POST,bindUploadVisits}=mod.exports;
 async function post(action,body,status=200){
  const r=await POST(new Request('https://example.invalid/api/'+action,{method:'POST',headers:{origin:'https://example.invalid'},body:JSON.stringify(body)}));
  const out=await r.json();assert.equal(r.status,status,JSON.stringify(out).slice(0,600));return out;
 }
 for(const id of ['alpha','beta','gamma','delta']){
  const doc={id:'doc-'+id,groupVisitId:'v-'+id,name:'Private File',key:id+'/source',extractionStatus:'complete'};
  const value=id==='gamma'?'Other finding':id==='delta'?'Heavy bleeding':'unusual symptom';
  const p={id,name:'Private name',documents:[{...doc,...bindUploadVisits(doc,[{date:'2026-01-01'}],[{id:'field-'+id,key:'symptoms',name:'Symptoms',section:'history',value,visitIndex:0,status:'AI extracted — not reviewed'}])}],notes:[]};
  db.prepare('INSERT INTO patients VALUES(?,?,?,?,?)').run(id,JSON.stringify(p),id,'unused','unused');
 }
 const count=()=>db.prepare("SELECT COUNT(*) n FROM rag_documents WHERE model='carelink-reviewed-v2'").get().n;
 const base={patient_id:'alpha',gestational_week:22,trimester:2,chief_complaint:'Unique example topic',vitals:{weight:61},symptoms:[],danger_signs:[]};
 covered=true;
 const routine=await post('rag/suggest',{...base,chief_complaint:'Routine visit'});
 assert.equal(routine.matched_template,'ANC-T2-ROUTINE');assert.equal(routine.route_to_doctor,false);
 await post('rag/confirm',{patient_id:'alpha',case_id:routine.case_id,confirmed_form:{...routine.pre_filled_form,chief_complaint:'Changed topic'}},409);
 covered=false;
 const fresh=await post('rag/suggest',base);assert.equal(fresh.route_to_doctor,true);assert.equal(count(),0);
 const approval={case_id:fresh.case_id,action:'CORRECT',corrected_form:{...fresh.pre_filled_form,observations:'Private doctor notes'},template_guide:{answer:'Check the duration and source of the referral.',confirmed:true}};
 await post('doctor/verify',approval,403);user=doctor;
 for(const guide of [{answer:'Patient identifier 12345',confirmed:true},{answer:'Include Private name',confirmed:true},{answer:'Check the facts',confirmed:false}])
  await post('doctor/verify',{...approval,template_guide:guide},422);
 assert.equal(count(),0);
 assert.equal((await post('doctor/verify',approval)).feedback_status,'complete');
 await post('doctor/verify',approval);assert.equal(count(),1);
 user=staff;const before=calls;
 const repeat=await post('rag/suggest',{...base,chief_complaint:'  UNIQUE   example topic ',patient_id:'beta',vitals:{weight:72}});
 assert.equal(calls,before);assert.equal(repeat.route_to_doctor,false);assert.match(repeat.template_answer,/duration/);
 assert(repeat.suggested_fields.includes('observations'));assert.equal(repeat.pre_filled_form.observations,'');assert.equal(repeat.pre_filled_form.vitals.weight,72);
 await post('rag/confirm',{patient_id:'beta',case_id:repeat.case_id,confirmed_form:repeat.pre_filled_form});
 const danger=await post('rag/suggest',{...base,danger_signs:['Reported concern']});assert(danger.route_to_doctor);user=doctor;
 assert.equal((await post('doctor/verify',{case_id:danger.case_id,action:'APPROVE'})).feedback_status,'review_only');assert.equal(count(),1);
 user=staff;
 assert((await post('rag/suggest',{...base,symptoms:['new concern']})).route_to_doctor);
 const analyze=async id=>(await post('rag/visit-analyze',{patient_id:id,visit_id:'v-'+id})).analysis;
 const initial=await analyze('alpha');assert(initial.pending);
 const verify={case_id:initial.case_id,action:'VERIFY',summary:'Private summary',notes:'Private notes',template_guide:'source',corrections:[{id:'field-alpha',value:'Private correction'}]};
 await post('doctor/visit-verify',verify,403);
 user=doctor;
 const verified=await post('doctor/visit-verify',verify);assert.equal(verified.feedback_status,'complete');
 assert.equal(verified.patient.documents[0].fields[0].value,'Private correction');assert.equal(count(),2);
 user=staff;const n=calls;
 const next=await analyze('beta');assert.equal(n,calls);assert.equal(next.status,'draft');assert.match(next.result.template_answer,/discrepancies/);assert.equal(next.input.facts[0].value,'unusual symptom');
 await post('rag/visit-confirm',{case_id:next.case_id,confirmed_against_source:true});
 const unknown=await analyze('gamma');assert(unknown.pending);user=doctor;
 await post('doctor/visit-verify',{...verify,case_id:unknown.case_id,action:'KEEP_UNVERIFIED',corrections:[]});assert.equal(count(),2);
 user=staff;assert((await analyze('delta')).pending);
 const shared=db.prepare("SELECT * FROM rag_documents WHERE model='carelink-reviewed-v2'").all();
 assert.doesNotMatch(JSON.stringify(shared),/Private|Unique example|unusual symptom|alpha|beta/i);
});
