'use strict';
// Static is the default. A functioning control is installed before motion starts.
(() => {
 const root=document.documentElement;
 const control=document.querySelector('.motion-toggle');
 const status=control?.querySelector('.motion-note');
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 const key='vedzora:decorative-motion-paused';
 const saved=()=>{try{return window.localStorage.getItem(key)==='1';}catch{return false;}};
 let paused=saved();
 const update=(intro=false)=>{
  if(motion.matches){
   delete root.dataset.decorMotion;delete root.dataset.decorIntro;
   if(control)control.hidden=true;
   return;
  }
  if(control){
   control.setAttribute('aria-pressed',String(paused));
   if(status)status.textContent=paused?'Paused':'On';
   control.hidden=false;
   root.dataset.decorMotion=paused?'paused':'playing';
  }
  if(intro&&!paused)root.dataset.decorIntro='';
  else delete root.dataset.decorIntro;
 };
 control?.addEventListener('click',()=>{
  paused=!paused;
  try{window.localStorage.setItem(key,paused?'1':'0');}catch{}
  update();
 });
 const stopTransition=event=>{if(paused||motion.matches)event.viewTransition?.skipTransition();};
 window.addEventListener('pageswap',stopTransition);
 window.addEventListener('pagereveal',stopTransition);
 window.addEventListener('pageshow',event=>{if(event.persisted){paused=saved();update();}});
 motion.addEventListener?.('change',()=>update());
 update(true);
})();
