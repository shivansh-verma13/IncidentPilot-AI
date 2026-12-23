import {createRemoteJWKSet,jwtVerify,decodeJwt} from 'jose';
const team='shivanshs-projects-64c1168a';
const keys=new Map(['https://oidc.vercel.com','https://oidc.vercel.com/'+team].map(issuer=>[issuer,createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'))]));
export default {async fetch(req,env){
 const denied=()=>new Response(null,{status:403});
 if(req.method!=='POST')return denied();
 try{
  const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  const issuer=decodeJwt(token).iss;
  if(!keys.has(issuer))return denied();
  const {payload}=await jwtVerify(token,keys.get(issuer),{issuer,audience:'https://vercel.com/'+team,subject:'owner:'+team+':project:incidentpilot-recovery-lab:environment:production',requiredClaims:['exp','iat']});
  if(payload.owner_id!=='team_lQ6jZxDEdj2odyN7KShueZwn'||payload.project_id!=='prj_B2yYtKjwqYF04skWDu1uN2zNLboW')return denied();
 }catch{return denied()}
 try{
  const {op,items}=await req.json();
  const statements=items.map(({sql,args})=>env.DB.prepare(sql).bind(...args));
  if(op==='batch')return Response.json(await env.DB.batch(statements));
  if(!['all','first','run'].includes(op))return denied();
  return Response.json(await statements[0][op]());
 }catch{return new Response(null,{status:400})}
}};
