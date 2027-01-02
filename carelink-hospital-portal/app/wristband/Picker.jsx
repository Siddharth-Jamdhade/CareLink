'use client'
import React,{useEffect,useRef,useState} from 'react'
import {cloudRecords} from './cloud'
import {columns,encodeSummary,isID,useReader} from './band'

const styles = `
.cl-rx{--pine:#125347;--ink:#173d36;background:white;color:var(--ink);font:400 1rem/1.5 system-ui,sans-serif;margin:0 0 18px;padding:20px;border:1px solid #cde2dc;border-radius:18px;text-align:left;overflow-wrap:anywhere}
.cl-rx *{box-sizing:border-box}
.cl-rx .rx-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between}
.cl-rx .rx-actions{display:flex;flex-wrap:wrap;gap:8px}
.cl-rx h2,.cl-rx h3{margin:0;font:650 1.14rem/1.35 system-ui;color:var(--ink)}
.cl-rx h3{font-size:1rem}
.cl-rx p,.cl-rx small{font:400 .94rem/1.5 system-ui;color:#45645e;margin:4px 0;display:block;white-space:pre-wrap}
.cl-rx button,.cl-rx a{font:600 .94rem/1.35 system-ui;color:var(--pine);border:1px solid #bad5cc;background:#f7fbfa;padding:10px 15px;min-height:42px;border-radius:10px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
.cl-rx button:hover,.cl-rx a:hover{border-color:var(--pine);background:#e2f3ec}
.cl-rx button[aria-pressed=true],.cl-rx button.primary-rx{background:var(--pine);color:white}
.cl-rx button:disabled{cursor:default;opacity:.55}
.cl-rx article,.cl-rx .rx-panel{border-top:1px solid #d9e9e3;padding-top:16px;margin-top:16px}
.cl-rx .rx-hint{background:#fff6df;color:#704913;border-radius:10px;padding:12px;margin:14px 0}
.cl-rx [role=alert]{color:#842424;margin-top:12px}
.cl-rx label{font:600 .94rem/1.5 system-ui;display:block;margin:16px 0;color:var(--ink)}
.cl-rx input{font:400 .94rem/1.5 system-ui;display:block;width:100%;margin-top:6px;padding:9px;border-radius:9px;background:#f6faf9;border:1px solid #d4e4df;color:var(--ink)}
.cl-rx dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 20px;margin:12px 0}
.cl-rx dd{margin:0;font-weight:600}
.cl-rx dt{text-transform:capitalize;color:#45645e}
@media print{.cl-rx{display:none}}
`

const label=id=>'CL-'+id.slice(0,8).toUpperCase()
function Summary({rx}) {
  return <article><h3>{rx.patient} · {rx.date}</h3><p>{rx.visit} · {rx.facility}</p>
    {rx.medicines.map((m,i)=><dl key={i}>{columns.map(k=>
      <React.Fragment key={k}><dt>{k}</dt><dd>{m[k]}</dd></React.Fragment>)}</dl>)}
  </article>
}

