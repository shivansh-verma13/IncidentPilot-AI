import {selfOpsRequest} from './self-ops.js';
import {accountRequest} from './accounts.js';
import {showcase,reportStatus} from './showcase.js';
import {ingestSentry,opsRequest} from './ops.js';
import {compare,simulate} from './scenarios.js';
import {cachedInvestigation} from './ai-cache.js';
import {shouldSample,recordSignal,readSignals} from './signals.js';
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const fail=(message,status=400)=>json({error:message},status);
const token=()=>crypto.randomUUID();
const cookie=request=>(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('ip_demo='))?.slice(8);
async function handle(request,env){
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
 try{
  if(url.pathname.startsWith('/api/self-ops/'))return await selfOpsRequest(request,env);
  if(url.pathname.startsWith('/api/account/')||url.pathname.startsWith('/api/workspace/'))return await accountRequest(request,env);
  if(url.pathname==='/api/integrations/github-status')return await reportStatus(request,env);
  if(url.pathname==='/api/monitor'&&request.method==='GET')return json(await readSignals(env.DB));
  if(url.pathname==='/api/showcase'&&request.method==='GET')return json(await showcase(env));
  if(url.pathname==='/api/integrations/sentry')return await ingestSentry(request,env);
  if(url.pathname.startsWith('/api/ops/'))return await opsRequest(request,env);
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
   return json(await cachedInvestigation(env,s));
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
}

async function currentApp(request,env,ctx){
 const path=new URL(request.url).pathname;
 let response;
 try{response=await handle(request,env);}catch{response=json({error:'Service unavailable'},503);}
 if(ctx&&shouldSample(path))ctx.waitUntil(recordSignal(env.DB,response.status).catch(()=>{}));
 return response;

}
import {routeRelease} from './releases.js';
import {analytics,countResponse} from './analytics.js';
import {probeRelease} from './probe.js';
import {repairRelease} from './auto-repair.js';
import {checkRelease} from './auto-rollback.js';

export default {
 async scheduled(event,env,ctx){
  if(Date.now()-event.scheduledTime>=60000)return;
  const raw=request=>currentApp(request,env);
  let result=await checkRelease(env,raw,event.scheduledTime);
  if(result.outcome==='inactive')result=await repairRelease(env,raw,event.scheduledTime);
  console.log('Release check',result.outcome);
 },
 async fetch(request,env,ctx){
 const start=Date.now(),url=new URL(request.url),path=url.pathname;
 async function current(){
  if(path==='/api/repair-health'&&request.method==='GET'){
   const result=await probeRelease(req=>new URL(req.url).pathname==='/api/showcase'
    ? currentApp(req,env) : env.REPAIR_ASSETS.fetch(req),url.origin);
   return json({ok:result==='healthy'},result==='healthy'?200:503);
  }
  if(path==='/api/analytics')return analytics(request,env);
  if(path==='/recovery'){
   url.pathname='/';
   return env.ASSETS.fetch(new Request(url,request));
  }
  const response=await currentApp(request,env,ctx);
  if(path.startsWith('/assets/')&&response.status===404&&env.BASELINE)return env.BASELINE.fetch(request);
  return response;
 }
 let response;
 try{response=await routeRelease(request,env,ctx,current);}
 catch{response=fail('Service unavailable',503);}
 ctx?.waitUntil(countResponse(env.DB,path,response.status,Math.max(0,Date.now()-start)).catch(()=>console.warn('Request counter unavailable')));
 return response;
}};
