import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeSignals} from '../worker/signals.js';

test('current and previous buckets partition the ten-minute range exactly',()=>{
  const now=1200000;
  for(let age=-1;age<=11;age++){
    const row={minute:now-age*60000,requests:12,errors:3};
    const result=summarizeSignals([row],now);
    assert.equal(result.recent.requests,age>=0&&age<5?12:0);
    assert.equal(result.previous.requests,age>=5&&age<10?12:0);
  }
});
