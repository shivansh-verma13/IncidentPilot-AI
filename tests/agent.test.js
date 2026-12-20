import test from 'node:test';
import assert from 'node:assert/strict';
import {investigate} from '../worker/agent.js';
import {scenarios,evaluateDetection} from '../worker/scenarios.js';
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
test('model failure and unsafe model output fall back to validated rules',async()=>{
 const DB={prepare:()=>({bind:()=>({first:async()=>({requests:1})})})};
 for(const run of [async()=>{throw Error('quota')},async()=>({response:'{"candidate":999}'})]){
  const r=await investigate({AI_ENABLED:'true',DB,AI:{run}},scenarios[0]);
  assert.equal(r.proposal.source,'rules');assert.ok(r.proposal.fallbackReason);
  assert.equal(r.validation.valid,true);
 }
});
test('bounded model response is validated before acceptance',async()=>{
 const DB={prepare:()=>({bind:()=>({first:async()=>({requests:1})})})};
 const r=await investigate({AI_ENABLED:'true',AI_MODEL:'gpt-oss',DB,AI:{run:async(model,{messages})=>({response:messages[0].content.startsWith('Plan')?{order:'metrics_first'}:{candidate:40,reason:'Restore pool'}})}},scenarios[0]);
 assert.equal(r.proposal.source,'@cf/openai/gpt-oss-20b');assert.equal(r.validation.valid,true);assert.equal(r.trace[0].tool,'read_metrics');
});
test('labeled synthetic windows measure detection precision and recall',()=>{
 const result=evaluateDetection(scenarios.map(s=>({baseline:0.2,values:[0.2,0.3,0.2,s.baseError,0.2],labels:[false,false,false,true,false]})));
 assert.equal(result.precision,1);assert.equal(result.recall,1);
});



test('unapproved tool plans cannot invoke write capabilities',async()=>{
 const DB={prepare:()=>({bind:()=>({first:async()=>({requests:1})})})};
 const r=await investigate({AI_ENABLED:'true',DB,AI:{run:async()=>({response:{order:'approve'}})}},scenarios[0]);
 assert.equal(r.proposal.source,'rules');
 assert.ok(r.proposal.fallbackReason);
 assert.deepEqual(r.trace.map(t=>t.tool),['read_events','read_metrics','validate_candidate']);
});
test('inference budget exhaustion falls back without calling the model',async()=>{
 let called=false;
 const DB={prepare:()=>({bind:()=>({first:async()=>null})})};
 const r=await investigate({AI_ENABLED:'true',DB,AI:{run:async()=>{called=true}}},scenarios[0]);
 assert.equal(called,false);assert.equal(r.proposal.source,'rules');
 assert.match(r.proposal.fallbackReason,/limit/);
});
