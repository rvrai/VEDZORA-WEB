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

// Liquid glass navigation, mode, and real-reference pagination tests.
import {themeMode,applyTheme,initTheme,currentHomeRoute,initNavigation,closestPage,initReel} from './src/design-shell.mjs';
const element=()=>{
 const attrs=new Map(),events={};
 return {attrs,events,dataset:{},hidden:true,disabled:false,textContent:'',
  setAttribute(k,v){attrs.set(k,v)},removeAttribute(k){attrs.delete(k)},
  addEventListener(k,v){events[k]=v},dispatchEvent(e){this.lastEvent=e.type}
 };
};
test('Theme uses one independent preference, and storage denial keeps the chosen visual mode',()=>{
 const root={dataset:{}},button=element(),label=element(),saved=new Map();
 button.querySelector=()=>label;
 assert.equal(themeMode(root),'night');
 applyTheme(root,button,'day',{setItem:(k,v)=>saved.set(k,v)});
 assert.equal(themeMode(root),'day');assert.equal(button.attrs.get('aria-pressed'),'true');assert.equal(label.textContent,'Day');
 assert.equal(saved.get('vedzora:theme:v1'),'day');
 applyTheme(root,button,'night',{setItem(){throw Error('blocked')}});
 assert.equal(themeMode(root),'night');assert.equal(button.attrs.get('aria-pressed'),'false');
});
test('Theme toggle remains operational when transitions and storage are unavailable',()=>{
 const root={dataset:{}},button=element(),label=element(),windowEvents={};button.querySelector=()=>label;
 const browser={get localStorage(){throw Error('blocked')},matchMedia:()=>({matches:true}),addEventListener:(k,v)=>windowEvents[k]=v};
 initTheme({documentElement:root,querySelector:()=>button},browser);
 assert.equal(button.hidden,false);
 button.events.click();assert.equal(themeMode(root),'day');
 button.events.click();assert.equal(themeMode(root),'night');
 windowEvents.storage({key:'vedzora:theme:v1',newValue:'day'});
 assert.equal(themeMode(root),'day');
});
test('Home and approach indicate the same actual link in both independent navigation surfaces',()=>{
 assert.equal(currentHomeRoute('#approach'),'approach');assert.equal(currentHomeRoute('#service-finder'),'home');
 const navs=[element(),element()];
 navs.forEach(nav=>{nav.links=['home','approach','services'].map(navId=>Object.assign(element(),{dataset:{navId}}));nav.querySelectorAll=()=>nav.links;});
 const browser={location:{hash:''},Event:class{constructor(type){this.type=type}},events:{},addEventListener(k,v){this.events[k]=v}};
 const doc={body:{dataset:{route:'/'}},readyState:'complete',querySelector:()=>null,querySelectorAll:()=>navs};
 initNavigation(doc,browser);
 assert.deepEqual(navs.map(n=>n.links.map(x=>x.attrs.get('aria-current'))),[['page',undefined,undefined],['page',undefined,undefined]]);
 browser.location.hash='#approach';browser.events.hashchange();
 assert.deepEqual(navs.map(n=>n.links.map(x=>x.attrs.get('aria-current'))),[[undefined,'location',undefined],[undefined,'location',undefined]]);
 assert.equal(navs[0].lastEvent,'vedzora:navchange');
});
test('Work reel pagination follows actual nearest reference and handles reduced motion',()=>{
 assert.equal(closestPage([0,100,210],170),2);assert.equal(closestPage([],12),0);
 const track=element(),controls=element(),reel=element(),prev=element(),next=element(),status=element();
 const pages=[element(),element(),element()];
 Object.assign(track,{scrollLeft:0,scrollWidth:900,clientWidth:300,clientLeft:0,children:[0,300,600].map(left=>({getBoundingClientRect:()=>({left:left-track.scrollLeft})})),getBoundingClientRect:()=>({left:0}),scrollTo(o){this.scrollLeft=o.left;this.lastScroll=o}});
 controls.querySelector=selector=>({'[data-reel-prev]':prev,'[data-reel-next]':next,'[data-reel-status]':status}[selector]);
 controls.querySelectorAll=()=>pages;
 reel.querySelector=selector=>selector.includes('track')?track:controls;
 const browser={matchMedia:()=>({matches:true}),addEventListener(){}};
 initReel(reel,browser);assert.equal(track.tabIndex,0);assert.equal(controls.hidden,false);
 assert.equal(status.textContent,'Reference 1 of 3');assert.equal(prev.disabled,true);
 next.events.click();assert.equal(track.lastScroll.left,300);assert.equal(track.lastScroll.behavior,'auto');assert.equal(status.textContent,'Reference 2 of 3');
 pages[2].events.click();assert.equal(next.disabled,true);assert.equal(pages[2].attrs.get('aria-current'),'true');
 track.scrollLeft=0;track.events.scroll();assert.equal(prev.disabled,true);assert.equal(pages[0].attrs.get('aria-current'),'true');
});

