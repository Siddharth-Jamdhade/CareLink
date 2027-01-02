import React from 'react'
import {createRoot} from 'react-dom/client'
import {PrescriptionPicker} from '../Picker'
import {isID} from '../band'

let root,host,current
const patient=()=>new URLSearchParams(location.search).get('patient')
async function launch(mode,id) {
  if(id!==patient() || !await chrome.runtime.sendMessage({mode,id}))throw Error('Reopen the patient.')
}

function update() {
  if(!globalThis.document?.body)return
  const profile=document.querySelector('main .patient-summary')
  const id=patient()
  const enabled=profile && isID(id) && profile.querySelector('.identity')?.textContent.includes('CL-'+id.slice(0,8).toUpperCase()) &&
    new URLSearchParams(location.search).get('view')!=='cloud' && !document.querySelector('[data-carelink-prescriptions]')
  if(root && (!enabled || current!==id || profile.previousElementSibling!==host)) {
    root.unmount()
    host.remove()
    root=null
  }
  if(!enabled || root)return
  current=id
  host=document.createElement('div')
  profile.before(host)
  const mount=document.createElement('div')
  host.attachShadow({mode:'closed'}).append(mount)
  root=createRoot(mount)
  root.render(<PrescriptionPicker id={id} launch={launch}/>)
}
const observer=new MutationObserver(update)
function attach(){
  observer.observe(document.body,{childList:true,subtree:true,characterData:true})
  update()
}
window.addEventListener('pagehide',()=>{
  observer.disconnect()
  root?.unmount()
  host?.remove()
  root=null
})
window.addEventListener('pageshow',attach)
window.addEventListener('popstate',update)
attach()
