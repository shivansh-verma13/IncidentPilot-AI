import {completeCloud,cloudEnabled} from './cloud-ai.js';
import {completeLocal} from './agent.js';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {userFor} from './accounts.js';
import {selfOperator} from './self-ops.js';

const encoder=new TextEncoder();
const keySets=new Map();
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const error=(message,status)=>response({error:message},status);
const list=value=>String(value||'').split(',').map(x=>x.trim()).filter(Boolean);
const uuid=()=>crypto.randomUUID();
const clean=(v,n)=>String(v||'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,n);
function workerMapping(env){
 try{const m=JSON.parse(env.CF_WORKERS_JSON||'{}');return m&&typeof m==='object'&&!Array.isArray(m)?m:{};}catch{return {};}
}
const projectAllowed=(env,id)=>list(env.SENTRY_PROJECT_IDS).includes(String(id))||Object.hasOwn(workerMapping(env),String(id));
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');

export async function authenticate(request,env){
 const team=String(env.ACCESS_TEAM_DOMAIN||'');
 if(!team&&!env.ACCESS_AUD&&env.OPS_OWNER_ACCESS==='true'){
  const origin=env.APP_ORIGIN||'https://incidentpilot-ai.incidentpilot-ai.workers.dev';
  if(new URL(request.url).origin!==origin)return null;
  const user=await userFor(request,env.DB);
  if(await selfOperator(env.DB,user))return {email:'owner:'+user.id,approver:false,owner:true};
  return null;
 }
 if(!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team)||!env.ACCESS_AUD)return null;
 const token=request.headers.get('Cf-Access-Jwt-Assertion');
 if(!token)return null;
 try{
  const issuer='https://'+team;
  if(!keySets.has(issuer))keySets.set(issuer,createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs')));
  const {payload}=await jwtVerify(token,keySets.get(issuer),{issuer,audience:env.ACCESS_AUD,algorithms:['RS256'],requiredClaims:['exp','sub']});
  const email=typeof payload.email==='string'?payload.email.toLowerCase():'';
  const approver=list(env.OPS_APPROVERS).map(x=>x.toLowerCase()).includes(email);
  const viewer=approver||list(env.OPS_VIEWERS).map(x=>x.toLowerCase()).includes(email);
  return email&&viewer?{email,approver}:null;
 }catch{return null;}
}

async function limitedBody(request,max=262144){
 if(Number(request.headers.get('content-length'))>max)throw Error('Body too large');
 const reader=request.body?.getReader();if(!reader)return new Uint8Array();
 const chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Body too large');}chunks.push(value);}
 const all=new Uint8Array(size);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length;}return all;
}

export async function verifySentry(bytes,signature,secret){
 if(!secret||!/^([a-f0-9]{64})$/i.test(signature||''))return false;
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const sig=Uint8Array.from(signature.match(/../g),x=>parseInt(x,16));
 return crypto.subtle.verify('HMAC',key,sig,bytes);
}

async function audit(env,actor,action,target){
 await env.DB.prepare('INSERT INTO ops_audit(id,actor,action,target,created) VALUES(?,?,?,?,?)').bind(uuid(),actor,action,target,Date.now()).run();
}

