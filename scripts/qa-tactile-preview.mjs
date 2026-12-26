// Synthetic local-only visual QA. No credentials, network to production, or deployment.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const base=process.env.LOCAL_PREVIEW_URL||'http://127.0.0.1:8080';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const dir='qa-tactile-preview';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const [width,height] of [[1440,900],[1024,800],[720,900],[390,844],[360,780]]){
  for(const theme of ['night','day']){
   const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
   await ctx.route('**/*',r=>r.request().url().startsWith(base+'/')||r.request().url()===base?r.continue():r.abort());
   await ctx.addInitScript(t=>localStorage.setItem('vedzora:theme:v1',t),theme);
   const page=await ctx.newPage();
   await page.goto(base+'/index.html');await page.locator('#theme-switch').waitFor();await page.waitForFunction(()=>document.querySelector('.header .nav').dataset.headerFit);
   const map=await page.evaluate(()=>{
    const dockStyle=getComputedStyle(document.querySelector('.dock'));
    const shell=getComputedStyle(document.documentElement), nav=getComputedStyle(document.querySelector('.header .nav')), tile=getComputedStyle(document.querySelector('.dock>a')), body=getComputedStyle(document.body), card=getComputedStyle(document.querySelector('.home .hero .stage'));
    return {bg:body.backgroundColor,edge:nav.borderRadius,button:tile.borderRadius,minHeight:tile.minHeight,navShadow:nav.boxShadow,cardBg:card.backgroundColor,shadow:card.boxShadow,day:document.documentElement.dataset.theme==='day',overflow:document.documentElement.scrollWidth>innerWidth+1,
    dockRadius:dockStyle.borderTopLeftRadius,
    dockInset:[parseFloat(dockStyle.paddingLeft)+parseFloat(dockStyle.borderLeftWidth),parseFloat(dockStyle.paddingTop)+parseFloat(dockStyle.borderTopWidth)],
    headerFit:document.querySelector('.header .nav').dataset.headerFit,
    inline:[...document.querySelectorAll('.header-inline-nav [data-nav-id]:not([hidden])')].map(el=>el.dataset.navId),
    overflowRoutes:[...document.querySelectorAll('.menu-drawer [data-nav-id]:not([hidden])')].map(el=>el.dataset.navId),
    allRoutes:[...document.querySelectorAll('.dock [data-nav-id]')].map(el=>el.dataset.navId),
    menuHidden:document.querySelector('.menu-drawer').hidden,
    headerContained:[...document.querySelectorAll('.header-inline-nav [data-nav-id]:not([hidden])')].every(el=>{const b=el.getBoundingClientRect(),n=el.closest('nav').getBoundingClientRect();return b.left>=n.left-1&&b.right<=n.right+1&&b.height>=44}),
    tileHeight:document.querySelector('.dock>a').getBoundingClientRect().height,press:shell.getPropertyValue('--portfolio-tactile-press').trim(),headingAccent:getComputedStyle(document.querySelector('.hero h1 em')).color,labelsFit:[...document.querySelectorAll('.dock>a .nav-label')].every(el=>el.scrollWidth<=el.clientWidth+1)};
   });
   assert.equal(map.day,theme==='day'); assert.equal(map.bg,theme==='day'?'rgb(232, 238, 239)':'rgb(34, 38, 46)');
   assert.equal(map.edge,'30px');assert.equal(map.button,'12px');assert.ok(map.tileHeight>=44);assert.equal(map.overflow,false);
   assert.match(map.navShadow,/inset/);assert.ok(map.press.startsWith('inset'));
   assert.match(map.navShadow,theme==='day'?/10px 14px 24px/:/9px 13px 25px/);assert.equal(map.labelsFit,true);
   if(theme==='night')assert.equal(map.headingAccent,'rgb(183, 215, 202)');
   assert.deepEqual([...map.inline,...map.overflowRoutes].sort(),map.allRoutes.slice().sort());
   assert.equal(new Set([...map.inline,...map.overflowRoutes]).size,map.allRoutes.length);
   assert.equal(map.headerContained,true);
   const radii=map.dockRadius.split(' ').map(parseFloat);if(radii.length===1)radii.push(radii[0]);
   assert.deepEqual(radii,map.dockInset.map(inset=>parseFloat(map.button)+inset));
   
   if(width===1440){assert.equal(map.headerFit,'full');assert.equal(map.menuHidden,true);}
   if(width===720){assert.equal(map.headerFit,'partial');assert.ok(map.inline.length>0&&map.overflowRoutes.length>0);assert.equal(map.menuHidden,false);}
   if(width<=650){assert.equal(map.headerFit,'mobile');assert.equal(map.inline.length,0);assert.equal(map.menuHidden,false);}
   
   await page.screenshot({path:`${dir}/${width}-${theme}-home.png`,animations:'disabled'});
   if(!map.menuHidden){
    await page.locator('.menu-drawer>summary').click();
    assert.equal(await page.locator('.menu-drawer').getAttribute('open'),'');
    await page.screenshot({path:`${dir}/${width}-${theme}-menu.png`,animations:'disabled'});
    await page.keyboard.press('Escape');assert.equal(await page.locator('.menu-drawer').getAttribute('open'),null);
   }
   if(width===1440){
    await page.locator('.header-inline-nav [data-nav-id="approach"]').click();
    await page.waitForFunction(()=>document.querySelector('.header-inline-nav [data-nav-id="approach"]').getAttribute('aria-current')==='location');
    await page.setViewportSize({width:720,height});await page.waitForFunction(()=>document.querySelector('.header .nav').dataset.headerFit==='partial');
    await page.setViewportSize({width:390,height});await page.waitForFunction(()=>document.querySelector('.header .nav').dataset.headerFit==='mobile');
    await page.setViewportSize({width,height});await page.waitForFunction(()=>document.querySelector('.header .nav').dataset.headerFit==='full');
   }
   await page.locator('.home-services').scrollIntoViewIfNeeded();await page.screenshot({path:`${dir}/${width}-${theme}-cards.png`,animations:'disabled'});
   await page.goto(base+'/contact/index.html');
   await page.screenshot({path:`${dir}/${width}-${theme}-contact.png`,animations:'disabled'});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   console.log(JSON.stringify({width,theme,...map}));
   await ctx.close();
  }
 }
}finally{await browser.close();}
