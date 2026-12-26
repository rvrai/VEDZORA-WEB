'use strict';
// Decorative motion follows the OS preference; the site has no motion control.
(() => {
 const root=document.documentElement;
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 // Circuit movement runs in short, visible bursts rather than painting forever.
 const hero=document.querySelector?.('.hero');
 let heroVisible=!window.IntersectionObserver,timer=0;
 const stopHero=()=>{if(timer)window.clearTimeout(timer);timer=0;delete root.dataset.heroMotion;};
 const burst=()=>{
  if(!hero||!heroVisible||motion.matches||document.hidden||root.dataset.decorPref!=='on'||timer)return;
  root.dataset.heroMotion='';
  timer=window.setTimeout(stopHero,3100);
 };
 const update=(intro=false)=>{
  if(motion.matches){
   stopHero();delete root.dataset.decorMotion;delete root.dataset.decorIntro;delete root.dataset.decorPref;
   return;
  }
  root.dataset.decorPref='on';
  root.dataset.decorMotion='playing';
  if(intro)root.dataset.decorIntro='';
  else delete root.dataset.decorIntro;
  if(intro)burst();
 };
 const stopTransition=event=>{if(motion.matches)event.viewTransition?.skipTransition();};
 window.addEventListener('pageswap',stopTransition);
 window.addEventListener('pagereveal',stopTransition);
 window.addEventListener('pageshow',event=>{if(event.persisted)update();});
 motion.addEventListener?.('change',()=>update());
 update(true);
 if(hero){
  if(window.IntersectionObserver){
   const observer=new window.IntersectionObserver(entries=>{
    heroVisible=entries.some(e=>e.isIntersecting);
    if(heroVisible)burst();else stopHero();
   },{threshold:.12});
   observer.observe(hero);
  }
  hero.addEventListener('pointerenter',burst,{passive:true});
  hero.addEventListener('pointerdown',burst,{passive:true});
  hero.addEventListener('focusin',burst);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopHero();});
  window.addEventListener('pagehide',stopHero);
 }

 // One visual indicator moves between real native links; it never intercepts a click.
 for(const nav of document.querySelectorAll?.('.dock,.mobile nav')??[]){
  const pill=nav.querySelector('.nav-pill');
  if(!pill?.animate)continue;
  const selected=()=>nav.querySelector('a[aria-current]:not(.cta):not([hidden])');
  const ordinary=link=>link?.matches?.('a:not(.cta):not([hidden])')&&nav.contains(link)?link:null;
  let animation,previous=null,target=null;
  const glide=next=>{
   next=ordinary(next);
   if(next===target&&previous)return;
   if(!nav.getClientRects().length)return;
   const from=previous?{...previous,transform:window.getComputedStyle(pill).transform}:null;
   let to={...previous,opacity:0};
   if(next){
    const a=next.getBoundingClientRect(),frame=nav.getBoundingClientRect();
    to={transform:'translate('+Math.round(a.left-frame.left+(nav.scrollLeft||0))+'px,'+Math.round(a.top-frame.top+(nav.scrollTop||0))+'px)',width:Math.round(a.width)+'px',height:Math.round(a.height)+'px',opacity:1};
   }
   if(!previous&&!next)return;
   animation?.cancel();
   animation=pill.animate([from??to,to],{duration:motion.matches?0:190,easing:'cubic-bezier(.22,.82,.24,1)',fill:'both'});
   previous=to;target=next;
  };
  const hit=e=>e.target.closest?.('a');
  nav.addEventListener('pointerover',e=>glide(hit(e)||selected()));
  nav.addEventListener('pointerdown',e=>glide(hit(e)||selected()));
  nav.addEventListener('focusin',e=>glide(hit(e)||selected()));
  nav.addEventListener('pointerleave',()=>glide(ordinary(document.activeElement)??selected()));
  nav.addEventListener('focusout',e=>{if(!nav.contains(e.relatedTarget))glide(selected());});
  nav.closest('details')?.addEventListener('toggle',()=>{target=null;previous=null;animation?.cancel();glide(selected());});
  const sync=()=>{target=null;previous=null;animation?.cancel();glide(selected());};
  nav.addEventListener('vedzora:navchange',sync);
  window.addEventListener('resize',sync);
  glide(selected());
 }
})();
