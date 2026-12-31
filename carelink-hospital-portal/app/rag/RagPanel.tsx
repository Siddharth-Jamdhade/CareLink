'use client';
import {useCallback,useEffect,useState} from 'react';
import NurseDataEntry from './NurseDataEntry';
export default function RagPanel({patientId,week,onSaved,doctorName,initialMode='entry'}:{doctorName:string;patientId?:string;week?:string;onSaved:()=>void;initialMode?:string}){
 const [capabilities,setCapabilities]=useState<any>({});
 const request=useCallback(async(path:string,body?:any,method='POST')=>{const multipart=body instanceof FormData;const response=await fetch(path,{method,headers:multipart?undefined:{'Content-Type':'application/json'},body:method==='GET'?undefined:multipart?body:JSON.stringify(body||{})});const data:any=await response.json();if(!response.ok)throw Error(data.error||'RAG request failed.');return data;},[]);
 useEffect(()=>{request('/api/rag/status',undefined,'GET').then(setCapabilities).catch(()=>{});},[request]);
 return <NurseDataEntry doctorName={doctorName} patientId={patientId} initialWeek={week} request={request} initialMode={initialMode} isDoctor={!!capabilities.doctor} voiceAvailable={!!capabilities.voice_available} onSaved={onSaved}/>;
}
