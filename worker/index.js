import {compare,simulate,anomalies} from './scenarios.js';
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const fail=(message,status=400)=>json({error:message},status);
const token=()=>crypto.randomUUID();
const cookie=request=>(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('ip_demo='))?.slice(8);
async function propose(env,s){
 const evidence=s.events.slice(0,3).map(([time,title,detail])=>({time,title,detail}));
 const fallback={candidate:s.fix,evidence,source:'rules',reason:'Restore the last healthy configuration.'};
 if(env.AI_ENABLED!=='true'||!env.AI)return fallback;
 // A small daily request cap limits exposure. The account must remain on Workers Free.
 const day=new Date().toISOString().slice(0,10);
 const slot=await env.DB.prepare('INSERT INTO ai_budget(day,requests) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET requests=requests+1 WHERE requests<10 RETURNING requests').bind(day).first();
 if(!slot)return fallback;
 try{
  const model=env.AI_MODEL==='gpt-oss'?'@cf/openai/gpt-oss-20b':'@cf/qwen/qwen3-30b-a3b-fp8';
  const response=await env.AI.run(model,{messages:[
   {role:'system',content:'Return JSON only with candidate (integer) and reason. Use only supplied evidence. Never execute changes.'},
   {role:'user',content:JSON.stringify({parameter:s.parameter,baseline:s.baseline,events:evidence})}
  ],max_tokens:256});
  const raw=response.response??response.choices?.[0]?.message?.content;
  const result=typeof raw==='string'?JSON.parse(raw):raw;
  if(!result||!compare(s,result.candidate).valid)return fallback;
  return {candidate:result.candidate,reason:String(result.reason||'Evidence-backed candidate').slice(0,500),evidence,source:model};
 }catch{return fallback;}
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
 try{
  if(request.method==='POST'){
   if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return fail('Same-origin JSON required',403);
  }
  if(url.pathname==='/api/incidents'&&request.method==='GET'){
   const rows=await env.DB.prepare('SELECT data FROM incidents ORDER BY id').all();
   return json(rows.results.map(r=>JSON.parse(r.data)));
  }
  let session=cookie(request);
  if(url.pathname==='/api/session'&&request.method==='POST'){
   const existing=session&&await env.DB.prepare('SELECT id FROM sessions WHERE id=? AND created>?').bind(session,Date.now()-86400000).first();
   if(existing)return json({ok:true});
   session=token();await env.DB.prepare('INSERT INTO sessions(id,created) VALUES(?,?)').bind(session,Date.now()).run();
   return json({ok:true},200,{'Set-Cookie':'ip_demo='+session+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=86400'});
  }
  if(!session||!await env.DB.prepare('SELECT id FROM sessions WHERE id=? AND created>?').bind(session,Date.now()-86400000).first())return fail('Start a demo session',401);
  if(request.method==='GET'&&url.pathname==='/api/tests'){
   const rows=await env.DB.prepare('SELECT id,incident_id,config,seed,threshold,created FROM regression_tests WHERE session_id=? ORDER BY created DESC').bind(session).all();
   return json(rows.results);
  }
  if(request.method!=='POST')return fail('Method not allowed',405);
  const raw=await request.text();if(raw.length>2048)return fail('Request too large',413);
  const input=JSON.parse(raw||'{}');
  const row=await env.DB.prepare('SELECT data FROM incidents WHERE id=?').bind(String(input.incident||'IP-042')).first();
  if(!row)return fail('Unknown incident',404);
  const s=JSON.parse(row.data);
  const action=url.pathname.slice(5);
  if(action==='investigate'){
   const signals=anomalies([1,1.1,1.2,s.baseError],1);
   return json({proposal:await propose(env,s),signals,tools:['read_events','read_metrics','validate_candidate']});
  }
  if(action==='compare'){
   const result=compare(s,input.candidate);
   if(!result.valid)return json(result);
   const id=token();
   await env.DB.prepare("INSERT INTO runs(id,session_id,incident_id,candidate,stage,updated) VALUES(?,?,?,?,'compared',?)").bind(id,session,s.id,input.candidate,Date.now()).run();
   return json({...result,run:id});
  }
  if(action==='approve'){
   if(input.confirm!==true||!compare(s,input.candidate).valid)return fail('Validated candidate and demo approval required',403);
   const changed=await env.DB.prepare("UPDATE runs SET stage='approved',updated=? WHERE id=? AND session_id=? AND incident_id=? AND candidate=? AND stage='compared'").bind(Date.now(),String(input.run||''),session,s.id,input.candidate).run();
   if(!changed.meta.changes)return fail('Compare this candidate first',409);
   return json({run:input.run,stage:'approved'});
  }
  const run=await env.DB.prepare('SELECT * FROM runs WHERE id=? AND session_id=? AND incident_id=?').bind(String(input.run||''),session,s.id).first();
  if(!run)return fail('Approved run required',403);
  if(action==='simulate'){
   if(run.stage!=='approved')return fail('Approval required',409);
   const result=simulate(s,run.candidate);
   const changed=await env.DB.prepare("UPDATE runs SET stage='simulated',result=?,updated=? WHERE id=? AND stage='approved'").bind(JSON.stringify(result),Date.now(),run.id).run();
   if(!changed.meta.changes)return fail('Run already advanced',409);
   return json({stage:'simulated',result});
  }
  if(action==='verify'){
   if(run.stage!=='simulated')return fail('Simulation required',409);
   const result=JSON.parse(run.result);
   if(!result.every(r=>r.errorRate<=s.threshold))return fail('Recovery threshold failed',409);
   await env.DB.prepare("UPDATE runs SET stage='verified',updated=? WHERE id=? AND stage='simulated'").bind(Date.now(),run.id).run();
   return json({stage:'verified',result});
  }
  if(action==='save-test'){
   if(run.stage!=='verified')return fail('Verified run required',409);
   const id=run.id;
   await env.DB.prepare('INSERT OR IGNORE INTO regression_tests(id,session_id,incident_id,config,seed,threshold,created) VALUES(?,?,?,?,42,?,?)').bind(id,session,s.id,run.candidate,s.threshold,Date.now()).run();
   return json({id,stage:'saved'});
  }
  return fail('Unknown endpoint',404);
 }catch{return fail('Request could not be completed',400);}
}};