export function Reader({id,write=false}) {
  const [rx,setRx]=useState(null), [keyFile,setKeyFile]=useState(null)
  const [result,setResult]=useState(null), [error,setError]=useState('')
  const [progress,setProgress]=useState(''), [busy,setBusy]=useState(false)
  const picker=useRef(null), version=useRef(0)
  useEffect(()=>{
    if(!result) return
    const clear=()=>setResult(null)
    const timer=setTimeout(clear,120000)
    window.addEventListener('pagehide',clear)
    return ()=>{clearTimeout(timer);window.removeEventListener('pagehide',clear)}
  },[result])
  async function preview(file) {
    const v=++version.current
    setResult(null);setRx(null);setError('')
    if(!file)return
    try {
      if(file.size>16384) throw Error('Choose a small fictional summary JSON file.')
      const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''))
      encodeSummary(data)
      if(version.current===v) setRx(data)
    } catch(e){if(version.current===v)setError(e.message)}
  }
  async function run() {
    setResult(null);setError('');setBusy(true);setProgress('Choose the ESP32 USB port.')
    try {
      const saved=await useReader(keyFile,id,write?rx:null,uid=>
        window.confirm('Save '+rx.patient+' for '+label(id)+' on band '+uid+'?\n\nConfirm both refer to the SAME fictional patient. The link is public. The summary cannot be replaced by this tool.'),setProgress)
      setResult(saved)
      setKeyFile(null)
      if(picker.current) picker.current.value=''
    } catch(e) {
      setError(e.name==='NotFoundError'?'No USB port selected.':e.name==='NetworkError'?
        'USB unavailable. Close Serial Monitor and other scanners, reconnect and try again.':e.message)
    } finally { setBusy(false);setProgress('') }
  }
  return <div className="cl-rx"><style>{styles}</style>
    <h2>{write?'Save prescription to band':'Read prescription from band'}</h2>
    <p>{id?'Expected patient · '+label(id)+' · ID ending '+id.slice(-8):'Standalone scan · verify the patient code after reading'}</p>
    <p className="rx-hint">Fictional records only. {write?'Use a blank NTAG216 or a matching CareLink link with space for one summary.':'This copy can be older than the cloud record.'}</p>
    {write&&<><label>Fictional prescription (.json)<input type="file" accept=".json" disabled={busy} onChange={e=>preview(e.target.files[0])}/></label>
      {rx&&!result&&<><strong>Preview · {encodeSummary(rx).length} of 408 bytes</strong><Summary rx={rx}/></>}</>}
    <label>Local reader key (band.key)<input type="file" ref={picker} disabled={busy} onChange={e=>{setKeyFile(e.target.files[0]);setResult(null);setError('')}}/></label>
    <p>Close Serial Monitor and any scanner using the USB port. The key stays on this laptop.</p>
    <div className="rx-actions" style={{marginTop:14}}>
      <button type="button" className="primary-rx" disabled={busy||!keyFile||(write&&(!rx||!isID(id)))} onClick={run}>{write?'Connect & write':'Connect & read'}</button>
      {result&&<button type="button" onClick={()=>setResult(null)}>Clear result</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    <div role="status">{progress}{result&&<>
      <article><h3>{write?'Saved and verified':'Wristband copy'} · {label(result.id)}</h3>
      <p>Read directly from the NTAG216. No cloud check. Result clears in two minutes.</p></article>
      <Summary rx={result.rx}/>
    </>}</div>
  </div>
}

export function PrescriptionPicker({id,launch=null}) {
  const [source,setSource]=useState(''), [items,setItems]=useState(null), [error,setError]=useState('')
  const active=useRef(null)
  useEffect(()=>()=>active.current?.abort(),[])
  async function select(mode) {
    active.current?.abort()
    setError('');setItems(null);setSource(mode)
    if(!mode)return
    const controller=new AbortController()
    active.current=controller
    if(mode!=='cloud') {
      if(launch) {
        try {await launch(mode,id)}
        catch {if(!controller.signal.aborted)setError('Reopen the portal and try the CareLink extension again.')}
      }
      return
    }
    const timer=setTimeout(()=>controller.abort('timeout'),10000)
    try {
      const records=await cloudRecords(id,controller.signal)
      if(!controller.signal.aborted)setItems(records)
    } catch(e) {
      if(!controller.signal.aborted || controller.signal.reason==='timeout') {
        setError(e instanceof TypeError || controller.signal.aborted?'Cloud unavailable. Check your connection or choose No internet.':e.message)
      }
    } finally {clearTimeout(timer)}
  }
  if(!isID(id))return null
  return <section data-carelink-prescriptions="" className="cl-rx" aria-label="Prescription source">
    <style>{styles}</style>
    <div className="rx-row"><div><h2>Prescriptions</h2><p>Is internet available?</p></div>
      <div className="rx-actions">
        {[['cloud','Yes · Cloud'],['band','No internet · Band'],['write','Save to band']].map(([mode,title])=>
          <button type="button" key={mode} aria-pressed={source===mode} onClick={()=>select(mode)}>{title}</button>)}
      </div>
    </div>
    {source&&<div className="rx-panel">
      <div className="rx-row"><h3>{source==='cloud'?'Cloud prescriptions':source==='band'?'Offline reader':'Band setup'} · {label(id)}</h3>
        <button type="button" onClick={()=>select('')}>Close</button></div>
      {error?<p role="alert">{error}</p>:source==='cloud'?<div aria-live="polite">
        {!items?<p>Retrieving prescriptions…</p>:!items.length?<p>No prescription uploads or reviewed medication entries found for this profile.</p>:
          items.map((item,i)=><article key={i}><h3>{item.name}</h3><small>{item.date||'Date not recorded'} · {item.source}</small>
            {item.fields.map((field,j)=><p key={j}>{field}</p>)}
            {item.file&&/^\/api\/portal\?file=/.test(item.file)&&<a href={item.file} target="_blank" rel="noreferrer">Open original</a>}</article>)}
      </div>:launch?<p>Continue in the CareLink reader tab. The reader checks the selected patient ID.</p>:
        <Reader key={source} id={id} write={source==='write'}/>}
    </div>}
  </section>
}
