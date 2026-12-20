import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarios,compare,simulate,anomalies} from '../worker/scenarios.js';
test('each scenario rejects unsafe candidates and repeats the same simulation',()=>{
 for(const s of scenarios){
  assert.equal(compare(s,s.baseline).valid,false);
  assert.throws(()=>simulate(s,s.baseline));
  assert.equal(compare(s,s.fix).valid,true);
  assert.deepEqual(simulate(s,s.fix),simulate(s,s.fix,42));
  assert.ok(simulate(s,s.fix).every(w=>w.errorRate<=s.threshold));
  assert.throws(()=>simulate(s,s.fix,43));
 }
});
test('threshold detection separates normal and anomalous windows',()=>{
 assert.deepEqual(anomalies([1,2,4],1).map(x=>x.anomalous),[false,false,true]);
});
