import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('./src/pointer-motion.js',import.meta.url),'utf8');
const makeNode=()=>({style:{},listeners:{},addEventListener(k,f){this.listeners[k]=f;}});
function fixture({reduced=false,fine=true}={}){
 const root={dataset:{decorPref:'on'}};
 const arrow=makeNode(),circuit=makeNode(),link=makeNode();
 link.querySelector=()=>arrow;
 link.getBoundingClientRect=()=>({left:25,top:50,width:140,height:44});
 const nodes={'.hero .actions .cta':link,'.hero .circuit-viewport':circuit};
 const screen={matches:fine},motion={matches:reduced};
 const frames=new Map();let id=0,now=0,observer;
 const window={matchMedia:q=>q.includes('reduce')?motion:screen, requestAnimationFrame:f=>{frames.set(++id,f);return id;},cancelAnimationFrame:i=>frames.delete(i),MutationObserver:class{constructor(f){observer=f;}observe(){}}};
 const document={documentElement:root,querySelector:q=>nodes[q],addEventListener(){}};
 runInNewContext(source,{window,document});
 const move=(node,x,y,t,pointerType='mouse')=>node.listeners.pointermove({clientX:x,clientY:y,timeStamp:t,pointerType});
 const run=(n=1)=>{for(let i=0;i<n;i++){const pending=[...frames.values()];frames.clear();now+=16;pending.forEach(cb=>cb(now));}};
 const pause=()=>{root.dataset.decorPref='off';observer();};
 return {arrow,circuit,link,frames,move,run,pause};
}
test('magnet moves only the decorative arrow and snaps back without changing the link hit box',()=>{
 const f=fixture();f.move(f.link,999,999,12);f.run(12);
 assert.match(f.arrow.style.transform,/^translate\(/);assert.deepEqual(f.link.style,{});
 const numbers=f.arrow.style.transform.match(/-?[\d.]+/g).map(Number);
 assert.ok(numbers[0]>0&&numbers[0]<=5&&numbers[1]>0&&numbers[1]<=3);
 f.link.listeners.pointerleave();f.run(100);assert.equal(f.arrow.style.transform,'');
});
test('velocity tilts only the decoration, stays bounded, and settles on its own',()=>{
 const f=fixture();f.move(f.circuit,10,10,12);f.move(f.circuit,300,160,28);f.run(2);
 assert.match(f.circuit.style.transform,/^perspective\(/);
 const angles=[...f.circuit.style.transform.matchAll(/rotate[XY]\((-?[\d.]+)deg\)/g)].map(m=>Number(m[1]));
 assert.ok(angles[0]<0&&angles[0]>=-4&&angles[1]>0&&angles[1]<=5);
 f.run(120);assert.equal(f.circuit.style.transform,'');assert.equal(f.frames.size,0);
});
test('pause clears in-flight effects and reduced motion, coarse pointers and touch stay static',()=>{
 const running=fixture();running.move(running.link,999,999,10);running.run(2);
 assert.ok(running.arrow.style.transform);running.pause();
 assert.equal(running.arrow.style.transform,'');assert.equal(running.frames.size,0);
 running.move(running.link,999,999,20);assert.equal(running.frames.size,0);
 for(const cfg of [{reduced:true},{fine:false},{}]){
  const f=fixture(cfg);f.move(f.link,999,999,10,cfg.reduced||cfg.fine===false?'mouse':'touch');
  assert.equal(f.frames.size,0);
 }
});
