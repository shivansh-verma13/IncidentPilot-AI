import assert from 'node:assert/strict';
const origin=process.argv[2]||'http://localhost:8787';
let cookie='';
async function post(action,data={}){
 const r=await fetch(origin+'/api/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
 const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];
 return {status:r.status,body:await r.json()};
}
assert.equal((await post('session')).status,200);
assert.equal((await post('investigate')).status,200);
assert.equal((await post('approve',{candidate:40,confirm:true})).status,409);
assert.equal((await post('compare',{candidate:10})).body.valid,false);
const c=await post('compare',{candidate:40});
assert.equal(c.body.valid,true);
const run=c.body.run;
assert.equal((await post('simulate',{run})).status,409);
assert.equal((await post('approve',{run,candidate:40,confirm:true})).status,200);
assert.equal((await post('simulate',{run})).status,200);
assert.equal((await post('verify',{run})).body.stage,'verified');
assert.equal((await post('save-test',{run})).status,200);
const tests=await fetch(origin+'/api/tests',{headers:{Cookie:cookie}});
assert.ok((await tests.json()).some(t=>t.id===run));
console.log('D1 workflow and saved regression test passed');
