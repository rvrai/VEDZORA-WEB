'use strict';
// The hero has no motion button. Keep an unobtrusive accessibility preference in the footer.
(() => {
 const root=document.documentElement;
 document.querySelector('.hero .motion-toggle')?.remove();
 const footer=document.querySelector('.footer .foot');
 const label=footer&&document.createElement('label');
 const control=label&&document.createElement('input');
 if(control){
  control.type='checkbox';
  label.className='motion-setting';
  label.hidden=true;
  label.append(control,' Reduce decorative motion');
  footer.append(label);
 }
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 const key='vedzora:decorative-motion-paused';
 const saved=()=>{try{return window.localStorage.getItem(key)==='1';}catch{return false;}};
 let paused=saved();
 const update=(intro=false)=>{
  if(label)label.hidden=motion.matches;
  if(control)control.checked=paused;
  if(motion.matches){
   delete root.dataset.decorMotion;delete root.dataset.decorIntro;delete root.dataset.decorPref;
   return;
  }
  root.dataset.decorPref=paused?'off':'on';
  root.dataset.decorMotion=paused?'paused':'playing';
  if(intro&&!paused)root.dataset.decorIntro='';
  else delete root.dataset.decorIntro;
 };
 control?.addEventListener('change',()=>{
  paused=control.checked;
  try{window.localStorage.setItem(key,paused?'1':'0');}catch{}
  update();
 });
 const stopTransition=event=>{if(paused||motion.matches)event.viewTransition?.skipTransition();};
 window.addEventListener('pageswap',stopTransition);
 window.addEventListener('pagereveal',stopTransition);
 window.addEventListener('pageshow',event=>{if(event.persisted){paused=saved();update();}});
 motion.addEventListener?.('change',()=>update());
 update(true);
 // One visual indicator moves between real native links; it never intercepts a click.
 for(const nav of document.querySelectorAll?.('.desktop,.mobile nav')??[]){
  const pill=nav.querySelector('.nav-pill');
  if(!pill?.animate)continue;
  const selected=()=>nav.querySelector('a[aria-current]:not(.cta)');
  const ordinary=link=>link?.matches?.('a:not(.cta)')&&nav.contains(link)?link:null;
  let animation,previous=null,target=null;
  const glide=next=>{
   next=ordinary(next);
   if(next===target&&previous)return;
   if(!nav.getClientRects().length)return;
   const from=previous?{...previous,transform:window.getComputedStyle(pill).transform}:null;
   let to={...previous,opacity:0};
   if(next){
    const a=next.getBoundingClientRect(),frame=nav.getBoundingClientRect();
    to={transform:'translate('+Math.round(a.left-frame.left)+'px,'+Math.round(a.top-frame.top)+'px)',width:Math.round(a.width)+'px',height:Math.round(a.height)+'px',opacity:1};
   }
   if(!previous&&!next)return;
   animation?.cancel();
   animation=pill.animate([from??to,to],{duration:paused||motion.matches?0:190,easing:'cubic-bezier(.22,.82,.24,1)',fill:'both'});
   previous=to;target=next;
  };
  const hit=e=>e.target.closest?.('a');
  nav.addEventListener('pointerover',e=>glide(hit(e)||selected()));
  nav.addEventListener('pointerdown',e=>glide(hit(e)||selected()));
  nav.addEventListener('focusin',e=>glide(hit(e)||selected()));
  nav.addEventListener('pointerleave',()=>glide(ordinary(document.activeElement)??selected()));
  nav.addEventListener('focusout',e=>{if(!nav.contains(e.relatedTarget))glide(selected());});
  nav.closest('details')?.addEventListener('toggle',()=>{target=null;previous=null;animation?.cancel();glide(selected());});
  window.addEventListener('resize',()=>{target=null;previous=null;animation?.cancel();glide(selected());});
  glide(selected());
 }
})();
