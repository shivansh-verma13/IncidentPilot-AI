import {repairEntry} from './repair-entry.js';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit'});
import {createHash} from 'node:crypto';
const adapter='api/index.js';
const digest=text=>createHash('sha256').update(text).digest('hex');
const drill=process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==='Exercise isolated Vercel source recovery';
if(drill){
 writeFileSync(adapter,readFileSync(adapter,'utf8').replace('worker.fetch(request,env,','worker.fetc(request,env,'));
 writeFileSync('index.html',readFileSync('index.html','utf8').replace('/src/production.jsx','/src/missing.jsx'));
}
const source=readFileSync(adapter,'utf8').replaceAll('\r\n','\n');
const candidate=source.replace('worker.fetc(request,env,','worker.fetch(request,env,');
const backend=candidate!==source;
if(backend){
 if(digest(candidate)!=='eab5903dbb180cae3c2631de050f80378fbad3f3588322e4f8f17d7b87cf8915')throw Error('Unverified API adapter repair');
 writeFileSync(adapter,candidate);
}
if(drill&&!backend)throw Error('Backend fault was not exercised');
const html=readFileSync('index.html','utf8');
const entry=html.match(/src="(\/src\/[a-zA-Z0-9_-]+\.(?:js|jsx|ts|tsx))"/)?.[1];
if(entry && entry!=='/src/production.jsx' && existsSync('.'+entry))throw Error('Alternate entry detected');
const status=repairEntry();
if(status==='unsupported')throw Error('Unknown source change');
if(drill && status!=='repaired')throw Error('Entry fault was not exercised');
await import('../api/index.js');
console.log('Application entry:',status);
run('--test','tests/*.test.js');
run('node_modules/vite/bin/vite.js','build');
writeFileSync('dist/release.json',JSON.stringify({revision:process.env.VERCEL_GIT_COMMIT_SHA,repair:status,backendRepair:backend}));
