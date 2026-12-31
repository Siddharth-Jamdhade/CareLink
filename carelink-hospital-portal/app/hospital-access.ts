import {env} from 'cloudflare:workers';
import {getChatGPTUser} from './chatgpt-auth';
export async function hospitalUser(){
 const user=await getChatGPTUser();if(!user)return null;
 const config=env as unknown as {CARELINK_STAFF_EMAILS?:string;CARELINK_DOCTOR_EMAILS?:string};
 const allowed=[...(config.CARELINK_STAFF_EMAILS||'').split(','),...(config.CARELINK_DOCTOR_EMAILS||'').split(',')].map(v=>v.trim().toLowerCase()).filter(Boolean);
 return allowed.includes(user.email.toLowerCase())?user:null;
}
