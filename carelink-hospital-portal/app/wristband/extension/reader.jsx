import React from 'react'
import {createRoot} from 'react-dom/client'
import {Reader} from '../Picker'
import {isID} from '../band'

const params=new URLSearchParams(location.hash.slice(1))
const write=params.has('write')
const id=params.get(write?'write':'band')
const root=createRoot(document.querySelector('main'))
root.render(location.hash && !isID(id) ? <p>Invalid patient link. Reopen from the patient overview.</p>:<Reader id={id} write={write}/>)
