import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {parse} from 'acorn';
import {join} from 'node:path';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const root=process.env.RUNNER_TEMP;
const tests=git('ls-files','tests/*.test.js').split('\n');
const passes=files=>spawnSync(process.execPath,['--test',...files],{timeout:30000,stdio:'ignore'}).status===0;
const failed=tests.filter(path=>!passes([path]));
if(!failed.length)process.exit(0);
const evidence=failed.map(path=>readFileSync(path,'utf8')).join('\n');
const targets=[];
for(const path of git('ls-files','worker/*.js','src/*.js','server/*.js','api/*.js').split('\n')){
 if(!evidence.includes(path)||!git('ls-files','-s','--',path).startsWith('100644 '))continue;
 const code=readFileSync(path,'utf8');
 const tree=parse(code,{ecmaVersion:'latest',sourceType:'module'});
 for(const item of tree.body){
  const fn=item.declaration;
  if(fn?.type!=='FunctionDeclaration'||!evidence.includes(fn.id.name))continue;
  const body=code.slice(fn.start,fn.end);
  for(const match of body.matchAll(/const (\w+)\s*=\s*([^;\n]+);/g)){
   if(!/Math\.|\d/.test(match[2]))continue;
   const start=fn.start+match.index+match[0].indexOf('=')+1;
   targets.push({path,code,body,start,end:fn.start+match.index+match[0].length-1,name:match[1],old:match[2]});
  }
 }
}
if(!targets.length||targets.length>12)throw Error('No unambiguous numerical repair scope');
execFileSync('bash',['scripts/model-runtime.sh'],{stdio:'inherit'});
function safe(node,names){
 const check=n=>safe(n,names);
 switch(node.type){
 case 'Literal': return typeof node.value==='number'&&Number.isFinite(node.value);
 case 'Identifier': return names.has(node.name)&&node.name!=='Math';
 case 'BinaryExpression': return ['+','-','*','/','%','===','!==','>','<','>=','<='].includes(node.operator)&&check(node.left)&&check(node.right);
 case 'ConditionalExpression': return check(node.test)&&check(node.consequent)&&check(node.alternate);
 case 'MemberExpression': return check(node.object)&&(node.computed?check(node.property):node.property.name==='length');
 case 'CallExpression': return node.callee.type==='MemberExpression'&&!node.callee.computed&&node.callee.object.name==='Math'&&['floor','ceil','round','abs','min','max'].includes(node.callee.property.name)&&node.arguments.every(check);
 default:return false;
 }
}
const winners=[];
for(const target of targets){
 const {code,body,path,start,end,name,old}=target;
 const comments=evidence.split('\n').filter(line=>line.trim().startsWith('//')).join(' ');
 for(const hint of ['Use a conditional expression for edge cases.','Prefer one formula that handles all input sizes.','Check zero-based array indexing and operator precedence.']){
 const prompt='<|im_start|>system\nRepair JavaScript math. Output only one JavaScript expression, no explanation or code fences. Keep existing variables.<|im_end|>\n<|im_start|>user\n'+body+'\nFailing tests:\n'+evidence.slice(0,2200)+'\nReplace only the right hand side of const '+name+' = '+old+'; to satisfy these tests. Requirements: '+comments+' '+hint+' Use only variables from '+old+'. Return the expression alone.<|im_end|>\n<|im_start|>assistant\nconst '+name+' = ';
 const output=execFileSync(join(root,'llama','llama-cli'),['-m',join(root,'coder.gguf'),'-p',prompt,'--no-display-prompt','-no-cnv','--temp','0','-n','120','-t','2'],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:110000});
 const expr=output.trim().replace(/^const \w+\s*=\s*/,'').split(/[;\n]/)[0].trim();
 console.log('Proposal',name,JSON.stringify(expr.slice(0,250)));
 if(!expr||expr.length>350||expr===old||!/^[\w\s.+*/%?!:<>=()[\]-]+$/.test(expr))continue;
 let ast;
 try{ast=parse('('+expr+')',{ecmaVersion:'latest'})}catch{continue}
 if(ast.body.length!==1||!safe(ast.body[0].expression,new Set(old.match(/\b[a-zA-Z_$][\w$]*\b/g))))continue;
 const updated=code.slice(0,start)+expr+code.slice(end);
 try{
  writeFileSync(path,updated);
  if(passes(failed)&&passes(tests)){winners.push({path,updated,name,expr});break}
 }finally{writeFileSync(path,code)}
 }
}
if(winners.length!==1)throw Error('No unique model patch passed');
const winner=winners[0];
writeFileSync(winner.path,winner.updated);
console.log('Verified generated expression',winner.path,winner.name,winner.expr);
appendFileSync(process.env.GITHUB_OUTPUT,'fixed=true\n');
