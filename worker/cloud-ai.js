export const cloudEnabled=env=>env.CLOUD_AI_ENABLED==='true'&&env.CLOUD_AI_FREE_PLAN_CONFIRMED==='true'&&!!env.AI;
export async function completeCloud(env,messages,schema){
 if(!cloudEnabled(env))return null;
 const day=new Date().toISOString().slice(0,10);
 // Count every model call before making it. This is not a monetary cap.
 const slot=await env.DB.prepare('INSERT INTO ai_budget(day,requests) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET requests=requests+1 WHERE requests<4 RETURNING requests').bind(day).first();
 if(!slot)throw Error('Daily cloud inference limit reached');
 const result=await env.AI.run('@cf/qwen/qwen3.8-27b',{
  messages:[{role:'system',content:'Return a JSON object matching this schema: '+JSON.stringify(schema)},...messages],
  max_tokens:256
 });
 const raw=result.response??result.choices?.[0]?.message?.content;
 const parsed=typeof raw==='string'?JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'')):raw;
 return {result:parsed,source:'cloudflare-qwen'};
}
