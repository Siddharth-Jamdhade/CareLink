import {env} from 'cloudflare:workers';
import {passwordHash,tokenHash,equalHash} from '../../../patient-auth';
import {patientView} from '../../../patient-model';
import {cloudPatientData} from '../../../deletion';
const config=()=>env as unknown as {DB:D1Database;BUCKET:R2Bucket};
const COOKIE='__Host-carelink_patient';
const json=(data:unknown,status=200,headers:Record<string,string>={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}});
function cookie(req:Request){return(req.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';}
function setCookie(value:string,maxAge=28800){return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;}
async function session(req:Request){const token=cookie(req);if(!/^[a-f0-9]{64}$/.test(token))return null;return config().DB.prepare('SELECT s.patient_id,p.data FROM patient_sessions s JOIN patients p ON p.id=s.patient_id WHERE s.token_hash=? AND s.expires_at>?').bind(await tokenHash(token),Date.now()).first<{patient_id:string;data:string}>();}
async function throttle(key:string,limit:number){const now=Date.now();const row=await config().DB.prepare('INSERT INTO patient_login_limits (key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<? THEN 1 ELSE attempts+1 END,expires_at=CASE WHEN expires_at<? THEN excluded.expires_at ELSE expires_at END RETURNING attempts').bind(key,now+900000,now,now).first<{attempts:number}>();return (row?.attempts||0)<=limit;}
const responseMessages={acknowledged:'Patient confirmed understanding',callback_requested:'Patient requests nurse callback'};

async function viewWithReview(raw:any){
 const view=patientView(raw);
 const {documents,visits,appointments}=view;
 const version=documents.length||visits.length||appointments.length
  ?await tokenHash(JSON.stringify([documents,visits,appointments])):null;
 const responses=(raw.acknowledgements||[]).filter((item:any)=>item.version===version);
 return {...view,recordReview:{version,acknowledged:responses.some((item:any)=>item.type==='acknowledged'),callbackRequested:responses.some((item:any)=>item.type==='callback_requested')}};
}
export async function GET(req:Request){
 try{const account=await session(req);if(!account)return json({error:'Sign in with your hospital-issued username and password.'},401);
 const action=new URL(req.url).pathname.split('/').at(-1);
 if(action==='me')return json({role:'patient',patient:await viewWithReview(JSON.parse(account.data))});
 if(action==='file'){
  const id=new URL(req.url).searchParams.get('document');const p=cloudPatientData(JSON.parse(account.data));const doc=p.documents?.find((d:any)=>d.id===id);if(!doc)return json({error:'Document not found.'},404);
  const key=doc.key||(doc.url?new URL(doc.url,'https://local').searchParams.get('file'):null);if(!key||!key.startsWith(account.patient_id+'/'))return json({error:'Document not found.'},404);
  const file=await config().BUCKET.get(key);if(!file)return json({error:'Document not found.'},404);
  const mime=file.httpMetadata?.contentType||'application/octet-stream';const safe=['application/pdf','image/jpeg','image/png','image/webp'].includes(mime);
  return new Response(file.body,{headers:{'Content-Type':safe?mime:'application/octet-stream','Content-Disposition':safe?'inline':'attachment','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }return json({error:'Not found.'},404);
 }catch{return json({error:'Cloud connection unavailable. Please retry.'},503);}
}
export async function POST(req:Request){
 const origin=new URL(req.url).origin;
 if(req.headers.get('origin')!==origin||req.headers.get('X-CareLink-Client')!=='patient')return json({error:'Request not allowed.'},403);
 if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON required.'},415);
 try{
  const action=new URL(req.url).pathname.split('/').at(-1),db=config().DB;
  if(action==='login'){
   if(Number(req.headers.get('content-length')||0)>4096)return json({error:'Invalid credentials.'},400);
   const body=await req.json() as any,username=typeof body.username==='string'?body.username.trim().toLowerCase():'',password=typeof body.password==='string'?body.password:'';
   if(!username||username.length>120||!password||password.length>256)return json({error:'Incorrect username or password.'},401);
   // CF-Connecting-IP is set by Cloudflare; never trust caller-supplied forwarding chains.
   const ip=req.headers.get('cf-connecting-ip')||'local';const keys=[await tokenHash('user:'+username),await tokenHash('ip:'+ip)];
   const [byUser,byIP]=await Promise.all([throttle(keys[0],12),throttle(keys[1],60)]);if(!byUser||!byIP)return json({error:'Too many sign-in attempts. Try again in 15 minutes.'},429,{'Retry-After':'900'});
   const row=await db.prepare('SELECT id,data,password_hash,salt FROM patients WHERE username=?').bind(username).first<{id:string;data:string;password_hash:string;salt:string}>();
   const candidate=await passwordHash(password,row?.salt||'carelink-invalid-account-salt');
   if(!row||!equalHash(candidate,row.password_hash))return json({error:'Incorrect username or password.'},401);
   const token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
   await db.batch([db.prepare('DELETE FROM patient_sessions WHERE expires_at<?').bind(Date.now()),db.prepare('DELETE FROM patient_login_limits WHERE expires_at<?').bind(Date.now()),db.prepare('INSERT INTO patient_sessions (token_hash,patient_id,expires_at) VALUES (?,?,?)').bind(await tokenHash(token),row.id,Date.now()+28800000),db.prepare('DELETE FROM patient_login_limits WHERE key=?').bind(keys[0])]);
   return json({role:'patient',patient:await viewWithReview(JSON.parse(row.data))},200,{'Set-Cookie':setCookie(token)});
  }
  const account=await session(req);if(!account)return json({error:'Your session expired. Please sign in again.'},401);
  if(action==='acknowledge'){
   const {type,version}=await req.json() as {type:string;version:string};
   if((type!=='acknowledged'&&type!=='callback_requested')||typeof version!=='string'||!(/^[a-f0-9]{64}$/).test(version))return json({error:'Invalid record response.'},422);
   for(let attempt=0;attempt<5;attempt++){
    const row=await db.prepare('SELECT data FROM patients WHERE id=?').bind(account.patient_id).first<{data:string}>();
    if(!row)return json({error:'Patient record unavailable.'},404);
    const raw=JSON.parse(row.data),patient=await viewWithReview(raw);
    if(patient.recordReview.version!==version)return json({error:'Your records changed. Refresh to see the latest version.'},409);
    if(raw.deletedAt&&type==='callback_requested')return json({error:'Contact your maternity care team directly about this archived record.'},409);
    const responses=raw.acknowledgements||[];
    if(responses.some((item:any)=>item.version===version&&item.type===type))return json({patient});
    const updated={...raw,revision:(raw.revision||0)+1,acknowledgements:[...responses,{id:crypto.randomUUID(),type,version,message:responseMessages[type],created_at:new Date().toISOString()}]};
    const saved=await db.prepare('UPDATE patients SET data=? WHERE id=? AND data=?').bind(JSON.stringify(updated),account.patient_id,row.data).run();
    if(saved.meta.changes)return json({patient:await viewWithReview(updated)});
   }
   return json({error:'Your record is being updated. Please try again.'},409);
  }
  if(action==='logout'){await db.prepare('DELETE FROM patient_sessions WHERE token_hash=?').bind(await tokenHash(cookie(req))).run();return json({signedOut:true},200,{'Set-Cookie':setCookie('',0)});}
  if(action==='password'){
   const body=await req.json() as any;if(typeof body.currentPassword!=='string'||body.currentPassword.length>256||typeof body.password!=='string'||body.password.length<12||body.password.length>256)return json({error:'Use a new password with 12–256 characters and enter your current password.'},422);
   const row=await db.prepare('SELECT salt,password_hash FROM patients WHERE id=?').bind(account.patient_id).first<{salt:string;password_hash:string}>();if(!row||!equalHash(await passwordHash(body.currentPassword,row.salt),row.password_hash))return json({error:'Current password is incorrect.'},401);
   const salt=crypto.randomUUID(),hashed=await passwordHash(body.password,salt);
   const changed=await db.prepare('UPDATE patients SET password_hash=?,salt=? WHERE id=? AND password_hash=?').bind(hashed,salt,account.patient_id,row.password_hash).run();if(!changed.meta.changes)return json({error:'Password changed elsewhere. Sign in again.'},409);
   await db.prepare('DELETE FROM patient_sessions WHERE patient_id=?').bind(account.patient_id).run();return json({signedOut:true},200,{'Set-Cookie':setCookie('',0)});
  }
  return json({error:'Not found.'},404);
 }catch{return json({error:'Unable to complete this request. Please retry.'},503);}
}
