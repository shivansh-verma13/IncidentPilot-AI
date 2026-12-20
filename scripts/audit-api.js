import assert from 'node:assert/strict';
const origin=process.argv[2]||'http://localhost:8787';
async function post(action,body={},cookie='',requestOrigin=origin){
 const r=await fetch(origin+'/api/'+action,{method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
 return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||cookie};
}
assert.equal((await post('session',{},'','https://untrusted.example')).status,403);
assert.equal((await post('simulate')).status,401);
const session=(await post('session')).cookie;
const other=(await post('session')).cookie;
assert.ok(session&&other&&session!==other);
const incidents=await (await fetch(origin+'/api/incidents')).json();
assert.equal(incidents.length,3);
for(const s of incidents){
 const data={incident:s.id};
 const finding=await post('investigate',data,session);
 assert.equal(finding.status,200);
 assert.equal(finding.body.proposal.candidate,s.fix);
 if(process.env.EXPECT_MODEL)assert.equal(finding.body.proposal.source,process.env.EXPECT_MODEL);
 assert.equal(finding.body.trace.length,3);
 assert.ok(finding.body.signals.some(x=>x.anomalous));
 assert.equal((await post('compare',{...data,candidate:s.baseline},session)).body.valid,false);
 assert.equal((await post('approve',{...data,candidate:s.fix,confirm:true},session)).status,409);
 const compared=await post('compare',{...data,candidate:s.fix},session);
 const run=compared.body.run;
 assert.ok(run);
 assert.equal((await post('approve',{...data,run,candidate:s.fix,confirm:true},other)).status,409);
 assert.equal((await post('approve',{...data,run,candidate:s.fix,confirm:false},session)).status,403);
 assert.equal((await post('simulate',{...data,run},session)).status,409);
 assert.equal((await post('approve',{...data,run,candidate:s.fix,confirm:true},session)).status,200);
 assert.equal((await post('approve',{...data,run,candidate:s.fix,confirm:true},session)).status,409);
 assert.equal((await post('save-test',{...data,run},session)).status,409);
 assert.equal((await post('simulate',{...data,run},other)).status,403);
 const simulated=await post('simulate',{...data,run},session);
 assert.equal(simulated.status,200);
 assert.equal((await post('simulate',{...data,run},session)).status,409);
 const verified=await post('verify',{...data,run},session);
 assert.equal(verified.status,200);
 assert.deepEqual(verified.body.result,simulated.body.result);
 assert.ok(verified.body.result.every(w=>w.errorRate<=s.threshold));
 assert.equal((await post('save-test',{...data,run},session)).status,200);
 assert.equal((await post('save-test',{...data,run},session)).status,200);
}
const saved=await (await fetch(origin+'/api/tests',{headers:{Cookie:session}})).json();
assert.equal(saved.length,incidents.length);
assert.equal((await (await fetch(origin+'/api/tests',{headers:{Cookie:other}})).json()).length,0);
console.log('All scenarios, access controls, transition guards, verification and saved tests passed');
