import React,{useEffect,useState} from 'react';
import './account.css';
import Recovery from './Recovery.jsx';
async function request(path,body){
 const r=await fetch('/api/self-ops/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed');return data;
}
export default function SelfOps({go}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reason,setReason]=useState(''),[choice,setChoice]=useState('pause');
 async function refresh(){const d=await request('status');setData(d);setChoice(d.control.enabled?'pause':'resume')}
 useEffect(()=>{refresh().catch(e=>setError(e.message))},[]);
 async function act(path,body){
  setBusy(true);setError('');
  try{await request(path,body);await refresh();if(path==='propose')setReason('');}
  catch(e){setError(e.message)}finally{setBusy(false)}
 }
 function confirmAction(path,id){
  if(window.confirm(path==='approve'?'Approve this production configuration change?':'Apply this approved change to the live service?'))act(path,{id,confirm:true});
 }
 return <div className="account-shell"><header className="account-header"><button className="brand-button" onClick={()=>go('Overview')}>IncidentPilot</button><button className="text-button" onClick={()=>go('My workspace')}>Back to workspace</button></header>
 <main className="private-workspace"><div className="private-heading"><div><h1>Service operations</h1><p>Owner-only controls for the live IncidentPilot AI configuration.</p></div><button className="outline-button" disabled={busy} onClick={()=>refresh().catch(e=>setError(e.message))}>Refresh</button></div>
 {error&&<p role="alert" className="account-error">{error}</p>}
 {data&&<><Recovery/><section className="private-detail"><h2>Current service configuration</h2><p>Cloud AI · <b>{data.control.enabled?'Enabled':'Paused'}</b> · Revision {data.control.revision}</p>
 <p>Pausing disables new cloud inference and cached AI suggestions. Rules remain available. Restoring enables inference within the existing daily limit.</p>
 <p>Last five minutes · {data.signals.recent.requests} sampled responses · {data.signals.recent.errors} server errors · {data.signals.signal}</p>
 <small>One in eight responses is sampled. Low traffic is inconclusive.</small>
 <form onSubmit={e=>{e.preventDefault();act('propose',{action:choice,reason})}}>
 <label>Proposed action<select value={choice} onChange={e=>setChoice(e.target.value)}><option value="pause" disabled={!data.control.enabled}>Pause cloud AI</option><option value="resume" disabled={!!data.control.enabled}>Resume cloud AI</option><option value="rollback" disabled={!data.control.last_action}>Roll back last configuration change</option></select></label>
 <label>Reason<textarea required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <button className="blue-button" disabled={busy}>Create proposal</button></form></section>
 <section className="private-detail"><h2>Change history</h2>{!data.actions.length&&<p>No changes proposed yet.</p>}
 {data.actions.map(a=><article className="review-block" key={a.id}><h3>{a.target?'Enable':'Pause'} cloud AI · {a.stage}</h3><p>{a.reason}</p><small>{new Date(a.created).toLocaleString()}{a.rollback_of?' · Rollback':''}</small>
 {a.stage==='proposed'&&<button className="outline-button" disabled={busy} onClick={()=>confirmAction('approve',a.id)}>Approve</button>}
 {a.stage==='approved'&&<button className="blue-button" disabled={busy} onClick={()=>confirmAction('apply',a.id)}>Apply to live service</button>}
 {a.stage==='applied'&&<button className="outline-button" disabled={busy||Date.now()<a.applied+300000} onClick={()=>act('verify',{id:a.id})}>Verify measured signals</button>}
 {a.verification&&<p>Verification · {JSON.parse(a.verification).outcome}</p>}</article>)}</section></>}
 <p className="account-note">Application release changes and AI configuration changes have separate histories.</p>
 </main></div>;
}
