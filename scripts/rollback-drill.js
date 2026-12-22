import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,Response,convertV4MiniflareOptions} from 'miniflare';

// Build the actual Worker entry point into an ephemeral local runtime.
const root=new URL('../',import.meta.url);
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('worker/index.js',root))],
 bundle:true,format:'esm',platform:'browser',conditions:['workerd','worker','browser'],write:false});
let currentHealthy=true,baselineHealthy=true,repairHealthy=false;
const fixtures=label=>request=>{
 const path=new URL(request.url).pathname;
 const healthy=label==='current'?currentHealthy:label==='baseline'?baselineHealthy:repairHealthy;
 const entry=label==='repair'?'current':label;
 if(path==='/api/showcase'&&label==='baseline')return Response.json({worker:{reachable:true,database:true}});
 if(path==='/')return new Response(`<html><script type="module" src="/assets/${entry}.js"></script><body>${label}</body></html>`,{
  headers:{'Content-Type':'text/html'}
 });
 if(path===`/assets/${entry}.js`)return new Response(healthy?'export const release = '+JSON.stringify(label):'Unavailable',{
  status:healthy?200:503,headers:{'Content-Type':'application/javascript'}
 });
 return new Response('Not found',{status:404});
};
const origin='https://rollback-drill.invalid';
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'rollback-drill',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-01',
 d1Databases:{DB:'local-rollback-drill'},bindings:{APP_ORIGIN:origin},
 serviceBindings:{ASSETS:fixtures('current'),BASELINE:fixtures('baseline'),REPAIR_ASSETS:fixtures('repair')},
 outboundService:()=>new Response('External network disabled for rollback drill',{status:451})
}]}));
try{
 const db=await mf.getD1Database('DB');
 const dir=new URL('migrations/',root);
 for(const file of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
  const sql=readFileSync(new URL(file,dir),'utf8').replace(/^\uFEFF/,'');
  for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();
 }
 const worker=await mf.getWorker();
 const check=(path)=>worker.fetch(origin+path);
 const state=()=>db.prepare('SELECT revision,active,actor,reason,changed_at FROM release_history ORDER BY revision DESC LIMIT 1').first();
 const count=()=>db.prepare('SELECT count(*) AS n FROM release_history').first();
 const minute0=Date.now();
 const tick=async n=>{
  const result=await worker.scheduled({scheduledTime:new Date(minute0+n*60000),cron:'* * * * *'});
  assert.equal(result.outcome,'ok');
 };
 const expectCurrent=async()=>{
  assert.equal((await state()).active,'current');
  assert.equal((await count()).n,1);
  assert.match(await (await check('/')).text(),/current\.js/);
 };
 await tick(0);
 await expectCurrent();
 currentHealthy=false;
 await tick(1);
 await tick(1); // A duplicate cron delivery must not count as a second failure.
 await expectCurrent();
 currentHealthy=true;
 await tick(2);
 await expectCurrent();
 currentHealthy=false;
 baselineHealthy=false;
 await tick(3);
 await tick(4);
 await tick(5);
 await expectCurrent();
 baselineHealthy=true;
 await tick(6);
 await tick(7);
 await expectCurrent();
 await tick(8);
 const rollback=await state();
 assert.equal(rollback.active,'baseline');
 assert.equal(rollback.revision,1);
 assert.equal(rollback.actor,'system:health-check');
 assert.match(rollback.reason,/Three consecutive/);
 assert.equal(rollback.changed_at,minute0+8*60000);
 assert.equal((await count()).n,2);
 assert.match(await (await check('/')).text(),/baseline\.js/);
 const script=await check('/assets/baseline.js');
 assert.equal(script.status,200);
 assert.match(await script.text(),/baseline/);
 assert.equal((await check('/api/showcase')).status,200);
 assert.equal((await check('/api/releases')).status,403);
 await tick(8);
 await tick(9);
 assert.equal((await count()).n,2);
 assert.equal((await state()).active,'baseline');
 // Five failed mirror probes cannot return traffic to an unhealthy current release.
 for(let n=10;n<=14;n++)await tick(n);
 assert.equal((await count()).n,2);
 assert.match(await (await check('/')).text(),/baseline\.js/);
 repairHealthy=true;
 for(let n=15;n<=18;n++){
  await tick(n);
  assert.equal((await state()).active,'baseline');
 }
 await tick(18); // Duplicate repair observations must not advance the threshold.
 assert.equal((await count()).n,2);
 await tick(19);
 const repaired=await state();
 assert.equal(repaired.active,'current');
 assert.equal(repaired.revision,2);
 assert.equal(repaired.actor,'system:asset-repair');
 assert.equal((await count()).n,3);
 assert.equal(repaired.changed_at,minute0+19*60000);
 assert.match(await (await check('/')).text(),/current\.js.*repair/);
 const repairedScript=await check('/assets/current.js');
 assert.equal(repairedScript.status,200);
 assert.match(await repairedScript.text(),/repair/);
 const currentAPI=await (await check('/api/showcase')).json();
 assert.equal(currentAPI.worker.database,true);
 assert.match(currentAPI.repository,/IncidentPilot-AI/);
 // The repaired release must remain current while both the API and mirror serve traffic.
 for(let n=20;n<=23;n++)await tick(n);
 assert.equal((await count()).n,3);
 assert.equal((await state()).active,'current');
 repairHealthy=false;
 for(let n=24;n<=26;n++)await tick(n);
 assert.equal((await state()).active,'baseline');
 assert.equal((await state()).actor,'system:health-check');
 assert.equal((await count()).n,4);
 assert.match(await (await check('/')).text(),/baseline\.js/);
 repairHealthy=true;
 // Recovery has a cooldown to prevent repeatedly moving traffic to the failing release.
 for(let n=27;n<=33;n++)await tick(n);
 assert.equal((await state()).active,'baseline');
 assert.equal((await count()).n,4);
 console.log('Rollback and repair drill passed: local scheduled events, transient failure, unavailable baseline and mirror, real D1 audit, switched HTML/assets and current API, duplicate delivery and failback cooldown.');
}finally{
 await mf.dispose();
}