export async function ingestSentry(request,env){
 if(!env.SENTRY_WEBHOOK_SECRET||!env.SENTRY_PROJECT_IDS)return error('Integration not configured',503);
 if(request.method!=='POST')return error('Method not allowed',405);
 let bytes;try{bytes=await limitedBody(request);}catch{return error('Body too large',413);}
 if(!await verifySentry(bytes,request.headers.get('Sentry-Hook-Signature'),env.SENTRY_WEBHOOK_SECRET))return error('Invalid signature',401);
 if(request.headers.get('Sentry-Hook-Resource')!=='issue')return error('Unsupported resource',400);
 let data;try{data=JSON.parse(new TextDecoder().decode(bytes));}catch{return error('Invalid JSON',400);}
 const issue=data?.data?.issue;
 const id=String(issue?.id||''),project=String(issue?.project?.id||'');
 if(!/^\d{1,20}$/.test(id)||!/^\d{1,20}$/.test(project)||!list(env.SENTRY_PROJECT_IDS).includes(project))return error('Issue or project not allowed',403);
 const digest=hex(await crypto.subtle.digest('SHA-256',bytes));
 const now=Date.now(),seen=Date.parse(issue.lastSeen);
 if(!Number.isFinite(seen)||seen>now+300000)return error('Invalid issue timestamp',400);
 const title=clean(issue.title||'Sentry issue',160),level=clean(issue.level||'error',24),status=clean(issue.status||'unresolved',24);
 await env.DB.batch([
  env.DB.prepare('INSERT OR IGNORE INTO live_webhooks(digest,received) VALUES(?,?)').bind(digest,now),
  env.DB.prepare(`INSERT INTO live_incidents(id,project_id,title,level,status,last_seen,received) VALUES(?,?,?,?,?,?,?)
   ON CONFLICT(id) DO UPDATE SET title=excluded.title,level=excluded.level,status=excluded.status,last_seen=excluded.last_seen,received=excluded.received
   WHERE excluded.last_seen>live_incidents.last_seen AND excluded.project_id=live_incidents.project_id`).bind(id,project,title,level,status,seen,now)
 ]);
 return response({accepted:true},202);
}

function actions(env,project){
 let map;try{map=JSON.parse(env.OPS_ACTIONS_JSON||'{}');}catch{return [];}
 if(!Array.isArray(map))return [];
 return map.filter(a=>a&&/^[a-z0-9_-]{1,64}$/.test(a.key||'')&&String(a.projectId)===project)
  .map(a=>({key:a.key,label:clean(a.label||a.key,120)}));
}

