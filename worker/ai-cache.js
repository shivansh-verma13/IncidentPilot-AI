import {cloudAvailable} from './cloud-ai.js';
import {investigate} from './agent.js';
export async function cachedInvestigation(env,scenario){
 if(!await cloudAvailable(env))return investigate(env,scenario);
 const now=Date.now(),db=env.DB,cacheKey=scenario.id+':v5';
 const row=await db.prepare('SELECT result FROM ai_investigation_cache WHERE incident=? AND expires>?').bind(cacheKey,now).first();
 if(row?.result)return JSON.parse(row.result);
 const lease=await db.prepare('INSERT INTO ai_investigation_cache(incident,expires,result) VALUES(?,?,NULL) ON CONFLICT(incident) DO UPDATE SET expires=excluded.expires,result=NULL WHERE ai_investigation_cache.expires<=? RETURNING incident').bind(cacheKey,now+120000,now).first();
 if(!lease)return investigate({},scenario);
 try{
  const result=await investigate(env,scenario);
  const ttl=result.proposal?.source==='cloudflare-qwen'?86400000:60000;
  await db.prepare('UPDATE ai_investigation_cache SET result=?,expires=? WHERE incident=? AND expires=?').bind(JSON.stringify(result),Date.now()+ttl,cacheKey,now+120000).run();
  return result;
 }catch(e){await db.prepare('DELETE FROM ai_investigation_cache WHERE incident=? AND expires=?').bind(cacheKey,now+120000).run();throw e;}
}
