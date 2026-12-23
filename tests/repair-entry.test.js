import test from 'node:test';
import assert from 'node:assert/strict';
import {linkSync,lstatSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {repairEntry} from '../scripts/repair-entry.js';

const canonical='<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IncidentPilot</title></head><body><div id="root"></div><script type="module" src="/src/production.jsx"></script></body></html>';
test('repairEntry corrects one local entry attribute and preserves line endings',()=>{
 const temp=mkdtempSync(join(tmpdir(),'incidentpilot-repair-'));
 try{
  const file=join(temp,'index.html');
  for(const lineEnding of ['', '\n','\r\n']){
   for(const original of [
    canonical.replace('/src/production.jsx','/src/does-not-exist.jsx'),
    canonical.replace('/src/production.jsx',''),
    canonical.replace(' src="/src/production.jsx"',''),
    canonical.replace('id="root"','id="rot"'),
    canonical.replace('id="root"','id=""'),
    canonical.replace(' id="root"','')
   ]){
    writeFileSync(file,original+lineEnding);
    assert.equal(repairEntry(file),'repaired');
    assert.equal(readFileSync(file,'utf8'),canonical+lineEnding);
    const cleanMtime=lstatSync(file).mtimeMs;
    assert.equal(repairEntry(file),'clean');
    assert.equal(lstatSync(file).mtimeMs,cleanMtime);
   }
  }
 }finally{rmSync(temp,{recursive:true,force:true})}
});

test('repairEntry refuses multiple changes, unsafe sources, unknown HTML and missing files',()=>{
 const temp=mkdtempSync(join(tmpdir(),'incidentpilot-repair-'));
 try{
  const file=join(temp,'index.html');
  assert.equal(repairEntry(file),'unsupported');
  for(const body of [
   canonical.replace('/src/production.jsx','/src/typo.jsx').replace('id="root"','id="bad"'),
   canonical.replace('/src/production.jsx','https://untrusted.example/production.jsx'),
   canonical.replace('/src/production.jsx','//untrusted.example/production.jsx'),
   canonical.replace('/src/production.jsx','/src/../private.js'),
   canonical.replace('/src/production.jsx','/src/production.jsx?unsafe=true'),
   canonical.replace('/src/production.jsx','javascript:alert(1)'),
   canonical.replace('id="root"','id="bad" onclick="alert(1)"'),
   canonical.replace('</body>','<script>alert(1)</script></body>'),
   canonical.replace('<title>IncidentPilot</title>','<title>Unknown</title>'),
   canonical.replace('/src/production.jsx','/src/typo.jsx').replace('<body>','<body class="extra">'),
   canonical+'\n\n',
   Buffer.from([0xff,0xff])
  ]){
   writeFileSync(file,body);
   const bytes=readFileSync(file),mtime=lstatSync(file).mtimeMs;
   assert.equal(repairEntry(file),'unsupported');
   assert.deepEqual(readFileSync(file),bytes);
   assert.equal(lstatSync(file).mtimeMs,mtime);
  }
 }finally{rmSync(temp,{recursive:true,force:true})}
});

test('repairEntry does not follow a symbolic or hard link',t=>{
 const temp=mkdtempSync(join(tmpdir(),'incidentpilot-repair-'));
 try{
  const target=join(temp,'outside.html'),alias=join(temp,'index.html');
  const original=canonical.replace('/src/production.jsx','/src/wrong.jsx');
  writeFileSync(target,original);
  const hard=join(temp,'hard.html');
  linkSync(target,hard);
  assert.equal(repairEntry(hard),'unsupported');
  assert.equal(readFileSync(target,'utf8'),original);
  try{symlinkSync(target,alias,'file')}catch(error){
   if(error.code==='EPERM'){t.diagnostic('Windows file symlink privilege unavailable');return;}
   throw error;
  }
  assert.equal(repairEntry(alias),'unsupported');
  assert.equal(readFileSync(target,'utf8'),original);
 }finally{rmSync(temp,{recursive:true,force:true})}
});
