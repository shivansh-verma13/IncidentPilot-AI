import SelfOps from './SelfOps';
import {AccountPage,PrivateWorkspace} from './Account';
import Showcase from './Showcase';
import Ops from './Ops';
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Mark,Arrow,MapPanel,Replay,Walkthrough,services,serviceFacts,events,eventEvidence} from './color-main';
import './production.css';
import {api} from './api';

const routes={'Service operations':'/self-ops','Sign in':'/sign-in','My workspace':'/workspace','Live status':'/live',Operations:'/ops',Overview:'/',Incidents:'/app/incidents',Incident:'/app/incident/IP-042',Workspace:'/app/services',Replay:'/app/replay', 'Fix lab':'/app/fixes'};
const routeNames=Object.fromEntries(Object.entries(routes).map(([k,v])=>[v,k]));
function current(){return routeNames[location.hash.slice(1)||'/']||'Overview'}
function Brand(){return <span className="brand"><Mark/><b>IncidentPilot</b></span>}
function PublicPage({go,motion,setMotion,reduced,selected,setSelected}){
 const scroll=id=>document.getElementById(id)?.scrollIntoView({behavior:reduced?'instant':'smooth'});
 return <div className="public-page">
  <header className="site-header"><button className="brand-button" onClick={()=>scroll('public-top')}><Brand/></button>
   <nav aria-label="Public navigation"><button onClick={()=>scroll('sample-investigation')}>Product</button><button onClick={()=>scroll('how-it-works')}>How it works</button><button onClick={()=>scroll('faq')}>FAQ</button><button onClick={()=>go('Live status')}>Live status</button></nav>
   <button className="blue-button" onClick={()=>go('Sign in')}>Sign in <Arrow/></button>
  </header>
  <main id="public-top"><section className="hero"><div className="hero-copy"><div className="product-label"><i/> Incident response workspace</div><h1>See the system behind the incident.</h1><p>Record incident evidence, review proposed changes and track measured outcomes. Explore the sample workflow without an account.</p><div className="hero-actions"><button className="blue-button" onClick={()=>go('Sign in')}>Open workspace <Arrow/></button><button className="outline-button" onClick={()=>go('Incidents')}>Explore demo</button><button className="text-button" onClick={()=>scroll('sample-investigation')}>See how it works →</button></div><div className="palette" aria-label="Service color key">{services.map(s=><span key={s.name} style={{background:s.colors[0]}}/>)}</div></div>
   <MapPanel selected={selected} setSelected={setSelected} motion={motion} setMotion={setMotion} reduced={reduced}/>
  </section>
  <section className="journey"><div className="journey-head"><h2>From signal to verified fix</h2><span>Explore the workflow</span></div><div className="journey-list">
   {[['01','Map dependencies','Inspect the affected services and their connections.','Workspace','#67f3bd'],['02','Replay the incident','Move through deployments, metrics and agent findings.','Replay','#ffd34f'],['03','Test the fix','Compare a candidate against the incident baseline.','Fix lab','#c4a5ff']].map(([n,title,desc,dest,c])=><button key={n} onClick={()=>go(dest)}><span className="journey-num" style={{background:c}}>{n}</span><span><b>{title}</b><small>{desc}</small></span><Arrow/></button>)}
  </div></section><Walkthrough go={go}/></main>
  <footer>IncidentPilot <span>Private workspaces · synthetic demo</span> <button onClick={()=>go('Operations')}>Operations access</button></footer>
 </div>;
}
function Icon({type}){
 const paths={Incidents:<><path d="M4 5h16v14H4zM8 9h8m-8 4h5"/></>,Workspace:<><path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></>,Replay:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/></>,'Fix lab':<><path d="M9 3h6m-5 0v7l-5 8c-1 2 0 3 2 3h10c2 0 3-1 2-3l-5-8V3M8 15h8"/></>};
 return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type]}</svg>;
}
function Console({page,go,motion,setMotion,reduced,selected,setSelected,step,setStep,phase,setPhase,pool,setPool,compared,setCompared}){
 const [finding,setFinding]=useState(null),[investigationError,setInvestigationError]=useState(''),[investigating,setInvestigating]=useState(false);
 const investigate=async()=>{setInvestigating(true);setInvestigationError('');try{setFinding(await api('investigate',{}))}catch(e){setInvestigationError(e.message)}finally{setInvestigating(false)}};
 const incidentActive=page==='Incidents'||page==='Incident';
 const status=phase==='verified'?'Verified in demo':phase==='applied'?'Awaiting verification':phase==='approved'?'Approved in demo':'Investigating';
 const nav=['Incidents','Workspace','Replay','Fix lab'];
 return <div className={'console-shell '+(motion?'motion-enabled':'motion-disabled')}>
  <header className="console-header"><button className="brand-button" onClick={()=>go('Overview')}><Brand/></button><div className="console-account"><span className="demo-indicator"/> Sample workspace</div><button className="console-exit" onClick={()=>go('Overview')}>Exit demo ↗</button></header>
  <div className="console-body"><aside className="console-sidebar"><div className="workspace-identity"><span className="workspace-icon">S</span><div><b>Sample workspace</b><small>Demo environment</small></div></div>
   <nav aria-label="Workspace navigation">{nav.map(n=><button key={n} aria-current={(n==='Incidents'?incidentActive:page===n)?'page':undefined} onClick={()=>go(n)}><Icon type={n}/>{n==='Workspace'?'Service map':n}</button>)}</nav>
   <div className="sidebar-note"><b>Demo mode</b><p>Changes stay in this simulation.</p></div>
  </aside>
  <main className="console-main" key={page}>
   {incidentActive&&<>
    <div className="console-title"><div><small>Response console</small><h1>{page==='Incident'?'Checkout latency regression':'Incidents'}</h1></div><span className="incident-pill">P1 · IP-042</span></div>
    {page==='Incidents'?<>
     <p className="console-lead">Review the active sample incident and open its investigation.</p>
     <div className="incident-table"><div className="table-heading"><span>Incident</span><span>Service</span><span>Status</span></div><button onClick={()=>go('Incident')}><span><b>Checkout latency regression</b><small>IP-042 · 14:06 UTC</small></span><span>checkout-api</span><span className="service-status">{status}</span></button></div>
     <div className="incident-summary"><div><small>Current investigation</small><h2>Checkout latency regression</h2><p>Checkout requests began failing after the database connection pool was reduced.</p><button className="blue-button" onClick={()=>go('Incident')}>Open investigation <Arrow/></button></div>
      <div className="summary-signals"><div><i style={{background:'#ff8475'}}/><span>Error rate</span><b>18.4%</b></div><div><i style={{background:'#ffd34f'}}/><span>Pool utilization</span><b>100%</b></div><div><i style={{background:'#c4a5ff'}}/><span>Agent proposal</span><b>Pool 40</b></div></div>
     </div>
    </>:<>
     <p className="console-lead">Checkout errors rose after a deployment reduced the database connection pool.</p>
     <div className="incident-facts"><div><small>Error rate</small><b>18.4%</b></div><div><small>Affected service</small><b>Checkout API</b></div><div><small>Response status</small><b>{status}</b></div></div>
     <div className="case-layout"><section className="case-evidence"><h2>Investigation evidence</h2><p>Sources are ordered by the incident timeline.</p>{events.map((e,i)=><button key={e.time} onClick={()=>{setStep(i);go('Replay')}}><i style={{background:e.color}}/><span><b>{eventEvidence[i].source}</b><small>{eventEvidence[i].impact}</small></span><time>{e.time}</time></button>)}</section>
      <aside className="proposal-panel"><div className="inspector-color" style={{background:'#c4a5ff'}}/><small>Agent proposal</small><h2>Restore the connection pool</h2><p>Return the checkout pool from 10 to 40. Compare the candidate before approving a simulated rollout.</p><button className="outline-button" disabled={investigating} onClick={investigate}>Run investigation</button>{investigationError&&<p role="alert">{investigationError}</p>}{finding&&<><p role="status">{finding.proposal?'Evidence reviewed · '+finding.proposal.source+'. '+finding.proposal.reason:'No validated proposal. '+finding.nextSteps?.join('. ')}</p><details><summary>Investigation tool activity</summary>{finding.trace.map(t=><p key={t.tool}>{t.tool} · {t.status}</p>)}{finding.proposal?.evidence.map(e=><p key={e.id}>{e.time} · {e.detail}</p>)}</details></>}{finding?.proposal&&<button className="blue-button" onClick={()=>go('Fix lab')}>Review fix <Arrow/></button>}</aside></div>
     <button className="next-step" onClick={()=>go('Workspace')}>Inspect service map →</button>
    </>}
   </>}
   {page==='Workspace'&&<><div className="console-title"><div><small>IP-042 / dependencies</small><h1>Service map</h1></div><span className="incident-pill">P1 · IP-042</span></div>
    <div className="workspace-grid"><MapPanel selected={selected} setSelected={setSelected} large motion={motion} setMotion={setMotion} reduced={reduced}/><div className="inspector"><div className="inspector-color" style={{background:services[selected].colors[0]}}/><small>Service inspector / {services[selected].tag}</small><h2>{services[selected].name}</h2><span className={'service-status '+(selected===0||selected===2?'healthy':'')}>{services[selected].status}</span><p>{services[selected].detail}</p><div className="inspector-fact"><small>{serviceFacts[selected].signal}</small><b>{serviceFacts[selected].value}</b><small>{serviceFacts[selected].source} · sample</small></div><div className="inspector-fact"><small>Connected services</small><b>{serviceFacts[selected].links}</b></div><button className="blue-button" onClick={()=>go('Replay')}>Open incident replay →</button></div></div></>}
   {page==='Replay'&&<><div className="console-title"><div><small>Incident IP-042</small><h1>Incident replay</h1></div></div><Replay step={step} setStep={setStep}/><button className="next-step" onClick={()=>go('Fix lab')}>Review proposed fix →</button></>}
   {page==='Fix lab'&&<><div className="console-title"><div><small>Incident IP-042</small><h1>Fix lab</h1></div></div>
    <ProductionLab {...{phase,setPhase,pool,setPool,compared,setCompared}}/>
   </>}
  </main></div>
 </div>;
}
function ProductionLab({phase,setPhase,pool,setPool,compared,setCompared}){
 const [run,setRun]=useState(null),[busy,setBusy]=useState(false),[errorMessage,setErrorMessage]=useState(''),[samples,setSamples]=useState(null),[saved,setSaved]=useState(false);
 const [tests,setTests]=useState(null),[comparison,setComparison]=useState(null);
 const loadTests=async e=>{if(!e.currentTarget.open)return;try{setTests(await api('tests'))}catch(err){setErrorMessage(err.message)}};
 const execute=async fn=>{setBusy(true);setErrorMessage('');try{await fn()}catch(e){setErrorMessage(e.message)}finally{setBusy(false)}};
 const compareCandidate=()=>execute(async()=>{const r=await api('compare',{candidate:pool});setComparison(r);setRun(r.run||null);setCompared(pool);setPhase('draft')});
 const approve=()=>execute(async()=>{if(!window.confirm('Approve this candidate for the controlled simulation?'))return;await api('approve',{candidate:pool,confirm:true,run});setPhase('approved')});
 const advance=action=>execute(async()=>{const r=await api(action,{run});if(action==='simulate'){setSamples(r.result);setPhase('applied')}else if(action==='verify'){setSamples(r.result);setPhase('verified')}else setSaved(true)});
 const error=comparison?.candidateError??null;
 const change=n=>{setPool(n);setCompared(null);setPhase('draft');setRun(null);setSaved(false)};
 const stages=['Compare','Approve','Simulate rollout','Verify'];
 const active=phase==='verified'?4:phase==='applied'?3:phase==='approved'?2:compared!==null?1:0;
 return <div className="production-lab">
  <div className="lab-context"><div><small>Incident baseline</small><b>Pool size 10</b><span>18.4% error rate</span></div><div><small>Agent proposal</small><b>Pool size 40</b><span>Restore previous configuration</span></div></div>
  <div className="lab-stages">{stages.map((s,i)=><div key={s} className={i<active?'done':i===active?'current':''}><span>{i<active?'✓':i+1}</span><b>{s}</b></div>)}</div>
  <label className="range">Candidate pool <b>{pool}</b><input type="range" min="10" max="40" step="5" value={pool} disabled={phase==='applied'||phase==='verified'} onChange={e=>change(+e.target.value)}/></label>
  <button className="blue-button" disabled={busy||phase==='applied'||phase==='verified'} onClick={compareCandidate}>Run comparison →</button>
  {errorMessage&&<p role="alert">{errorMessage}</p>}
  {compared!==null&&comparison&&!comparison.valid&&<p role="status">Candidate rejected. {comparison.reason}</p>}
  {compared!==null&&comparison?.valid&&<div className="production-result"><h2>Comparison result</h2>
   <div className="lab-plot"><svg viewBox="0 0 680 170" role="img" aria-label="Illustrative error rate comparison">
    {[20,60,100,140].map(y=><line key={y} x1="35" x2="660" y1={y} y2={y} stroke="#cdd0de" strokeDasharray="4 4"/>)}
    <line x1="190" x2="190" y1="8" y2="155" stroke="#777d9b" strokeDasharray="4 4"/>
    {[18.4,+error].map((rate,j)=><polyline key={j} fill="none" stroke={j?'#158968':'#ef514b'} strokeWidth="3" points={Array.from({length:81},(_,i)=>{const t=i/80;return [35+t*620,148-(t>.25?Math.min(1,(t-.25)*15)*rate:0)*5.8+Math.sin(i*1.8)*2].join(',')}).join(' ')}/>)}
   </svg><div className="plot-legend"><span><i style={{background:'#ef514b'}}/> Baseline</span><span><i style={{background:'#158968'}}/> Candidate</span></div></div>
   <div className="result-summary"><div><small>Baseline errors</small><b>18.4%</b></div><div><small>Candidate errors</small><b>{error}%</b></div><div><small>Change</small><b>{(18.4-(+error)).toFixed(1)} pp lower</b></div></div>
   <p>Illustrative result for pool size {compared}. Review the candidate before proceeding.</p>
   {phase==='draft'&&<><p>Demo verification target · error rate at or below 1.0%.</p><button className="outline-button" disabled={busy||!run} onClick={approve}>Approve candidate in demo</button>{!run&&<p>Choose the evidence-backed configuration before approval.</p>}</>}
   {phase==='approved'&&<button className="blue-button" disabled={busy} onClick={()=>advance('simulate')}>Simulate rollout →</button>}
   {phase==='applied'&&<button className="blue-button" disabled={busy} onClick={()=>advance('verify')}>Verify simulated signals →</button>}
   {phase==='verified'&&<div className="verification" role="status"><b>Verification complete in demo</b><p>Simulated windows {samples?.map(s=>s.errorRate+'%').join(', ')}. No production system was changed.</p><button className="outline-button" disabled={busy||saved} onClick={()=>advance('save-test')}>{saved?'Regression test saved':'Save regression test'}</button></div>}
  </div>}
  <small>All results and rollout actions are simulated. A production integration would require authorized deployment and measured verification.</small>
  <details onToggle={loadTests}><summary>Saved regression tests</summary>{tests?.length?tests.map(t=><p key={t.id}>{t.incident_id} · configuration {t.config} · seed {t.seed} · threshold {t.threshold}%</p>):<p>No saved tests in this demo session.</p>}</details>
 </div>;
}
function Production(){
 const [page,setPage]=useState(current),[selected,setSelected]=useState(1),[step,setStep]=useState(2);
 const [reduced,setReduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 const [motion,setMotion]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
 const [phase,setPhase]=useState('draft'),[pool,setPool]=useState(40),[compared,setCompared]=useState(null);
 useEffect(()=>{
  const route=()=>{setPage(current());if(current()!=='Fix lab'){setPhase('draft');setCompared(null);setPool(40)}window.scrollTo(0,0)};
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const change=()=>{setReduced(media.matches);setMotion(!media.matches)};
  window.addEventListener('hashchange',route);media.addEventListener('change',change);
  return()=>{window.removeEventListener('hashchange',route);media.removeEventListener('change',change)};
 },[]);
 const go=p=>{const target=routes[p]||'/';if(location.hash==='#'+target){setPage(p);window.scrollTo(0,0)}else location.hash=target};
 const props={go,motion,setMotion,reduced,selected,setSelected,step,setStep,phase,setPhase,pool,setPool,compared,setCompared};
 if(page==='Sign in')return <AccountPage go={go}/>;
 if(page==='My workspace')return <PrivateWorkspace go={go}/>;
 if(page==='Service operations')return <SelfOps go={go}/>;
 if(page==='Operations')return <Ops/>;
 if(page==='Live status')return <Showcase/>;
 return page==='Overview'?<div className={motion?'motion-enabled':'motion-disabled'}><PublicPage {...props}/></div>:<Console page={page} {...props}/>;
}
createRoot(document.getElementById('root')).render(<Production/>);
