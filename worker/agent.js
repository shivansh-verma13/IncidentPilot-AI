import {compare,rollingAnomalies} from './scenarios.js';

const proposalSchema={type:'object',properties:{candidate:{type:'integer'},reason:{type:'string'}},required:['candidate','reason'],additionalProperties:false};
const planSchema={type:'object',properties:{order:{type:'string',enum:['events_first','metrics_first']}},required:['order'],additionalProperties:false};

function parseJson(raw){
 if(typeof raw!=='string')return raw;
 return JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));
}

async function complete(env,messages,schema){
 if(env.LOCAL_MODEL_URL){
  const url=new URL(env.LOCAL_MODEL_URL);
  if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password)throw Error('Local model must use loopback HTTP');
  const response=await fetch(new URL('/v1/chat/completions',url),{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({model:'local',messages,temperature:0,max_tokens:128,response_format:{type:'json_schema',json_schema:{name:'result',strict:true,schema}}}),
   signal:AbortSignal.timeout(30000)
  });
  if(!response.ok)throw Error('Local model unavailable');
  return {result:parseJson((await response.json()).choices?.[0]?.message?.content),source:'local-model'};
 }
 if(env.AI_ENABLED!=='true'||!env.AI)return null;
 const day=new Date().toISOString().slice(0,10);
 const slot=await env.DB.prepare('INSERT INTO ai_budget(day,requests) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET requests=requests+1 WHERE requests<10 RETURNING requests').bind(day).first();
 if(!slot)throw Error('Daily application inference limit reached');
 const model=env.AI_MODEL==='gpt-oss'?'@cf/openai/gpt-oss-20b':'@cf/qwen/qwen3.8-27b';
 const response=await env.AI.run(model,{messages,max_tokens:256});
 return {result:parseJson(response.response??response.choices?.[0]?.message?.content),source:model};
}

export async function suggest(env,scenario,events,signals){
 return complete(env,[
  {role:'system',content:'Return only JSON with candidate (integer) and reason (string). Copy the restoration value explicitly stated in the final event. Do not use the current baseline. Never execute changes.'},
  {role:'user',content:JSON.stringify({parameter:scenario.parameter,restorationRecord:events.at(-1)})}
 ],proposalSchema);
}

// The planner may select read-only tools. Approval and simulation remain separate.
export async function investigate(env,scenario){
 const trace=[];
 const allowed=new Set(['read_events','read_metrics','validate_candidate']);
 const invoke=(tool,fn)=>{
  if(!allowed.has(tool)||trace.length>=3)throw Error('Tool permission or step limit exceeded');
  const result=fn();trace.push({tool,status:'completed'});return result;
 };
 let order=['read_events','read_metrics'],fallbackReason=null;
 try{
  const plan=await complete(env,[
   {role:'system',content:'Plan the incident investigation. Return JSON with order set to events_first or metrics_first. Both events and metrics will be read before proposing a fix.'},
   {role:'user',content:JSON.stringify({incident:scenario.title,service:scenario.service,parameter:scenario.parameter})}
  ],planSchema);
  if(plan){
   const choice=plan.result?.order;
   if(!['events_first','metrics_first'].includes(choice))throw Error('Invalid tool plan');
   order=choice==='metrics_first'?['read_metrics','read_events']:['read_events','read_metrics'];
  }
 }catch(error){fallbackReason=error.message==='Daily application inference limit reached'?error.message:'Model plan unavailable or invalid';}
 let events=[],signals=[];
 for(const tool of order){
  if(tool==='read_events')events=invoke(tool,()=>scenario.events.slice(0,4).map(([time,title,detail],i)=>({id:'event-'+i,time,title,detail})));
  else signals=invoke(tool,()=>rollingAnomalies([0.2,0.3,0.2,scenario.baseError],0.2));
 }
 const evidenceSupported=events.some(e=>/reduced|increased|changed/i.test(e.detail))&&signals.some(s=>s.anomalous);
 if(!evidenceSupported)return {proposal:null,trace,signals,tools:[...allowed],nextSteps:['Inspect deployment records','Check recent service metrics']};
 let candidate=scenario.fix,reason='Restore the last healthy configuration.',source='rules';
 if(!fallbackReason)try{
  const suggestion=await suggest(env,scenario,events,signals);
  if(suggestion){
   if(suggestion.result&&compare(scenario,suggestion.result.candidate).valid){
    candidate=suggestion.result.candidate;reason=String(suggestion.result.reason||reason).slice(0,500);source=suggestion.source;
   }else fallbackReason='Model proposal failed validation';
  }
 }catch(error){fallbackReason=error.message==='Daily application inference limit reached'?error.message:'Model unavailable or returned invalid output';}
 const validation=invoke('validate_candidate',()=>compare(scenario,candidate));
 if(!validation.valid)return {proposal:null,trace,signals,tools:[...allowed],nextSteps:['Review the latest configuration and metrics']};
 return {proposal:{candidate,reason,source,evidence:events,fallbackReason},trace,signals,tools:[...allowed],validation};
}
