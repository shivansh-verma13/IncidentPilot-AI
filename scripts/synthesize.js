import {Parser} from 'acorn';
import jsx from 'acorn-jsx';
import {execFileSync,spawnSync} from 'node:child_process';
import {appendFileSync,readFileSync,writeFileSync} from 'node:fs';

const parser=Parser.extend(jsx());
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const sources=git('ls-files','api','server','src','worker','scripts','vite.config.js').split('\n')
 .filter(path=>/\.jsx?$/.test(path)&&path!=='scripts/synthesize.js');
const changed=git('diff','--name-only','HEAD^','HEAD').split('\n');
const tests=git('ls-files','tests/*.test.js').split('\n');
function run(files){
 const result=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],{timeout:30000,encoding:'utf8'});
 if(result.error||result.signal)throw Error('Test process interrupted');
 return result.status===0;
}
const failing=tests.filter(file=>!run([file]));
if(!failing.length)process.exit(0);
console.log('Failing suites',failing);
const evidence=failing.map(file=>readFileSync(file,'utf8')).join('\n');
const operators=[['<','<=','>','>='],['===','!=='],['+','-','*','/'],['&&','||','??']];
const candidates=[];
function visit(node,fn){
 if(!node||typeof node!=='object')return;
 if(node.type)fn(node);
 for(const child of Object.values(node))if(child&&typeof child==='object')visit(child,fn);
}
for(const path of sources){
 const code=readFileSync(path,'utf8');
 const touched=changed.includes(path);
 if(!touched&&!evidence.includes(path))continue;
 if(!git('ls-files','-s','--',path).startsWith('100644 '))throw Error('Unsupported source mode');
 const lines=new Set();
 if(touched)for(const m of git('diff','-U0','HEAD^','HEAD','--',path).matchAll(/^@@ .*?\+(\d+)(?:,(\d+))? @@/gm)){
  for(let i=0;i<Number(m[2]??1);i++)lines.add(Number(m[1])+i);
 }
 const add=(start,end,value)=>candidates.push({path,code,start,end,value});
 const tokens=[];
 const tree=parser.parse(code,{ecmaVersion:'latest',sourceType:'module',locations:true,onToken:tokens});
 visit(tree,node=>{
  if(node.type==='FunctionDeclaration'&&node.body&&
    (evidence.includes(node.id?.name)||lines.has(node.loc.start.line))){
   for(const param of node.params){
    if(param.type!=='AssignmentPattern'||param.left.type!=='Identifier'||typeof param.right.value!=='number')continue;
    const name=param.left.name;
    for(const predicate of ['!Number.isFinite(ARG)','!Number.isInteger(ARG)','ARG < 0','ARG <= 0',
       '!Number.isInteger(ARG) || ARG < 0','!Number.isInteger(ARG) || ARG <= 0']){
     const condition=predicate.replaceAll('ARG',name);
     add(node.body.start+1,node.body.start+1,"\n if ("+condition+") throw new RangeError('Invalid "+name+"');");
    }
   }
  }
  if(!['BinaryExpression','LogicalExpression'].includes(node.type)||!lines.has(node.loc.start.line))return;
  const token=tokens.find(t=>t.start>=node.left.end&&t.end<=node.right.start&&code.slice(t.start,t.end)===node.operator);
  if(!token)return;
  for(const op of operators.find(group=>group.includes(node.operator))??[]){
   if(op!==node.operator)add(token.start,token.end,op);
  }
 });
}
console.log('Candidate count',candidates.length);
if(!candidates.length||candidates.length>64)throw Error('No bounded search possible');
const apply=c=>writeFileSync(c.path,c.code.slice(0,c.start)+c.value+c.code.slice(c.end));
const winners=[];
for(const c of candidates){
 try{
  apply(c);
  if(run(failing)&&run(tests))winners.push(c);
 }finally{writeFileSync(c.path,c.code)}
 if(winners.length>1)break;
}
if(winners.length!==1)throw Error('No unique passing fix');
const winner=winners[0];
apply(winner);
console.log('Generated edit',winner.path,winner.start,winner.value);
if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'fixed=true\n');
