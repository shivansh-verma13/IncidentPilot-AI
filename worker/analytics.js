import {userFor} from './accounts.js';
import {selfOperator} from './self-ops.js';

// Aggregate response counts by hour.
export async function countResponse(db,path,status,elapsed,now=Date.now()){
 const kind=path.startsWith('/api/')?'API':path.startsWith('/assets/')?'Assets':'Pages';
 const hour=Math.floor(now/3600000)*3600000;
 await db.prepare(`INSERT INTO request_totals(hour,kind,status,hits,elapsed,slowest) VALUES(?,?,?,1,?,?)
 ON CONFLICT(hour,kind,status) DO UPDATE SET hits=hits+1,elapsed=elapsed+excluded.elapsed,
 slowest=max(slowest,excluded.slowest)`).bind(hour,kind,status,elapsed,elapsed).run();
 if(Math.random()<0.005)await db.prepare('DELETE FROM request_totals WHERE hour<?').bind(hour-30*86400000).run();
}

export async function analytics(request,env){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(new URL(request.url).origin!==(env.APP_ORIGIN||'https://incidentpilot-ai.incidentpilot-ai.workers.dev')||request.method!=='GET'||!await selfOperator(env.DB,await userFor(request,env.DB)))return reply({error:'Owner access required'},403);
 const start=Math.floor(Date.now()/3600000)*3600000-23*3600000;
 const {results}=await env.DB.prepare('SELECT * FROM request_totals WHERE hour>=? ORDER BY hour DESC,kind,status').bind(start).all();
 return reply({start,rows:results});
}
