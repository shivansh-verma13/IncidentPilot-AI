let session;
async function request(path,body){
 const response=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const result=await response.json();
 if(!response.ok)throw Error(result.error||'Request failed');
 return result;
}
export async function api(path,body){
 if(!session)session=request('session',{}).catch(e=>{session=null;throw e});
 await session;
 return request(path,body);
}
