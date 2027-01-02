const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {buildSync}=require('esbuild')
const ext=process.argv[2]||'work/reader-extension'
function bundle(name) {
  const js=buildSync({entryPoints:['app/wristband/'+name],write:false,bundle:true,platform:'node'}).outputFiles[0].text
  const mod={exports:{}}
  new Function('module','exports',js)(mod,mod.exports)
  return mod.exports
}
const {transfer,encodeSummary,decode,origin}=bundle('band.js')
const {prescriptions}=bundle('cloud.js')
const python=(src,input='')=>require('node:child_process').execFileSync('python',['-c',src],
  {cwd:'../carelink-handoff/hardware/offline_rx',encoding:'utf8',input})
const sample=JSON.parse(python('import test_band as t,json,band;orig=band.PREFIX+band.seal(t.A,t.KEY,t.UID,0)+bytes(440);print(json.dumps(dict(uid=t.UID.hex(),key=t.KEY.hex(),rx=t.A,dual=t.DualTest().enroll().hex(),legacy=t.DualTest().enroll(orig,None).hex())))'))
const id='12345678-0000-4000-8000-123456789abc', wrong='88888888'+id.slice(8)
const raw=Buffer.from(sample.key,'hex')
const key=crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
const tag=value=>({uid:Uint8Array.from(Buffer.from(sample.uid,'hex')),image:Uint8Array.from(Buffer.from(value,'hex'))})
function mock(value='00'.repeat(888)){
  const image=Buffer.from(value,'hex'),writes=[]
  async function ask(cmd){
    if(cmd==='READ')return ('TAG '+sample.uid+' '+image.toString('hex')).toUpperCase()
    if(cmd==='PING')return 'RX216/2'
    assert.match(cmd,/^WRITE [U1][0-9A-F]{880}$/)
    writes.push(cmd[6])
    Buffer.from(cmd.slice(7),'hex').copy(image,cmd[6]==='U'?0:448)
    return 'WRITTEN'
  }
  return {ask,writes,image}
}
test('both Python layouts, patient checks, wrong key and tampering',async()=>{
  for(const kind of ['dual','legacy']){
    const b=tag(sample[kind])
    assert.deepEqual(await decode(b,await key,id),{id,rx:sample.rx})
    await assert.rejects(decode(b,await key,wrong),/Different patient/)
    const other=await crypto.subtle.importKey('raw',new Uint8Array(32),'AES-GCM',false,['decrypt'])
    await assert.rejects(decode(b,other,id),/authenticate/)
    b.image[482]^=1
    await assert.rejects(decode(b,await key,id),/authenticate/)
  }
})
test('browser enrollment is readable with original Python CLI',async()=>{
  for(const existing of [false,true]){
    const {ask,writes,image}=mock(existing?sample.dual.slice(0,896)+'00'.repeat(440):undefined)
    const result=await transfer(ask,await key,id,sample.rx,()=>true)
    assert.deepEqual(result,{id,rx:sample.rx})
    assert.deepEqual(writes,existing?['1']:['U','1'])
    const check=JSON.parse(python("import sys,dual,band,json;s=json.load(sys.stdin);print(json.dumps(dual.unpack_band(bytes.fromhex(s['image']),bytes.fromhex(s['key']),bytes.fromhex(s['uid']),band)))",JSON.stringify({uid:sample.uid,key:sample.key,image:image.toString('hex')})))
    assert.deepEqual(check,[id,sample.rx])
    await assert.rejects(transfer(ask,await key,id,sample.rx,()=>true),/occupied/)
  }
})
test('no write on cancel, wrong patient or capacity error',async()=>{
  const {ask,writes}=mock(sample.dual.slice(0,896)+'00'.repeat(440))
  await assert.rejects(transfer(ask,await key,id,sample.rx),/Cancelled/)
  await assert.rejects(transfer(ask,await key,wrong,sample.rx,()=>true),/another patient/)
  assert.throws(()=>encodeSummary({...sample.rx,medicines:Array(10).fill(sample.rx.medicines[0])}),/408/)
  assert.deepEqual(writes,[])
})
const patient={id,documents:[{name:'Example prescription',category:'Prescription',key:id+'/doc',fields:[
  {name:'A',value:'visible',status:'Reviewed against source'},{name:'B',value:'draft',status:'Pending'}]}],
  notes:[{type:'Clinician entered',structured_form:{medications:'recorded'}},{type:'Draft',structured_form:{prescription:'hidden'}}]}
