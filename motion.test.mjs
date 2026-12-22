import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('./src/motion.js',import.meta.url),'utf8');
function page({reduce=false}={}){
 const events={},media={},data={};let created=0;
 const query={matches:reduce,addEventListener:(event,fn)=>media[event]=fn};
 const window={matchMedia:()=>query,addEventListener:(event,fn)=>events[event]=fn};
 const document={documentElement:{dataset:data},createElement(){created++;throw Error('No motion controls may be created');}};
 runInNewContext(script,{window,document});
 return {data,created,events,query,media};
}
test('motion runs by default without a site control',()=>{
 const p=page();
 assert.equal(p.created,0);
 assert.equal(p.data.decorMotion,'playing');assert.equal(p.data.decorIntro,'');
 assert.doesNotMatch(script,/motion-setting|motion-toggle|localStorage|Reduce decorative motion/);
 let skipped=0;p.events.pageswap({viewTransition:{skipTransition:()=>skipped++}});
 assert.equal(skipped,0);
});
test('the OS preference disables motion and view transitions without changing layout',()=>{
 const p=page({reduce:true});
 assert.equal(p.data.decorMotion,undefined);assert.equal(p.data.decorIntro,undefined);
 let skipped=0;p.events.pagereveal({viewTransition:{skipTransition:()=>skipped++}});assert.equal(skipped,1);
 p.query.matches=false;p.media.change();assert.equal(p.data.decorMotion,'playing');
 p.query.matches=true;p.media.change();assert.equal(p.data.decorMotion,undefined);assert.equal(p.data.decorPref,undefined);
 p.events.pageshow({persisted:true});assert.equal(p.data.decorMotion,undefined);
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
