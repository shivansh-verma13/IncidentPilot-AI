import test from 'node:test';
import assert from 'node:assert/strict';
import {investigate} from '../worker/agent.js';
import {scenarios,evaluateDetection} from '../worker/scenarios.js';

function model(t,answer){
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(new URL(url).hostname,'127.0.0.1');
  const body=JSON.parse(options.body);
  const result=await answer(body);
  return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
 });
 return {LOCAL_MODEL_URL:'http://127.0.0.1:8099'};
}

test('agent retrieves evidence and validates each scenario using bounded tools',async()=>{
 for(const s of scenarios){
  const r=await investigate({},s);
  assert.equal(r.proposal.candidate,s.fix);
  assert.equal(r.proposal.source,'rules');
  assert.deepEqual(r.trace.map(t=>t.tool),['read_events','read_metrics','validate_candidate']);
  assert.equal(r.validation.valid,true);
  assert.ok(r.signals.some(x=>x.anomalous));
 }
});
test('missing evidence produces investigation guidance without a fix',async()=>{
 const r=await investigate({}, {...scenarios[0],events:[['14:02','Unknown','No change observed']]});
 assert.equal(r.proposal,null);assert.ok(r.nextSteps.length);
});
test('local model failure falls back to validated rules',async t=>{
 const env=model(t,async()=>{throw Error('offline')});
 const r=await investigate(env,scenarios[0]);
 assert.equal(r.proposal.source,'rules');assert.ok(r.proposal.fallbackReason);
});
test('local model plan and proposal are validated',async t=>{
 const env=model(t,async({messages})=>messages[0].content.startsWith('Plan')?{order:'metrics_first'}:{candidate:40,reason:'Restore pool'});
 const r=await investigate(env,scenarios[0]);
 assert.equal(r.proposal.source,'local-model');assert.equal(r.validation.valid,true);assert.equal(r.trace[0].tool,'read_metrics');
});
test('labeled synthetic windows measure detection precision and recall',()=>{
 const result=evaluateDetection(scenarios.map(s=>({baseline:0.2,values:[0.2,0.3,0.2,s.baseError,0.2],labels:[false,false,false,true,false]})));
 assert.equal(result.precision,1);assert.equal(result.recall,1);
});
test('unapproved tool plans cannot invoke write capabilities',async t=>{
 const env=model(t,async()=>({order:'approve'}));
 const r=await investigate(env,scenarios[0]);
 assert.equal(r.proposal.source,'rules');assert.ok(r.proposal.fallbackReason);
 assert.deepEqual(r.trace.map(t=>t.tool),['read_events','read_metrics','validate_candidate']);
});
test('non-loopback models and hosted AI bindings are never used',async()=>{
 let called=false;
 const r=await investigate({LOCAL_MODEL_URL:'https://paid.example',AI_ENABLED:'true',AI:{run:async()=>{called=true}}},scenarios[0]);
 assert.equal(called,false);assert.equal(r.proposal.source,'rules');assert.ok(r.proposal.fallbackReason);
});
test('unsafe local proposals fall back to rules',async t=>{
 const env=model(t,async({messages})=>messages[0].content.startsWith('Plan')?{order:'events_first'}:{candidate:999,reason:'Unsafe'});
 const r=await investigate(env,scenarios[0]);assert.equal(r.proposal.source,'rules');assert.equal(r.proposal.candidate,40);
});

test('cloud inference requires verified free plan and validates model output',async()=>{
 let calls=0,requests=0;
 const DB={prepare:()=>({bind:()=>({first:async()=>++requests<=4?{requests}:null})})};
 const AI={run:async(model,{messages})=>{
  calls++;assert.equal(model,'@cf/qwen/qwen3.8-27b');
  return {response:messages.some(m=>m.content.includes('Plan the incident investigation'))?{order:'metrics_first'}:{candidate:40,reason:'Restore pool'}};
 }};
 for(const env of [{AI},{AI,CLOUD_AI_ENABLED:'true'},{AI,CLOUD_AI_FREE_PLAN_CONFIRMED:'true'}]){
  assert.equal((await investigate(env,scenarios[0])).proposal.source,'rules');
 }
 assert.equal(calls,0);
 const env={AI,DB,CLOUD_AI_ENABLED:'true',CLOUD_AI_FREE_PLAN_CONFIRMED:'true'};
 const r=await investigate(env,scenarios[0]);assert.equal(r.proposal.source,'cloudflare-qwen');
 assert.equal(r.trace[0].tool,'read_metrics');assert.equal(calls,2);
 await investigate(env,scenarios[0]);assert.equal(calls,4);
 const exhausted=await investigate(env,scenarios[0]);assert.equal(exhausted.proposal.source,'rules');assert.equal(calls,4);
});
