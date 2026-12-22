import React,{useEffect,useState} from 'react';

async function read(path,body){
 const response=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'Service unavailable');
 return data;
}

export default function Recovery(){
 const [release,setRelease]=useState(),[metrics,setMetrics]=useState(),[error,setError]=useState('');
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 async function load(){
  setError('');
  try{setRelease(await read('releases'));setMetrics(await read('analytics'))}
  catch(e){setError(e.message)}
 }
 useEffect(()=>{load()},[]);
 const target=release?.active==='current'?'baseline':'current';
 async function change(){
  setBusy(true);setError('');
  try{
   if(target==='baseline'&&!(await read('releases/probe')).ok)throw Error('Baseline health check failed');
   if(!window.confirm('Switch live traffic to '+target+'? Database records will remain unchanged.'))return;
   setRelease(await read('releases',{target,revision:release.revision,confirm:true,reason}));
   setReason('');
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <section className="private-detail">
 <h2>Production traffic</h2>
 {error&&<p role="alert">{error}</p>}
 {metrics&&<><p>Since {new Date(metrics.start).toLocaleString()} · Current hour included</p>
 {['API','Pages','Assets'].map(kind=>{
 const rows=metrics.rows.filter(r=>r.kind===kind);
 const sum=field=>rows.reduce((total,r)=>total+r[field],0);
 const hits=sum('hits'),errors=rows.reduce((n,r)=>n+(r.status>=500?r.hits:0),0);
 return <p key={kind}><b>{kind}</b> · {hits} responses · {errors} server errors · {hits?Math.round(sum('elapsed')/hits)+' ms average handler time':'No measurements'}</p>
 })}
 <details><summary>Hourly HTTP status counts</summary>{metrics.rows.map(r=><p key={[r.hour,r.kind,r.status].join('-')}>{new Date(r.hour).toLocaleString()} · {r.kind} · HTTP {r.status} × {r.hits} · Peak {r.slowest} ms</p>)}</details>
 <p>Every application response is counted when storage is available. Edge failures and network time are excluded.</p></>}
 <button className="outline-button" onClick={load} disabled={busy}>Refresh traffic and release</button>
 {release&&<><h2>Application release</h2>
 <p role="status">Serving {release.active} · Revision {release.revision}</p>
 <p>Baseline restores build 8405fd8. Sign-in, recovery controls and data stay in place. Reopen <a href="/recovery#/self-ops">recovery</a> to switch back.</p>
 <label>Reason for switching <input maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <button className="outline-button" disabled={busy||!reason.trim()} onClick={change}>Switch to {target}</button>
 <details><summary>Release history</summary>{release.history.map(r=><p key={r.revision}>{r.revision} · {r.active} · {r.reason}</p>)}</details></>}
 </section>
}
