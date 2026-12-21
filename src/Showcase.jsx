import React,{useEffect,useState} from 'react';
import './showcase.css';

const date=v=>v?new Date(v).toLocaleString():'Unknown';
export default function Showcase(){
 const [signals,setSignals]=useState(null),[data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{setBusy(true);setError('');try{
  const r=await fetch('/api/showcase');if(!r.ok)throw Error();setData(await r.json());
  try{const m=await fetch('/api/monitor');if(m.ok)setSignals(await m.json());}catch{}
 }catch{setError('Live status could not be retrieved. Try again shortly.')}finally{setBusy(false)}};
 useEffect(()=>{load()},[]);
 const gh=data?.github,run=gh?.workflow;
 return <main className="live-status">
  <header><a href="#/">← IncidentPilot home</a><button onClick={load} disabled={busy}>{busy?'Checking…':'Refresh status'}</button></header>
  <h1>Live application status</h1>
  <p className="live-intro">Real signals from IncidentPilot’s deployed Worker, database and public GitHub repository.</p>
  {error&&<p role="alert">{error}</p>}
  {!data&&!error&&<p role="status">Retrieving live signals…</p>}
  {data&&<>
   <section aria-labelledby="runtime-heading"><h2 id="runtime-heading">Runtime checks</h2>
    <dl><div><dt>Worker request</dt><dd><i className="live-ok"/>Responded</dd></div>
     <div><dt>D1 database query</dt><dd><i className={data.worker.database?'live-ok':'live-warn'}/>{data.worker.database?'Responded':'Unavailable'}</dd></div></dl>
    <p>Cloud AI · {data.ai?.configured?'Configured':'Disabled or unavailable'}</p><small>Checked {date(data.checkedAt)} · This checks this application’s request path.</small>
   </section>
   <section aria-labelledby="signals-heading"><h2 id="signals-heading">Measured API signals</h2>
    {signals?<><p>{signals.signal==='insufficient'?'Insufficient samples':signals.signal==='elevated'?'Elevated sampled errors':'Within sampled threshold'}</p>
     <p>Last five minutes · {signals.recent.requests} sampled requests · {signals.recent.errors} server errors</p>
     <small>One in eight API responses is sampled. Counts are samples, not total traffic. Low traffic is inconclusive.</small></>:<p>Signal data unavailable.</p>}
   </section>
   <section aria-labelledby="ci-heading"><h2 id="ci-heading">GitHub Actions</h2>
    {run?<><p><i className={run.conclusion==='success'?'live-ok':'live-warn'}/> {run.name} · {run.status==='completed'?run.conclusion||'Unknown result':run.status}</p>
     <p>Commit <code>{run.sha}</code> · Updated {date(run.updatedAt)}</p>
     <a href={run.url} target="_blank" rel="noreferrer">View workflow run ↗</a></>:<p>Workflow status unavailable or no runs returned.</p>}
    {gh&&<small>GitHub checked {date(gh.checkedAt)} · Reported by GitHub Actions approximately hourly.</small>}
   </section>
   <section aria-labelledby="issues-heading"><h2 id="issues-heading">Recent open GitHub issues</h2>
    {gh?.issues===null||!gh?<p>Issue data unavailable.</p>:gh.issues.length?<ul>{gh.issues.map(i=><li key={i.number}><a href={i.url} target="_blank" rel="noreferrer">#{i.number} · {i.title}</a></li>)}</ul>:<p>No issues in the latest returned entries.</p>}
    <a href={data.repository+'/issues'} target="_blank" rel="noreferrer">Open repository issues ↗</a>
   </section>
   <p className="live-note">These checks do not establish full service availability or diagnose a bug. GitHub reports can be delayed or unavailable. Refresh reads the latest published report.</p>
  </>}
 </main>
}