export async function sentryWindow(env,incident,start,end){
 if(incident.id.startsWith('cf_')){
  const worker=await cloudflareWindow(env,incident.project_id,start,end);
  if(!worker||worker.requests===0)throw Error('No Worker traffic in this window');
  return {count:worker.errors,capped:false,start,end,worker};
 }
 if(!env.SENTRY_ORG||!env.SENTRY_READ_TOKEN||!/^[a-z0-9_-]+$/i.test(env.SENTRY_ORG))throw Error('Sentry read access not configured');
 const url=new URL('https://sentry.io/api/0/organizations/'+encodeURIComponent(env.SENTRY_ORG)+'/issues/'+incident.id+'/events/');
 url.searchParams.set('start',new Date(start).toISOString());url.searchParams.set('end',new Date(end).toISOString());
 url.searchParams.set('per_page','100');
 const r=await fetch(url,{headers:{Authorization:'Bearer '+env.SENTRY_READ_TOKEN},signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!r.ok)throw Error('Sentry read failed');
 const rows=await r.json();
 if(!Array.isArray(rows)||rows.some(x=>String(x.projectID)!==incident.project_id||!Number.isFinite(Date.parse(x.dateCreated))))throw Error('Invalid Sentry response');
 const count=rows.filter(x=>Date.parse(x.dateCreated)>=start&&Date.parse(x.dateCreated)<end).length;
 const next=r.headers.get('link')||'';
 return {count,capped:rows.length>=100||/rel="next"[^,]*results="true"/.test(next),start,end};
}

export async function cloudflareWindow(env,project,start,end){
 let mapping;try{mapping=JSON.parse(env.CF_WORKERS_JSON||'{}');}catch{return null;}
 const script=mapping?.[project];
 if(!script)return null;
 if(!env.CF_ANALYTICS_TOKEN||!/^[a-f0-9]{32}$/i.test(env.CF_ACCOUNT_ID||'')||!/^[a-z0-9_-]{1,63}$/i.test(script))throw Error('Cloudflare analytics not configured');
 const query='query Metrics($accountTag: string!, $scriptName: string!, $start: Time!, $end: Time!) { viewer { accounts(filter: {accountTag: $accountTag}) { workersInvocationsAdaptive(limit: 1, filter: {scriptName: $scriptName, datetime_geq: $start, datetime_leq: $end}) { sum { requests errors } } } } }';
 const r=await fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+env.CF_ANALYTICS_TOKEN,'Content-Type':'application/json'},
  body:JSON.stringify({query,variables:{accountTag:env.CF_ACCOUNT_ID,scriptName:script,start:new Date(start).toISOString(),end:new Date(end).toISOString()}}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Cloudflare analytics unavailable');
 const body=await r.json(),rows=body.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive;
 if(body.errors?.length||!Array.isArray(rows))throw Error('Cloudflare analytics unavailable');
 const requests=rows.reduce((n,r)=>n+Number(r.sum?.requests||0),0),errors=rows.reduce((n,r)=>n+Number(r.sum?.errors||0),0);
 if(!Number.isFinite(requests)||!Number.isFinite(errors)||errors>requests||requests<0||errors<0)throw Error('Invalid analytics');
 return {requests,errors,errorRate:requests?errors/requests:null,start,end};
}
export async function investigateLive(env,incident){
 const end=Date.now(),recent=await sentryWindow(env,incident,end-300000,end);
 const previous=await sentryWindow(env,incident,end-600000,end-300000);
 const worker=recent.worker||await cloudflareWindow(env,incident.project_id,end-300000,end);
 let config;try{config=JSON.parse(env.OPS_ACTIONS_JSON||'[]');}catch{config=[];}
 const eligible=actions(env,incident.project_id).filter(a=>{
  const rule=Array.isArray(config)&&config.find(x=>x.key===a.key&&String(x.projectId)===incident.project_id);
  return Number.isInteger(rule?.minEvents)&&rule.minEvents>0&&recent.count>=rule.minEvents;
 });
 let recommendation=null,source='rules',fallbackReason=null;
 if(!recent.capped&&!previous.capped&&recent.count>previous.count&&eligible.length){
  recommendation=eligible.length===1?eligible[0].key:null;
  if(env.LOCAL_MODEL_URL||(env.CLOUD_OPS_AI_ENABLED==='true'&&cloudEnabled(env))){
   try{
    const complete=env.LOCAL_MODEL_URL?completeLocal:completeCloud;
    const {result,source:modelSource}=await complete(env,[
     {role:'system',content:'Select one allowed action key or null. Counts alone cannot establish cause. Never execute actions.'},
     {role:'user',content:JSON.stringify({recentCount:recent.count,previousCount:previous.count,allowedKeys:eligible.map(a=>a.key)})}
    ],{type:'object',properties:{action:{type:['string','null'],enum:[...eligible.map(a=>a.key),null]}},required:['action'],additionalProperties:false});
    if(result?.action===null||eligible.some(a=>a.key===result?.action)){recommendation=result.action;source=modelSource;}
    else throw Error('Invalid suggestion');
   }catch{fallbackReason='Model unavailable or suggestion invalid';}
  } }
 return {incident,window:recent,previous,worker,actions:actions(env,incident.project_id),recommendation,source,fallbackReason,
  trace:incident.id.startsWith('cf_')?['read_worker_recent','read_worker_baseline','evaluate_allowlisted_actions']:['read_sentry_recent','read_sentry_baseline','evaluate_allowlisted_actions'],
  hypothesis:'Observed errors indicate possible impact. A causal diagnosis requires additional service evidence.'};
}
export async function opsRequest(request,env){
 const actor=await authenticate(request,env);
 if(!actor)return error('Authenticated operations access required',403);
 const url=new URL(request.url),path=url.pathname.slice('/api/ops/'.length);
 if(request.method==='GET'&&path==='login')return Response.redirect(new URL('/#/ops',url).href,303);
 if(request.method==='GET'&&path==='incidents'){
  const rows=await env.DB.prepare('SELECT * FROM live_incidents ORDER BY received DESC LIMIT 100').all();
  return response({actor:{approver:actor.approver},configured:!!env.SENTRY_READ_TOKEN||Object.keys(workerMapping(env)).length>0,syncEnabled:(actor.approver||actor.owner===true)&&!!env.CF_ANALYTICS_TOKEN&&Object.keys(workerMapping(env)).length>0,dispatchEnabled:actor.approver&&env.OPS_DISPATCH_ENABLED==='true'&&!!env.REMEDIATION_URL&&!!env.REMEDIATION_TOKEN,
   incidents:rows.results.filter(i=>projectAllowed(env,i.project_id)).map(i=>({...i,actions:actions(env,i.project_id)}))});
 }
 if(request.method==='GET'&&path==='actions'){
  const id=url.searchParams.get('incident')||'';
  const incident=await env.DB.prepare('SELECT project_id FROM live_incidents WHERE id=?').bind(id).first();
  if(!incident||!projectAllowed(env,incident.project_id))return error('Incident unavailable',404);
  const rows=await env.DB.prepare('SELECT * FROM live_actions WHERE incident_id=? ORDER BY created DESC LIMIT 20').bind(id).all();
  return response(rows.results);
 }
 if(request.method!=='POST')return error('Method not allowed',405);
 if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return error('Same-origin JSON required',403);
 let input;try{input=JSON.parse(new TextDecoder().decode(await limitedBody(request,4096)));}catch{return error('Invalid request',400);}
 if(path==='sync-workers'){
  if(!actor.approver&&!actor.owner)return error('Approver access required',403);
  const mapping=Object.entries(workerMapping(env)).filter(([id,name])=>/^\d{1,20}$/.test(id)&&typeof name==='string'&&/^[a-z0-9_-]{1,63}$/i.test(name));
  if(!mapping.length||mapping.length>10||!env.CF_ANALYTICS_TOKEN)return error('Worker monitoring not configured',503);
  const now=Date.now();
  const lock=await env.DB.prepare("INSERT INTO ops_sync_lock(name,started) VALUES('workers',?) ON CONFLICT(name) DO UPDATE SET started=excluded.started WHERE ops_sync_lock.started<? RETURNING started").bind(now,now-60000).first();
  if(!lock)return error('Wait one minute before syncing again',429);
  let count=0;
  try{
   for(const [project,name] of mapping){
    const metric=await cloudflareWindow(env,project,now-300000,now);
    if(!metric||!metric.requests)continue;
    const status=metric.errors>0&&metric.errorRate>=0.05?'unresolved':'resolved';
    if(status==='unresolved')count++;
    await env.DB.prepare(`INSERT INTO live_incidents(id,project_id,title,level,status,last_seen,received) VALUES(?,?,?,'error',?,?,?)
      ON CONFLICT(id) DO UPDATE SET status=excluded.status,last_seen=excluded.last_seen,received=excluded.received`)
      .bind('cf_'+project,project,'Worker errors · '+name,status,now,now).run();
   }
  }catch{return error('Worker analytics sync failed',503);}
  await audit(env,actor.email,'sync_workers','workers');return response({stage:'synced',active:count});
 }
 const id=String(input.incident||'');if(!/^(?:\d{1,20}|cf_\d{1,20})$/.test(id))return error('Invalid incident',400);
 const incident=await env.DB.prepare('SELECT * FROM live_incidents WHERE id=?').bind(id).first();
 if(!incident||!projectAllowed(env,incident.project_id))return error('Incident unavailable',404);
 if(path==='investigate'){
  try{return response(await investigateLive(env,incident));}
  catch{return error('Sentry evidence unavailable',503);}
 }
 if(!actor.approver)return error('Approver access required',403);
 if(path==='propose'){
  const action=actions(env,incident.project_id).find(a=>a.key===input.action);
  if(!action)return error('Action not allowlisted',403);
  const end=Date.now();let baseline;try{baseline=await sentryWindow(env,incident,end-300000,end);}catch{return error('Sentry baseline unavailable',503);}
  if(baseline.capped||baseline.count===0)return error('A measurable uncapped baseline is required',409);
  let rules;try{rules=JSON.parse(env.OPS_ACTIONS_JSON||'[]');}catch{rules=[];}
  const rule=Array.isArray(rules)&&rules.find(a=>a.key===action.key&&String(a.projectId)===incident.project_id);
  if(!Number.isInteger(rule?.minEvents)||rule.minEvents<1||baseline.count<rule.minEvents)return error('Action evidence threshold not met',409);
  try{baseline.worker=baseline.worker||await cloudflareWindow(env,incident.project_id,end-300000,end);}catch{return error('Cloudflare baseline unavailable',503);}
  const run=uuid();
  await env.DB.prepare("INSERT INTO live_actions(id,incident_id,action_key,stage,proposed_by,baseline,created) VALUES(?,?,?,'proposed',?,?,?)").bind(run,id,action.key,actor.email,JSON.stringify(baseline),end).run();
  await audit(env,actor.email,'propose',run);return response({run,action,baseline,stage:'proposed'});
 }
 const run=String(input.run||'');
 const record=await env.DB.prepare('SELECT * FROM live_actions WHERE id=? AND incident_id=?').bind(run,id).first();
 if(!record)return error('Action unavailable',404);
 if(path==='approve'){
  if(input.confirm!==true)return error('Explicit approval required',403);
  const r=await env.DB.prepare("UPDATE live_actions SET stage='approved',approved_by=? WHERE id=? AND stage='proposed'").bind(actor.email,run).run();
  if(!r.meta.changes)return error('Action not awaiting approval',409);
  await audit(env,actor.email,'approve',run);return response({run,stage:'approved'});
 }
 if(path==='dispatch'){
  if(env.OPS_DISPATCH_ENABLED!=='true'||!env.REMEDIATION_URL||!env.REMEDIATION_TOKEN)return error('Dispatch disabled',403);
  let target;try{target=new URL(env.REMEDIATION_URL);}catch{return error('Invalid dispatch configuration',503);}
  if(target.protocol!=='https:'||target.username||target.password||!actions(env,incident.project_id).some(a=>a.key===record.action_key))return error('Invalid dispatch configuration',403);
  if(input.confirm!==true||record.approved_by!==actor.email)return error('Approving operator confirmation required',403);
  const now=Date.now();
  if(now-record.created>300000)return error('Proposal expired',409);
  const changed=await env.DB.prepare("UPDATE live_actions SET stage='dispatching',dispatched=? WHERE id=? AND stage='approved'").bind(now,run).run();
  if(!changed.meta.changes)return error('Action already dispatched or not approved',409);
  await audit(env,actor.email,'dispatch_started',run);
  let applied=false;
  try{
   const r=await fetch(target,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+env.REMEDIATION_TOKEN,'Content-Type':'application/json','Idempotency-Key':run},
    body:JSON.stringify({actionId:run,action:record.action_key,projectId:incident.project_id,incidentId:id}),signal:AbortSignal.timeout(10000)});
   if(r.ok){const ack=await r.json();applied=ack.applied===true&&ack.actionId===run;}
  }catch{}
  const stage=applied?'applied':'indeterminate';
  await env.DB.prepare('UPDATE live_actions SET stage=? WHERE id=?').bind(stage,run).run();
  await audit(env,actor.email,stage,run);return response({run,stage},applied?200:202);
 }
 if(path==='verify'){
  if(record.stage!=='applied')return error('Confirmed application required',409);
  const start=record.dispatched,end=start+300000;
  if(Date.now()<end)return error('Wait for the five-minute recovery window',409);
  let measured;try{measured=await sentryWindow(env,incident,start,end);}catch{return error('Recovery evidence unavailable',503);}
  const baseline=JSON.parse(record.baseline);
  let worker=null;try{worker=measured.worker||await cloudflareWindow(env,incident.project_id,start,end);}catch{return error('Cloudflare recovery evidence unavailable',503);}
  const workerRecovered=!baseline.worker||!!(worker&&worker.requests>0&&baseline.worker.requests>0&&worker.errorRate<baseline.worker.errorRate);
  const recovered=!measured.capped&&measured.count<baseline.count&&workerRecovered;
  const result={baseline,measured,worker,recovered,criterion:'Fewer issue events and, when configured, a lower Worker error rate than the baseline. This does not prove full service recovery.'};
  await env.DB.prepare('UPDATE live_actions SET verification=? WHERE id=?').bind(JSON.stringify(result),run).run();
  await audit(env,actor.email,'verify',run);return response(result);
 }
 return error('Unknown endpoint',404);
}
