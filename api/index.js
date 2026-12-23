import worker from '../worker/index.js';
import {withDatabase} from '../server/database.js';

const origin='https://incidentpilot-recovery-lab.vercel.app';
const maxBody=262144;

function jsonError(message,status){
 return Response.json({error:message},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

function requestURL(req){
 if(req.headers.host?.toLowerCase()!==new URL(origin).host)return null;
 if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//'))return null;
 const url=new URL(req.url,origin);
 if(url.origin!==origin)return null;
 if(url.pathname==='/api/index'){
  const path=url.searchParams.get('__ip_path');
  if(!path||!/^\w[\w/-]{0,159}$/.test(path)||path.includes('//')||path.endsWith('/'))return null;
  url.pathname='/api/'+path;
 }
 url.searchParams.delete('__ip_path');
 if(!/^\/api\/[\w-]+(?:\/[\w-]+)*$/.test(url.pathname))return null;
 return url;
}

async function readBody(req){
 if(req.method==='GET'||req.method==='HEAD')return undefined;
 if(Number(req.headers['content-length'])>maxBody)throw Error('Body too large');
 if(req.body!==undefined){
  const data=Buffer.isBuffer(req.body)?req.body:
   typeof req.body==='string'?Buffer.from(req.body):Buffer.from(JSON.stringify(req.body));
  if(data.byteLength>maxBody)throw Error('Body too large');
  return data;
 }
 const chunks=[];
 let length=0;
 for await(const chunk of req){
  const data=Buffer.from(chunk);
  length+=data.byteLength;
  if(length>maxBody)throw Error('Body too large');
  chunks.push(data);
 }
 return Buffer.concat(chunks,length);
}

function requestHeaders(req){
 const headers=new Headers();
 for(const [name,value] of Object.entries(req.headers)){
  if(value===undefined||['content-length','connection','transfer-encoding'].includes(name.toLowerCase()))continue;
  if(Array.isArray(value))headers.set(name,value.join(name.toLowerCase()==='cookie'?'; ':', '));
  else headers.set(name,value);
 }
 return headers;
}

async function send(res,response,method){
 res.statusCode=response.status;
 for(const [name,value] of response.headers){
  if(!['set-cookie','content-length','connection','transfer-encoding'].includes(name))res.setHeader(name,value);
 }
 const cookies=response.headers.getSetCookie();
 if(cookies.length)res.setHeader('Set-Cookie',cookies);
 if(method==='HEAD'||[204,304].includes(response.status))return res.end();
 res.end(Buffer.from(await response.arrayBuffer()));
}

export default async function handler(req,res){
 const url=requestURL(req);
 if(!url)return send(res,jsonError('Unrecognized lab request',403),req.method);
 // The isolated lab never receives third-party reports, controls production or calls cloud AI.
 if(url.pathname.startsWith('/api/integrations/'))return send(res,jsonError('External integrations unavailable in the lab',403),req.method);
 if(!['GET','HEAD','POST'].includes(req.method))return send(res,jsonError('Method not allowed',405),req.method);
 let request;
 try{
  const body=await readBody(req);
  request=new Request(url,{method:req.method,headers:requestHeaders(req),body});
 }catch{return send(res,jsonError('Invalid request or body too large',400),req.method);}
 let response;
 try{
  response=await withDatabase(async DB=>{
   const pending=[];
   const env={DB,APP_ORIGIN:origin,SELF_OPS_ENABLED:'true',OPS_OWNER_ACCESS:'true',
    CLOUD_AI_ENABLED:'false',CLOUD_AI_FREE_PLAN_CONFIRMED:'false',CLOUD_OPS_AI_ENABLED:'false',OPS_DISPATCH_ENABLED:'false'};
   try{
    return await worker.fetch(request,env,{waitUntil(promise){pending.push(Promise.resolve(promise));}});
   }finally{
    await Promise.allSettled(pending);
   }
  });
 }catch{
  response=jsonError('Lab database unavailable',503);
 }
 return send(res,response,req.method);
}
