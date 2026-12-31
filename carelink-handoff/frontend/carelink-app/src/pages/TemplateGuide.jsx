import React from 'react';

export default function TemplateGuide({value,onChange}){
 const custom=typeof value==='object';
 return <fieldset><label>Instruction for future matches
  <select value={custom?'custom':value} onChange={e=>onChange(e.target.value==='custom'?{answer:'',confirmed:false}:e.target.value)}>
   <option value="fields">Check the reviewed fields and leave missing values blank</option>
   <option value="source">Check original sources and record discrepancies</option>
   <option value="timing">Record onset, duration and changes</option>
   <option value="units">Check the test, value, unit and report date</option>
   <option value="followup">Check follow-up instructions and the next appointment</option>
   <option value="custom">Write a reusable instruction</option>
  </select>
  <small>Eligible patterns update the shared checklist automatically. Patient details and private notes stay in this record.</small>
 </label>
 {custom&&<>
   <label>Reusable documentation instruction
    <textarea rows={3} value={value.answer} maxLength={320} onChange={e=>onChange({answer:e.target.value,confirmed:false})}
     placeholder="For example, record the source of the referral and the reason given."/>
   </label>
   <small>Use general instructions only. Exclude names, numbers, identifiers, case notes, diagnoses and treatment advice.</small>
   <label><input type="checkbox" checked={value.confirmed} onChange={e=>onChange({...value,confirmed:e.target.checked})}/> I checked this instruction and approve sharing it across matching cases.</label>
 </>}
 </fieldset>
}
