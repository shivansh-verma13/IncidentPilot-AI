import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {opsRequest} from '../worker/ops.js';

test('owner session access is opt-in, restricted to one origin and cannot dispatch external actions',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 const dir=new URL('../migrations/',import.meta.url);
 for(const file of readdirSync(dir).filter(f=>/^000[1-9].*\.sql$/.test(f)).sort()){
  sqlite.exec(readFileSync(new URL(file,dir),'utf8').replace(/^\uFEFF/,''));
 }
 const now=Date.now();
 const token='a'.repeat(43),other='b'.repeat(43),expired='c'.repeat(43);
 const hash=t=>createHash('sha256').update(t).digest('base64url');
 sqlite.prepare('INSERT INTO account_users VALUES(?,?,?)').run('owner','owner',now);
 sqlite.prepare('INSERT INTO account_users VALUES(?,?,?)').run('other','other',now);
 sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?)').run(hash(token),'owner',now+60000);
 sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?)').run(hash(other),'other',now+60000);
 sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?)').run(hash(expired),'owner',now-1);
 sqlite.prepare('INSERT INTO self_operators VALUES(?)').run('owner');
 sqlite.prepare('INSERT INTO live_incidents(id,project_id,title,level,status,last_seen,received) VALUES(?,?,?,?,?,?,?)')
  .run('42','42','Service error','error','unresolved',now,now);
 const wrap=(sql,args=[])=>({bind:(...a)=>wrap(sql,a),first:async()=>sqlite.prepare(sql).get(...args)||null,
  all:async()=>({results:sqlite.prepare(sql).all(...args)})});
 const DB={prepare:wrap};
 const origin='https://incidentpilot-ai.incidentpilot-ai.workers.dev';
 const env={DB,OPS_OWNER_ACCESS:'true',SENTRY_PROJECT_IDS:'42',OPS_DISPATCH_ENABLED:'true',
  REMEDIATION_URL:'https://deploy.example/actions',REMEDIATION_TOKEN:'test-token'};
 const call=(path='incidents',{session=token,config={},body,urlOrigin=origin,requestOrigin=origin}={})=>opsRequest(new Request(urlOrigin+'/api/ops/'+path,{
  method:body?'POST':'GET',headers:{Cookie:'__Host-ip_session='+session,Origin:requestOrigin,'Content-Type':'application/json'},
  ...(body?{body:JSON.stringify(body)}:{})
 }),{...env,...config});
 try{
  assert.equal((await call('incidents',{session:''})).status,403);
  assert.equal((await call('incidents',{session:other})).status,403);
  assert.equal((await call('incidents',{session:expired})).status,403);
  assert.equal((await call('incidents',{config:{OPS_OWNER_ACCESS:'false'}})).status,403);
  assert.equal((await call('incidents',{config:{ACCESS_TEAM_DOMAIN:'example.cloudflareaccess.com'}})).status,403);
  assert.equal((await call('incidents',{config:{ACCESS_AUD:'access-audience'}})).status,403);
  assert.equal((await call('incidents',{urlOrigin:'https://preview.example'})).status,403);
  const response=await call();
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.actor.approver,false);
  assert.equal(data.dispatchEnabled,false);
  assert.equal(data.incidents[0].id,'42');
  assert.equal((await call('login')).status,303);
  assert.equal((await call('sync-workers',{body:{},requestOrigin:'https://evil.example'})).status,403);
  for(const path of ['propose','approve','dispatch','verify']){
   assert.equal((await call(path,{body:{incident:'42',run:'test',confirm:true}})).status,403);
  }
 }finally{sqlite.close()}
});
