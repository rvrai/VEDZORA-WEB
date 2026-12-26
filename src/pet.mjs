// All reactions are bounded, based on actual scroll completion or the real
// auth aria-busy state. This module never initiates a network request.
export function petScrollState(previous,current,range){
 const offset=Number.isFinite(current)?Math.max(0,current):0;
 const prior=Number.isFinite(previous)?Math.max(0,previous):offset;
 const progress=range>0&&Number.isFinite(range)?Math.max(0,Math.min(1,offset/range)):0;
 const delta=offset-prior;
 return {offset,progress,direction:delta>.5?'down':delta<-.5?'up':null,phase:Math.round(progress*48)};
}
export function petObstructs(document,rect){
 if(document.querySelector('dialog[open],.menu-drawer[open]'))return true;
 if(typeof document.elementFromPoint!=='function')return false;
 const points=[[rect.left+2,rect.top+2],[rect.right-2,rect.top+2],[rect.left+2,rect.bottom-2],[rect.right-2,rect.bottom-2],[(rect.left+rect.right)/2,(rect.top+rect.bottom)/2]];
 const sensitive='form,.community-auth,.inquiry,.dock,dialog,a,button,input,textarea,select,[contenteditable],summary,h1,h2,h3,p,li';
 return points.some(([x,y])=>document.elementFromPoint(x,y)?.closest?.(sensitive));
}
export function findPetLanding(cards,viewport,size,obstructed){
 const {width,height,top=80,bottom=height-80,inset=8}=viewport;
 if(!width||!height||!size.width||!size.height)return null;
 const usableBottom=Math.min(height,bottom),middle=(top+usableBottom)/2;
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const ranked=cards.filter(c=>c.rect?.bottom>top&&c.rect.top<usableBottom)
  .sort((a,b)=>Math.abs((a.rect.top+a.rect.bottom)/2-middle)-Math.abs((b.rect.top+b.rect.bottom)/2-middle));
 for(const {rect:r} of ranked){
  const candidates=[
   {x:r.right-size.width-6,y:r.top-size.height-8},
   {x:r.right+8,y:Math.max(top,r.top)+8},
   {x:r.left-size.width-8,y:Math.max(top,r.top)+8}
  ];
  for(const p of candidates){
   const x=clamp(p.x,inset,Math.max(inset,width-inset-size.width)),y=p.y;
   if(y<top||y+size.height>usableBottom||Math.abs(x-p.x)>size.width*.6)continue;
   const box={left:x,top:y,right:x+size.width,bottom:y+size.height,width:size.width,height:size.height};
   if(!obstructed(box))return {x,y};
  }
 }
 return null;
}
export function mountPet(document,browser){
 const anchor=document.querySelector('[data-pet-anchor]'),pet=anchor?.querySelector('[data-pet]');
 if(!anchor||!pet||typeof browser.requestAnimationFrame!=='function')return;
 const media=browser.matchMedia('(prefers-reduced-motion: reduce)');
 const form=document.querySelector('[data-blog-auth-form]'),slot=form?.querySelector('[data-pet-target]');
 const toggle=document.querySelector('[data-companion-toggle]');
 let enabled=true;try{enabled=browser.localStorage?.getItem('vedzora-companion')!=='off';}catch{}
 let last=browser.scrollY||0,frame=0,idle=0,rest=0,moveAnimation=null,pendingDirection=null;
 const css=(key,value)=>anchor.style?.setProperty(key,value);
 const stopMovement=()=>{if(rest)browser.clearTimeout(rest);rest=0;delete pet.dataset.scrollDirection;delete pet.dataset.petPose;moveAnimation?.cancel();moveAnimation=null;};
 const cancelIdle=()=>{if(idle)browser.clearTimeout(idle);idle=0;};
 const collision=()=>{
  if(pet.parentNode!==anchor)return;
  const rect=anchor.getBoundingClientRect(),blocked=petObstructs(document,rect);
  if(blocked)anchor.setAttribute('data-obscured','');else anchor.removeAttribute('data-obscured');
 };
 const syncEnabled=()=>{
  if(enabled)anchor.removeAttribute('data-disabled');else anchor.setAttribute('data-disabled','');
  if(enabled)pet.removeAttribute('data-disabled');else pet.setAttribute('data-disabled','');
  if(toggle){toggle.hidden=false;toggle.setAttribute('aria-pressed',String(enabled));toggle.textContent='Companion: '+(enabled?'On':'Off');}
 };
 const land=(direction=null)=>{
  idle=0;if(pet.parentNode!==anchor)return;
  stopMovement();
  const size=anchor.getBoundingClientRect(),view={width:browser.innerWidth||0,height:browser.innerHeight||0,top:80,bottom:(browser.innerHeight||0)-78,inset:8};
  const cards=[...(document.querySelectorAll?.('main .hero .stage,main .service,main .proof,main .steps li,main .band')??[])].map(n=>({rect:n.getBoundingClientRect()}));
  const target=enabled&&!media.matches?findPetLanding(cards,view,size,box=>petObstructs(document,box)):null;
  if(target){css('--pet-x',target.x+'px');css('--pet-y',target.y+'px');anchor.setAttribute('data-landed','');}
  else anchor.removeAttribute('data-landed');
  anchor.removeAttribute('data-travel-hidden');collision();
  if(direction&&enabled&&!media.matches&&!document.hidden&&!anchor.hasAttribute('data-obscured')){
   pet.dataset.scrollDirection=direction;pet.dataset.petPose='land';
   if(typeof pet.animate==='function'){
    const sign=direction==='up'?1:-1;
    moveAnimation=pet.animate([{transform:'translateY('+sign*24+'px) scale(.88)',opacity:0},{transform:'translateY('+(-sign*3)+'px) scale(1.03)',opacity:1,offset:.75},{transform:'none',opacity:1}],{duration:360,easing:'cubic-bezier(.2,.8,.3,1)'});
   }
   rest=browser.setTimeout(()=>{rest=0;delete pet.dataset.scrollDirection;delete pet.dataset.petPose},560);
  }else delete pet.dataset.petPose;
 };
 const onScroll=()=>{
  if(pet.parentNode!==anchor)return;
  const viewport=browser.innerHeight||0,range=(document.scrollingElement?.scrollHeight||viewport)-viewport;
  const state=petScrollState(last,browser.scrollY,range);last=state.offset;
  if(!state.direction)return;
  pendingDirection=state.direction;stopMovement();cancelIdle();
  pet.style.setProperty('--pet-scroll-progress',String(state.progress));
  pet.style.setProperty('--pet-rope-phase',String(state.direction==='up'?-state.phase:state.phase));
  if(!enabled||media.matches||document.hidden){land();return;}
  anchor.setAttribute('data-travel-hidden','');
  idle=browser.setTimeout(()=>{const d=pendingDirection;pendingDirection=null;land(d);},220);
 };
 const schedule=()=>{if(!frame)frame=browser.requestAnimationFrame(()=>{frame=0;if(!idle)land();});};
 const move=(parent,busy)=>{
  if(!parent||pet.parentNode===parent)return;
  const origin=pet.parentNode,canAnimate=enabled&&!media.matches&&!document.hidden&&typeof pet.animate==='function'&&!(origin===anchor&&anchor.hasAttribute('data-obscured'));
  cancelIdle();stopMovement();delete pet.dataset.petPose;anchor.removeAttribute('data-travel-hidden');
  const first=canAnimate?pet.getBoundingClientRect():null;
  parent.append(pet);
  if(busy)pet.dataset.petPhase='busy';else{delete pet.dataset.petPhase;last=browser.scrollY||0;land();}
  if(first&&!(parent===anchor&&anchor.hasAttribute('data-obscured'))){
   const lastRect=pet.getBoundingClientRect();
   if(lastRect.width&&lastRect.height&&first.width&&first.height){
    const x=first.left-lastRect.left+(first.width-lastRect.width)/2,y=first.top-lastRect.top+(first.height-lastRect.height)/2,sx=first.width/lastRect.width,sy=first.height/lastRect.height;
    moveAnimation=pet.animate([{transform:'translate('+x+'px,'+y+'px) scale('+sx+','+sy+')'},{transform:'none'}],{duration:290,easing:'cubic-bezier(.2,.8,.25,1)'});
   }
  }
 };
 const syncAuth=()=>{if(form&&slot){const busy=form.getAttribute('aria-busy')==='true';move(busy?slot:anchor,busy);}};
 if(form&&slot&&typeof browser.MutationObserver==='function')new browser.MutationObserver(syncAuth).observe(form,{attributes:true,attributeFilter:['aria-busy']});
 if(toggle)toggle.addEventListener('click',()=>{enabled=!enabled;try{browser.localStorage?.setItem('vedzora-companion',enabled?'on':'off');}catch{}syncEnabled();cancelIdle();stopMovement();land();});
 browser.addEventListener('scroll',onScroll,{passive:true});browser.addEventListener('resize',schedule);
 document.addEventListener('focusin',schedule);document.addEventListener('toggle',schedule,true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelIdle();stopMovement();anchor.removeAttribute('data-travel-hidden');}else schedule();});
 media.addEventListener?.('change',()=>{cancelIdle();stopMovement();land();});
 browser.addEventListener('pagehide',()=>{cancelIdle();stopMovement();});
 syncEnabled();syncAuth();schedule();
}
if(typeof document!=='undefined'&&typeof window!=='undefined')mountPet(document,window);
