import {normalizeCloudResponse} from './cloud-response.js';
export const cloudEnabled=env=>env.CLOUD_AI_ENABLED==='true'&&env.CLOUD_AI_FREE_PLAN_CONFIRMED==='true'&&!!env.AI;
export async function cloudAvailable(env){
 if(!cloudEnabled(env))return false;
 if(env.SELF_OPS_ENABLED!=='true')return true;
 try{return (await env.DB.prepare("SELECT enabled FROM self_controls WHERE name='cloud_ai'").first())?.enabled===1;}catch{return false;}
}
export async function completeCloud(env,messages,schema){
 if(!await cloudAvailable(env))return null;
 const day=new Date().toISOString().slice(0,10);
 const slot=await env.DB.prepare('INSERT INTO ai_budget(day,requests) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET requests=requests+1 WHERE requests<12 RETURNING requests').bind(day).first();
 if(!slot)throw Error('Daily cloud inference limit reached');
 let result;
 try{result=await env.AI.run('@cf/qwen/qwen3.8-27b',{
  messages:[{role:'system',content:'Return only a JSON object matching this schema: '+JSON.stringify(schema)+' '+messages.filter(m=>m.role==='system').map(m=>m.content).join(' ')},...messages.filter(m=>m.role!=='system')],
  max_tokens:1024
 });}catch(e){
  const message=String(e?.message||'');
  const category=/paid|billing|payment/i.test(message)?'paid-plan-required':/quota|neuron|limit|429/i.test(message)?'quota':/format|schema|parameter|invalid|400/i.test(message)?'invalid-parameters':/auth|permission|403/i.test(message)?'permission':'provider-error';
  throw Error('Cloud inference '+category);
 }
 return {result:normalizeCloudResponse(result),source:'cloudflare-qwen'};
}
