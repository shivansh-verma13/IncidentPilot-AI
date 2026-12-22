import React,{useEffect,useState} from 'react';
import {startRegistration,startAuthentication} from '@simplewebauthn/browser';
import {Mark} from './color-main';
import './account.css';

async function call(path,body){
 const r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed. Try again.');return data;
}
function Shell({go,children}){
 return <div className="account-shell"><header className="account-header"><button className="brand-button" onClick={()=>go('Overview')}><span className="brand"><Mark/><b>IncidentPilot</b></span></button><button className="text-button" onClick={()=>go('Overview')}>Back to home</button></header>{children}</div>;
}
export function AccountPage({go}){
 const [mode,setMode]=useState('login'),[name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[checking,setChecking]=useState(true),[accessKey,setAccessKey]=useState('');
 useEffect(()=>{let active=true;call('account/session').then(r=>{if(active&&r.user)go('My workspace')}).catch(()=>{}).finally(()=>active&&setChecking(false));return()=>{active=false}},[]);
 async function submit(e){
  e.preventDefault();setError('');setBusy(true);
  try{
   if(mode==='key'){
    await call('account/key-login',{username:name,accessKey});setAccessKey('');go('My workspace');return;
   }
   if(!window.PublicKeyCredential)throw Error('This browser does not support passkeys. Use a current browser with a device lock enabled.');
   const {key,options}=await call('account/'+(mode==='register'?'register':'login')+'-options',{username:name});
   const response=mode==='register'?await startRegistration({optionsJSON:options}):await startAuthentication({optionsJSON:options});
   await call('account/'+(mode==='register'?'register':'login')+'-verify',{key,response});
   go('My workspace');
  }catch(e){setError(e.message||'Passkey request cancelled. Try again.')}finally{setBusy(false)}
 }
 return <Shell go={go}><main className="account-entry"><section className="account-intro"><h1>Incident response starts here.</h1><p>Sign in to your private workspace to record incidents, review evidence and track decisions.</p><div className="account-line"><i/><span>Evidence</span><i/><span>Review</span><i/><span>Verification</span></div></section>
 <section className="account-form"><div className="account-tabs" aria-label="Account action"><button aria-pressed={mode==='login'} onClick={()=>{setMode('login');setError('')}}>Sign in</button><button aria-pressed={mode==='register'} onClick={()=>{setMode('register');setError('')}}>Create account</button><button aria-pressed={mode==='key'} onClick={()=>{setMode('key');setError('')}}>Access key</button></div>
 <h2>{mode==='key'?'Sign in with an access key':mode==='login'?'Sign in with a passkey':'Create your workspace'}</h2><p>{mode==='key'?'Enter the username and access key provided to you.':mode==='login'?'Enter your username, then verify with your passkey.':'Choose a username and register a passkey on your device.'}</p>
 <form onSubmit={submit}><label htmlFor="account-name">Username</label><input id="account-name" autoComplete="username" required minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,31}" value={name} onChange={e=>setName(e.target.value)}/><small>3–32 letters, numbers, hyphens or underscores.</small>
 {mode==='key'&&<><label htmlFor="access-key">Access key</label><input id="access-key" type="password" autoComplete="current-password" required minLength={43} maxLength={43} value={accessKey} onChange={e=>setAccessKey(e.target.value)}/></>}
 {error&&<p className="account-error" role="alert">{error}</p>}<button className="blue-button" disabled={busy||checking}>{busy?'Signing in…':mode==='key'?'Sign in':mode==='login'?'Continue with passkey':'Create with passkey'}</button></form>
 <p className="account-note">Passkeys use your device’s security verification. Access keys are issued by the workspace operator. Keep your key private.</p>
 </section></main></Shell>;
}
export function PrivateWorkspace({go}){
 const [user,setUser]=useState(null),[items,setItems]=useState([]),[selected,setSelected]=useState(''),[creating,setCreating]=useState(false),[signals,setSignals]=useState(null),[useCloudAI,setUseCloudAI]=useState(false),[review,setReview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[proposal,setProposal]=useState(''),[verification,setVerification]=useState('');
 async function refresh(){const r=await call('workspace/incidents');setItems(r.incidents)}
 useEffect(()=>{let active=true;(async()=>{try{const r=await call('account/session');if(!active)return;if(!r.user){go('Sign in');return}setUser(r.user);await refresh();call('monitor').then(setSignals).catch(()=>{});}catch(e){if(active)setError(e.message)}finally{if(active)setLoaded(true)}})();return()=>{active=false}},[]);
 const incident=items.find(i=>i.id===selected);
 async function perform(fn){setError('');setBusy(true);try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function create(e){e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));await perform(async()=>{const r=await call('workspace/incidents',data);await refresh();setSelected(r.id);setCreating(false);setReview(null);setUseCloudAI(false)})}
 async function action(path,extra={}){await perform(async()=>{const r=await call('workspace/'+path,{id:selected,...extra});if(path==='investigate'){setReview(r);setUseCloudAI(false);}else{await refresh();if(path==='propose')setProposal('');if(path==='verify')setVerification('')}})}
 async function logout(){await perform(async()=>{await call('account/logout',{});go('Sign in')})}
 if(!loaded||!user)return <Shell go={go}><main className="account-loading" role="status">{error||'Loading workspace…'}</main></Shell>;
 return <Shell go={go}><main className="private-workspace"><div className="private-heading"><div><h1>My workspace</h1><p>Private incident records for {user.username}</p></div><div className="private-actions">{user.operator&&<button className="outline-button" onClick={()=>go('Service operations')}>Service operations</button>}<button className="outline-button" onClick={logout} disabled={busy}>Sign out</button></div></div>
 {error&&<p className="account-error" role="alert">{error}</p>}
 {signals&&<section className="review-block"><h2>IncidentPilot API monitoring</h2>
  <p>Last five minutes · {signals.recent.requests} sampled responses · {signals.recent.errors} server errors · {signals.signal}</p>
  <small>One in eight responses is sampled. Low traffic is inconclusive.</small>
  {signals.signal==='elevated'&&<button className="outline-button" disabled={busy} onClick={()=>perform(async()=>{const r=await call('workspace/from-signal',{});await refresh();setSelected(r.id);setCreating(false);setReview(null);setUseCloudAI(false)})}>Record signal as incident</button>}
 </section>}
 <div className="private-layout"><aside className="private-list"><div className="private-list-head"><h2>Incidents</h2><button className="blue-button" onClick={()=>{setCreating(true);setSelected('');setReview(null)}}>New incident</button></div>
 {items.length===0&&<p>No incidents recorded yet.</p>}{items.map(i=><button key={i.id} className="incident-pick" aria-current={i.id===selected?'true':undefined} onClick={()=>{setSelected(i.id);setCreating(false);setReview(null);setUseCloudAI(false);setProposal('');setVerification('')}}><b>{i.title}</b><small>{i.service} · {i.stage}</small></button>)}</aside>
 <section className="private-detail">
 {creating?<><h2>Record an incident</h2><p>Add the signals you observed. Avoid including secrets or personal data.</p><form onSubmit={create}><label>Incident title<input name="title" required maxLength={120}/></label><label>Affected service<input name="service" required maxLength={80}/></label><label>Observed evidence<textarea name="evidence" required maxLength={2000} rows={5}/></label><div className="private-actions"><button className="blue-button" disabled={busy}>Save incident</button><button type="button" className="outline-button" onClick={()=>setCreating(false)}>Cancel</button></div></form></>:incident?<>
 <small>{incident.service} · {incident.stage}</small><h2>{incident.title}</h2><h3>Observed evidence</h3><p className="preserve-text">{incident.evidence}</p>
 <label className="ai-consent"><input type="checkbox" checked={useCloudAI} onChange={e=>setUseCloudAI(e.target.checked)}/> Send this incident’s evidence to Cloudflare Workers AI for suggested steps</label>
 <button className="outline-button" disabled={busy} onClick={()=>action('investigate',{useCloudAI})}>Review evidence</button>
 {review&&<section className="review-block"><h3>Investigation steps</h3><p>{review.source}</p><ol>{review.steps.map(s=><li key={s}>{s}</li>)}</ol></section>}
 {['open','proposed'].includes(incident.stage)&&<form onSubmit={e=>{e.preventDefault();action('propose',{proposal})}}><label>Proposed change<textarea required maxLength={1000} value={proposal} onChange={e=>setProposal(e.target.value)}/></label><button className="blue-button" disabled={busy}>Save proposal</button></form>}
 {incident.proposal&&<div className="review-block"><h3>Current proposal</h3><p className="preserve-text">{incident.proposal}</p>{incident.stage==='proposed'&&<button className="blue-button" disabled={busy} onClick={()=>action('approve',{confirm:true,proposal:incident.proposal})}>Approve this proposal</button>}</div>}
 {incident.stage==='approved'&&<form onSubmit={e=>{e.preventDefault();action('verify',{verification})}}><p>Approval records your decision. No production change has been applied.</p><label>Measured outcome<textarea required maxLength={1000} value={verification} onChange={e=>setVerification(e.target.value)}/></label><button className="blue-button" disabled={busy}>Record verification</button></form>}
 {incident.stage==='recorded'&&<div className="review-block"><h3>Recorded outcome</h3><p className="preserve-text">{incident.verification}</p></div>}
 </>:<><h2>Start an investigation</h2><p>Record an incident or select one from the queue. Your records are private to this account.</p><button className="blue-button" onClick={()=>setCreating(true)}>Record first incident</button></>}
 </section></div><p className="account-note">This workspace records evidence and decisions. Automated production changes require separately configured integrations.</p></main></Shell>;
}
