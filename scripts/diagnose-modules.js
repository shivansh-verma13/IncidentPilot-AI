import {execFileSync,spawnSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';

const modules = new Map([
  ['worker/accounts.js','94afee6c453a5a698d79304ec742c9246f98beca'],
  ['worker/analytics.js','55eff7862ee09d7ddfaeb52de7731d65649a1ba2'],
  ['worker/auto-repair.js','830cad932125ed35daeaffe4dcffef79c88e45c1'],
  ['worker/auto-rollback.js','9df3904fea9e11bd901baf4f9ac9d93da4b874bc'],
  ['worker/ops.js','5641ec763d3b95c0c0c9fb0a7d3edfc27c305e93'],
  ['worker/releases.js','bc9d54f33e9620df8fd382223a61245a10960998'],
  ['worker/self-ops.js','39700f1fa4654be01c0e7c549e844edf649c7ce4']
]);
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const changed=git('diff','--name-only','HEAD^','HEAD').split('\n');
if(changed.length>4||changed.some(path=>!modules.has(path)))throw Error('Outside approved module set');
for(const path of changed){
  if(git('rev-parse','HEAD^:'+path)!==modules.get(path)||
     !git('ls-tree','HEAD',path).startsWith('100644 blob '))throw Error('Unverified parent or file type');
}
function select(paths){
  git('restore','--source=HEAD','--',...changed);
  if(paths.length)git('restore','--source=HEAD^','--',...paths);
}
function check(){
  const run=spawnSync(process.execPath,['--test','tests/*.test.js'],{encoding:'utf8',timeout:30000});
  if(run.error||run.signal)throw Error('Interrupted test suite');
  return {ok:run.status===0, failures:run.stdout.split('\n').filter(line=>/^(✖|not ok)/.test(line)).slice(0,8)};
}
const initial=check();
if(initial.ok)process.exit(0);
console.log('Failing checks',initial.failures);
let repair;
try{
  select(changed);
  if(!check().ok)throw Error('Reference revision also fails');
  for(let size=1;size<=changed.length;size++){
    const passing=[];
    for(let mask=1;mask<2**changed.length;mask++){
      const paths=changed.filter((_,i)=>mask & (1<<i));
      if(paths.length!==size)continue;
      select(paths);
      const result=check();
      console.log('Restoring',paths,'passed',result.ok);
      if(result.ok)passing.push(paths);
    }
    if(passing.length>1)throw Error('Ambiguous repair');
    if(passing.length===1){repair=passing[0];break}
  }
}finally{select([])}
if(!repair)throw Error('No verified repair');
select(repair);
if(!check().ok)throw Error('Inconsistent result');
console.log('Verified repair',repair);
appendFileSync(process.env.GITHUB_OUTPUT,'paths='+repair.join(' ')+'\n');