import {petScrollState,petObstructs,mountPet} from './src/pet.mjs';
test('pixel engineer scroll state is derived from real bounded scroll offsets',()=>{
 assert.deepEqual(petScrollState(10,40,100),{offset:40,progress:.4,direction:'down',phase:19});
 assert.deepEqual(petScrollState(90,20,100),{offset:20,progress:.2,direction:'up',phase:10});
 assert.equal(petScrollState(30,30,100).direction,null);
 assert.equal(petScrollState(0,999,100).progress,1);
 assert.equal(petScrollState(0,0,0).progress,0);
});
test('pixel engineer hides over interactive or text surfaces and open dialogs',()=>{
 const rect={left:0,top:0,right:40,bottom:40};
 const doc={querySelector:()=>null,elementFromPoint:()=>({closest:()=>null})};
 assert.equal(petObstructs(doc,rect),false);
 doc.elementFromPoint=()=>({closest:()=>({tagName:'BUTTON'})});
 assert.equal(petObstructs(doc,rect),true);
 doc.querySelector=()=>({open:true});
 assert.equal(petObstructs(doc,rect),true);
});
test('one decorative pet moves only when the actual auth form declares aria-busy and returns when settled',()=>{
 const make=()=>({dataset:{},attrs:new Map(),setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},hasAttribute(k){return this.attrs.has(k);},getAttribute(k){return this.attrs.get(k);},getBoundingClientRect(){return {left:0,top:0,right:44,bottom:46,width:44,height:46};},append(child){child.parentNode=this;}});
 const pet=make(),anchor=make(),slot=make(),form=make();
 anchor.querySelector=()=>pet;anchor.append(pet);form.querySelector=()=>slot;
 pet.style={setProperty(){}};
 const doc={querySelector(s){return ({'[data-pet-anchor]':anchor,'[data-blog-auth-form]':form,'dialog[open]':null}[s]);},elementFromPoint:()=>null,addEventListener(){},scrollingElement:{scrollHeight:1000}};
 let change;const browser={scrollY:0,innerHeight:800,matchMedia:()=>({matches:true}),requestAnimationFrame:()=>1,addEventListener(){},clearTimeout(){},setTimeout:()=>2,MutationObserver:class{constructor(fn){change=fn;}observe(target,options){assert.equal(target,form);assert.deepEqual(options.attributeFilter,['aria-busy']);}}};
 mountPet(doc,browser);
 assert.equal(pet.parentNode,anchor);assert.equal(pet.dataset.petPhase,undefined);
 form.setAttribute('aria-busy','true');change();
 assert.equal(pet.parentNode,slot);assert.equal(pet.dataset.petPhase,'busy');
 form.setAttribute('aria-busy','false');change();
 assert.equal(pet.parentNode,anchor);assert.equal(pet.dataset.petPhase,undefined);
});
