import React,{useEffect,useState} from 'react';
import './ops.css';

async function call(path,body){
 const r=await fetch('/api/ops/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 if(!r.ok){let message='Access or integration unavailable';try{message=(await r.json()).error||message}catch{}throw Error(message);}
 return r.json();
}
export default function Ops(){
 const [data,setData]=useState(null),[selected,setSelected]=useState(''),[evidence,setEvidence]=useState(null);
 const [history,setHistory]=useState([]),[action,setAction]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const incident=data?.incidents.find(i=>i.id===selected);
 const refresh=async()=>{const d=await call('incidents');setData(d);return d};
 useEffect(()=>{refresh().catch(e=>setMessage(e.message))},[]);
 const sync=async()=>{setBusy(true);setMessage('');try{const r=await call('sync-workers',{});await refresh();setMessage('Worker sync complete · '+r.active+' active signals')}catch(e){setMessage(e.message)}finally{setBusy(false)}};
 const select=async id=>{
  setSelected(id);setEvidence(null);setHistory([]);setAction('');setMessage('');
  try{setHistory(await call('actions?incident='+encodeURIComponent(id)))}catch(e){setMessage(e.message)}
 };
 const execute=async(path,extra={})=>{
  setBusy(true);setMessage('');
  try{
   const r=await call(path,{incident:selected,...extra});
   if(path==='investigate'){setEvidence(r);setAction(r.recommendation||'');}
   else{setMessage(r.stage?'Action status · '+r.stage:path==='verify'?(r.recovered?'Issue volume decreased in the measured window.':'Recovery criterion not met.'):'Completed');setHistory(await call('actions?incident='+encodeURIComponent(selected)));}
  }catch(e){setMessage(e.message)}finally{setBusy(false)}
 };
 return <main className="ops-shell">
  <header><div><small>IncidentPilot / private operations</small><h1>Operations workspace</h1></div><a href="#/">Return to demo</a></header>
  <p>Authenticated production data appears only after an integration is configured.</p>
  {!data&&<section><h2>Operations access</h2><p>Authorized operators can sign in using their IncidentPilot owner account or Cloudflare Access.</p><p><a href="#/sign-in">IncidentPilot sign-in</a></p><a href="/api/ops/login">Cloudflare Access sign-in</a></section>}
  {message&&<p role="status">{message}</p>}
  {data&&<div className="ops-grid"><section><h2>Incident queue</h2>{data.syncEnabled&&<button disabled={busy} onClick={sync}>Sync Cloudflare Workers</button>}
   {!data.incidents.length&&<p>No authorized incidents received yet.</p>}
   {data.incidents.map(i=><button key={i.id} aria-pressed={selected===i.id} onClick={()=>select(i.id)}>{i.title}<small>Project {i.project_id} · {i.level} · {i.status}</small></button>)}
  </section><section><h2>{incident?.title||'Investigation'}</h2>
   {!incident?<p>Select an incident to inspect its evidence.</p>:<>
    <button disabled={busy||!data.configured} onClick={()=>execute('investigate')}>Retrieve monitoring evidence</button>
    {!data.configured&&<p>Monitoring access is not configured.</p>}
    {evidence&&<div><p>{evidence.hypothesis}</p><p>Errors or issue events in the last five minutes · {evidence.window.count}{evidence.window.capped?'+':''} · Previous window · {evidence.previous.count}{evidence.previous.capped?'+':''}</p>{evidence.worker&&<p>Cloudflare Worker · {evidence.worker.requests} requests · {evidence.worker.errors} errors</p>}<p>Recommendation · {evidence.recommendation||'No validated recommendation'} · {evidence.source}</p><details><summary>Tool activity</summary>{evidence.trace.map(t=><p key={t}>{t}</p>)}</details></div>}
    {data.actor.approver&&evidence&&<div><h3>Remediation proposal</h3>
     {!evidence.actions.length&&<p>No actions are allowlisted for this project.</p>}
     <label>Allowed action <select value={action} onChange={e=>setAction(e.target.value)}><option value="">Select an action</option>{evidence.actions.map(a=><option key={a.key} value={a.key}>{a.label}</option>)}</select></label>
     <button disabled={!action||busy} onClick={()=>execute('propose',{action})}>Create proposal</button>
    </div>}
    <h3>Action history</h3>{history.map(r=><article key={r.id}><b>{r.action_key} · {r.stage}</b>
     <small>{new Date(r.created).toLocaleString()} · Proposed by {r.proposed_by}</small><p>Baseline issue events · {JSON.parse(r.baseline).count}</p>{r.approved_by&&<small>Approved by {r.approved_by}</small>}
     {data.actor.approver&&r.stage==='proposed'&&<button disabled={busy} onClick={()=>{if(window.confirm('Approve this production action?'))execute('approve',{run:r.id,confirm:true})}}>Approve action</button>}
     {data.actor.approver&&r.stage==='approved'&&data.dispatchEnabled&&<button disabled={busy} onClick={()=>{if(window.confirm('Dispatch this approved action to the configured production system?'))execute('dispatch',{run:r.id,confirm:true})}}>Dispatch approved action</button>}
     {r.stage==='applied'&&data.actor.approver&&<button disabled={busy} onClick={()=>execute('verify',{run:r.id})}>Verify measured recovery</button>}
     {r.verification&&<p>{JSON.parse(r.verification).criterion} Measured issue events · {JSON.parse(r.verification).measured.count}</p>}
     {r.stage==='indeterminate'&&<p>Check the deployment system before taking further action.</p>}
    </article>)}
   </>}
  </section></div>}
 </main>
}
