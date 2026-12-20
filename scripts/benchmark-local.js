import {performance} from 'node:perf_hooks';
import {investigate} from '../worker/agent.js';
import {scenarios,evaluateDetection} from '../worker/scenarios.js';
const url=process.argv[2]||'http://127.0.0.1:8099';
const results=[];
for(const scenario of scenarios){
 const start=performance.now();
 const finding=await investigate({LOCAL_MODEL_URL:url},scenario);
 results.push({incident:scenario.id,source:finding.proposal?.source,candidate:finding.proposal?.candidate,
  correct:finding.proposal?.candidate===scenario.fix,validated:finding.validation?.valid,
  fallback:finding.proposal?.fallbackReason,latencyMs:Math.round(performance.now()-start)});
}
const detection=evaluateDetection(scenarios.map(s=>({baseline:.2,values:[.2,.3,.2,s.baseError,.2],labels:[false,false,false,true,false]})));
console.log(JSON.stringify({results,detection},null,2));
if(results.some(r=>!r.validated||r.source!=='local-model'))process.exitCode=1;
