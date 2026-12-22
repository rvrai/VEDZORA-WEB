// Pure progress and collision helpers; all visual reactions follow actual browser state.
export function petScrollState(previous,current,range){
 const offset=Number.isFinite(current)?Math.max(0,current):0;
 const prior=Number.isFinite(previous)?Math.max(0,previous):offset;
 const progress=range>0&&Number.isFinite(range)?Math.max(0,Math.min(1,offset/range)):0;
 const delta=offset-prior;
 return {offset,progress,direction:delta>.5?'down':delta<-.5?'up':null,phase:Math.round(progress*48)};
}
export function petObstructs(document,rect){
 if(document.querySelector('dialog[open]'))return true;
 if(typeof document.elementFromPoint!=='function')return false;
 const points=[[rect.left+2,rect.top+2],[rect.right-2,rect.top+2],[rect.left+2,rect.bottom-2],[rect.right-2,rect.bottom-2],[(rect.left+rect.right)/2,(rect.top+rect.bottom)/2]];
 const sensitive='form,.community-auth,.inquiry,.dock,dialog,a,button,input,textarea,select,[contenteditable],summary,h1,h2,h3,p,li';
 return points.some(([x,y])=>document.elementFromPoint(x,y)?.closest?.(sensitive));
}
export function mountPet(document,browser){
 const anchor=document.querySelector('[data-pet-anchor]'),pet=anchor?.querySelector('[data-pet]');
 if(!anchor||!pet||typeof browser.requestAnimationFrame!=='function')return;
 const media=browser.matchMedia('(prefers-reduced-motion: reduce)');
 const form=document.querySelector('[data-blog-auth-form]'),slot=form?.querySelector('[data-pet-target]');
 let last=browser.scrollY||0,frame=0,idle=0,moveAnimation=null;
 const settle=()=>{if(idle)browser.clearTimeout(idle);idle=0;delete pet.dataset.scrollDirection;};
 const collision=()=>{
  if(pet.parentNode!==anchor)return;
  const rect=anchor.getBoundingClientRect(),blocked=petObstructs(document,rect);
  if(blocked)anchor.setAttribute('data-obscured','');else anchor.removeAttribute('data-obscured');
 };
 const step=()=>{
  frame=0;
  const viewport=browser.innerHeight||0,range=(document.scrollingElement?.scrollHeight||viewport)-viewport;
  const state=petScrollState(last,browser.scrollY,range);last=state.offset;
  collision();
  if(pet.parentNode!==anchor||media.matches||document.hidden){settle();return;}
  pet.style.setProperty('--pet-scroll-progress',String(state.progress));
  pet.style.setProperty('--pet-rope-phase',String(state.direction==='up'?-state.phase:state.phase));
  if(state.direction){
   pet.dataset.scrollDirection=state.direction;
   if(idle)browser.clearTimeout(idle);
   idle=browser.setTimeout(settle,150);
  }
 };
 const schedule=()=>{if(!frame)frame=browser.requestAnimationFrame(step);};
 const move=(parent,busy)=>{
  if(!parent||pet.parentNode===parent)return;
  const origin=pet.parentNode,canAnimate=!media.matches&&!document.hidden&&typeof pet.animate==='function'&&!(origin===anchor&&anchor.hasAttribute('data-obscured'));
  moveAnimation?.cancel();moveAnimation=null;settle();
  const first=canAnimate?pet.getBoundingClientRect():null;
  parent.append(pet);
  if(busy)pet.dataset.petPhase='busy';else delete pet.dataset.petPhase;
  collision();
  if(first&&!(parent===anchor&&anchor.hasAttribute('data-obscured'))){
   const lastRect=pet.getBoundingClientRect();
   if(lastRect.width&&lastRect.height&&first.width&&first.height){
    const x=first.left-lastRect.left+(first.width-lastRect.width)/2,y=first.top-lastRect.top+(first.height-lastRect.height)/2,sx=first.width/lastRect.width,sy=first.height/lastRect.height;
    moveAnimation=pet.animate([{transform:'translate('+x+'px,'+y+'px) scale('+sx+','+sy+')'},{transform:'none'}],{duration:290,easing:'cubic-bezier(.2,.8,.25,1)'});
   }
  }
 };
 const syncAuth=()=>{
  if(!form||!slot)return;
  const busy=form.getAttribute('aria-busy')==='true';
  move(busy?slot:anchor,busy);
 };
 if(form&&slot&&typeof browser.MutationObserver==='function')new browser.MutationObserver(syncAuth).observe(form,{attributes:true,attributeFilter:['aria-busy']});
 browser.addEventListener('scroll',schedule,{passive:true});browser.addEventListener('resize',schedule);
 document.addEventListener('focusin',schedule);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){settle();moveAnimation?.cancel();}else schedule();});
 media.addEventListener?.('change',()=>{if(media.matches){settle();moveAnimation?.cancel();}schedule();});
 syncAuth();schedule();
}
if(typeof document!=='undefined'&&typeof window!=='undefined')mountPet(document,window);
