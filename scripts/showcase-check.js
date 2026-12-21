import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.argv[2]||'http://localhost:8787';
const b=await chromium.launch();
try{
 for(const [name,width,height] of [['desktop',1440,900],['mobile',390,844]]){
  const p=await b.newPage({viewport:{width,height}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base);await p.getByRole('button',{name:'Live status'}).click();
  await p.getByRole('heading',{name:'Live application status'}).waitFor();
  await p.getByText('D1 database query').waitFor();
  await p.getByRole('button',{name:'Refresh status'}).click();
  await p.getByRole('button',{name:'Refresh status'}).waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await p.screenshot({path:'work/visual-review/'+name+'-live.png',fullPage:true});
  await p.getByRole('link',{name:/IncidentPilot home/}).click();
  await p.getByRole('button',{name:'Explore demo'}).first().waitFor();
  assert.deepEqual(errors,[]);await p.close();
 }
}finally{await b.close()}
console.log('Live status desktop and mobile navigation passed');
