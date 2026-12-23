import {userFor} from './accounts.js';
import {readSignals} from './signals.js';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(message,status=400)=>reply({error:message},status);
export async function selfOperator(db,user){
 return !!user&&!!await db.prepare('SELECT user_id FROM self_operators WHERE user_id=?').bind(user.id).first();
}
export async function selfOpsRequest(req,env){
 if(env.SELF_OPS_ENABLED!=='true')return fail('Operations unavailable',503);
 const url=new URL(req.url),origin=env.APP_ORIGIN||'https://incidentpilot-ai.incidentpilot-ai.workers.dev';
 if(url.origin!==origin&&!['localhost','127.0.0.1'].includes(url.hostname))return fail('Invalid origin',403);
 const user=await userFor(req,env.DB);
 if(!await selfOperator(env.DB,user))return fail('Owner access required',403);
 const db=env.DB,path=url.pathname.slice('/api/self-ops/'.length);
 const control=()=>db.prepare("SELECT * FROM self_controls WHERE name='cloud_ai'").first();
 if(req.method==='GET'&&path==='status'){
  const actions=await db.prepare('SELECT * FROM self_actions WHERE operator_id=? ORDER BY created DESC LIMIT 20').bind(user.id).all();
  return reply({control:await control(),signals:await readSignals(db),actions:actions.results});
 }
 if(req.method!=='POST')return fail('Method not allowed',405);
 if(req.headers.get('Origin')!==url.origin||!req.headers.get('Content-Type')?.startsWith('application/json'))return fail('Same-origin JSON required',403);
 const raw=await req.text();if(raw.length>2048)return fail('Request too large',413);
 let input;try{input=JSON.parse(raw)}catch{return fail('Invalid request')}
 if(path==='propose'){
  const c=await control(),reason=typeof input.reason==='string'?input.reason.trim().slice(0,500):'';
  if(!reason)return fail('A reason is required.');
  let target,rollbackOf=null;
  if(input.action==='pause')target=0;
  else if(input.action==='resume')target=1;
  else if(input.action==='rollback'){
   if(!c.last_action)return fail('No applied change to roll back.',409);
   const last=await db.prepare("SELECT * FROM self_actions WHERE id=? AND operator_id=? AND stage='applied'").bind(c.last_action,user.id).first();
   if(!last)return fail('Last change unavailable.',409);
   target=last.target;rollbackOf=last.id;
  }else return fail('Action not allowed.',403);
  if(target===c.enabled)return fail('The requested mode is already active.',409);
  const id=crypto.randomUUID(),baseline=await readSignals(db);
  await db.prepare("INSERT INTO self_actions(id,operator_id,target,prior,base_revision,rollback_of,reason,baseline,stage,created) VALUES(?,?,?,?,?,?,?,?,'proposed',?)")
   .bind(id,user.id,target,c.enabled,c.revision,rollbackOf,reason,JSON.stringify(baseline),Date.now()).run();
  return reply({id,stage:'proposed'},201);
 }
 const id=typeof input.id==='string'?input.id:'';
 const action=await db.prepare('SELECT * FROM self_actions WHERE id=? AND operator_id=?').bind(id,user.id).first();
 if(!action)return fail('Action unavailable',404);
 if(path==='approve'){
  if(input.confirm!==true)return fail('Explicit approval required.',403);
  const r=await db.prepare("UPDATE self_actions SET stage='approved',approved=? WHERE id=? AND operator_id=? AND stage='proposed' AND created>?")
   .bind(Date.now(),id,user.id,Date.now()-300000).run();
  return r.meta.changes?reply({stage:'approved'}):fail('Proposal expired or advanced.',409);
 }
 if(path==='apply'){
  if(input.confirm!==true)return fail('Explicit application required.',403);
  const now=Date.now();
  const result=await db.batch([
   db.prepare("UPDATE self_controls SET enabled=?,revision=revision+1,last_action=? WHERE name='cloud_ai' AND revision=? AND enabled=? AND EXISTS(SELECT 1 FROM self_actions WHERE id=? AND operator_id=? AND stage='approved' AND created>?)")
    .bind(action.target,id,action.base_revision,action.prior,id,user.id,now-300000),
   db.prepare("UPDATE self_actions SET stage='applied',applied=? WHERE id=? AND operator_id=? AND stage='approved' AND EXISTS(SELECT 1 FROM self_controls WHERE name='cloud_ai' AND last_action=?)")
    .bind(now,id,user.id,id)
  ]);
  return result[0].meta.changes?reply({stage:'applied'}):fail('Approval expired or service state changed.',409);
 }
 if(path==='verify'){
  if(action.stage!=='applied'||!action.applied)return fail('Applied action required.',409);
  if(Date.now()<action.applied+300000)return fail('Wait five minutes for the recovery window.',409);
  const measured=await readSignals(db),baseline=JSON.parse(action.baseline);
  const sufficient=measured.recent.requests>=10&&baseline.recent.requests>=10;
  const result={baseline,measured,outcome:!sufficient?'inconclusive':measured.recent.errorRate<baseline.recent.errorRate?'lower-sampled-error-rate':'no-observed-improvement'};
  await db.prepare("UPDATE self_actions SET verification=? WHERE id=? AND operator_id=?").bind(JSON.stringify(result),id,user.id).run();
  return reply(result);
 }
 return fail('Unknown action',404);
}
