import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
await mkdir('tmp',{recursive:true});
const url=process.env.DEMO_URL || 'http://127.0.0.1:4177';
for (const [engine, mobile] of [[chromium,false],[chromium,true]]) {
 const browser=await engine.launch({headless:true});
 const context=await browser.newContext(mobile?devices['iPhone 11']:{viewport:{width:1440,height:1000}});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);
 await page.getByRole('heading',{name:'Expiry overview',exact:true}).waitFor();
 if(!mobile){
  const gaps=await page.evaluate(()=>{const bar=document.querySelector('.sidebar').getBoundingClientRect();const icon=document.querySelector('.sidebar .brand-icon').getBoundingClientRect();const text=document.querySelector('.sidebar .brand small').getBoundingClientRect();return {left:icon.left-bar.left,right:bar.right-text.right}});
  assert(gaps.right>=18,JSON.stringify(gaps));
 }
 await page.getByRole('button',{name:'Add record',exact:true}).first().click();
 await page.locator('[name="sku"]').fill('QA-NEW');
 await page.locator('[name="name"]').fill('Newest browser check');
 await page.locator('input[type=date]').first().fill('2027-02-10');
 await page.getByLabel('Quantity in stock',{exact:true}).fill('10');
 await page.getByRole('dialog').getByRole('button',{name:'Add record',exact:true}).click();
 await page.getByRole('heading',{name:'Expiry overview',exact:true}).waitFor();
 const prompt=page.getByLabel('Record added confirmation');
 await prompt.waitFor();
 const before=await prompt.locator('.added-prompt-track span').evaluate(e=>e.getBoundingClientRect().width);
 await page.waitForTimeout(500);
 const after=await prompt.locator('.added-prompt-track span').evaluate(e=>e.getBoundingClientRect().width);
 assert(after<before,'Progress must shrink');
 await page.screenshot({path:`tmp/confirmation-${mobile?'mobile':'desktop'}.png`});
 if(!mobile){
   await prompt.hover();
   await page.waitForTimeout(200);
   const paused=await prompt.locator('.added-prompt-track span').evaluate(e=>e.getBoundingClientRect().width);
   await page.waitForTimeout(600);
   assert(await prompt.locator('.added-prompt-track span').evaluate(e=>e.getBoundingClientRect().width)<paused,'Hover must not pause timer');
   await page.mouse.move(700,100);
   await prompt.waitFor({state:'hidden',timeout:10000});
   await page.getByRole('heading',{name:'Expiry overview',exact:true}).waitFor();
   await page.getByRole('link',{name:'All Records',exact:true}).click();
 }else{ await prompt.getByRole('button',{name:'Check your added record'}).click(); }
 await page.getByRole('heading',{name:'All records',exact:true}).waitFor();
 assert.match(await page.locator('tbody tr').first().innerText(),/Newest browser check/);
 await page.reload();
 assert.equal(await page.getByLabel('Sort by').inputValue(),'newest');
 assert.match(await page.locator('tbody tr').first().innerText(),/Newest browser check/);
 await page.getByRole('link',{name:mobile?'Home':'Dashboard',exact:true}).click();
 await page.getByRole('button',{name:'Preview reminder',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('Simulated reminder email').waitFor();
 assert.match(await dialog.innerText(),/Newest browser check/);
 await dialog.getByLabel('Preview scenario').selectOption('empty');
 assert.match(await dialog.innerText(),/No active stock is recorded/);
 await dialog.getByLabel('Preview scenario').selectOption('no-due');
 assert.match(await dialog.innerText(),/No batches are due to expire/);
 await dialog.getByLabel('Preview scenario').selectOption('current');
 await page.screenshot({path:`tmp/email-${mobile?'mobile':'desktop'}.png`,fullPage:true});
 await dialog.getByRole('button',{name:'Telegram',exact:true}).click();
 await dialog.getByRole('heading',{name:'Telegram test example',exact:true}).waitFor();
 const proof=dialog.locator('.delivery-proof img');
 assert.equal(await proof.count(),0,'Test image should start collapsed');
 await dialog.getByRole('button',{name:'View example image',exact:true}).click();
 await proof.scrollIntoViewIfNeeded();
 assert(await proof.evaluate(async img=>{await img.decode();return img.complete && img.naturalWidth>0}));
 assert.match(await dialog.getByLabel('Simulated Telegram message').innerText(),/Newest browser check/);
 if(mobile){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth));
 }
 await page.screenshot({path:`tmp/telegram-${mobile?'mobile':'desktop'}.png`,fullPage:true});
 await dialog.getByRole('button',{name:'Hide example image',exact:true}).click();
 assert.equal(await proof.count(),0);
 await dialog.getByRole('button',{name:'Done',exact:true}).click();
 await page.getByRole('link',{name:mobile?'Records':'All Records',exact:true}).click();
 assert.match(await page.locator('tbody tr').first().innerText(),/Newest browser check/);
 assert.deepEqual(errors,[]);
 console.log(`${mobile?'iPhone-sized Chromium touch':'Desktop Chromium'}: newest creation/reload, previews, scenarios, test screenshot, timed confirmation and layout passed`);
 await browser.close();
}
