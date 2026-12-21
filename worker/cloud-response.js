export function normalizeCloudResponse(result){
 let raw=result?.response??result?.choices?.[0]?.message?.content;
 if(typeof raw==='string'){
  raw=raw.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i,'').replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'');
  try{raw=JSON.parse(raw);}catch{throw Error('Cloud model returned invalid JSON');}
 }
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Cloud model returned no object');
 return raw;
}
