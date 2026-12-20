import React,{useEffect,useState} from 'react';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import './color.css';

const services=[
 {name:'Web gateway',tag:'gateway',x:145,y:224,w:88,layers:2,colors:['#67f3bd','#26b98c','#168968'],status:'Healthy',detail:'Customer traffic enters here. Requests are forwarded to Checkout API.'},
 {name:'Checkout API',tag:'checkout-api',x:355,y:287,w:120,layers:4,colors:['#ff8475','#ee514b','#be343e'],status:'Degraded',detail:'Deployment v2.18.0 reduced the database connection pool from 40 to 10.'},
 {name:'Payments',tag:'payments',x:565,y:155,w:94,layers:2,colors:['#ffd34f','#e99a25','#bf6a1d'],status:'Healthy',detail:'Payment authorization remains within its normal latency range.'},
 {name:'PostgreSQL',tag:'postgres',x:583,y:355,w:106,layers:3,colors:['#c4a5ff','#9269e9','#6942ba'],status:'Affected',detail:'Connection wait time increased as the checkout pool saturated.'}
];
const events=[
 {time:'14:02',title:'Deployment completed',detail:'checkout-api v2.18.0 deployed with a pool size of 10.',color:'#67f3bd'},
 {time:'14:04',title:'Pool saturated',detail:'Active connections reached 100% of the configured pool.',color:'#ffd34f'},
 {time:'14:06',title:'Errors increased',detail:'Checkout 5xx responses rose to 18.4%.',color:'#ff8475'},
 {time:'14:09',title:'Fix proposed',detail:'The agent proposed restoring the connection pool to 40. Review is required.',color:'#c4a5ff'}
];
const serviceFacts=[
 {signal:'Request rate',value:'1,240 req/s',source:'Gateway metrics',links:'Checkout API'},
 {signal:'Error rate',value:'18.4%',source:'Checkout traces',links:'Payments, PostgreSQL'},
 {signal:'p95 latency',value:'182 ms',source:'Payment metrics',links:'Payment provider'},
 {signal:'Connection wait',value:'690 ms',source:'Database metrics',links:'Checkout API'}
];
const eventEvidence=[
 {source:'Deployment record',impact:'Version v2.18.0 changed the pool limit from 40 to 10.',next:'Compare the deployment configuration with the previous release.'},
 {source:'Connection metrics',impact:'All 10 connections were busy and new requests began waiting.',next:'Check the connection wait trend alongside request volume.'},
 {source:'Request traces',impact:'Checkout requests failed while waiting for a database connection.',next:'Review the affected traces and the deployment that preceded them.'},
 {source:'Agent proposal',impact:'The agent suggested restoring the previous pool size of 40.',next:'Run a comparison in Fix lab and review the result before approving.'}
];
function Walkthrough({go}){
 const [evidence,setEvidence]=useState(1),[audience,setAudience]=useState('On-call responders');
 const audiences={
  'On-call responders':'Start with the affected service, follow the incident timeline and review the evidence behind a proposed fix.',
  'Platform teams':'Inspect dependencies across services, compare configuration changes and assess how a local change could affect the wider system.'
 };
 return <>
  <section className="story-section" id="sample-investigation">
   <div className="story-intro"><div className="section-kicker"><i/> Sample investigation</div><h2>What happened to checkout?</h2><p>A deployment reduced the database connection pool. IncidentPilot brings the release, metrics and traces together so a responder can inspect the sequence.</p><button className="text-button" onClick={()=>go('Replay')}>Explore the incident replay →</button></div>
   <div className="evidence-board"><div className="evidence-head"><b>Evidence for IP-042</b><span>4 sources</span></div>
    <div className="evidence-tabs">{events.map((e,i)=><button key={e.time} aria-pressed={evidence===i} onClick={()=>setEvidence(i)}><i style={{background:e.color}}/><span>{eventEvidence[i].source}</span><small>{e.time}</small></button>)}</div>
    <div className="evidence-detail"><small>{eventEvidence[evidence].source} / {events[evidence].time} UTC</small><p>{eventEvidence[evidence].impact}</p></div>
   </div>
  </section>
  <section className="review-section" id="how-it-works"><div><div className="section-kicker"><i/> Human review</div><h2>From proposal to decision.</h2><p>The agent can suggest a change based on the incident evidence. A responder compares the candidate with the baseline and decides whether to approve it.</p><button className="blue-button" onClick={()=>go('Fix lab')}>Try the fix lab <Arrow/></button></div>
   <div className="decision-flow"><div><span style={{background:'#c4a5ff'}}>1</span><b>Review the proposal</b><small>Restore the pool to 40</small></div><div><span style={{background:'#ffd34f'}}>2</span><b>Run the comparison</b><small>Inspect the simulated error rate</small></div><div><span style={{background:'#67f3bd'}}>3</span><b>Record the decision</b><small>Approve in the demo</small></div></div>
  </section>
  <section className="audience-section"><div><div className="section-kicker"><i/> Who it helps</div><h2>Built for incident response.</h2></div>
   <div><div className="audience-tabs">{Object.keys(audiences).map(a=><button key={a} aria-pressed={audience===a} onClick={()=>setAudience(a)}>{a}</button>)}</div><p>{audiences[audience]}</p></div>
  </section>
  <section className="faq-section" id="faq"><h2>Common questions</h2><div>
   {[['What does the demo use?','The checkout incident, service map and signals are synthetic. You can explore them without connecting production systems.'],['Does the agent apply changes automatically?','The demo presents a proposal for human review. Approval is simulated and does not change any production system.'],['How is the fix evaluated?','Fix lab compares the selected connection pool size with a captured baseline using an illustrative error-rate model. Real verification would require measured signals.']].map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}
  </div></section>
  <section className="closing"><div><h2>Explore the response workspace.</h2><p>Follow the sample incident from the service map to the proposed fix.</p></div><button className="blue-button" onClick={()=>go('Workspace')}>Open workspace <Arrow/></button></section>
 </>;
}
function Mark(){return <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true"><path d="M3 31 15 8l7 13-6 10Z" fill="#3653f5"/><path d="m18 31 11-22 9 22Z" fill="#ff6c5c"/><path d="m14 31 7-13 7 13Z" fill="#ffd34f"/></svg>}
function Arrow(){return <span aria-hidden="true">↗</span>}
function Stack({s,selected,onSelect}){
 const w=s.w/2,h=w*.48;
 return <g transform={'translate('+s.x+' '+s.y+')'} className={'tower '+(selected?'is-selected':'')} role="button" tabIndex="0" aria-pressed={selected} aria-label={s.name+' '+s.status} onClick={onSelect} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect()}}}>
  <path d={'M'+(-w-15)+' 0 0 '+(-h-7)+' '+(w+15)+' 0 0 '+(h+7)+'Z'} fill="#242b84" stroke={selected?'#fff4b5':'#727cf1'} strokeWidth={selected?2.5:1}/>
  {selected&&<path className="selection-ring" d={'M'+(-w-21)+' 0 0 '+(-h-11)+' '+(w+21)+' 0 0 '+(h+11)+'Z'} fill="none" stroke="#fff4b5" strokeWidth="2"/>}
  {Array.from({length:s.layers},(_,i)=>{
   const y=-i*19-5, [top,left,right]=s.colors;
   return <g key={i} transform={'translate(0 '+y+')'}>
    <path d={'M'+(-w)+' 0 0 '+h+' 0 '+(h+13)+' '+(-w)+' 13Z'} fill={left}/>
    <path d={'M0 '+h+' '+w+' 0 '+w+' 13 0 '+(h+13)+'Z'} fill={right}/>
    <path d={'M'+(-w)+' 0 0 '+(-h)+' '+w+' 0 0 '+h+'Z'} fill={top} stroke="#1a2059" strokeOpacity=".25"/>
    <path d={'M'+(-w*.64)+' 0 0 '+(-h*.63)+' '+(w*.64)+' 0 0 '+(h*.63)+'Z'} fill="none" stroke="#fff" strokeOpacity=".48" strokeWidth="1.5"/>
   </g>
  })}
  <rect x={-66} y={h+13} width="132" height="27" rx="4" fill="#171e66" stroke={selected?'#ffd34f':'#6472df'}/>
  <text x="0" y={h+31} textAnchor="middle" className="tower-label">{s.name}</text>
 </g>
}
function Topology({selected,setSelected,large=false,motion}){
 return <div className={'topology '+(large?'large ':'')+(motion?'motion-on':'')}>
  <svg viewBox="0 0 730 435" role="group" aria-label="Interactive service topology">
   <defs><pattern id={large?'grid-large':'grid-hero'} width="48" height="24" patternUnits="userSpaceOnUse"><path d="M0 12 24 0 48 12 24 24Z" fill="none" stroke="#7785ff" strokeOpacity=".32" strokeWidth="1"/></pattern></defs>
   <rect width="730" height="435" fill={'url(#'+(large?'grid-large':'grid-hero')+')'}/>
   <g className="routes" fill="none" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
    <path d="M145 224 245 224 355 287" stroke="#67f3bd"/>
    <path d="M355 287 450 232 565 155" stroke="#ffd34f"/>
    <path d="M355 287 462 347 583 355" stroke="#ff8475"/>
   </g>
   <path d="M355 287 462 347 583 355" fill="none" stroke="#fff2c4" strokeWidth="1.5" strokeDasharray="3 10"/>
   <g className="flow-particles" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="3 19" aria-hidden="true">
    <path d="M145 224 245 224 355 287" stroke="#e6fff1"/>
    <path d="M355 287 450 232 565 155" stroke="#fff2ba"/>
    <path d="M355 287 462 347 583 355" stroke="#ffe0d8"/>
   </g>
   {[0,2,3,1].map(i=><Stack key={i} s={services[i]} selected={selected===i} onSelect={()=>setSelected(i)}/>)}
  </svg>
  <div className="service-chips">{services.map((s,i)=><button key={s.name} aria-pressed={selected===i} onClick={()=>setSelected(i)}><i style={{background:s.colors[0]}}/>{s.name}</button>)}</div>
 </div>
}
function MapPanel({selected,setSelected,large=false,motion,setMotion,reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches}){
 return <section className={'map-panel '+(large?'map-panel-large':'')}>
  <div className="map-bar"><b><span className="map-glyph">◇</span> Service topology</b><div className="map-controls"><span>Sample environment</span><button className="motion-toggle" disabled={reduced} aria-pressed={!motion} onClick={()=>setMotion(!motion)}>{reduced?'Reduced motion':motion?'Pause motion':'Resume motion'}</button></div></div>
  <Topology selected={selected} setSelected={setSelected} large={large} motion={motion}/>
  <div className="map-footer"><span className="service-dot" style={{background:services[selected].colors[0]}}/><b>{services[selected].name}</b><span>{services[selected].status}</span><span className="map-hint">Select a service to inspect</span></div>
 </section>
}
function Replay({step,setStep}){
 const [playing,setPlaying]=useState(false);
 useEffect(()=>{if(!playing)return;const timer=setInterval(()=>setStep(s=>Math.min(3,s+1)),1200);return()=>clearInterval(timer)},[playing,setStep]);
 useEffect(()=>{if(step===3)setPlaying(false)},[step]);
 return <div className="replay-panel"><div className="panel-title"><div><small>IP-042 / checkout-api</small><h2>Incident replay</h2></div><button className="blue-button" onClick={()=>{if(step===3)setStep(0);setPlaying(!playing)}}>{playing?'Pause':'Play replay'} ▷</button></div>
  <div className="replay-chart"><div className="time-labels">{events.map(e=><span key={e.time}>{e.time}</span>)}</div>
   <svg className="signal-plot" viewBox="0 0 700 156" preserveAspectRatio="none" role="img" aria-label="Illustrative deployment, saturation, error and agent signals">
    {[0,1,2,3,4].map(i=><line key={i} x1={20+i*165} x2={20+i*165} y1="0" y2="156" stroke="#626fca" strokeDasharray="3 5"/>)}
    {events.map((e,row)=><g key={e.time}><line x1="0" x2="700" y1={row*39+38} y2={row*39+38} stroke="#444e9b"/><polyline fill="none" stroke={e.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" points={Array.from({length:100},(_,i)=>{const t=i/99;const n=Math.sin(i*2.7)*2+Math.sin(i*.8)*2;const rise=t>row*.23+0.06?9+row*3:0;return [i*7, row*39+31-rise-n].join(',')}).join(' ')}/></g>)}
    <line className="replay-cursor" x1="0" x2="0" y1="0" y2="156" style={{transform:'translateX('+(20+step*220)+'px)'}} stroke="#fff" strokeWidth="2"/>
   </svg>
   {events.map((e,i)=><button key={e.time} className={'event-row '+(step===i?'active':'')} onClick={()=>{setPlaying(false);setStep(i)}}><i style={{background:e.color}}/><b>{e.title}</b><span>{e.time} UTC</span></button>)}
  </div>
  <label className="range">Replay position <input type="range" min="0" max="3" value={step} onChange={e=>{setPlaying(false);setStep(+e.target.value)}}/></label>
  <div className="detail-box"><div className="detail-heading"><b>{events[step].title}</b><small>{events[step].time} UTC</small></div><p>{events[step].detail}</p><div className="detail-facts"><div><small>Source</small><b>{eventEvidence[step].source}</b></div><div><small>Observed impact</small><span>{eventEvidence[step].impact}</span></div><div><small>Suggested next step</small><span>{eventEvidence[step].next}</span></div></div></div>
 </div>
}
function Lab(){
 const [pool,setPool]=useState(40),[result,setResult]=useState(40),[approved,setApproved]=useState(false);
 const error=result===null?null:Math.max(.3,18.4-(result-10)*18.1/30).toFixed(1);
 const line=rate=>Array.from({length:81},(_,i)=>{const t=i/80;const rise=t>.25?Math.min(1,(t-.25)*15)*rate:0;return [35+t*620,148-rise*5.8+Math.sin(i*1.8)*2+Math.sin(i*.7)*2].join(',')}).join(' ');
 return <div className="lab-panel"><div className="panel-title"><div><small>IP-042 / synthetic replay</small><h2>Fix comparison</h2></div></div>
  <p>Test a candidate connection pool size against the captured baseline.</p>
  <div className="lab-context"><div><small>Incident baseline</small><b>Pool size 10</b><span>18.4% error rate</span></div><div><small>Agent proposal</small><b>Pool size 40</b><span>Restore previous configuration</span></div></div>
  <label className="range">Connection pool <b>{pool}</b><input type="range" min="10" max="40" step="5" value={pool} onChange={e=>{setPool(+e.target.value);setApproved(false)}}/></label>
  <button className="blue-button" onClick={()=>{setResult(pool);setApproved(false)}}>Run comparison →</button>
  {result!==null&&<div className="lab-result">
   <div className="lab-plot"><svg key={result} viewBox="0 0 680 170" role="img" aria-label="Illustrative baseline and candidate error rates after deployment">
    {[20,60,100,140].map(y=><line key={y} x1="35" x2="660" y1={y} y2={y} stroke="#cdd0de" strokeDasharray="4 4"/>)}
    <line x1="190" x2="190" y1="8" y2="155" stroke="#777d9b" strokeDasharray="4 4"/>
    <polyline className="draw-line" pathLength="1" points={line(18.4)} fill="none" stroke="#ef514b" strokeWidth="3"/>
    <polyline className="draw-line candidate-line" pathLength="1" points={line(+error)} fill="none" stroke="#158968" strokeWidth="3"/>
   </svg><div className="plot-legend"><span><i style={{background:'#ef514b'}}/> Baseline {18.4}%</span><span><i style={{background:'#158968'}}/> Candidate {error}%</span></div></div>
   <div className="result-summary"><div><small>Candidate pool</small><b>{result}</b></div><div><small>Error rate</small><b>{error}%</b></div><div><small>Change from baseline</small><b>{(18.4-(+error)).toFixed(1)} pp lower</b></div></div>
   <p>{result!==pool?'Configuration changed. Run the comparison again to review this candidate.':'Review the simulated result before recording a decision.'}</p><button className="outline-button" disabled={result!==pool||approved} onClick={()=>setApproved(true)}>{approved?'Approved in demo':'Approve in demo'}</button>{approved&&<span role="status"> Simulation approved.</span>}</div>}
  <small>Illustrative simulation. No production changes are made.</small>
 </div>
}
function App(){
 const [page,setPage]=useState('Overview'),[selected,setSelected]=useState(1),[step,setStep]=useState(2);
 const [reduced,setReduced]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const [motion,setMotion]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 useEffect(()=>{
  const query=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>{setReduced(query.matches);setMotion(!query.matches)};
  query.addEventListener('change',update);return()=>query.removeEventListener('change',update);
 },[]);
 useEffect(()=>{
  if(!motion||page!=='Overview'||!('IntersectionObserver' in window))return;
  const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
   if(entry.isIntersecting){entry.target.classList.add('section-arrived');observer.unobserve(entry.target)}
  }),{threshold:.12});
  document.querySelectorAll('.journey,.story-section,.review-section,.audience-section,.faq-section,.closing').forEach(el=>observer.observe(el));
  return()=>observer.disconnect();
 },[motion,page]);
 const go=p=>{setPage(p);window.scrollTo(0,0)};
 const nav=['Overview','Workspace','Replay','Fix lab'];
 const brand=<span className="brand"><Mark/><b>IncidentPilot</b></span>;
 const header=<header className="site-header"><button className="brand-button" onClick={()=>go('Overview')}>{brand}</button><nav aria-label="Main navigation">{nav.map(n=><button key={n} aria-current={page===n?'page':undefined} onClick={()=>go(n)}>{n}</button>)}</nav><button className="blue-button" onClick={()=>go('Workspace')}>Open workspace <Arrow/></button></header>;
 return <><div className={motion?'motion-enabled':'motion-disabled'}>{header}{page==='Overview'?<main>
  <section className="hero"><div className="hero-copy"><div className="product-label"><i/> Incident response workspace</div><h1>See the system behind the incident.</h1><p>Explore service dependencies, replay the signals and test a fix before it reaches production.</p><div className="hero-actions"><button className="blue-button" onClick={()=>go('Workspace')}>Explore workspace <Arrow/></button><button className="text-button" onClick={()=>go('Replay')}>Watch a replay →</button></div><div className="palette" aria-label="Service color key">{services.map(s=><span key={s.name} style={{background:s.colors[0]}}/>)}</div></div>
   <MapPanel selected={selected} setSelected={setSelected} motion={motion} setMotion={setMotion} reduced={reduced}/>
  </section>
  <section className="journey"><div className="journey-head"><h2>From signal to verified fix</h2><span>Explore the workflow</span></div><div className="journey-list">
   {[['01','Map dependencies','Inspect the affected services and their connections.','Workspace','#67f3bd'],['02','Replay the incident','Move through deployments, metrics and agent findings.','Replay','#ffd34f'],['03','Test the fix','Compare a candidate against the captured baseline.','Fix lab','#c4a5ff']].map(([n,title,desc,dest,c])=><button key={n} onClick={()=>go(dest)}><span className="journey-num" style={{background:c}}>{n}</span><span><b>{title}</b><small>{desc}</small></span><Arrow/></button>)}
  </div></section>
  <Walkthrough go={go}/>
 </main>:<main className="app-shell"><aside className="side-nav"><b>Response console</b>{nav.slice(1).map((n,i)=><button key={n} aria-current={page===n?'page':undefined} onClick={()=>go(n)}><span>{['◇','◷','▥'][i]}</span>{n}</button>)}<button className="back-home" onClick={()=>go('Overview')}>← Overview</button></aside>
  <div className="app-content" key={page}><div className="app-heading"><div><small>Sample environment</small><h1>{page==='Workspace'?'Service observatory':page==='Replay'?'Incident replay':'Fix lab'}</h1></div><span className="incident-pill">P1 · IP-042</span></div>
   {page==='Workspace'?<div className="workspace-grid"><MapPanel selected={selected} setSelected={setSelected} large motion={motion} setMotion={setMotion}/><div className="inspector"><div className="inspector-color" style={{background:services[selected].colors[0]}}/><small>Service inspector / {services[selected].tag}</small><h2>{services[selected].name}</h2><span className={'service-status '+(selected===0||selected===2?'healthy':'')}>{services[selected].status}</span><p>{services[selected].detail}</p><div className="inspector-fact"><small>{serviceFacts[selected].signal}</small><b>{serviceFacts[selected].value}</b><small>{serviceFacts[selected].source} · sample</small></div><div className="inspector-fact"><small>Connected services</small><b>{serviceFacts[selected].links}</b></div><button className="blue-button" onClick={()=>go('Replay')}>Open incident replay →</button></div></div>:page==='Replay'?<><Replay step={step} setStep={setStep}/><button className="next-step" onClick={()=>go('Fix lab')}>Review proposed fix →</button></>:<Lab/>}
  </div></main>}
  <footer>IncidentPilot <span>Interactive concept · synthetic data</span></footer>
 </div></>
}
export {App,Mark,Arrow,MapPanel,Replay,Lab,Walkthrough,services,serviceFacts,events,eventEvidence};
