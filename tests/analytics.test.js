import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {analytics,countResponse} from '../worker/analytics.js';

test('analytics counts requests by route category, status and hour and is owner-only',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 for(const f of ['0006_accounts.sql','0009_self_operations.sql','0011_request_totals.sql']){
  sqlite.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8').replace(/^\uFEFF/,''));
 }
 const wrap=(sql,args=[])=>({bind:(...a)=>wrap(sql,a),first:async()=>sqlite.prepare(sql).get(...args)||null,
  all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>sqlite.prepare(sql).run(...args)});
 const DB={prepare:wrap};
 const now=Date.now(),hour=Math.floor(now/3600000)*3600000;
 for(const [id,token,expiry] of [['owner','a',now+60000],['viewer','b',now+60000],['expired','c',now-1]]){
  sqlite.prepare('INSERT INTO account_users VALUES(?,?,?)').run(id,id,now);
  const hash=createHash('sha256').update(token.repeat(43)).digest('base64url');
  sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?)').run(hash,id,expiry);
 }
 sqlite.prepare('INSERT INTO self_operators VALUES(?)').run('owner');
 sqlite.prepare('INSERT INTO self_operators VALUES(?)').run('expired');
 const url='https://incidentpilot-ai.incidentpilot-ai.workers.dev/api/analytics';
 const call=(token,method='GET')=>analytics(new Request(url,{method,headers:{Cookie:token?'__Host-ip_session='+token.repeat(43):''}}),{DB});
 try{
  await countResponse(DB,'/api/private/example-identifier',200,4,hour+10);
  await countResponse(DB,'/api/another/secret-path',200,20,hour+11);
  await countResponse(DB,'/api/private/third',503,30,hour+12);
  await countResponse(DB,'/assets/unique-file.js',304,6,hour+13);
  await countResponse(DB,'/some-private-page',200,7,hour+14);
  await countResponse(DB,'/older',200,15,hour-3600000);
  await countResponse(DB,'/outside-dashboard',200,16,hour-48*3600000);
  for(const token of ['', 'b', 'c'])assert.equal((await call(token)).status,403);
  assert.equal((await call('a','POST')).status,403);
  const result=await call('a');
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'no-store');
  const {start,rows}=await result.json();
  assert.equal(start,hour-23*3600000);
  assert.equal(rows.length,5);
  assert.deepEqual(rows.find(r=>r.hour===hour&&r.kind==='API'&&r.status===200),{
   hour,kind:'API',status:200,hits:2,elapsed:24,slowest:20
  });
  assert.equal(rows.filter(r=>r.hour===hour).reduce((hits,r)=>hits+r.hits,0),5);
  assert.equal(rows.find(r=>r.kind==='Assets').status,304);
  assert.equal(rows.find(r=>r.kind==='API'&&r.status===503).hits,1);
  assert.equal(rows.find(r=>r.hour===hour-3600000).kind,'Pages');
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM request_totals').get().n,6);
  assert.doesNotMatch(JSON.stringify(rows),/private|secret|unique-file|identifier/);
 }finally{sqlite.close()}
});
