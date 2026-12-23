import test from 'node:test';
import assert from 'node:assert/strict';
import {rollingAnomalies} from '../worker/scenarios.js';

test('rolling detection rejects invalid window sizes even with no measurements',()=>{
 for(const size of [0,-1,1.5,NaN,Infinity,'3',null,true]){
  assert.throws(()=>rollingAnomalies([],2,size),RangeError);
 }
});

test('valid windows allow a zero baseline and update history',()=>{
 for(const size of [1,2,3,8]){
  const result=rollingAnomalies([0,0,4],0,size);
  assert.deepEqual(result.map(row=>row.anomalous),[false,false,true]);
  assert.ok(result.every(row=>Number.isFinite(row.threshold)));
 }
 assert.deepEqual(rollingAnomalies([1],1),rollingAnomalies([1],1,3));
});
