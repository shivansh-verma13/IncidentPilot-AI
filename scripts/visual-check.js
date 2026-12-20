import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
mkdirSync('work/visual-review',{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const [name,width,height] of [['desktop',1440,900],['mobile',390,844]]){
  const page=await browser.newPage({viewport:{width,height}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.argv[2]||'http://localhost:8787',{waitUntil:'networkidle'});
  await page.screenshot({path:'work/visual-review/'+name+'-landing.png',fullPage:true});
  await page.getByRole('button',{name:'Explore demo'}).first().click();
  await page.getByRole('heading',{name:'Incidents',exact:true}).waitFor();
  await page.screenshot({path:'work/visual-review/'+name+'-queue.png',fullPage:true});
  await page.getByRole('button',{name:'Open investigation'}).click();
  await page.getByRole('button',{name:'Run investigation'}).click();
  await page.getByText('Evidence reviewed').waitFor();
  await page.getByRole('button',{name:'Review fix'}).click();
  await page.getByRole('button',{name:'Run comparison'}).click();
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'Approve candidate in demo'}).click();
  await page.getByRole('button',{name:'Simulate rollout'}).click();
  await page.getByRole('button',{name:'Verify simulated signals'}).click();
  await page.getByRole('button',{name:'Save regression test'}).click();
  await page.getByRole('button',{name:'Regression test saved'}).waitFor();
  await page.screenshot({path:'work/visual-review/'+name+'-fix.png',fullPage:true});
  assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.close();
 }
}finally{await browser.close();}
console.log('Desktop and mobile visual workflows passed');
