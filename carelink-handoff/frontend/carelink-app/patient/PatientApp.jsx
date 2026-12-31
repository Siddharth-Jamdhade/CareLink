'use client';
import React,{useCallback,useEffect,useState,useRef} from 'react';
import {ChevronDown,MapPin,ClipboardCheck,NotebookPen,FlaskConical,ScanLine,Utensils,Pill,Info,TriangleAlert,Files,Stethoscope,Baby,ArrowUpRight,Eye,EyeOff,FileText,Clock,CalendarCheck,Heart,Home,CalendarDays,FolderHeart,ClipboardList,User,LogOut,RefreshCw,ChevronRight,ShieldCheck,Phone,LockKeyhole,CheckCircle} from 'lucide-react';
import {getWeekInfo} from './weekInfo';
import BabyScene,{warmModel} from './BabyScene';
const tabs=[['home','Home',Home],['baby','My baby',Baby],['appointments','Visits',CalendarDays],['records','Records',FolderHeart],['plan','Plan',ClipboardList],['profile','Profile',User]];
const reviewLabels={
 en:{gotIt:'Got it',question:'Request a call',pending:'New records are ready',review:'Review',confirmed:'Review saved.',requested:'Your team can see your callback request.',attended:'Attended'},
 hi:{gotIt:'समझ गई',question:'कॉल का अनुरोध करें',pending:'नए रिकॉर्ड तैयार हैं',review:'देखें',confirmed:'पुष्टि दर्ज हो गई।',requested:'कॉल का अनुरोध दर्ज हो गया।',attended:'उपस्थित'},
 mr:{gotIt:'समजले',question:'फोनची विनंती करा',pending:'नवीन नोंदी तयार आहेत',review:'पाहा',confirmed:'पुष्टी नोंदवली आहे.',requested:'फोनची विनंती नोंदवली आहे.',attended:'उपस्थित'}
};
const show=v=>v===null||v===undefined||v===''?'Not recorded':String(v);
function date(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return show(value);return new Date(value+'T12:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});}
import {request} from './client';
const device=window.CareLinkSession;
let renewal=null;
function renewSession(){
 if(!renewal){
  renewal=new Promise(resolve=>{
   const done=event=>{
    clearTimeout(timer);
    window.removeEventListener('carelink-renewed',done);
    resolve(event?.detail||503);
   };
   const timer=setTimeout(done,45000);
   window.addEventListener('carelink-renewed',done);
   device.renew();
  }).finally(()=>{renewal=null;});
 }
 return renewal;
}
async function currentRecord(){
 let result;
 try{result=await request('me');}
 catch(e){
  if(e.status!==401||!device?.remembered())throw e;
  const status=await renewSession();
  if(status===401||status===403)throw e;
  if(status===429)throw Error('Too many sign-in attempts. Try again in 15 minutes.');
  if(status!==200)throw Error('Could not reconnect to your hospital. Please try again.');
  result=await request('me');
 }
 return result.patient;
}

function Brand(){return <div className="cp-brand"><Heart fill="currentColor" size={25}/>CareLink</div>}
function Status({reviewed}){
 const Icon=reviewed?CheckCircle:Clock;
 return <span className={'cp-status '+(reviewed?'reviewed':'')}><Icon size={15}/>{reviewed?'Recorded by care team':'Awaiting review'}</span>
}
function Fields({items}){
 return items.length?<dl className="cp-measures">{items.map(f=><div key={f.id}>
  <dt>{f.name}</dt><dd><strong>{show(f.value)} {f.unit}</strong><Status reviewed={f.reviewed}/></dd>
 </div>)}</dl>:<p className="cp-empty">No entries yet.</p>
}
function Title({icon:Icon,children,tone='teal'}){
 return <h2 className="cp-section-title"><span className={'cp-emblem '+tone}><Icon size={21}/></span>{children}</h2>
}
function Notice({children,urgent=false}){
 const Icon=urgent?TriangleAlert:Info;
 return <div className={'cp-info'+(urgent?' cp-urgent':'')}><Icon size={18}/><p>{children}</p></div>
}
function Fold({icon:Icon,label,count,children}){
 return <details className="cp-fold">
  <summary><Icon size={20}/><span>{label}</span>{count!=null&&<b>{count}</b>}<ChevronDown className="cp-caret" size={18}/></summary>
  <div className="cp-inside">{children}</div>
 </details>
}
function Entry({title,value,source,when,reviewed}){
 return <article className="cp-entry">
  <h4>{title||'Care note'}</h4>
  <div className="cp-prewrap">{value}</div>
  {(source||when)&&<small>{[source,when&&date(when)].filter(Boolean).join(' · ')}</small>}
  {reviewed!==undefined&&<Status reviewed={reviewed}/>}
 </article>
}
function Source({document}){
 return <a className="cp-source" href={'/api/patient/file?document='+encodeURIComponent(document.id)} target="_self" rel="noreferrer"><FileText size={18}/>{document.name||document.category||'Original document'}<ArrowUpRight size={15}/></a>
}
function Notes({items,empty}){
 return items.length?items.map(p=><Entry key={p.id} title={p.title} value={p.value} source={p.source} when={p.date} reviewed={!!p.reviewed}/>):<p className="cp-empty">{empty}</p>
}
function Contacts({patient}){return <section className="cp-card cp-panel cp-contacts">
 <Title icon={Phone}>Care contacts</Title>
 {patient.carePhone?<a className="cp-contact" href={'tel:'+patient.carePhone.replace(/[^+0-9]/g,'')}><span>Care team</span>{patient.carePhone}</a>:<p className="cp-empty">Ask your hospital to add a care team number.</p>}
 {patient.emergencyPhone&&<a className="cp-contact" href={'tel:'+patient.emergencyPhone.replace(/[^+0-9]/g,'')}><span>{patient.emergencyName||'Emergency contact'}</span>{patient.emergencyPhone}</a>}
 <Notice urgent>For urgent concerns, call your care team or local emergency services. This app isn't monitored for emergencies.</Notice>
 </section>}
function Visit({visit:v,first}){
 return <details className="cp-visitbox" open={first}>
  <summary><CalendarDays size={19}/><span>{date(v.date)}</span><b>Visit {v.number}</b><ChevronDown className="cp-caret" size={19}/></summary>
  <div className="cp-visitbody">
   <div className="cp-place"><MapPin size={18}/><div><strong>{show(v.facility)}</strong>
    {(v.provider||v.status)&&<small>{[v.provider,v.status].filter(Boolean).join(' · ')}</small>}</div></div>
   {v.fields.length>0&&<Fields items={v.fields}/>}
   {v.notes.map(n=><Entry key={n.id} title={n.type} value={n.text} source={n.author} when={n.date}/>)}
   {v.documents.map(doc=><Source key={doc.id} document={doc}/>)}
  </div>
 </details>
}
export default function PatientApp(){
 const [restoring,setRestoring]=useState(()=>device?.remembered()?'checking':'');
 const [patient,setPatient]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[tab,setTab]=useState('home'),[preview,setPreview]=useState(null);
 const version=useRef(0),active=useRef(false),refreshing=useRef(false);
 function invalidate(){
  device?.forget();
  version.current++; setPatient(null); setPreview(null); setTab('home'); setMessage(''); setVisible(false);
 }
 useEffect(()=>{
  if(restoring!=='checking')return;
  const generation=++version.current;
  setError('');
  currentRecord().then(record=>{
   if(version.current!==generation)return;
   if(!device.matches(record.id)){
    invalidate();setError('Your account changed. Please sign in again.');
   }else setPatient(record);
   setRestoring('');
  }).catch(e=>{
   if(version.current!==generation)return;
   if(e.status===401||e.status===403){
    invalidate();setRestoring('');setError('Please sign in again.');
   }else{setError(e.message);setRestoring('retry');}
  });
  return ()=>{version.current++};
 },[restoring]);
 useEffect(()=>{
  const retry=()=>setRestoring(state=>state==='retry'?'checking':state);
  window.addEventListener('online',retry);
  return ()=>window.removeEventListener('online',retry);
 },[]);
 const refresh=useCallback(async()=>{
  if(!patient?.id||active.current||refreshing.current)return;
  refreshing.current=true;
  const generation=++version.current;
  try{
   const record=await currentRecord();
   if(version.current!==generation)return;
   if(record.id!==patient.id){
    invalidate();
    setError('Your account changed. Please sign in again.');
    return;
   }
   setPatient(record);setError('');
  }catch(e){
   if(version.current!==generation)return;
   if(e.status===401||e.status===403){invalidate();setError('Please sign in again.')}else setError(e.message);
  }finally{refreshing.current=false}
 },[patient?.id]);
 function startAction(){version.current++;active.current=true;setBusy(true);setError('')}
 function finishAction(){active.current=false;setBusy(false)}
 useEffect(()=>{
  if(!patient)return;
  const visibleRefresh=()=>{if(!document.hidden)refresh()};
  document.addEventListener('visibilitychange',visibleRefresh);
  window.addEventListener('carelink-resume',refresh);
  window.addEventListener('online',visibleRefresh);
  const timer=setInterval(visibleRefresh,60000);
  return ()=>{
   document.removeEventListener('visibilitychange',visibleRefresh);
   window.removeEventListener('carelink-resume',refresh);
   window.removeEventListener('online',visibleRefresh);
   clearInterval(timer);
  };
 },[patient?.id,refresh]);
 async function login(event){
  event.preventDefault();
  if(active.current)return;
  const element=event.currentTarget;
  const form=new FormData(element);
  const username=String(form.get('username')).trim();
  startAction();
  setMessage('');
  try{
   const {patient:record}=await request('login',{username,password:form.get('password')});
   if(record.username?.toLowerCase()!==username.toLowerCase()){
    invalidate();
    throw Error('The account could not be verified. Please sign in again.');
   }
   if(device&&!device.remember(record.id,username,form.get('password'))){
    setMessage('This phone could not save your login. Sign in again next time.');
   }
   element.reset();
   setVisible(false);
   setPatient(record);
   setTab('home');
   setPreview(null);
  }catch(e){setError(e.message);}
  finally{finishAction();}
 }
 async function logout(){
  startAction();
  try{
   if(!device)await request('logout',{});
  }finally{invalidate();setRestoring('');finishAction();}
 }
 async function authenticatedAction(action,body){
  try{return await request(action,body);}
  catch(e){
   if(e.status!==401||e.message==='Current password is incorrect.'||!device?.remembered())throw e;
   const current=await currentRecord();
   if(current.id!==patient.id)throw e;
   return request(action,body);
  }
 }
 async function changePassword(event){
  event.preventDefault();startAction();
  const form=new FormData(event.currentTarget);
  if(form.get('password')!==form.get('confirm')){setError('New passwords do not match.');finishAction();return;}
  try{
   await authenticatedAction('password',{currentPassword:form.get('currentPassword'),password:form.get('password')});
   invalidate();setMessage('Password changed. Please sign in with your new password.');
  }catch(e){
   if(e.status===401&&e.message!=='Current password is incorrect.')invalidate();
   setError(e.message);
  }finally{finishAction();}
 }
 const [tasks,setTasks]=useState({});
 useEffect(()=>setTasks({}),[patient?.id]);
 const [visible,setVisible]=useState(false);
 useEffect(()=>{
  if(!patient||navigator.connection?.saveData||/2g/.test(navigator.connection?.effectiveType||''))return;
  const id=setTimeout(()=>warmModel().catch(()=>{}),850);
  return ()=>clearTimeout(id)
 },[patient?.id]);
 const [language,setLanguage]=useState('en');
 useEffect(()=>{setLanguage(navigator.language.split('-')[0]);},[]);
 const labels=reviewLabels[language]||reviewLabels.en;
 async function respond(type){
  if(active.current||busy||!patient?.recordReview?.version)return;
  startAction();setMessage('');
  try{
   const result=await authenticatedAction('acknowledge',{type,version:patient.recordReview.version});
   if(result.patient.id!==patient.id){
    invalidate();
    setError('Your account changed. Please sign in again.');
    return;
   }
   setPatient(result.patient);
   setMessage(type==='callback_requested'?labels.requested:labels.confirmed);
  }catch(error){
   if(error.status===401)invalidate();
   if(error.status===409){
    active.current=false;
    await refresh();
   }
   setError(error.message);
  }
  finally{finishAction();}
 }
 function go(next){setError('');setTab(next);setMessage('');window.scrollTo({top:0,behavior:'instant'});}

 if(restoring)return <main className="cp-app cp-login">
  <section className="cp-card"><Brand/>
   {restoring==='checking'?<p role="status">Opening your records…</p>:<>
    <p role="alert" className="cp-error">{error}</p>
    <button className="cp-primary" onClick={()=>setRestoring('checking')}>Try again</button>
   </>}
   <button onClick={logout}>Sign out of this account</button>
  </section>
 </main>
 if(!patient)return <main className="cp-app cp-login">
  <section className="cp-welcome">
   <div className="cp-banner"><Brand/><h1>Your pregnancy,<br/>one week<br/>at a time.</h1></div>
   <form onSubmit={login}>
    <h2>Welcome back</h2><p className="cp-muted">Sign in with the details from your hospital.</p>
    <label>Username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck="false" required maxLength="120"/></label>
    <label>Password<span className="cp-password"><input name="password" type={visible?'text':'password'} autoComplete="current-password" required maxLength="256"/>
     <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></span></label>
    {error&&<p role="alert" className="cp-error">{error}</p>}{message&&<p role="status">{message}</p>}
    <button className="cp-primary" disabled={busy}><LockKeyhole size={18}/>{busy?'Signing in…':'Sign in'}</button>
    <details><summary>Need help signing in?</summary><p>Ask your hospital for your patient username or a password reset.</p></details>
   </form>
  </section>
 </main>;
  const review=patient.recordReview;
 const reviewActions=review?.version&&<><div className="cp-grid">
  <button className="mint" disabled={busy||review.acknowledged} onClick={()=>respond('acknowledged')}><CheckCircle size={18}/>{labels.gotIt}</button>
  <button className="peach" disabled={busy||review.callbackRequested} onClick={()=>respond('callback_requested')}><Phone size={18}/>{labels.question}</button>
 </div>{message&&<p className="cp-status reviewed" role="status">{message}</p>}</>;
 const d=patient.dating,week=d.weeks,canModel=week!==null&&week>=12&&week<=40,modelWeek=preview??(canModel?week:20),info=getWeekInfo(modelWeek),isPreview=!canModel||modelWeek!==week;
 const upcoming=patient.appointments.filter(a=>!a.attended&&(!/^\d{4}-\d{2}-\d{2}$/.test(a.date)||a.date>=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}))).sort((a,b)=>(a.date||"").localeCompare(b.date||""));
 const diet=patient.plans.filter(p=>/diet/i.test(p.title)),plans=patient.plans.filter(p=>!/diet/i.test(p.title));

 const next=upcoming[0];
 const titles={home:'Hello, '+(patient.name||'there').split(' ')[0],baby:'My baby',appointments:'Visits',records:'Medical records',plan:'My care plan',profile:'My profile'};
 return <div className="cp-app">
  <header className="cp-header"><Brand/><div>
   <button aria-label="Refresh records" disabled={busy} onClick={async()=>{setBusy(true);await refresh();setBusy(false)}}><RefreshCw size={19}/></button>
   <button className="cp-avatar" aria-label="My profile" aria-current={tab==='profile'?'page':undefined} onClick={()=>go('profile')}>{patient.photo?<img src={patient.photo} alt=""/>:(patient.name||'P').charAt(0)}</button>
  </div></header>
  <main className="cp-main">
   <h1>{titles[tab]}</h1>
   {error&&<p role="alert" className="cp-error">{error}</p>}
   {tab==='home'&&<>
    <section className="cp-hero">
     <div className="cp-cover">
      <span className="cp-kicker">{d.trimester?'Trimester '+d.trimester:'Pregnancy'}</span>
      <h2>{week===null?'Dates pending':<>Week {week}<small>{d.days} {d.days===1?'day':'days'}</small></>}</h2>
      <p>Estimated due date</p><strong>{date(d.edd)}</strong>
     </div>
     <div className="cp-track">
      {d.progress!==null&&<><progress max="100" value={d.progress} aria-label="Time through 40 weeks"/><div className="cp-row"><span>Week 1</span><span>Week 40</span></div></>}
      <p>{d.daysToDue===null?'Ask your care team to record your dates.':d.daysToDue>0?d.daysToDue+' days until your estimated due date':d.daysToDue===0?'Your estimated due date is today.':'Past your estimated date. Check with your care team.'}</p>
     </div>
    </section>
    {review?.version&&!review.acknowledged&&!review.callbackRequested&&<section className="cp-notice cp-row"><span>{labels.pending}</span><button onClick={()=>go('records')}>{labels.review}</button></section>}
    <button className="cp-card cp-next" onClick={()=>go('appointments')}><span className="cp-tile"><CalendarDays/></span><span>Next visit<strong>{next?date(next.date)+(next.time?' · '+next.time:''):'No upcoming visit'}</strong>{next?.facility&&<small>{next.facility}</small>}</span><ChevronRight/></button>
    <button className="cp-feature" onClick={()=>go('baby')}><img src="./growth-v2.webp" alt=""/><span><strong>My baby in 3D</strong><span>{canModel?'Explore week '+week:'Explore weeks 12–40'}</span></span><ChevronRight/></button>
    <div className="cp-grid">
     <button className="cp-card cp-shortcut" onClick={()=>go('records')}><FolderHeart/><strong>Records</strong><span>{patient.documents.length} documents</span></button>
     <button className="cp-card cp-shortcut" onClick={()=>go('plan')}><ClipboardList/><strong>Care plan</strong><span>Care & meals</span></button>
    </div>
    <Contacts patient={patient}/>
   </>}
   {tab==='baby'&&<>
    <section className="cp-card cp-growth">
     <div className="cp-row"><h2>Week {modelWeek}</h2>{isPreview&&canModel?<button onClick={()=>setPreview(null)}>My week · {week}</button>:<span className="cp-kicker">{isPreview?'Preview':'Current week'}</span>}</div>
     <BabyScene week={modelWeek}/>
     <div className="cp-slider">
      <button aria-label="Previous week" disabled={modelWeek<=12} onClick={()=>setPreview(modelWeek-1)}>−</button>
      <input aria-label="Preview pregnancy week" aria-valuetext={'Week '+modelWeek} type="range" min="12" max="40" value={modelWeek} onChange={e=>setPreview(Number(e.target.value))}/>
      <button aria-label="Next week" disabled={modelWeek>=40} onClick={()=>setPreview(modelWeek+1)}>+</button>
     </div>
     <p className="cp-muted">Illustration only. This isn't a scan or health assessment.</p>
     {!canModel&&<p>Preview covers weeks 12–40. {week===null?'Your week is not recorded.':'Your recorded week is '+week+'.'}</p>}
    </section>
    <section className="cp-card"><h2>{info.title}</h2><p className="cp-size">{info.size.charAt(0).toUpperCase()+info.size.slice(1)}</p>
     <ul>{info.body.replace(/\.\s+(?=[A-Z])/g,'.\n').split('\n').map((s,i)=><li key={i}>{s}</li>)}</ul>
     <a href={info.nhs_url} target="_self" rel="noreferrer">NHS guide to week {modelWeek} <ArrowUpRight size={16}/></a>
    </section>
   </>}
   {tab==='appointments'&&<>
    <section className="cp-card"><h2>Appointments</h2>
     <p className="cp-muted">Confirm times and bookings with your care team.</p>
     {!patient.appointments.length?<p>No visits scheduled yet.</p>:[...upcoming,...patient.appointments.filter(a=>!upcoming.includes(a))].map(a=><article className="cp-appointment" key={a.id}>
      <span className="cp-tile">{a.attended?<CalendarCheck/>:<CalendarDays/>}</span><div>
       <h3>{date(a.date)} {a.time||''}</h3>
       <p>{[a.facility,a.provider].filter(Boolean).join(' · ')}</p>
       <Status reviewed={a.reviewed}/> {a.attended&&<span className="cp-status reviewed">{labels.attended}</span>}
       {a.documentId&&<Source document={{id:a.documentId,name:'Appointment document'}}/>}
      </div></article>)}
    </section>
    <section className="cp-card"><h3>Previous visits</h3>
     {patient.visits.length?[...patient.visits].reverse().map(v=><article className="cp-note" key={v.id}><strong>{date(v.date)}</strong><p>Visit {v.number} · {show(v.facility)}</p></article>):<p>No previous visits.</p>}
     <button onClick={()=>go('records')}>View records</button>
    </section>{reviewActions}
   </>}
   {tab==='records'&&<>
    <section className="cp-card cp-panel">
     <Title icon={Stethoscope}>Visit history</Title>
     {!patient.visits.length&&<p className="cp-empty">No visits recorded yet.</p>}
     {[...patient.visits].reverse().map((visit,i)=><Visit key={visit.id} visit={visit} first={i===0}/>)}
     <Notice>Check details marked “Awaiting review” with your care team.</Notice>
    </section>
    <section className="cp-card cp-panel">
     <Title icon={Files} tone="blue">Reports &amp; documents</Title>
     <Fold icon={FileText} label="Original documents" count={patient.documents.length}>
      {patient.documents.length?patient.documents.map(doc=><div key={doc.id}><Source document={doc}/><small>{date(doc.date)}</small></div>):<p className="cp-empty">No documents yet.</p>}
     </Fold>
     <Fold icon={FlaskConical} label="Lab results" count={patient.laboratory.length}><Fields items={patient.laboratory}/></Fold>
     <Fold icon={ScanLine} label="Ultrasound" count={patient.ultrasound.length}><Fields items={patient.ultrasound}/></Fold>
    </section>{reviewActions}
   </>}
   {tab==='plan'&&<>
    <section className="cp-card cp-panel">
     <Title icon={NotebookPen}>Care instructions</Title>
     <Notes items={plans} empty="Ask about your care plan at your next visit."/>
    </section>
    <section className="cp-card cp-panel">
     <Title icon={Pill} tone="blue">Supplements &amp; immunisation</Title>
     <Fields items={[...patient.supplements,...patient.immunisation]}/>
     <Notice>Follow your clinician's instructions. Don't change medicines based on unreviewed text.</Notice>
    </section>
    <section className="cp-card cp-panel">
     <Title icon={Utensils} tone="apricot">My diet plan</Title>
     <Notes items={diet} empty="No personal plan recorded. Ask your care team about your needs."/>
     <Fold icon={Utensils} label="Everyday meal ideas">
      <p className="cp-muted">General examples only. Check with your care team about allergies or specific needs.</p>
      <dl className="cp-meals">{[['Breakfast','Porridge, fruit and pasteurised yoghurt'],['Lunch','Rice or roti, dal and washed vegetables'],['Snack','Fruit or plain yoghurt'],['Dinner','Vegetables, grains and lentils']].map(([meal,food])=><div key={meal}><dt>{meal}</dt><dd>{food}</dd></div>)}</dl>
      <a href="https://www.nhs.uk/pregnancy/keeping-well/have-a-healthy-diet/" target="_self" rel="noreferrer">NHS pregnancy nutrition <ArrowUpRight size={16}/></a>
     </Fold>
    </section>
    <section className="cp-card cp-panel">
     <Title icon={ClipboardCheck}>At my next visit</Title>
     <div className="cp-tasks">{['Bring my records.','Ask about tests and medicines.','Confirm my next appointment and delivery plans.'].map((task,i)=>
      <label key={task}><input type="checkbox" checked={!!tasks[i]} onChange={()=>setTasks(t=>({...t,[i]:!t[i]}))}/><span>{task}</span></label>
     )}</div>
     <a href="https://www.nhs.uk/pregnancy/your-pregnancy-care/your-antenatal-care-and-appointments/" target="_self" rel="noreferrer">About antenatal care <ArrowUpRight size={16}/></a>
    </section><Contacts patient={patient}/>
   </>}
     {tab==='profile'&&<><section className="cp-card"><div className="cp-identity">{patient.photo?<img src={patient.photo} alt={patient.name}/>:<span>{(patient.name||'P').charAt(0)}</span>}<div><h2>{patient.name}</h2><p>@{patient.username}</p></div></div><dl className="cp-fields">{[['Age',patient.age],['Blood group',patient.blood],['Weight (kg)',patient.weight],['GPL score',patient.gpl],['Mobile',patient.mobile],['Address',patient.address],['Registered',date(patient.registered)],['Expected delivery',date(d.edd)],['Gestational age',week===null?null:week+' weeks, '+d.days+' days'],['Dating source',d.source],['Assigned clinician',patient.clinician]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{show(value)}</dd></div>)}</dl><p className="cp-muted">Ask your hospital to correct any details.</p></section><Contacts patient={patient}/><details className="cp-card"><summary>Change password</summary><form onSubmit={changePassword}><label>Current password<input type="password" name="currentPassword" autoComplete="current-password" required maxLength="256"/></label><label>New password<input type="password" name="password" autoComplete="new-password" required minLength="12" maxLength="256"/></label><label>Confirm new password<input type="password" name="confirm" autoComplete="new-password" required minLength="12" maxLength="256"/></label><p className="cp-muted">Use at least 12 characters. Changing your password signs out all sessions.</p><button className="cp-primary" disabled={busy}>Update password</button></form></details><button onClick={logout} disabled={busy}><LogOut size={18}/> Sign out of this account</button></>}

   <footer className="cp-footer"><Clock size={15}/> Updated {new Date(patient.syncedAt).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}</footer>
  </main>
  <nav className="cp-nav" aria-label="Patient navigation">{tabs.slice(0,5).map(([key,label,Icon])=><button key={key} aria-current={key===tab?'page':undefined} onClick={()=>go(key)}><Icon size={22}/><span>{label}</span></button>)}</nav>
 </div>
}
