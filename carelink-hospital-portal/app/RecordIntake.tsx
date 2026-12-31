'use client';
import {useEffect,useRef,useState} from 'react';
import {Camera,Images,Trash2,FileText,Upload} from 'lucide-react';
function FilePreview({file}:{file:File}){
 const [url,setUrl]=useState('');
 useEffect(()=>{if(!file.type.startsWith('image/'))return;const preview=URL.createObjectURL(file);setUrl(preview);return()=>URL.revokeObjectURL(preview)},[file]);
 return url?<img src={url} alt={'Selected record: '+file.name}/>:<div className="intake-pdf"><FileText size={32}/><span>PDF record</span></div>;
}
export default function RecordIntake({p,busy,onSubmit}:any){
 const gallery=useRef<HTMLInputElement>(null),camera=useRef<HTMLInputElement>(null);
 const [files,setFiles]=useState<File[]>([]),[error,setError]=useState('');
 function add(list:FileList|null){
  if(!list||busy)return;
  const selected=Array.from(list),valid=selected.filter(f=>f.size>0&&f.size<=10*1024*1024&&['image/jpeg','image/png','image/webp','application/pdf'].includes(f.type));
  setError(valid.length===selected.length?'':'Some files could not be added. Choose JPEG, PNG, WebP or PDF files up to 10 MB each.');
  setFiles(old=>[...old,...valid].filter((f,i,a)=>a.findIndex(x=>x.name===f.name&&x.size===f.size&&x.lastModified===f.lastModified)===i));
 }
 return <form className="record-intake" onSubmit={e=>{e.preventDefault();if(files.length&&!busy)onSubmit(e,files)}}>
  <p className="intake-subtitle">Select multiple images for this visit</p>
  <div className="intake-options">
   <button type="button" disabled={busy} onClick={()=>camera.current?.click()}><Camera size={28}/><strong>Camera</strong><small>Capture a page, then add another</small></button>
   <button type="button" disabled={busy} onClick={()=>gallery.current?.click()}><Images size={28}/><strong>Gallery</strong><small>Select multiple images or PDFs</small></button>
  </div>
  <input ref={gallery} className="intake-file" aria-label="Gallery images or PDFs" type="file" multiple disabled={busy} accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>{add(e.target.files);e.target.value=''}}/>
  <input ref={camera} className="intake-file" aria-label="Camera photo" type="file" disabled={busy} accept="image/*" capture="environment" onChange={e=>{add(e.target.files);e.target.value=''}}/>
  {error&&<p className="record-error" role="alert">{error}</p>}
  <div className="intake-selection-count" aria-live="polite">{files.length?`${files.length} file${files.length===1?'':'s'} selected · one visit`:'No files selected yet'}</div>
  <div className="intake-preview-grid">{files.map((f,i)=><div className="intake-preview" key={f.name+'-'+f.size+'-'+f.lastModified}>
   <FilePreview file={f}/><div className="intake-preview-caption"><strong title={f.name}>{f.name}</strong><small>{(f.size/1024/1024).toFixed(1)} MB</small></div>
   <button className="intake-remove" type="button" disabled={busy} aria-label={'Remove '+f.name} onClick={()=>setFiles(old=>old.filter((_,j)=>j!==i))}><Trash2 size={15}/></button>
  </div>)}</div>
  <label>Visit Type<select name="visitType" defaultValue="auto" disabled={busy}><option value="auto">Auto-detect from records</option>{['ANC Visit','Lab Report','Ultrasound','Prescription','ANC Card','Other'].map(type=><option key={type}>{type}</option>)}</select></label>
  <label>Visit date (optional)<input name="date" type="date" disabled={busy}/></label>
  <label>Visit grouping<select name="visitId" disabled={busy}><option value="">Create one new visit for these pages</option>{(p.documents||[]).flatMap((d:any)=>d.visits||[]).filter((v:any,i:number,a:any[])=>a.findIndex(x=>x.id===v.id)===i).map((v:any,i:number)=><option key={v.id} value={v.id}>Existing visit {i+1} · {v.date||'Date not recorded'}</option>)}</select></label>
  <p className="info">AI-extracted details are transcribed from your records, not an AI diagnosis or treatment recommendation. Check each source before using these details.</p>
  <small>All selected pages belong to one visit. Originals are saved to cloud. JPEG, PNG, WebP or PDF · maximum 10 MB per file. Camera availability depends on your device and browser.</small>
  <button className="primary intake-submit" disabled={busy||!files.length}><Upload size={17}/>{busy?'Uploading & processing…':'Upload & Process'}</button>
 </form>
}
