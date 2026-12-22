import {recordFailedWorkflow} from './github-incidents.js';
import {cloudAvailable} from './cloud-ai.js';
import {createRemoteJWKSet,jwtVerify} from 'jose';
const repo='shivansh-verma13/IncidentPilot-AI';
const issuer='https://token.actions.githubusercontent.com';
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function verifyReporter(token,keySet=keys){
 try{
  const {payload:p}=await jwtVerify(token,keySet,{issuer,audience:'incidentpilot-status',algorithms:['RS256'],requiredClaims:['exp','iat','jti']});
  if(p.repository!==repo||p.repository_id!=='1504820227'||p.repository_owner_id!=='115868006'||
   p.repository_visibility!=='public'||p.iat>Date.now()/1000+60||p.ref!=='refs/heads/main'||p.workflow_ref!==repo+'/.github/workflows/status.yml@refs/heads/main'||
   !['workflow_run','schedule','workflow_dispatch'].includes(p.event_name)||Date.now()/1000-p.iat>600)return null;
  return p;
 }catch{return null;}
}
function cleanSnapshot(input,now){
 const run=input?.workflow;
 if(run&&(!Number.isSafeInteger(run.id)||run.id<1||!/^[a-f0-9]{40}$/i.test(run.sha||'')||
  !['queued','in_progress','completed','waiting','requested','pending'].includes(run.status)))throw Error('Invalid workflow');
 if(!Array.isArray(input?.issues)||input.issues.length>5)throw Error('Invalid issues');
 const issues=input.issues.map(i=>{
  if(!Number.isSafeInteger(i.number)||i.number<1||typeof i.title!=='string')throw Error('Invalid issue');
  return {number:i.number,title:i.title.slice(0,160),url:'https://github.com/'+repo+'/issues/'+i.number};
 });
 return {checkedAt:now,githubAvailable:true,issues,workflow:run?{
  name:'Verify IncidentPilot',status:run.status,conclusion:typeof run.conclusion==='string'?run.conclusion.slice(0,40):null,
  sha:run.sha.slice(0,12),updatedAt:String(run.updatedAt||'').slice(0,40),
  url:'https://github.com/'+repo+'/actions/runs/'+run.id
 }:null};
}
export async function reportStatus(request,env,keySet=keys){
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 const token=request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
 if(!token||!await verifyReporter(token,keySet))return reply({error:'Unauthorized'},401);
 if(Number(request.headers.get('content-length'))>16384)return reply({error:'Request too large'},413);
 let input;try{
  const reader=request.body.getReader();let size=0;const chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();return reply({error:'Request too large'},413)}chunks.push(value);}
  const bytes=new Uint8Array(size);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length;}
  input=cleanSnapshot(JSON.parse(new TextDecoder().decode(bytes)),Date.now());
 }catch{return reply({error:'Invalid report'},400);}
 await env.DB.prepare("INSERT INTO showcase_cache(key,next_refresh,payload) VALUES('github',0,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(input)).run();
 if(env.SELF_OPS_ENABLED==='true')await recordFailedWorkflow(env.DB,input);
 return reply({accepted:true});
}
export async function showcase(env){
 let database=false,cached=null;
 try{database=!!(await env.DB.prepare('SELECT 1 AS ok').first())?.ok;
  const row=await env.DB.prepare("SELECT payload FROM showcase_cache WHERE key='github'").first();
  if(row?.payload)cached=JSON.parse(row.payload);
 }catch{}
 return {repository:'https://github.com/'+repo,worker:{reachable:true,database},checkedAt:Date.now(),ai:{configured:await cloudAvailable(env)},github:cached,refreshMinutes:60};
}