test('prescriptions exclude drafts and links to other patients',()=>{
  const data=prescriptions(patient)
  assert.equal(data.items.length,2)
  assert.deepEqual(data.items[0].fields,['A · visible'])
  assert.equal(data.items[0].file,'/api/portal?file='+id+'%2Fdoc')
  const other=structuredClone(patient)
  other.documents[0].key=wrong+'/doc'
  other.documents[0].requiresVisitVerification=true
  assert.equal(prescriptions(other).items[0].file,'')
  assert.deepEqual(prescriptions(other).items[0].fields,[])
})
const {JSDOM}=require(path.resolve('../carelink-handoff/frontend/carelink-app/node_modules/jsdom'))
const pause=ms=>new Promise(r=>setTimeout(r,ms))
function app(html,script,url){
  const dom=new JSDOM(html,{url,runScripts:'outside-only'})
  Object.assign(dom.window,{TextDecoder,TextEncoder,AbortController})
  Object.defineProperty(dom.window,'crypto',{value:crypto})
  return {w:dom.window,start:()=>dom.window.eval(fs.readFileSync(path.join(ext,script),'utf8'))}
}
test('portal buttons select patient, clear on navigation, no offline fetch',async()=>{
  const {w,start}=app('<main><section class="patient-summary"><div class="identity">CL-12345678</div></section></main>','portal.js',origin+'/?patient='+id+'&view=portal')
  let shadow,calls=0,sent
  const attach=w.Element.prototype.attachShadow
  w.Element.prototype.attachShadow=function(opts){return shadow=attach.call(this,opts)}
  w.fetch=async()=>{calls++;return {ok:true,json:async()=>({patients:[{id:wrong,documents:[{category:'Prescription',name:'Wrong profile'}]},patient]})}}
  w.chrome={runtime:{sendMessage:async m=>{sent=m;return true}}}
  start()
  await pause(120)
  assert.ok(shadow)
  const click=async n=>{shadow.querySelectorAll('button')[n].click();await pause(60)}
  await click(0)
  assert.match(shadow.textContent,/Example prescription/)
  assert.doesNotMatch(shadow.textContent,/Wrong profile/)
  await click(1)
  assert.equal(sent.id,id);assert.equal(sent.mode,'band')
  assert.doesNotMatch(shadow.textContent,/Example prescription/)
  await click(2)
  assert.equal(sent.mode,'write')
  assert.equal(calls,1)
  w.history.pushState({},'','/')
  w.document.querySelector('main').replaceChildren()
  await pause(50)
  assert.equal(shadow.textContent,'')
  w.close()
})
for(const mode of ['band','write'])test('offline USB '+mode+' handles fragmented messages without network',async()=>{
  const {w,start}=app('<main></main>','reader.js','https://example.test/reader.html#'+mode+'='+id)
  let requests=0,closed=false,feed
  w.fetch=()=>{requests++;throw Error('unexpected fetch')}
  const {ask,writes}=mock(mode==='band'?sample.dual:undefined)
  w.confirm=()=>true
  w.navigator.serial={requestPort:async()=>({
    open:async()=>{},close:async()=>{closed=true},
    readable:new ReadableStream({start(c){feed=c}}),
    writable:new WritableStream({async write(cmd){
      const reply=Buffer.from((await ask(new TextDecoder().decode(cmd).trim()))+'\r\n')
      feed.enqueue(reply.slice(0,2));feed.enqueue(reply.slice(2))
    }})
  })}
  start()
  await pause(100)
  const inputs=w.document.querySelectorAll('input')
  if(mode==='write'){
    Object.defineProperty(inputs[0],'files',{value:[{size:350,text:async()=>JSON.stringify(sample.rx)}]})
    inputs[0].dispatchEvent(new w.Event('change',{bubbles:true}))
    await pause(80)
    assert.match(w.document.querySelector('main').textContent,/Preview/)
  }
  const input=inputs[inputs.length-1]
  Object.defineProperty(input,'files',{value:[{size:32,arrayBuffer:async()=>Uint8Array.from(raw).buffer}]})
  input.dispatchEvent(new w.Event('change',{bubbles:true}))
  await pause(60)
  w.document.querySelector('button').click()
  await pause(2500)
  assert.match(w.document.querySelector('main').textContent,/Fictional item A/)
  assert.deepEqual(writes,mode==='band'?[]:['U','1'])
  if(mode==='write')assert.match(w.document.querySelector('main').textContent,/Saved and verified/)
  assert.ok(closed)
  assert.equal(requests,0)
  w.close()
})
