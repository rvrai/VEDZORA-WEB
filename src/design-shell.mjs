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
// View-transition snapshots keep the old screen in place while the new theme
// flows from the genuine click/tap location. Keyboard activation uses the control.
export function wipeOrigin(event,button,width,height){
 const box=button.getBoundingClientRect?.();
 const x=event?.detail>0&&Number.isFinite(event.clientX)?event.clientX:(box?box.left+box.width/2:width/2);
 const y=event?.detail>0&&Number.isFinite(event.clientY)?event.clientY:(box?box.top+box.height/2:height/2);
 return {x:Math.max(0,Math.min(width,x)),y:Math.max(0,Math.min(height,y))};
}
export function inkFrames({x,y},width,height){
 const reach=Math.hypot(Math.max(x,width-x),Math.max(y,height-y))*1.52+8;
 // Same vertex count in each keyframe makes the organic edge interpolate.
 // Changing phase introduces gentle asymmetric lobes, not a circular wipe.
 return [0,.12,.34,.62,1].map((progress,i)=>{
  const radius=reach*progress,phase=i*.52;
  const points=Array.from({length:64},(_,n)=>{
   const a=n*Math.PI/32;
   const irregular=1+.12*Math.sin(a*3+phase)+.065*Math.sin(a*5-phase*1.2)+.028*Math.cos(a*7+phase)+.035*Math.sin(a*11-phase*1.7)+.022*Math.cos(a*17+phase*.8);
   return (x+Math.cos(a)*radius*irregular).toFixed(1)+'px '+(y+Math.sin(a)*radius*irregular).toFixed(1)+'px';
  });
  return {clipPath:'polygon('+points.join(',')+')',offset:[0,.17,.40,.70,1][i]};
 });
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
 let changing=false,activeTransition=null;
 const finish=()=>{changing=false;activeTransition=null;delete root.dataset.themeWipe;};
 button.addEventListener('click',event=>{
  if(changing)return;
  const next=themeMode(root)==='day'?'night':'day';
  const update=()=>applyTheme(root,button,next,storage);
  if(reduced.matches||typeof document.startViewTransition!=='function'||typeof root.animate!=='function'){update();return;}
  const width=Math.max(1,root.clientWidth||browser.innerWidth||1),height=Math.max(1,root.clientHeight||browser.innerHeight||1);
  const origin=wipeOrigin(event,button,width,height);
  root.dataset.themeWipe='';
  changing=true;
  try{
   const transition=activeTransition=document.startViewTransition(update);
   transition.ready.then(()=>{
    if(reduced.matches){transition.skipTransition();return;}
    try{
     root.animate(inkFrames(origin,width,height),{duration:600,easing:'cubic-bezier(.25,.68,.32,1)',fill:'both',pseudoElement:'::view-transition-new(root)'});
    }catch{transition.skipTransition();}
   }).catch(()=>{/* The underlying theme update still completes if a snapshot cannot be made. */});
   transition.finished.catch(()=>{if(themeMode(root)!==next)update();}).finally(finish);
  }catch{finish();update();}
 });
 reduced.addEventListener?.('change',()=>{if(reduced.matches)activeTransition?.skipTransition?.();});
 // Storage events synchronize other open Vedzora pages without writing back.
 browser.addEventListener('storage',e=>{if(e.key===THEME_KEY||e.key===null)applyTheme(root,button,e.newValue==='day'?'day':'night',null);});
}
export function currentHomeRoute(hash, route='/'){
 return route==='/'&&hash==='#approach'?'approach':'home';
}
// Maximize the number of fitting links, then prefer original route order.
// The header has at most six routes; this finite subset search never touches DOM.
export function fitHeaderRoutes(widths,gap,capacity){
 const n=widths.length,values=widths.map(w=>Math.max(0,Number(w)||0));
 let best=[];
 const walk=(index,picked,used)=>{
  if(index===n){if(picked.length>best.length)best=picked.slice();return;}
  const cost=values[index]+(picked.length?gap:0);
  if(used+cost<=capacity+.25){picked.push(index);walk(index+1,picked,used+cost);picked.pop();}
  walk(index+1,picked,used);
 };
 walk(0,[],0);return best;
}
// Progressive enhancement: existing menu contains every route until a real
// desktop measurement fits tiles. Mobile and no-JS retain the original menu.
export function initAdaptiveHeader(document,browser){
 const header=document.querySelector('.header .nav'),tools=header?.querySelector('.header-tools');
 const menu=tools?.querySelector('.menu-drawer'),menuNav=menu?.querySelector('nav');
 const mobile=browser.matchMedia?.('(max-width:650px)');
 if(!header||!tools||!menu||!menuNav||!mobile||!document.createElement)return;
 const overflow=[...menuNav.querySelectorAll('[data-nav-id]')];
 const dock=new Map([...document.querySelectorAll('.dock [data-nav-id]')].map(link=>[link.dataset.navId,link]));
 if(!overflow.length)return;
 const inline=document.createElement('nav');inline.className='header-inline-nav';inline.setAttribute('aria-label','Header navigation');inline.hidden=true;
 const links=overflow.map(link=>{
  const copy=(dock.get(link.dataset.navId)||link).cloneNode(true);
  copy.hidden=true;inline.append(copy);return copy;
 });
 header.insertBefore(inline,tools);
 let frame=0;
 const refresh=()=>{
  frame=0;
  const focused=document.activeElement;
  const focusIndex=links.indexOf(focused),overflowFocus=overflow.indexOf(focused);
  const focusSummary=focused===menu.querySelector('summary');
  if(mobile.matches){
   inline.hidden=true;links.forEach(link=>{link.hidden=true});overflow.forEach(link=>{link.hidden=false});menu.hidden=false;
   header.dataset.headerFit='mobile';
   menuNav.dispatchEvent(new browser.Event('vedzora:navchange'));
   if(focusIndex>=0)menu.querySelector('summary')?.focus({preventScroll:true});
   return;
  }
  inline.hidden=false;menu.hidden=false;links.forEach(link=>{link.hidden=false});
  const gap=parseFloat(browser.getComputedStyle(inline).columnGap)||0;
  const toolsGap=parseFloat(browser.getComputedStyle(tools).columnGap)||0;
  const available=inline.getBoundingClientRect().width;
  const menuWidth=menu.getBoundingClientRect().width+toolsGap;
  const widths=links.map(link=>link.getBoundingClientRect().width);
  const all=widths.reduce((a,b)=>a+b,0)+gap*Math.max(0,widths.length-1);
  const fit=all<=available+menuWidth+.25?links.map((_,i)=>i):fitHeaderRoutes(widths,gap,available);
  const visible=new Set(fit);
  links.forEach((link,i)=>{link.hidden=!visible.has(i);overflow[i].hidden=visible.has(i)});
  inline.hidden=fit.length===0;
  if(fit.length===links.length){menu.open=false;menu.hidden=true;}
  header.dataset.headerFit=fit.length===links.length?'full':fit.length?'partial':'overflow';
  menuNav.dispatchEvent(new browser.Event('vedzora:navchange'));
  if(focusIndex>=0&&!visible.has(focusIndex))menu.querySelector('summary')?.focus({preventScroll:true});
  else if(overflowFocus>=0&&visible.has(overflowFocus))links[overflowFocus].focus({preventScroll:true});
  else if(focusSummary&&menu.hidden)tools.querySelector('#theme-switch')?.focus({preventScroll:true});
 };
 const schedule=()=>{if(!frame)frame=browser.requestAnimationFrame(refresh);};
 refresh();
 browser.addEventListener('resize',schedule,{passive:true});
 mobile.addEventListener?.('change',schedule);
 tools.querySelector('#theme-switch')?.addEventListener('click',schedule);
 browser.addEventListener('storage',schedule);
 browser.addEventListener('hashchange',schedule);
 if(browser.ResizeObserver){const observer=new browser.ResizeObserver(schedule);observer.observe(header);}
 document.fonts?.ready?.then(schedule);
 // Active theme label can change width after the view-transition callback.
 if(browser.MutationObserver){const observer=new browser.MutationObserver(schedule);const label=tools.querySelector('[data-theme-label]');if(label)observer.observe(label,{childList:true,characterData:true,subtree:true});}
}
export function initNavigation(document,browser){
 const route=document.body.dataset.route;
 const menu=document.querySelector('.menu-drawer');
 const navs=[...document.querySelectorAll('.dock,.menu-drawer nav,.header-inline-nav')];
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
 let frame=0;
 track.addEventListener('scroll',()=>{
  if(typeof browser.requestAnimationFrame!=='function'){sync();return;}
  if(!frame)frame=browser.requestAnimationFrame(()=>{frame=0;sync();});
 },{passive:true});
 browser.addEventListener('resize',()=>{if(active>=0)go(active);});
 sync();
}
// A restrained scatter of warm gold/emerald flecks follows only a moving mouse.
export const SPARK_LIMIT=10;
export function initCursorTrail(document,browser){
 if(!browser.matchMedia||!document.createElement||!document.body||!document.addEventListener)return;
 const fine=browser.matchMedia('(hover: hover) and (pointer: fine)');
 const reduced=browser.matchMedia('(prefers-reduced-motion: reduce)');
 const particles=[];let index=0,last=null;
 const enabled=()=>fine.matches&&!reduced.matches&&!document.hidden&&!('themeWipe' in document.documentElement.dataset);
 function clear(){last=null;for(const item of particles){item.animation?.cancel();item.animation=null;}}
 const onPointer=event=>{
  if(!enabled()||event.pointerType!=='mouse'||event.target?.closest?.('input,textarea,select,[contenteditable],dialog,.community-auth')){last=null;return;}
  const x=event.clientX,y=event.clientY,t=event.timeStamp;
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(t))return;
  if(!last){last={x,y,t};return;}
  const dx=x-last.x,dy=y-last.y,distance=Math.hypot(dx,dy);
  if(t-last.t<34||distance<12)return;
  let item=particles[index];
  if(!item){
   const node=document.createElement('span');node.className='cursor-spark';node.setAttribute('aria-hidden','true');
   if(typeof node.animate!=='function')return;
   document.body.append(node);item={node,animation:null};particles.push(item);
  }
  item.animation?.cancel();
  const spread=(index%3-1)*4,back=Math.min(distance*.32,17);
  const driftX=-dx/distance*back-dy/distance*spread,driftY=-dy/distance*back+dx/distance*spread;
  const pos=(a,b,scale)=>'translate3d('+a.toFixed(1)+'px,'+b.toFixed(1)+'px,0) scale('+scale+')';
  item.node.dataset.sparkTone=index%4===0?'gold':'emerald';
  item.animation=item.node.animate([{transform:pos(x-2,y-2,1),opacity:.4},{transform:pos(x+driftX-2,y+driftY-2,.15),opacity:0}],{duration:300+index%3*35,easing:'ease-out'});
  index=(index+1)%SPARK_LIMIT;last={x,y,t};
 };
 document.addEventListener('pointermove',onPointer,{passive:true});
 document.addEventListener('pointerout',event=>{if(!event.relatedTarget)last=null;},{passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
 fine.addEventListener?.('change',clear);reduced.addEventListener?.('change',clear);
 browser.addEventListener?.('pagehide',clear);
}
// One fine-pointer scout. No artificial cursor replacement, canvas, idle RAF
// or global pointer tracking persistence. Animations are sampled and finite.
export function initPointerScout(document,browser){
 if(!browser.matchMedia||!document.createElement||!document.body||!document.addEventListener)return;
 const fine=browser.matchMedia('(hover: hover) and (pointer: fine)'),reduced=browser.matchMedia('(prefers-reduced-motion: reduce)');
 let ship=null,animation=null,timer=0,last=null;
 const enabled=()=>fine.matches&&!reduced.matches&&!document.hidden&&!('themeWipe' in document.documentElement.dataset);
 const clear=()=>{if(timer)browser.clearTimeout(timer);timer=0;animation?.cancel();animation=null;last=null;if(ship)ship.dataset.active='false';};
 const pointer=e=>{
  if(!enabled()||e.pointerType!=='mouse'||e.target?.closest?.('input,textarea,select,[contenteditable],dialog,.community-auth,.dock,.header,a,button')){clear();return;}
  const x=e.clientX,y=e.clientY,t=e.timeStamp;
  if(![x,y,t].every(Number.isFinite))return;
  if(!last){last={x,y,t};return;}
  const dx=x-last.x,dy=y-last.y,dist=Math.hypot(dx,dy);
  if(t-last.t<34||dist<12)return;
  if(!ship){const node=document.createElement('span');node.className='cursor-scout';node.setAttribute('aria-hidden','true');if(typeof node.animate!=='function')return;document.body.append(node);ship=node;}
  const angle=Math.atan2(dy,dx)*180/Math.PI+90,lag=Math.min(32,Math.max(15,dist*.45));
  const px=x-dx/dist*lag-7,py=y-dy/dist*lag-7;
  const pose=(a,b)=>'translate3d('+a.toFixed(1)+'px,'+b.toFixed(1)+'px,0) rotate('+angle.toFixed(1)+'deg)';
  animation?.cancel();ship.dataset.active='true';
  animation=ship.animate([{transform:pose(last.x-7,last.y-7),opacity:0},{transform:pose(px,py),opacity:.78,offset:.45},{transform:pose(px,py),opacity:0}],{duration:330,easing:'ease-out'});
  if(timer)browser.clearTimeout(timer);timer=browser.setTimeout(clear,380);last={x,y,t};
 };
 document.addEventListener('pointermove',pointer,{passive:true});
 document.addEventListener('pointerout',e=>{if(!e.relatedTarget)clear()},{passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()});
 fine.addEventListener?.('change',clear);reduced.addEventListener?.('change',clear);
 browser.addEventListener?.('pagehide',clear);
}

export function initDesign(document,browser){
 initTheme(document,browser);initAdaptiveHeader(document,browser);initNavigation(document,browser);initCursorTrail(document,browser);initPointerScout(document,browser);
 for(const reel of document.querySelectorAll('[data-reel]'))initReel(reel,browser);
}
if(typeof document!=='undefined'&&typeof window!=='undefined')initDesign(document,window);
