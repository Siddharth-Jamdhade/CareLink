// Run with Node 22+ from the portal root. All case data is synthetic.
const path=require('node:path')
process.chdir(path.resolve(__dirname,'../..'))
const fromPortal=require('node:module').createRequire(path.resolve('package.json'))
const test=require('node:test'),assert=require('node:assert/strict'),esbuild=fromPortal('esbuild');
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs');
const seed=fromPortal('./app/rag/seed-index.json');
test('B19 doctor feedback and exact reuse',async t=>{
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
 new Function('module','require','fetch',code)(mod,n=>n==='cloudflare:workers'?{env}:n==='../hospital-access'?{hospitalUser:async()=>user}:fromPortal(n),provider);
 const {POST,bindUploadVisits}=mod.exports;
 async function post(action,body,status=200){
  const r=await POST(new Request('https://example.invalid/api/'+action,{method:'POST',headers:{origin:'https://example.invalid'},body:JSON.stringify(body)}));
  const out=await r.json();assert.equal(r.status,status,JSON.stringify(out).slice(0,600));return out;
 }
 for(const id of ['alpha','beta','gamma','control']){
  const doc={id:'doc-'+id,groupVisitId:'v-'+id,name:'Private File',key:id+'/source',extractionStatus:'complete'};
  const p={id,name:'Private name',documents:[{...doc,...bindUploadVisits(doc,[{date:'2026-01-01'}],[
 {id:'ga-'+id,key:'ga',name:'Gestational age',section:'profile',value:'22 weeks',visitIndex:0},
 {id:'g-'+id,key:'parvovirus_b19_igg',name:'Parvovirus B19 IgG',section:'laboratory',value:'Positive',visitIndex:0},
 {id:'m-'+id,key:'parvovirus_b19_igm',name:'Parvovirus B19 IgM',section:'laboratory',value:id==='gamma'?'Indeterminate':'Negative',visitIndex:0}
].map(f=>({...f,status:'AI extracted — not reviewed'})))}],notes:[]};
  db.prepare('INSERT INTO patients VALUES(?,?,?,?,?)').run(id,JSON.stringify(p),id,'unused','unused');
 }
 const count=()=>db.prepare("SELECT COUNT(*) n FROM rag_documents WHERE model='carelink-reviewed-v2'").get().n;
 const analyze=async id=>(await post('rag/visit-analyze',{patient_id:id,visit_id:'v-'+id})).analysis
 await demo({post, analyze, assert, count, db, doctor, staff, signIn:role=>user=role, calls:()=>calls})
})

async function demo({post,analyze,assert,count,db,doctor,staff,signIn,calls}){
 const interactive=process.argv.includes('--demo') && process.stdin.isTTY
 const rl=interactive?require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout}):null
 const next=async label=>{if(rl)await rl.question('\nPress ENTER to '+label+' ... ')}
 const log=console.log
 const checklist='Check each assay label and unit against the original report.'
 try{
  log('\nCARELINK   |   DOCTOR FEEDBACK DEMO')
  log('Fictional extracted fields  /  Simulated AI and users  /  Temporary SQLite database')
  log('A, B and control have identical facts. C changes only the last result.')
  const a=await analyze('alpha')
  const facts=x=>x.input.facts.map(f=>[f.name,f.value,f.unit])
  assert.equal(a.input.facts.length,3)
  assert(a.pending)
  assert.equal(count(),0)
  log('\n1. BEFORE REVIEW    |    Case A')
  for(const [field,value] of facts(a))log('   '+field+' = '+value)
  log('   AI coverage simulated as incomplete. Status = '+a.status)
  log('   Doctor checklists in database = '+count())
  const control=await analyze('control')
  assert.deepEqual(facts(a),facts(control))
  assert(control.pending)
  log('   Same facts before feedback (control) = '+control.status)
  await next('simulate the doctor verifying A and saving a guide')
  signIn(doctor)
  const saved=await post('doctor/visit-verify',{case_id:a.case_id,action:'VERIFY',summary:'Fictional example',notes:'Source checked for demo',template_guide:{confirmed:true,answer:checklist},corrections:[]})
  assert.equal(saved.feedback_status,'complete')
  assert.equal(count(),1)
  const row=db.prepare("SELECT content FROM rag_documents WHERE model='carelink-reviewed-v2'").get()
  const guide=JSON.parse(row.content)
  assert.equal(guide.answer,checklist)
  log('\n2. DOCTOR REVIEW    |    Case A verified')
  log('   Doctor checklists in database = '+count())
  log('   Saved checklist ID = '+guide.id.slice(0,30)+'...')
  log('   Doctor instruction = '+guide.answer)
  await next('compare a fresh fictional case with the same facts')
  signIn(staff)
  const n=calls(),b=await analyze('beta')
  assert.deepEqual(facts(a),facts(b))
  assert.equal(b.result.matched_source.id,guide.id)
  assert.equal(b.result.template_answer,guide.answer)
  assert.equal(calls(),n)
  assert.equal(b.result.similarity,100)
  assert.equal(b.status,'draft')
  log('\n3. REPEAT B    |    Different patient, same three facts')
  log('   Retrieved checklist ID = '+b.result.matched_source.id.slice(0,30)+'...')
  log('   Reused instruction = '+b.result.template_answer)
  log('   Repeat B '+b.result.similarity+'% exact pattern match. Additional simulated AI calls = '+(calls()-n))
  log('   Status = '+b.status+' (staff must check the original)')
  await next('change IgM and test whether the checklist still matches')
  const c=await analyze('gamma')
  assert(calls()>n)
  assert(c.pending)
  assert.notEqual(c.result.matched_source?.id,guide.id)
  log('\n4. CHANGED C    |    IgM changed from Negative to '+facts(c)[2][1])
  log('   Previous checklist skipped. Fresh search used '+(calls()-n)+' simulated provider calls.')
  log('   Status = '+c.status+' because the simulated reference lacks coverage.')
  log('\nPASS   Same facts before review: pending. After review: saved guide retrieved.')
  log('This run uses local portal logic. Closing the test discards its demo database.\n')
 }finally{rl?.close()}
}
