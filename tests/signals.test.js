import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldSample,summarizeSignals} from '../worker/signals.js';
import {normalizeCloudResponse} from '../worker/cloud-response.js';
test('sampling excludes status and integrations and does not include identifiers',()=>{
 assert.equal(shouldSample('/api/monitor',()=>0),false);
 assert.equal(shouldSample('/api/integrations/sentry',()=>0),false);
 assert.equal(shouldSample('/api/incidents',()=>0),true);
 assert.equal(shouldSample('/api/incidents',()=>0.5),false);
});
test('signal thresholds require sufficient measured samples',()=>{
 const now=600000;
 assert.equal(summarizeSignals([],now).signal,'insufficient');
 assert.equal(summarizeSignals([{minute:now,requests:9,errors:5}],now).signal,'insufficient');
 const r=summarizeSignals([{minute:now,requests:20,errors:3},{minute:now-300000,requests:10,errors:0}],now);
 assert.equal(r.signal,'elevated');assert.equal(r.previous.requests,10);
});
test('cloud response normalization rejects malformed output',()=>{
 assert.deepEqual(normalizeCloudResponse({response:'{"order":"events_first"}'}),{order:'events_first'});
 assert.throws(()=>normalizeCloudResponse({response:'not json'}));
});
