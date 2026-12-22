import {spawnSync,execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {fileURLToPath} from 'node:url';
const wrangler=fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url));
const deployments=JSON.parse(execFileSync(process.execPath,[wrangler,'deployments','list','--json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
const versions=deployments.flatMap(d=>d.versions.map(v=>({id:v.version_id,date:d.created_on,percentage:v.percentage})));
if(process.argv.includes('--list')){console.log(versions.map(v=>v.date+' '+v.id+' '+v.percentage+'%').join('\n'));process.exit(0)}
const target=process.argv[2];
if(!/^[a-f0-9-]{36}$/i.test(target||'')||!versions.some(v=>v.id===target))throw Error('Choose an existing version from --list.');
if(!stdin.isTTY||!stdout.isTTY)throw Error('An interactive terminal is required for rollback.');
const rl=createInterface({input:stdin,output:stdout});
let confirmation,reason;
try{confirmation=await rl.question('Type the full version ID to confirm live rollback: ');if(confirmation!==target)throw Error('Cancelled.');
 reason=(await rl.question('Reason for rollback: ')).trim();if(!reason)throw Error('A reason is required.');
}finally{rl.close()}
const r=spawnSync(process.execPath,[wrangler,'rollback',target,'--yes','--message',reason],{stdio:'inherit'});
if(r.status!==0)process.exit(r.status||1);
const response=await fetch('https://incidentpilot-ai.incidentpilot-ai.workers.dev/api/showcase');
const status=await response.json();
if(!response.ok||!status.worker?.reachable||!status.worker?.database){console.error('Rollback completed; health verification failed. Investigate immediately.');process.exit(1)}
console.log('Rollback completed. Worker and D1 health checks responded.');
