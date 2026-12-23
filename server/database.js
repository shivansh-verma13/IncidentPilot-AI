import {getVercelOidcToken} from '@vercel/oidc';
export async function withDatabase(callback){
 const token=await getVercelOidcToken();
 async function execute(op,items){
  const response=await fetch('https://incidentpilot-lab-db.incidentpilot-ai.workers.dev/',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({op,items})
  });
  if(!response.ok)throw Error('Database request failed '+response.status);
  return response.json();
 }
 function prepare(sql,args=[]){
  const statement={sql,args,bind:(...values)=>prepare(sql,values)};
  for(const op of ['all','first','run'])statement[op]=()=>execute(op,[{sql,args}]);
  return statement;
 }
 return callback({prepare,batch:items=>execute('batch',items)});
}
