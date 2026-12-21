'use strict';
(() => {
 const root=document.documentElement;
 const link=document.querySelector('.hero .actions .cta');
 const arrow=link?.querySelector('.magnetic-mark');
 const circuit=document.querySelector('.hero .circuit-viewport');
 if((!arrow&&!circuit)||!window.matchMedia||!window.requestAnimationFrame)return;
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 const fine=window.matchMedia('(hover: hover) and (pointer: fine)');
 const active=()=>fine.matches&&!reduce.matches&&root.dataset.decorPref==='on'&&!document.hidden;
 const clamp=(v,max)=>Math.min(max,Math.max(-max,v));
 const magnet={x:0,y:0,tx:0,ty:0};
 const tilt={x:0,y:0,tx:0,ty:0};
 let frame=0,lastFrame=0,lastPointer=null;
 function reset(){
  if(frame)window.cancelAnimationFrame(frame);
  frame=0;lastFrame=0;lastPointer=null;
  for(const item of [magnet,tilt])Object.assign(item,{x:0,y:0,tx:0,ty:0});
  if(arrow)arrow.style.transform='';
  if(circuit)circuit.style.transform='';
 }
 function schedule(){if(!frame&&active())frame=window.requestAnimationFrame(render);}
 function render(now){
  frame=0;
  if(!active()){reset();return;}
  const dt=lastFrame?Math.min(32,now-lastFrame):16;
  lastFrame=now;
  const chase=1-Math.exp(-dt/58),decay=Math.exp(-dt/135);
  tilt.tx*=decay;tilt.ty*=decay;
  for(const item of [magnet,tilt]){
   item.x+=(item.tx-item.x)*chase;item.y+=(item.ty-item.y)*chase;
  }
  if(arrow)arrow.style.transform=Math.abs(magnet.x)+Math.abs(magnet.y)>.025?'translate('+magnet.x.toFixed(2)+'px,'+magnet.y.toFixed(2)+'px)':'';
  if(circuit)circuit.style.transform=Math.abs(tilt.x)+Math.abs(tilt.y)>.025?'perspective(620px) rotateX('+tilt.x.toFixed(2)+'deg) rotateY('+tilt.y.toFixed(2)+'deg)':'';
  if(Math.abs(magnet.tx-magnet.x)+Math.abs(magnet.ty-magnet.y)+Math.abs(tilt.tx)+Math.abs(tilt.ty)+Math.abs(tilt.x)+Math.abs(tilt.y)>.04)schedule();
  else {
   lastFrame=0;
   if(arrow&&magnet.tx===0&&magnet.ty===0)arrow.style.transform='';
   if(circuit)circuit.style.transform='';
  }
 }
 const mouse=e=>active()&&e.pointerType==='mouse';
 if(link&&arrow){
  link.addEventListener('pointermove',e=>{
   if(!mouse(e))return;
   const box=link.getBoundingClientRect();
   magnet.tx=clamp((e.clientX-box.left-box.width/2)*.12,5);
   magnet.ty=clamp((e.clientY-box.top-box.height/2)*.14,3);
   schedule();
  },{passive:true});
  link.addEventListener('pointerleave',()=>{magnet.tx=0;magnet.ty=0;schedule();},{passive:true});
 }
 if(circuit){
  circuit.addEventListener('pointermove',e=>{
   if(!mouse(e))return;
   if(lastPointer){
    const dt=Math.max(12,e.timeStamp-lastPointer.t);
    tilt.tx=clamp((lastPointer.y-e.clientY)/dt*2.4,4);
    tilt.ty=clamp((e.clientX-lastPointer.x)/dt*2.4,5);
    schedule();
   }
   lastPointer={x:e.clientX,y:e.clientY,t:e.timeStamp};
  },{passive:true});
  circuit.addEventListener('pointerleave',()=>{lastPointer=null;tilt.tx=0;tilt.ty=0;schedule();},{passive:true});
 }
 const stopWhenDisabled=()=>{if(!active())reset();};
 reduce.addEventListener?.('change',stopWhenDisabled);
 fine.addEventListener?.('change',stopWhenDisabled);
 document.addEventListener('visibilitychange',stopWhenDisabled);
 if(window.MutationObserver)new window.MutationObserver(stopWhenDisabled).observe(root,{attributes:true,attributeFilter:['data-decor-pref']});
})();
