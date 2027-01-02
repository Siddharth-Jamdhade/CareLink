import {dashboardField} from '../verification'

const itemKeys = ['prescription','medications','documented_medications']
const value = v => typeof v==='string' || typeof v==='number' ? String(v).trim() : ''

export function prescriptions(patient) {
  const items=[]
  for(const d of patient.documents||[]) {
    const prescription = [d.category,d.intakeVisitType,d.documentType].some(v=>/^prescription$/i.test(v))
    const fields=(d.fields||[]).filter(f=>dashboardField(d,f) &&
      (prescription || /^(prescription|medication|medications|documented_medications|medicine|medication_name)$/i.test(f.key)))
      .filter(f=>value(f.value)).map(f=>[value(f.name)||value(f.key),value(f.value),value(f.unit)].filter(Boolean).join(' · '))
    if(!prescription && !fields.length) continue
    let key=d.key
    if(!key && d.url) {
      try {key=new URL(d.url,'https://portal.local').searchParams.get('file')} catch {}
    }
    const file=typeof key==='string' && key.startsWith(patient.id+'/') ? '/api/portal?file='+encodeURIComponent(key) : ''
    items.push({name:value(d.name)||'Prescription',date:d.date||d.uploaded||'',fields,file,
      source:fields.length?'Reviewed fields':'Original upload · review status unconfirmed'})
  }
  for(const n of patient.notes||[]) {
    if(n.type!=='Clinician entered' && !n.type?.startsWith('Doctor-reviewed')) continue
    const fields=itemKeys.filter(k=>value(n.structured_form?.[k])).map(k=>k.replaceAll('_',' ')+' · '+value(n.structured_form[k]))
    if(fields.length) items.push({name:'Medication note',date:n.date||'',fields,source:n.type})
  }
  return {id:patient.id,items:items.sort((a,b)=>String(b.date).localeCompare(String(a.date)))}
}

export async function cloudRecords(id,signal) {
  const result=await fetch('/api/portal?view=prescriptions&patient='+encodeURIComponent(id),
    {cache:'no-store',credentials:'same-origin',signal,redirect:'error'})
  if(result.status===401 || result.status===403) throw Error('Sign in to the hospital portal again.')
  if(!result.ok) throw Error('Cloud records are unavailable. Retry or choose the band.')
  const data=await result.json()
  if(data.id===id && Array.isArray(data.items)) return data.items
  // The earlier portal API returns its hospital directory for unrecognized views.
  const active=data.patients?.find(p=>p.id===id && !p.deletedAt)
  if(!active) throw Error('No active profile matched this patient. Reopen the patient overview.')
  return prescriptions(active).items
}
