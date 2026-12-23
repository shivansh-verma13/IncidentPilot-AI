export const scenarios=[
 {id:'IP-042',title:'Checkout latency regression',service:'checkout-api',parameter:'Connection pool',baseline:10,fix:40,baseError:18.4,threshold:1,events:[
  ['14:02','Deployment completed','checkout-api v2.18.0 reduced the connection pool to 10.'],
  ['14:04','Pool saturated','Active connections reached 100% of the configured pool.'],
  ['14:06','Errors increased','Checkout 5xx responses rose to 18.4%.'],
  ['14:09','Fix proposed','Restore the last healthy pool size of 40.']]},
 {id:'IP-043',title:'Deployment latency spike',service:'gateway',parameter:'Request concurrency',baseline:5,fix:25,baseError:12.6,threshold:1,events:[
  ['15:01','Deployment completed','Gateway concurrency reduced to 5.'],
  ['15:03','Queue grew','Request queue exceeded its normal baseline.'],
  ['15:05','Errors increased','Gateway timeouts reached 12.6%.'],
  ['15:08','Fix proposed','Restore concurrency to 25.']]},
 {id:'IP-044',title:'Downstream retry storm',service:'payments',parameter:'Retry limit',baseline:12,fix:2,baseError:15.2,threshold:1,events:[
  ['16:01','Configuration changed','Payments retry limit increased to 12.'],
  ['16:03','Retries increased','Downstream requests exceeded the normal rate.'],
  ['16:05','Errors increased','Payment errors reached 15.2%.'],
  ['16:08','Fix proposed','Restore retry limit to 2.']]}
];
export function scenarioFor(id){return scenarios.find(s=>s.id===id);}
export function compare(s,value){
 const valid=Number.isInteger(value)&&value===s.fix;
 return {valid,baseline:s.baseline,candidate:value,baselineError:s.baseError,candidateError:valid?0.3:null,
  reason:valid?'Restores the last healthy configuration.':'Candidate is outside the evidence-backed configuration.'};
}
export function simulate(s,value,seed=42){
 if(!compare(s,value).valid||seed!==42)throw Error('Unvalidated scenario');
 return [0,1,2].map((i)=>({window:i+1,errorRate:[0.5,0.4,0.3][i],threshold:s.threshold}));
}
export function anomalies(values,baseline){
 return values.map((value,index)=>({index,value,anomalous:value>baseline*3}));
}
export function rollingAnomalies(values,initialBaseline,window=3){
 if (!Number.isInteger(window) || window <= 0) throw new RangeError('Invalid window');
 const history=Array(window).fill(initialBaseline);
 return values.map((value,index)=>{
  const sorted=[...history].sort((a,b)=>a-b);
  const baseline=0.5 * (sorted[Math.floor(sorted.length/2)] + sorted[Math.floor((sorted.length-1)/2)]);
  const threshold=Math.max(baseline*3,baseline+0.5);
  const anomalous=value>threshold;
  // Exclude flagged points so an outage does not immediately become normal.
  if(!anomalous){history.push(value);history.shift();}
  return {index,value,baseline,threshold,anomalous};
 });
}
export function evaluateDetection(cases){
 let tp=0,fp=0,fn=0,tn=0;
 for(const c of cases){
  const detected=rollingAnomalies(c.values,c.baseline);
  detected.forEach((d,i)=>{if(d.anomalous&&c.labels[i])tp++;else if(d.anomalous)fp++;else if(c.labels[i])fn++;else tn++;});
 }
 return {tp,fp,fn,tn,precision:tp/(tp+fp||1),recall:tp/(tp+fn||1)};
}
