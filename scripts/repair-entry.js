import {closeSync,constants,fstatSync,ftruncateSync,lstatSync,openSync,readFileSync,writeSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const head='<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IncidentPilot</title></head><body>';
const root='<div id="root"></div>';
const module='<script type="module" src="/src/production.jsx"></script>';
const tail='</body></html>';
const canonical=head+root+module+tail;

// A candidate must match the literal known-good structure except for one attribute.
// Keep the input alphabet bounded; never interpret HTML or accept arbitrary markup.
const escapeRE=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const srcFault=new RegExp('^'+escapeRE(head+root)+'<script type="module"(?: src="(?:/src/[a-zA-Z0-9_-]{1,80}\\.(?:jsx|js|tsx|ts))?")?></script>'+escapeRE(tail)+'$');
const rootFault=new RegExp('^'+escapeRE(head)+'<div(?: id="[a-zA-Z0-9_-]{0,80}")?></div>'+escapeRE(module+tail)+'$');

export function repairEntry(filename=fileURLToPath(new URL('../index.html',import.meta.url))){
 let fd;
 try{
  const before=lstatSync(filename);
  if(!before.isFile()||before.nlink!==1||before.size>1024)return 'unsupported';
  fd=openSync(filename,constants.O_RDWR|(constants.O_NOFOLLOW||0));
  const opened=fstatSync(fd);
  if(!opened.isFile()||opened.nlink!==1||opened.dev!==before.dev||opened.ino!==before.ino||opened.size>1024)return 'unsupported';
  const original=readFileSync(fd);
  const text=original.toString('utf8');
  if(!original.equals(Buffer.from(text,'utf8')))return 'unsupported';
  const eol=text.endsWith('\r\n')?'\r\n':text.endsWith('\n')?'\n':'';
  const body=eol?text.slice(0,-eol.length):text;
  if(body===canonical)return 'clean';
  if(!srcFault.test(body)&&!rootFault.test(body))return 'unsupported';
  const after=lstatSync(filename);
  if(!after.isFile()||after.nlink!==1||after.ino!==opened.ino||after.dev!==opened.dev||after.size!==opened.size||after.mtimeMs!==opened.mtimeMs)return 'unsupported';
  const repaired=Buffer.from(canonical+eol,'utf8');
  let offset=0;
  while(offset<repaired.length){
   const written=writeSync(fd,repaired,offset,repaired.length-offset,offset);
   if(written<=0)throw Error('Write failed');
   offset+=written;
  }
  ftruncateSync(fd,repaired.length);
  return 'repaired';
 }catch{
  return 'unsupported';
 }finally{
  if(fd!==undefined)closeSync(fd);
 }
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 console.log(process.argv.length===2?repairEntry():'unsupported');
}
