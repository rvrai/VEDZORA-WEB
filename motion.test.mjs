import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('./src/motion.js',import.meta.url),'utf8');
const key='vedzora:decorative-motion-paused';
function page({reduce=false,store=new Map(),home=true,storageError=false}={}){
 const handlers={}, windows={}, media={}, data={}, attrs={}, text={};
 const control={hidden:true,querySelector:()=>text,setAttribute:(k,v)=>attrs[k]=v,addEventListener:(k,v)=>handlers[k]=v};
 const query={matches:reduce,addEventListener:(k,v)=>media[k]=v};
 const window={matchMedia:()=>query,addEventListener:(k,v)=>windows[k]=v,
  localStorage:{getItem:k=>{if(storageError)throw Error();return store.get(k);},setItem:(k,v)=>{if(storageError)throw Error();store.set(k,v);}}};
 const document={documentElement:{dataset:data},querySelector:()=>home?control:null};
 runInNewContext(script,{window,document});
 return {data,control,attrs,text,query,media,handlers,windows,store};
}
test('enabled motion has an operable native toggle with a persisted pause',()=>{
 const a=page();
 assert.equal(a.control.hidden,false);assert.equal(a.data.decorMotion,'playing');
 assert.equal(a.attrs['aria-pressed'],'false');assert.equal(a.data.decorIntro,'');
 a.handlers.click();
 assert.equal(a.attrs['aria-pressed'],'true');assert.equal(a.text.textContent,'Paused');
 assert.equal(a.data.decorMotion,'paused');assert.equal(a.data.decorIntro,undefined);assert.equal(a.store.get(key),'1');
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
 p.query.matches=true;p.media.change();assert.equal(p.data.decorMotion,undefined);assert.equal(p.control.hidden,true);
});
test('storage denial degrades to working in-memory control',()=>{
 const p=page({storageError:true});p.handlers.click();assert.equal(p.data.decorMotion,'paused');
 p.handlers.click();assert.equal(p.data.decorMotion,'playing');
});
