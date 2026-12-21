import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('./src/motion.js',import.meta.url),'utf8');
const key='vedzora:decorative-motion-paused';
function page({reduce=false,store=new Map(),home=true,storageError=false}={}){
 const handlers={}, windows={}, media={}, data={}, attrs={}, squashes=[], text={animate:(frames,opts)=>squashes.push({frames,opts})};
 const control={hidden:true,querySelector:()=>text,setAttribute:(k,v)=>attrs[k]=v,addEventListener:(k,v)=>handlers[k]=v};
 const query={matches:reduce,addEventListener:(k,v)=>media[k]=v};
 const window={matchMedia:()=>query,addEventListener:(k,v)=>windows[k]=v,
  localStorage:{getItem:k=>{if(storageError)throw Error();return store.get(k);},setItem:(k,v)=>{if(storageError)throw Error();store.set(k,v);}}};
 const document={documentElement:{dataset:data},querySelector:()=>home?control:null};
 runInNewContext(script,{window,document});
 return {data,control,attrs,text,query,media,handlers,windows,store,squashes};
}
test('enabled motion has an operable native toggle with a persisted pause',()=>{
 const a=page();
 assert.equal(a.control.hidden,false);assert.equal(a.data.decorMotion,'playing');
 assert.equal(a.attrs['aria-pressed'],'false');assert.equal(a.data.decorIntro,'');
 a.handlers.click();
 assert.equal(a.attrs['aria-pressed'],'true');assert.equal(a.text.textContent,'Paused');
 assert.equal(a.data.decorMotion,'paused');assert.equal(a.data.decorPref,'off');assert.equal(a.data.decorIntro,undefined);assert.equal(a.store.get(key),'1');
 assert.equal(a.squashes.length,1);assert.equal(a.squashes[0].frames[1].transform,'scaleX(1.14) scaleY(.78)');
 let skipped=0;a.windows.pageswap({viewTransition:{skipTransition:()=>skipped++}});
 const b=page({store:a.store,home:false});b.windows.pagereveal({viewTransition:{skipTransition:()=>skipped++}});
 assert.equal(skipped,2);assert.equal(b.data.decorIntro,undefined);
 a.handlers.click();assert.equal(a.data.decorMotion,'playing');assert.equal(a.store.get(key),'0');
 a.windows.pageswap({viewTransition:{skipTransition:()=>skipped++}});assert.equal(skipped,2);
});
test('reduced motion disables visual effects and follows live preference changes',()=>{
 const p=page({reduce:true});
 assert.equal(p.control.hidden,true);assert.equal(p.data.decorMotion,undefined);assert.equal(p.data.decorIntro,undefined);
 let skipped=0;p.windows.pagereveal({viewTransition:{skipTransition:()=>skipped++}});assert.equal(skipped,1);
 p.query.matches=false;p.media.change();assert.equal(p.control.hidden,false);assert.equal(p.data.decorMotion,'playing');
 p.query.matches=true;p.media.change();assert.equal(p.data.decorMotion,undefined);assert.equal(p.data.decorPref,undefined);assert.equal(p.control.hidden,true);
 p.handlers.click();assert.equal(p.squashes.length,0);
});
test('storage denial degrades to working in-memory control',()=>{
 const p=page({storageError:true});p.handlers.click();assert.equal(p.data.decorMotion,'paused');
 p.handlers.click();assert.equal(p.data.decorMotion,'playing');
});

test('navigation pill glides between native links and snaps under reduced motion',()=>{
 const handlers={},calls=[];
 const link=(x)=>({matches:()=>true,getBoundingClientRect:()=>({left:x,top:40,width:90,height:44})});
 const a=link(20),b=link(120);
 const pill={animate:(frames,opts)=>{calls.push({frames,opts});return {cancel(){}};}};
 const nav={querySelector:q=>q==='.nav-pill'?pill:a,contains:()=>true,getClientRects:()=>[1],getBoundingClientRect:()=>({left:10,top:40}),addEventListener:(k,f)=>handlers[k]=f,closest:()=>null};
 const window={matchMedia:()=>({matches:false}),addEventListener(){},getComputedStyle:()=>({transform:'matrix(1, 0, 0, 1, 10, 0)'}) };
 const document={documentElement:{dataset:{}},querySelector:()=>null,querySelectorAll:()=>[nav]};
 runInNewContext(script,{window,document});
 handlers.pointerdown({target:{closest:()=>b}});
 assert.equal(calls.at(-1).opts.duration,190);
 assert.equal(calls.at(-1).frames[0].transform,'matrix(1, 0, 0, 1, 10, 0)');
 assert.equal(calls.at(-1).frames[1].transform,'translate(110px,0px)');
 window.matchMedia=()=>({matches:true});
 runInNewContext(script,{window,document});
 handlers.focusin({target:{closest:()=>b}});
 assert.equal(calls.at(-1).opts.duration,0);
});
