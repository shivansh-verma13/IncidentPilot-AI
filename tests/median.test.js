import test from 'node:test';
import assert from 'node:assert/strict';
import {rollingAnomalies} from '../worker/scenarios.js';

test('the baseline is the median of the sorted history for both even and odd windows',()=>{
 // Average the two middle values for even lengths. Use the middle value for odd lengths.
 for(const size of [1,2,3,4,5,6,8,9]){
  const values=Array.from({length:size},(_,i)=>2*i+1);
  const row=rollingAnomalies([...values,0],100,size).at(-1);
  assert.equal(row.baseline,size);
 }
 assert.equal(rollingAnomalies([1,0],2,2)[1].baseline,1.5);
});
