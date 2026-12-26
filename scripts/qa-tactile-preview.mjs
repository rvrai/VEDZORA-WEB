// Synthetic local-only visual QA. No credentials, network to production, or deployment.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const base=process.env.LOCAL_PREVIEW_URL||'http://127.0.0.1:8080';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const dir='qa-tactile-preview';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const [width,height] of [[1440,900],[390,844],[360,780]]){
  for(const theme of ['night','day']){
   const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
   await ctx.route('**/*',r=>r.request().url().startsWith(base+'/')||r.request().url()===base?r.continue():r.abort());
   await ctx.addInitScript(t=>localStorage.setItem('vedzora:theme:v1',t),theme);
   const page=await ctx.newPage();
   await page.goto(base+'/index.html');await page.locator('#theme-switch').waitFor();
   const map=await page.evaluate(()=>{
    const shell=getComputedStyle(document.documentElement), nav=getComputedStyle(document.querySelector('.header .nav')), tile=getComputedStyle(document.querySelector('.dock>a')), body=getComputedStyle(document.body), card=getComputedStyle(document.querySelector('.home .hero .stage'));
    return {bg:body.backgroundColor,edge:nav.borderRadius,button:tile.borderRadius,minHeight:tile.minHeight,navShadow:nav.boxShadow,cardBg:card.backgroundColor,shadow:card.boxShadow,day:document.documentElement.dataset.theme==='day',overflow:document.documentElement.scrollWidth>innerWidth+1,tileHeight:document.querySelector('.dock>a').getBoundingClientRect().height,press:shell.getPropertyValue('--portfolio-tactile-press').trim()};
   });
   assert.equal(map.day,theme==='day'); assert.equal(map.bg,theme==='day'?'rgb(232, 238, 239)':'rgb(34, 38, 46)');
   assert.equal(map.edge,'30px');assert.equal(map.button,'12px');assert.ok(map.tileHeight>=44);assert.equal(map.overflow,false);
   assert.match(map.navShadow,/inset/);assert.ok(map.press.startsWith('inset'));
   await page.screenshot({path:`${dir}/${width}-${theme}-home.png`,animations:'disabled'});
   await page.locator('.menu-drawer>summary').click();
   assert.equal(await page.locator('.menu-drawer').getAttribute('open'),'');
   await page.screenshot({path:`${dir}/${width}-${theme}-menu.png`,animations:'disabled'});
   await page.keyboard.press('Escape');
   await page.locator('.home-services').scrollIntoViewIfNeeded();await page.screenshot({path:`${dir}/${width}-${theme}-cards.png`,animations:'disabled'});
   await page.goto(base+'/contact/index.html');
   await page.screenshot({path:`${dir}/${width}-${theme}-contact.png`,animations:'disabled'});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   console.log(JSON.stringify({width,theme,...map}));
   await ctx.close();
  }
 }
}finally{await browser.close();}
