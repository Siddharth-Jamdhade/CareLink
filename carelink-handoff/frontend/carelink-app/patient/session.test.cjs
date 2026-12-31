// Run from the repository root after building the Android app.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const local=require('node:module').createRequire(path.resolve('index.js'));
const {JSDOM}=local('jsdom');
const esbuild=local('esbuild');
const db=new DatabaseSync(':memory:');
for(const n of fs.readdirSync('carelink-hospital-portal/drizzle').filter(n=>n.endsWith('.sql')).sort())
 db.exec(fs.readFileSync('carelink-hospital-portal/drizzle/'+n,'utf8'));
const env={DB:{prepare(sql){let stmt=db.prepare(sql);return {bind(...a){return {first:()=>stmt.get(...a),run:()=>({meta:stmt.run(...a)})}}}},batch:ops=>ops.map(o=>o.run())}};
const bundle=esbuild.buildSync({stdin:{contents:"export * from './api/patient/[action]/route';export {passwordHash} from './patient-auth';",resolveDir:path.resolve('carelink-hospital-portal/app')},bundle:true,write:false,external:['cloudflare:workers'],platform:'node',format:'cjs'}).outputFiles[0].text;
const api={exports:{}};
new Function('module','require',bundle)(api,n=>{assert.equal(n,'cloudflare:workers');return {env}});
const {GET,POST,passwordHash}=api.exports;
const dir='carelink-handoff/frontend/carelink-app/build/patient-sdk/res/raw/';
const read=n=>fs.readFileSync(dir+n,'utf8');
const origin=JSON.parse(fs.readFileSync('carelink-handoff/frontend/carelink-app/capacitor.config.json')).server.url.split('/mobile')[0];
let cookie='',saved=null,w,doc,offline=false,renewals=0,gets=0;
async function fetchMock(url,options={}){
 if(offline)throw Error('offline');
 if(url.endsWith('.bin'))return new Response(fs.readFileSync(dir+'growth_model.bin'));
 const headers=new Headers(options.headers);headers.set('origin',origin);headers.set('cookie',cookie);
 const req=new Request(new URL(url,origin),{...options,headers,signal:undefined});
 if(req.method==='GET')gets++;
 const result=await(req.method==='GET'?GET:POST)(req);
 if(result.headers.has('set-cookie'))cookie=result.headers.get('set-cookie').split(';')[0];
 return result;
}
const serverLogin=({username,password})=>fetchMock('/api/patient/login',{method:'POST',headers:{'Content-Type':'application/json','X-CareLink-Client':'patient'},body:JSON.stringify({username,password})});
function reopen(){
 w?.close();
 w=new JSDOM(read('patient_index.html'),{url:origin+'/_carelink_android/index.html',runScripts:'outside-only',pretendToBeVisual:true}).window;
 doc=w.document;
 const screen=w;
 const bridge={remembered:()=>!!saved,matches:id=>id===saved?.id,remember(id,username,password){saved={id,username,password};return true},forget(){saved=null;cookie=''},async renew(){renewals++;let response=await serverLogin(saved);screen.dispatchEvent(new screen.CustomEvent('carelink-renewed',{detail:response.status}))}};
 Object.assign(w,{CareLinkSession:bridge,fetch:fetchMock,scrollTo(){},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),ResizeObserver:class{observe(){}disconnect(){}},IntersectionObserver:class{observe(){}disconnect(){}}});
 w.HTMLCanvasElement.prototype.getContext=()=>null;
 w.eval(read('patient_script.js'));
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f){for(let i=0;i<200;i++){if(f())return;await wait(15)}throw Error('Timeout '+String(f)+' '+doc.body.textContent.slice(0,260))}
const button=label=>[...doc.querySelectorAll('button')].find(b=>b.textContent.trim()===label||b.getAttribute('aria-label')===label);
async function click(label){await until(()=>button(label)&&!button(label).disabled);button(label).click();await wait(40)}
const has=label=>doc.body.textContent.includes(label);
const fill=(name,value)=>doc.querySelector('[name="'+name+'"]').value=value;
async function login(name,pass){await until(()=>button('Sign in'));fill('username',name);fill('password',pass);await click('Sign in')}
async function create(id,name,password){
 const p={id,name:name+' Patient',username:name.toLowerCase(),ga:'20',registered:'2026-03-01',documents:[],notes:[{id:'note-'+name,date:'2026-03-25',text:name+' only'}]};
 db.prepare('INSERT INTO patients VALUES(?,?,?,?,?)').run(id,JSON.stringify(p),p.username,await passwordHash(password,id),id);
}
(async()=>{
 await create('one','Alice','sample-login-alice');await create('two','Bob','sample-login-bob');
 reopen();await until(()=>button('Sign in'));assert.equal(gets,0);
 await login('alice','invalid');await until(()=>has('Incorrect username or password.'));assert(!saved);
 await login('alice','sample-login-alice');await until(()=>has('Hello, Alice'));assert.equal(saved.id,'one');
 reopen();await until(()=>has('Hello, Alice'));assert.equal(renewals,0);assert(!button('Sign in'));
 db.exec('UPDATE patient_sessions SET expires_at=1');cookie='';reopen();await until(()=>has('Hello, Alice'));assert.equal(renewals,1);
 console.log('PASS first login, incorrect login, restart and expired session renewal');
 offline=true;reopen();await until(()=>button('Try again'));assert(!has('Hello, Alice'));assert(saved);
 offline=false;w.dispatchEvent(new w.Event('online'));await until(()=>has('Hello, Alice'));
 await click('My profile');offline=true;await click('Sign out of this account');await until(()=>button('Sign in'));assert(!saved);
 reopen();await until(()=>button('Sign in'));assert(!has('Alice'));
 console.log('PASS offline, reconnect, offline sign-out and reopen');
 offline=false;await login('bob','sample-login-bob');await until(()=>has('Hello, Bob'));reopen();await until(()=>has('Hello, Bob'));assert(!has('Alice'));
 await serverLogin({username:'alice',password:'sample-login-alice'});reopen();await until(()=>button('Sign in'));assert(!has('Hello, Alice'));assert(!saved);
 await login('bob','sample-login-bob');await until(()=>has('Hello, Bob'));
 db.prepare('UPDATE patients SET password_hash=? WHERE id=?').run(await passwordHash('example-change-pass','two'),'two');cookie='';
 reopen();await until(()=>button('Sign in'));assert(!saved);
 await login('bob','example-change-pass');await until(()=>has('Hello, Bob'));await click('My profile');
 fill('currentPassword','incorrect');fill('password','another-example-password');fill('confirm','another-example-password');await click('Update password');
 await until(()=>has('Current password is incorrect.'));assert(saved);cookie='';
 fill('currentPassword','example-change-pass');fill('password','another-example-password');fill('confirm','another-example-password');await click('Update password');
 await until(()=>has('Password changed.'));assert(!saved);reopen();await until(()=>button('Sign in'));
 console.log('PASS account switch, mismatched session, invalidated credentials and password change');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{w?.close();db.close()});
