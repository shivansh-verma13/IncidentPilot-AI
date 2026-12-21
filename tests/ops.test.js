import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {authenticate,ingestSentry,opsRequest,verifySentry} from '../worker/ops.js';

function database(){
 const db=new DatabaseSync(':memory:');
 for(const f of ['0001_init.sql','0002_seed.sql','0003_live_ops.sql','0004_sync_lock.sql'])db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 const wrap=(sql,args=[])=>({
  bind:(...values)=>wrap(sql,values),
  first:async()=>db.prepare(sql).get(...args)||null,
  all:async()=>({results:db.prepare(sql).all(...args)}),
  run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})
 });
 return {prepare:wrap,batch:async statements=>{db.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}},close:()=>db.close()};
}
test('signed ingestion, identity, approval, dispatch and measured verification',async()=>{
 const DB=database(),keys=await generateKeyPair('RS256',{extractable:true});
 const jwk={...await exportJWK(keys.publicKey),kid:'test',alg:'RS256',use:'sig'};
 const team='example.cloudflareaccess.com',issuer='https://'+team;
 const token=async(email,aud='ops-aud')=>new SignJWT({email}).setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer(issuer).setAudience(aud).setSubject('subject').setExpirationTime('5m').sign(keys.privateKey);
 const jwt=await token('approver@example.com'),viewer=await token('viewer@example.com'),wrong=await token('approver@example.com','wrong');
 const env={DB,ACCESS_TEAM_DOMAIN:team,ACCESS_AUD:'ops-aud',OPS_APPROVERS:'approver@example.com',OPS_VIEWERS:'viewer@example.com',
  SENTRY_WEBHOOK_SECRET:'test-secret',SENTRY_PROJECT_IDS:'42',SENTRY_ORG:'example',SENTRY_READ_TOKEN:'read-token',
  OPS_ACTIONS_JSON:JSON.stringify([{projectId:'42',key:'rollback',label:'Rollback',minEvents:2}]),
  CF_ACCOUNT_ID:'0123456789abcdef0123456789abcdef',CF_ANALYTICS_TOKEN:'analytics-token',CF_WORKERS_JSON:'{"42":"checkout-worker"}',
  OPS_DISPATCH_ENABLED:'true',REMEDIATION_URL:'https://deploy.example/actions',REMEDIATION_TOKEN:'dispatch-token'};
 const realFetch=globalThis.fetch,realNow=Date.now;let now=realNow(),initial=now,dispatches=0;
 Date.now=()=>now;
 globalThis.fetch=async(input,init={})=>{
  const url=new URL(input);
  if(url.hostname===team)return Response.json({keys:[jwk]});
  if(url.hostname==='sentry.io'){
   assert.equal(init.headers.Authorization,'Bearer read-token');
   const start=Date.parse(url.searchParams.get('start'));
   const count=start>=initial?0:start>now-400000?3:1;
   return Response.json(Array.from({length:count},(_,i)=>({projectID:'42',dateCreated:new Date(start+1000+i).toISOString()})));
  }
  if(url.hostname==='api.cloudflare.com'){
   assert.equal(init.headers.Authorization,'Bearer analytics-token');
   const query=JSON.parse(init.body);assert.ok(['checkout-worker','gateway-worker'].includes(query.variables.scriptName));
   const after=Date.parse(query.variables.start)>=initial;
   return Response.json({data:{viewer:{accounts:[{workersInvocationsAdaptive:[{sum:{requests:100,errors:after?1:10}}]}]}}});
  }  if(url.hostname==='deploy.example'){
   dispatches++;const body=JSON.parse(init.body);assert.equal(init.headers['Idempotency-Key'],body.actionId);
   return Response.json({applied:true,actionId:body.actionId});
  }
  throw Error('Unexpected network request');
 };
 const req=(path,tokenValue=jwt,body)=>new Request('https://pilot.example/api/ops/'+path,{
  method:body?'POST':'GET',headers:{'Cf-Access-Jwt-Assertion':tokenValue,Origin:'https://pilot.example','Content-Type':'application/json'},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 const op=async(path,t=jwt,b)=>{const r=await opsRequest(req(path,t,b),env);return {status:r.status,body:await r.json()}};
 try{
  assert.equal(await authenticate(req('incidents',wrong),env),null);
  assert.equal((await op('incidents',viewer)).status,200);
  assert.equal((await op('incidents','invalid')).status,403);
  const raw=JSON.stringify({data:{issue:{id:'123',project:{id:'42'},title:'Checkout failure',level:'error',status:'unresolved',lastSeen:new Date(now).toISOString()}}});
  const signature=createHmac('sha256',env.SENTRY_WEBHOOK_SECRET).update(raw).digest('hex');
  assert.equal(await verifySentry(new TextEncoder().encode(raw),signature,'wrong'),false);
  const hook=()=>new Request('https://pilot.example/api/integrations/sentry',{method:'POST',headers:{'Sentry-Hook-Resource':'issue','Sentry-Hook-Signature':signature},body:raw});
  assert.equal((await ingestSentry(hook(),env)).status,202);
  assert.equal((await ingestSentry(hook(),env)).status,202);
  assert.equal((await DB.prepare('SELECT * FROM live_webhooks').all()).results.length,1);
  assert.equal((await op('incidents')).body.incidents.length,1);
  const finding=await op('investigate',jwt,{incident:'123'});
  assert.equal(finding.body.recommendation,'rollback');
  assert.equal((await op('propose',viewer,{incident:'123',action:'rollback'})).status,403);
  assert.equal((await op('propose',jwt,{incident:'123',action:'arbitrary'})).status,403);
  const proposed=await op('propose',jwt,{incident:'123',action:'rollback'});const run=proposed.body.run;
  assert.ok(run);
  assert.equal((await op('dispatch',jwt,{incident:'123',run,confirm:true})).status,403);
  assert.equal((await op('approve',jwt,{incident:'123',run,confirm:false})).status,403);
  assert.equal((await op('approve',jwt,{incident:'123',run,confirm:true})).status,200);
  assert.equal((await op('dispatch',jwt,{incident:'123',run,confirm:true})).body.stage,'applied');
  assert.equal((await op('dispatch',jwt,{incident:'123',run,confirm:true})).status,409);
  assert.equal(dispatches,1);
  assert.equal((await op('verify',jwt,{incident:'123',run})).status,409);
  now+=300001;
  const verified=await op('verify',jwt,{incident:'123',run});
  assert.equal(verified.status,200);assert.equal(verified.body.recovered,true);assert.equal(verified.body.worker.errors,1);
  assert.ok((await DB.prepare('SELECT * FROM ops_audit').all()).results.length>=4);
  env.CF_WORKERS_JSON='{"43":"gateway-worker"}';delete env.SENTRY_READ_TOKEN;delete env.SENTRY_PROJECT_IDS;
  assert.equal((await op('sync-workers',viewer,{})).status,403);
  assert.equal((await op('sync-workers',jwt,{})).status,200);
  assert.equal((await op('sync-workers',jwt,{})).status,429);
  assert.ok((await op('incidents')).body.incidents.some(i=>i.id==='cf_43'));
  const cf=await op('investigate',jwt,{incident:'cf_43'});
  assert.equal(cf.status,200);assert.equal(cf.body.window.worker.requests,100);
  assert.equal(cf.body.trace[0],'read_worker_recent');
 }finally{globalThis.fetch=realFetch;Date.now=realNow;DB.close()}
});
