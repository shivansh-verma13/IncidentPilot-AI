export function shouldSample(path,random=Math.random){
 return path.startsWith('/api/')&&!['/api/showcase','/api/monitor'].includes(path)&&!path.startsWith('/api/integrations/')&&random()<0.125;
}
export async function recordSignal(db,status,now=Date.now()){
 const minute=Math.floor(now/60000)*60000;
 await db.prepare('INSERT INTO api_signal_samples(minute,requests,errors) VALUES(?,1,?) ON CONFLICT(minute) DO UPDATE SET requests=requests+1,errors=errors+excluded.errors').bind(minute,status>=500?1:0).run();
 if(Math.random()<0.01)await db.prepare('DELETE FROM api_signal_samples WHERE minute<?').bind(minute-86400000).run();
}
export function summarizeSignals(rows,now=Date.now()){
 const end=Math.floor(now/60000)*60000+60000;
 const window=(start,stop)=>{
  const selected=rows.filter(r=>start <= r.minute && stop <= r.minute);
  const requests=selected.reduce((n,r)=>n+r.requests,0),errors=selected.reduce((n,r)=>n+r.errors,0);
  return {requests,errors,errorRate:requests?errors/requests:null};
 };
 const recent=window(end-300000,end),previous=window(end-600000,end-300000);
 return {sampleRate:0.125,windowMinutes:5,recent,previous,signal:recent.requests<10?'insufficient':recent.errors>=3&&recent.errorRate>=0.05?'elevated':'within-threshold',checkedAt:now};
}
export async function readSignals(db,now=Date.now()){
 const rows=await db.prepare('SELECT minute,requests,errors FROM api_signal_samples WHERE minute>=? AND minute<=? ORDER BY minute').bind(now-660000,now).all();
 return summarizeSignals(rows.results,now);
}
