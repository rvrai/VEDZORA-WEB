import assert from 'node:assert/strict';
import fs from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_PATH);
const admin='http://localhost:8765',pub='http://127.0.0.1:8766';
const head='Owner QA fixture hero',second='Second QA fixture hero';
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
fs.mkdirSync('owner-qa-shots',{recursive:true});
async function signin(page){
 await page.goto(admin);
 await page.getByRole('heading',{name:'Owner sign-in'}).waitFor();
 await page.getByLabel('Email address').fill('browser-fixture-owner@example.test');
 await page.getByLabel('Password').fill('Mock browser fixture only');
 await page.getByRole('button',{name:'Sign in securely'}).click();
 await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 await page.locator('.metric').first().waitFor();
}
const tab=(p,id)=>p.locator('[data-tab="'+id+'"]');
const expectText=(p,text)=>p.getByText(text,{exact:false}).first().waitFor();
async function title(page){return (await page.locator('.hero-title .word-copy').allTextContents()).join(' ');}
async function bounds(page){
 const width=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));
 assert.ok(width.width<=width.viewport+2,JSON.stringify(width));
}
let currentPage;
try{
 const desktop=await browser.newContext({viewport:{width:1440,height:900}});
 let p=await desktop.newPage();currentPage=p;p.on('dialog',d=>d.accept());
 await p.goto(admin);await p.getByRole('heading',{name:'Owner sign-in'}).waitFor();
 await p.getByLabel('Email address').fill('member@example.test');
 await p.getByLabel('Password').fill('Invalid disposable fixture');
 await p.getByRole('button',{name:'Sign in securely'}).click();await expectText(p,'Email or password could not be verified');
 await signin(p);
 let cookies=await desktop.cookies(admin),cookie=cookies.find(c=>c.name==='__Host-vedzora-admin');
 assert.ok(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==='Strict'&&cookie.domain==='localhost');
 await p.screenshot({path:'owner-qa-shots/desktop-overview.png',fullPage:true});
 await tab(p,'sections').click();await p.getByRole('heading',{name:'Rearrange & show sections'}).waitFor();
 const entries=p.locator('#panel .list-entry');const before=await entries.nth(0).getByRole('heading',{level:3}).innerText();
 await entries.nth(1).getByRole('button',{name:'↑ Up'}).click();assert.notEqual(await entries.nth(0).getByRole('heading',{level:3}).innerText(),before);
 await entries.nth(0).getByRole('button',{name:'↓ Down'}).click();assert.equal(await entries.nth(0).getByRole('heading',{level:3}).innerText(),before);
 const approach=entries.filter({has:p.getByRole('heading',{name:'A clear path to release.'})});
 await approach.getByRole('checkbox',{name:'Visible on website'}).uncheck();
 await p.screenshot({path:'owner-qa-shots/desktop-sections.png',fullPage:true});
 await tab(p,'work').click();await expectText(p,'No entries. Add genuine content');
 await tab(p,'hero').click();await p.getByLabel('Main heading').fill(head);
 await p.getByRole('button',{name:'Save draft'}).click();await expectText(p,'Draft saved privately.');
 await tab(p,'preview').click();await p.frameLocator('iframe').getByRole('heading',{name:new RegExp(head)}).waitFor();
 let visitor=await desktop.newPage();await visitor.goto(pub);assert.ok(!(await title(visitor)).includes(head));
 await p.getByRole('button',{name:'Publish saved draft'}).click();await expectText(p,'Published. The public website now uses');
 let publicRead=await visitor.reload();assert.equal(publicRead.headers()['x-site-revision'],'2');console.log('Published fixture heading:',await title(visitor));assert.ok((await title(visitor)).includes(head));assert.equal(await visitor.locator('#approach').count(),0);
 await tab(p,'hero').click();await p.getByLabel('Main heading').fill(second);await p.getByRole('button',{name:'Save draft'}).click();await expectText(p,'Draft saved privately.');
 await p.getByRole('button',{name:'Publish saved draft'}).click();await expectText(p,'Published. The public website now uses');
 publicRead=await visitor.reload();assert.equal(publicRead.headers()['x-site-revision'],'4');assert.ok((await title(visitor)).includes(second));
 await tab(p,'history').click();await p.getByRole('button',{name:'Restore publication'}).first().click();await expectText(p,'Previous publication restored.');
 publicRead=await visitor.reload();assert.equal(publicRead.headers()['x-site-revision'],'5');assert.ok((await title(visitor)).includes(head));
 await tab(p,'moderation').click();await p.getByRole('heading',{name:'Owner moderation'}).waitFor();await expectText(p,'Review queues updated.');
 await p.screenshot({path:'owner-qa-shots/desktop-moderation.png',fullPage:true});await bounds(p);
 await p.getByRole('button',{name:'Sign out'}).click();await p.getByRole('heading',{name:'Owner sign-in'}).waitFor();assert.equal(await p.evaluate(async()=>(await fetch('/owner/api/state')).status),401);await desktop.close();
 for(const viewport of [{width:390,height:844},{width:768,height:1024}]){
  const context=await browser.newContext({viewport}),mobile=await context.newPage();currentPage=mobile;await signin(mobile);await bounds(mobile);
  await tab(mobile,'hero').click();await bounds(mobile);
  await mobile.getByLabel('Main heading').waitFor();assert.ok(await mobile.getByRole('button',{name:'Save draft'}).isDisabled());
  await mobile.screenshot({path:'owner-qa-shots/editor-'+viewport.width+'.png',fullPage:true});
  await tab(mobile,'services').click();await mobile.getByLabel('URL slug').first().waitFor();await bounds(mobile);
  await mobile.screenshot({path:'owner-qa-shots/services-'+viewport.width+'.png',fullPage:true});
  await context.close();
 }
 console.log('OWNER_BROWSER_PASS desktop + 390px + 768px actual fixture, edit/reorder/hide/draft/preview/publish/rollback/moderation/logout. No hosted data or external provider calls.');
}catch(e){if(currentPage&&!currentPage.isClosed()){console.log('Fixture feedback:',await currentPage.locator('#feedback').textContent().catch(()=>''));await currentPage.screenshot({path:'owner-qa-shots/failure.png',fullPage:true}).catch(()=>{});}throw e;}finally{await browser.close();}
