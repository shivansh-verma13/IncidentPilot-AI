import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPair,SignJWT} from 'jose';
import {showcase,reportStatus,verifyReporter} from '../worker/showcase.js';

test('only the pinned public main-branch workflow can publish status',async()=>{
 const keys=await generateKeyPair('RS256');
 const claims={repository:'shivansh-verma13/IncidentPilot-AI',repository_id:'1504820227',repository_owner_id:'115868006',
  repository_visibility:'public',ref:'refs/heads/main',workflow_ref:'shivansh-verma13/IncidentPilot-AI/.github/workflows/status.yml@refs/heads/main',event_name:'workflow_run'};
 const token=async extra=>new SignJWT({...claims,...extra}).setProtectedHeader({alg:'RS256'})
  .setIssuer('https://token.actions.githubusercontent.com').setAudience('incidentpilot-status').setIssuedAt().setJti('test').setExpirationTime('5m').sign(keys.privateKey);
 const good=await token({});
 assert.ok(await verifyReporter(good,keys.publicKey));
 for(const bad of [{ref:'refs/heads/other'},{repository_id:'1'},{event_name:'pull_request'},{repository_visibility:'private'},{workflow_ref:'other'}])
  assert.equal(await verifyReporter(await token(bad),keys.publicKey),null);
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../migrations/0005_showcase.sql',import.meta.url),'utf8'));
 const DB={prepare:sql=>{const make=args=>({bind:(...v)=>make(v),first:async()=>db.prepare(sql).get(...args)||null,run:async()=>db.prepare(sql).run(...args)});return make([])}};
 const request=(bearer,body)=>new Request('https://example.com/api/integrations/github-status',{method:'POST',headers:{Authorization:'Bearer '+bearer},body:JSON.stringify(body)});
 try{
  const payload={workflow:{id:123,sha:'a'.repeat(40),status:'completed',conclusion:'success',updatedAt:'2026-01-01'},issues:[{number:3,title:'Issue'}]};
  assert.equal((await reportStatus(request('bad',payload),{DB},keys.publicKey)).status,401);
  assert.equal((await reportStatus(request(good,payload),{DB},keys.publicKey)).status,200);
  const snapshot=await showcase({DB});assert.equal(snapshot.github.workflow.conclusion,'success');assert.equal(snapshot.github.issues[0].number,3);
  assert.equal((await reportStatus(request(good,{...payload,issues:[{number:-1}]}),{DB},keys.publicKey)).status,400);
 }finally{db.close()}
});
