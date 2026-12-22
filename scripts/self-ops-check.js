import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.CHECK_ORIGIN||'https://incidentpilot-ai.incidentpilot-ai.workers.dev';
if(!process.env.CHECK_USERNAME||!process.env.CHECK_ACCESS_KEY)throw Error('Owner test credentials required.');
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#/sign-in');
 await page.getByRole('button',{name:'Access key',exact:true}).click();
 await page.getByLabel('Username').fill(process.env.CHECK_USERNAME);
 await page.getByLabel('Access key',{exact:true}).fill(process.env.CHECK_ACCESS_KEY);
 await page.getByRole('button',{name:'Sign in',exact:true}).last().click();
 await page.getByRole('button',{name:'Service operations'}).click();
 await page.getByRole('heading',{name:'Service operations'}).waitFor();
 await page.getByText('Current service configuration').waitFor();
 assert.equal(await page.getByRole('button',{name:'Create proposal'}).count(),1);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);
 console.log('Owner operations UI, authorization and mobile layout passed. No live changes applied.');
}finally{await browser.close()}
