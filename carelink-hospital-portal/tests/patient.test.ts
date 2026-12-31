import test from 'node:test';
import assert from 'node:assert/strict';
import {pregnancyDating,patientView} from '../app/patient-model';
import {passwordHash,equalHash} from '../app/patient-auth';
import {deletePatientData} from '../app/deletion';
test('pregnancy stage uses recorded EDD and advances by calendar day',()=>{
 const now=new Date('2026-11-07T10:00:00Z');const d=pregnancyDating({edd:'2027-03-27'},now);assert.equal(d.weeks,20);assert.equal(d.days,0);assert.equal(d.trimester,2);assert.equal(d.daysToDue,140);assert.equal(pregnancyDating({edd:'2027-03-27'},new Date('2026-11-06T20:30:00Z')).weeks,20);
 assert.equal(pregnancyDating({edd:'2027-03-27'},new Date('2026-11-08T00:00:00Z')).days,1);
});
test('registration GA has a dated reference; missing or impossible dating never invents current stage',()=>{
 const now=new Date('2026-11-07T00:00:00Z');const d=pregnancyDating({ga:'20',registered:'2026-10-31'},now);assert.equal(d.weeks,21);assert.equal(d.edd,'2027-03-20');assert.equal(d.recordedEdd,false);
 assert.equal(pregnancyDating({ga:'20'},now).weeks,null);assert.equal(pregnancyDating({edd:'2026-02-31'},now).edd,null);assert.equal(pregnancyDating({edd:'2020-01-01'},now).weeks,null);
});
test('patient projection includes own linked appointments, plans and archive without security internals',()=>{
 const raw={id:'one',name:'Fictional patient',username:'fictional',salt:'secret',password_hash:'secret',revision:9,documents:[{id:'d',key:'one/key',visits:[{id:'v',date:'2026-11-01',facility:'Test clinic'}],fields:[{id:'a',key:'next_appointment',name:'Next visit',section:'history',value:'2026-11-30',visitId:'v',status:'AI extracted — not reviewed'}]}],notes:[{id:'n',visitId:'v',type:'Doctor-reviewed RAG-assisted entry',structured_form:{next_appointment:'2026-12-01',documented_medications:'Documented test instruction'},text:'Test visit'}]};
 const p=patientView(deletePatientData(raw,'history',''));assert.equal(p.visits.length,1);assert.equal(p.documents.length,1);assert.equal(p.appointments.length,2);assert.equal(p.plans[0].value,'Documented test instruction');assert.equal(p.appointments[0].reviewed,false);
 for(const key of ['salt','password_hash','revision','trash','deletedAt','key'])assert.equal(key in p,false);assert.equal('key' in p.documents[0],false);
});
test('existing hospital PBKDF2 credentials validate without migration',async()=>{const hash=await passwordHash('fictional-test-password','salt');assert.equal(equalHash(hash,await passwordHash('fictional-test-password','salt')),true);assert.equal(equalHash(hash,await passwordHash('wrong','salt')),false);assert.equal(equalHash('short',hash),false);});
