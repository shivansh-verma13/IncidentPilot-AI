import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.argv[2]||'http://localhost:8787';
const browser=await chromium.launch();
try{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);await page.getByRole('button',{name:'Operations access'}).click();
  await page.getByRole('heading',{name:'Operations workspace'}).waitFor();
  await page.getByRole('link',{name:'Sign in to operations'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.getByRole('link',{name:'Return to demo'}).click();
  await page.getByRole('button',{name:'Explore demo'}).first().waitFor();
  assert.deepEqual(errors,[]);await page.close();
 }
 const ops=await fetch(base+'/api/ops/incidents');assert.equal(ops.status,403);
 const hook=await fetch(base+'/api/integrations/sentry',{method:'POST',body:'{}'});assert.equal(hook.status,503);
}finally{await browser.close()}
console.log('Private workspace access gates and responsive navigation passed');
