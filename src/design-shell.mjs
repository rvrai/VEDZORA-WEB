const THEME_KEY='vedzora:theme:v1';
export function themeMode(root){return root.dataset.theme==='day'?'day':'night';}
export function applyTheme(root,button,mode,storage){
 const day=mode==='day';
 root.dataset.theme=day?'day':'night';
 button.setAttribute('aria-pressed',String(day));
 const label=button.querySelector('[data-theme-label]');
 if(label)label.textContent=day?'Day':'Night';
 try{storage?.setItem(THEME_KEY,day?'day':'night');}catch{/* Keep the current page usable. */}
}
export function initTheme(document,browser){
 const root=document.documentElement, button=document.querySelector('#theme-switch');
 if(!button)return;
 let storage;
 try{storage=browser.localStorage;}catch{/* Optional browser storage. */}
 const reduced=browser.matchMedia('(prefers-reduced-motion: reduce)');
 // Reflect the early, persisted preference; don't require storage for this page.
 applyTheme(root,button,themeMode(root),null);
 button.hidden=false;
 let changing=false;
 button.addEventListener('click',()=>{
  if(changing)return;
  const next=themeMode(root)==='day'?'night':'day';
  const update=()=>applyTheme(root,button,next,storage);
  if(reduced.matches||typeof document.startViewTransition!=='function'){update();return;}
  root.dataset.themeWipe='';
  changing=true;
  try{
   const transition=document.startViewTransition(update);
   transition.finished.catch(()=>{if(themeMode(root)!==next)update();}).finally(()=>{
    changing=false;delete root.dataset.themeWipe;
   });
  }catch{changing=false;delete root.dataset.themeWipe;update();}
 });
 // Storage events synchronize other open Vedzora pages without writing back.
 browser.addEventListener('storage',e=>{if(e.key===THEME_KEY||e.key===null)applyTheme(root,button,e.newValue==='day'?'day':'night',null);});
}
export function currentHomeRoute(hash, route='/'){
 return route==='/'&&hash==='#approach'?'approach':'home';
}
export function initNavigation(document,browser){
 const route=document.body.dataset.route;
 const menu=document.querySelector('.menu-drawer');
 const navs=[...document.querySelectorAll('.dock,.menu-drawer nav')];
 const onHome=route==='/';
 const sync=()=>{
  if(!onHome)return;
  const active=currentHomeRoute(browser.location.hash,route);
  for(const nav of navs){
   const links=[...nav.querySelectorAll('[data-nav-id]')];
   const actual=links.some(link=>link.dataset.navId===active)?active:'home';
   for(const link of links){
    if(link.dataset.navId===actual)link.setAttribute('aria-current',actual==='approach'?'location':'page');
    else link.removeAttribute('aria-current');
   }
   nav.dispatchEvent(new browser.Event('vedzora:navchange'));
  }
 };
 const revealFinder=()=>{
  if(!onHome||browser.location.hash!=='#service-finder')return;
  const finder=document.querySelector('#service-finder');
  if(!finder)return;
  finder.open=true;
  const input=finder.querySelector('input[type=search]');
  // The anchored finder remains readable when the search module is unavailable.
  if(input&&input.getClientRects().length)input.focus({preventScroll:true});
 };
 if(menu){
  document.addEventListener('pointerdown',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false;});
  menu.addEventListener('focusout',e=>{if(menu.open&&e.relatedTarget&&!menu.contains(e.relatedTarget))menu.open=false;});
 }
 browser.addEventListener('hashchange',()=>{sync();revealFinder();});
 sync();
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',revealFinder,{once:true});
 else revealFinder();
}
export function closestPage(offsets,scrollLeft){
 if(!offsets.length)return 0;
 let best=0,distance=Infinity;
 offsets.forEach((offset,index)=>{const gap=Math.abs(offset-scrollLeft);if(gap<distance){best=index;distance=gap;}});
 return best;
}
export function initReel(reel,browser){
 const track=reel.querySelector('[data-reel-track]');
 const controls=reel.querySelector('[data-reel-controls]');
 const cards=track?[...track.children]:[];
 if(cards.length<2||!controls)return;
 const prev=controls.querySelector('[data-reel-prev]'),next=controls.querySelector('[data-reel-next]');
 const dots=[...controls.querySelectorAll('[data-reel-page]')], status=controls.querySelector('[data-reel-status]');
 if(!prev||!next||!status||dots.length!==cards.length||typeof track.scrollTo!=='function')return;
 const reduced=browser.matchMedia('(prefers-reduced-motion: reduce)');
 reel.dataset.enhanced='';
 track.tabIndex=0;
 track.setAttribute('aria-label','Scrollable work references');
 controls.hidden=false;
 let active=-1;
 const offsets=()=>{const rect=track.getBoundingClientRect();const max=Math.max(0,track.scrollWidth-track.clientWidth);return cards.map(card=>Math.min(max,Math.max(0,track.scrollLeft+card.getBoundingClientRect().left-rect.left-track.clientLeft)));};
 const select=(index)=>{
  if(index===active)return;
  active=index;
  prev.disabled=index===0;next.disabled=index===cards.length-1;
  dots.forEach((dot,i)=>i===index?dot.setAttribute('aria-current','true'):dot.removeAttribute('aria-current'));
  status.textContent='Reference '+(index+1)+' of '+cards.length;
 };
 const sync=()=>select(closestPage(offsets(),track.scrollLeft));
 const go=(index)=>{
  const i=Math.max(0,Math.min(cards.length-1,index));
  track.scrollTo({left:offsets()[i],behavior:reduced.matches?'auto':'smooth'});
  select(i);
 };
 // Native horizontal scrolling, touch and keyboard focus remain fully usable.
 prev.addEventListener('click',()=>go(active-1));
 next.addEventListener('click',()=>go(active+1));
 dots.forEach((dot,i)=>dot.addEventListener('click',()=>go(i)));
 track.addEventListener('scroll',sync,{passive:true});
 browser.addEventListener('resize',()=>{if(active>=0)go(active);});
 sync();
}
export function initDesign(document,browser){
 initTheme(document,browser);initNavigation(document,browser);
 for(const reel of document.querySelectorAll('[data-reel]'))initReel(reel,browser);
}
if(typeof document!=='undefined'&&typeof window!=='undefined')initDesign(document,window);
