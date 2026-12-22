import {recordFailedWorkflow} from '../worker/github-incidents.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {selfOpsRequest} from '../worker/self-ops.js';
import {cloudAvailable} from '../worker/cloud-ai.js';
import {cachedInvestigation} from '../worker/ai-cache.js';
import {scenarios} from '../worker/scenarios.js';
test('owner-only configuration approval, application and rollback',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 for(const f of ['0001_init.sql','0002_seed.sql','0003_live_ops.sql','0004_sync_lock.sql','0005_showcase.sql','0006_accounts.sql','0007_access_keys.sql','0008_signals_ai_cache.sql','0009_self_operations.sql'])
  sqlite.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8').replace(/^\uFEFF/,''));
 const wrap=(sql,args=[])=>({bind:(...a)=>wrap(sql,a),first:async()=>sqlite.prepare(sql).get(...args)||null,
  all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}})});
 const DB={prepare:wrap,batch:async statements=>{sqlite.exec('BEGIN');try{let r=[];for(const s of statements)r.push(await s.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
 const token='a'.repeat(43),hash=createHash('sha256').update(token).digest('base64url');
 sqlite.prepare('INSERT INTO account_users VALUES(?,?,?)').run('owner','owner',1);
 sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?)').run(hash,'owner',Date.now()+3600000);
 sqlite.prepare('INSERT INTO self_operators VALUES(?)').run('owner');
 const env={DB,SELF_OPS_ENABLED:'true',CLOUD_AI_ENABLED:'true',CLOUD_AI_FREE_PLAN_CONFIRMED:'true',AI:{}};
 const call=async(path,body,auth=true,origin='http://localhost')=>selfOpsRequest(new Request('http://localhost/api/self-ops/'+path,{
  method:body===undefined?'GET':'POST',headers:{...(auth?{Cookie:'__Host-ip_session='+token}:{}),Origin:origin,'Content-Type':'application/json'},
  ...(body===undefined?{}:{body:JSON.stringify(body)})
 }),env);
 try{
  const failed={checkedAt:Date.now(),workflow:{status:'completed',conclusion:'failure',sha:'abc123',url:'https://github.com/shivansh-verma13/IncidentPilot-AI/actions/runs/123'}};
  await recordFailedWorkflow(DB,failed);await recordFailedWorkflow(DB,failed);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM workspace_incidents').get().n,1);
  assert.equal((await call('status',undefined,false)).status,403);
  assert.equal((await call('propose',{action:'pause',reason:'test'},true,'https://evil.example')).status,403);
  const proposal=await (await call('propose',{action:'pause',reason:'Controlled test'})).json();
  assert.equal((await call('apply',{id:proposal.id,confirm:true})).status,409);
  assert.equal((await call('approve',{id:proposal.id,confirm:false})).status,403);
  assert.equal((await call('approve',{id:proposal.id,confirm:true})).status,200);
  assert.equal((await call('apply',{id:proposal.id,confirm:true})).status,200);
  assert.equal(await cloudAvailable(env),false);
  assert.equal((await cachedInvestigation(env,scenarios[0])).proposal.source,'rules');
  assert.equal((await call('apply',{id:proposal.id,confirm:true})).status,409);
  const rollback=await (await call('propose',{action:'rollback',reason:'Restore configuration'})).json();
  await call('approve',{id:rollback.id,confirm:true});
  assert.equal((await call('apply',{id:rollback.id,confirm:true})).status,200);
  assert.equal(await cloudAvailable(env),true);
  assert.equal((await call('verify',{id:rollback.id})).status,409);
 }finally{sqlite.close()}
});
