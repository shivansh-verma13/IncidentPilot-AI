import {parse} from 'acorn';
import {readFileSync, writeFileSync, appendFileSync} from 'node:fs';
import {execFileSync, spawnSync} from 'node:child_process';

const suites = new Map([
  ['worker/signals.js','tests/signals.test.js'],
  ['worker/scenarios.js','tests/scenarios.test.js']
]);
const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
const file = git('diff','--name-only','HEAD^','HEAD');
if (!suites.has(file)) {
  console.log('Only isolated changes to supported calculation modules qualify.');
  process.exit(0);
}
const original = readFileSync(file,'utf8');
const changed = new Set();
for (const match of git('diff','--unified=0','HEAD^','HEAD','--',file).matchAll(/^@@ .*?\+(\d+)(?:,(\d+))? @@/gm)) {
  for (let i=0;i<Number(match[2]??1);i++) changed.add(Number(match[1])+i);
}
function test(){
  const result=spawnSync(process.execPath,['--test',suites.get(file),'tests/window-boundaries.test.js'],{encoding:'utf8',timeout:15000});
  if(result.error || result.signal)throw Error('Test runner interrupted');
  return result;
}
const failing=test();
if(failing.status===0)process.exit(0);
console.log(failing.stdout.slice(-1800));
const groups=[['<','<=','>','>='],['===','!=='],['+','-','*','/'],['&&','||']];
const tokens=[];
parse(original,{ecmaVersion:'latest',sourceType:'module',locations:true,onToken:tokens});
const attempts=[];
for(const token of tokens){
  const line=token.loc.start.line;
  if(!changed.has(line))continue;
  const op=original.slice(token.start,token.end);
  const choices=groups.find(group=>group.includes(op));
  for(const replacement of choices??[]){
    if(replacement!==op)attempts.push({line,op,replacement,start:token.start,end:token.end});
  }
}
if(attempts.length>48)throw Error('Change too broad for automatic repair');
const passing=[];
const patch=({start,end,replacement})=>original.slice(0,start)+replacement+original.slice(end);
try{
  for(const edit of attempts){
    writeFileSync(file,patch(edit));
    if(test().status===0)passing.push(edit);
  }
}finally{writeFileSync(file,original)}
console.log({file,candidates:attempts.length,passing});
if(passing.length!==1)throw Error('No unique passing edit');
writeFileSync(file,patch(passing[0]));
if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'fixed=true\n');

