import {readFileSync} from "node:fs";
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as pet from './src/pet.mjs';
import * as shell from './src/design-shell.mjs';

test('card landing stays in viewport and excludes sensitive surfaces',()=>{
 assert.equal(typeof pet.findPetLanding,'function');
 const viewport={width:1440,height:900,top:80,bottom:815,inset:8};
 const card={left:300,right:650,top:350,bottom:550,width:350,height:200};
 const landing=pet.findPetLanding([{rect:card}],viewport,{width:46,height:48},()=>false);
 assert.equal(landing.y,294); assert.ok(landing.x>=8&&landing.x+46<=1432);
 assert.equal(pet.findPetLanding([{rect:card}],viewport,{width:46,height:48},()=>true),null);
 assert.equal(pet.findPetLanding([{rect:{...card,top:-120,bottom:-20}}],viewport,{width:46,height:48},()=>false),null);
});

test('pet hides on scroll and travels only after the last real scroll settles',()=>{
 const make=()=>({dataset:{},attrs:new Map(),style:{setProperty(){}},setAttribute(k,v){this.attrs.set(k,v)},removeAttribute(k){this.attrs.delete(k)},hasAttribute(k){return this.attrs.has(k)},getAttribute(k){return this.attrs.get(k)},getBoundingClientRect(){return {left:0,top:0,right:44,bottom:46,width:44,height:46}},append(child){child.parentNode=this},animate(){return {cancel(){}}}});
 const sprite=make(),anchor=make();anchor.querySelector=()=>sprite;anchor.append(sprite);
 const listeners={},timers=new Map();let id=0;
 const document={querySelector:s=>s==='[data-pet-anchor]'?anchor:null,querySelectorAll:()=>[],elementFromPoint:()=>null,addEventListener(){},scrollingElement:{scrollHeight:2000}};
 const browser={scrollY:0,innerWidth:1280,innerHeight:800,matchMedia:()=>({matches:false}),requestAnimationFrame(fn){fn();return 1},addEventListener(k,f){listeners[k]=f},setTimeout(fn){timers.set(++id,fn);return id},clearTimeout(n){timers.delete(n)}};
 pet.mountPet(document,browser);
 browser.scrollY=40;listeners.scroll(); assert.equal(anchor.hasAttribute('data-travel-hidden'),true);
 assert.equal(sprite.dataset.scrollDirection,undefined);
 browser.scrollY=80;listeners.scroll();assert.equal(timers.size,1);
 const callback=[...timers.values()][0];timers.clear();callback();
 assert.equal(anchor.hasAttribute('data-travel-hidden'),false);
 assert.equal(sprite.dataset.scrollDirection,'down');
});

test('cursor scout is one finite element, responds only to fine mouse and clears on reduced motion',()=>{
 assert.equal(typeof shell.initPointerScout,'function');
 const handlers={},mediaHandlers={},timers=new Map(),children=[],animations=[];
 const fine={matches:true,addEventListener:(k,fn)=>mediaHandlers.fine=fn},reduced={matches:false,addEventListener:(k,fn)=>mediaHandlers.reduced=fn};
 const document={documentElement:{dataset:{}},body:{append:n=>children.push(n)},createElement:()=>({dataset:{},setAttribute(){},animate(frames,options){const anim={cancelled:false,cancel(){this.cancelled=true}};animations.push({anim,options});return anim}}),addEventListener:(k,fn)=>handlers[k]=fn};
 let t=0; const browser={matchMedia:q=>q.includes('reduce')?reduced:fine,addEventListener(){},setTimeout(fn){timers.set(++t,fn);return t},clearTimeout(i){timers.delete(i)}};
 shell.initPointerScout(document,browser);
 const event=(i,type)=>({pointerType:type,clientX:i*18,clientY:i*4,timeStamp:i*40,target:{closest:()=>null}});
 for(let i=0;i<10;i++) handlers.pointermove(event(i,'touch')); assert.equal(children.length,0);
 for(let i=0;i<10;i++) handlers.pointermove(event(i,'mouse'));assert.equal(children.length,1);
 assert.ok(animations.every(a=>a.options.duration<400));assert.equal(timers.size,1);
 reduced.matches=true;mediaHandlers.reduced(); assert.equal(timers.size,0);assert.ok(animations.every(a=>a.anim.cancelled));
});

test('both public render paths share the same single companion and stable toggle',async()=>{
 const {initialSiteContent}=await import('./admin/site-content.mjs');
 const {renderManagedRoute}=await import('./src/site-render.mjs');
 const {petMarkup,companionToggle}=await import('./src/pet-markup.mjs');
 assert.match(companionToggle,/aria-label="Show companion"/);
 for(const route of ['/','/blog/author/','/services/android/']){
  const html=renderManagedRoute(initialSiteContent(),route,{blogEnabled:true});
  // Renderer returns a string for HTML paths.
  const page=typeof html==='string'?html:html.body??html.html;
  assert.equal(page.split(petMarkup).length,2);
  assert.equal(page.split(companionToggle).length,2);
 }
});

test('companion preference is local, no background network, reduced-motion stays authoritative',()=>{
 const make=()=>({dataset:{},attrs:new Map(),style:{setProperty(){}},setAttribute(k,v){this.attrs.set(k,v)},removeAttribute(k){this.attrs.delete(k)},hasAttribute(k){return this.attrs.has(k)},getAttribute(k){return this.attrs.get(k)},getBoundingClientRect(){return {left:0,top:0,right:44,bottom:46,width:44,height:46}},append(child){child.parentNode=this},addEventListener(k,f){this[k]=f}});
 const sprite=make(),anchor=make(),toggle=make(),saves=[];
 anchor.querySelector=()=>sprite;anchor.append(sprite);
 const doc={querySelector:s=>({'[data-pet-anchor]':anchor,'[data-companion-toggle]':toggle}[s]),querySelectorAll:()=>[],elementFromPoint:()=>null,addEventListener(){}};
 const browser={scrollY:0,innerWidth:390,innerHeight:844,matchMedia:()=>({matches:true}),requestAnimationFrame:()=>1,addEventListener(){},clearTimeout(){},setTimeout:()=>1,localStorage:{getItem:()=> 'off',setItem:(k,v)=>saves.push([k,v])}};
 pet.mountPet(doc,browser);assert.equal(anchor.hasAttribute('data-disabled'),true);assert.equal(toggle.getAttribute('aria-pressed'),'false');
 toggle.click();assert.equal(anchor.hasAttribute('data-disabled'),false);assert.equal(toggle.getAttribute('aria-pressed'),'true');assert.deepEqual(saves,[['vedzora-companion','on']]);assert.equal(sprite.dataset.scrollDirection,undefined);
});

test('V4 dark-only material rules do not alter the accepted V3 day theme',()=>{
 const css=readFileSync(new URL('./src/liquid-glass.css',import.meta.url),'utf8');
 const block=css.split('/* V4: DARK THEME ONLY.')[1].split('/* V4 CONTROLS:')[0];
 assert.ok(block);
 const selectors=[...block.matchAll(/([^{}]+)\{/g)].map(m=>m[1].trim().split('*/').at(-1).trim());
 assert.ok(selectors.length>10);
 assert.ok(selectors.every(s=>s.startsWith(':root:not([data-theme=day])')),selectors.join('\n'));
 assert.match(block,/--bg:#22262e;--solid:#242932/);
 assert.match(block,/--quiet-edge:#42474e/);
});

test('V4 tactile control ports portfolio shadow geometry, radius and accessible states',()=>{
 const css=readFileSync(new URL('./src/liquid-glass.css',import.meta.url),'utf8').split('/* V4 CONTROLS:')[1];
 assert.match(css,/9px 13px 25px #050608bb,-6px -6px 19px #2c303353/);
 assert.match(css,/10px 14px 24px #8b8e914f,-7px -7px 19px #ffffffd9/);
 assert.match(css,/border-radius:30px/);assert.match(css,/border-radius:12px/);
 assert.match(css,/translateY\(-1px\)/);assert.match(css,/translateY\(1px\)/);
 assert.match(css,/outline:2px solid/);assert.match(css,/min-height:44px/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});

test('adaptive header fits the maximum number of real measured widths, stable route order',()=>{
 const fit=shell.fitHeaderRoutes;
 assert.deepEqual(fit([70,80,90],8,256),[0,1,2]);
 assert.deepEqual(fit([70,80,90],8,158),[0,1]);
 assert.deepEqual(fit([120,44,44,44],8,148),[1,2,3]);
 assert.deepEqual(fit([44,44,44],8,95),[0]);
 assert.deepEqual(fit([44,44],8,20),[]);
});

test('dock parent radius tracks the unchanged 12px tiles plus border and actual insets',()=>{
 const css=readFileSync(new URL('./src/liquid-glass.css',import.meta.url),'utf8');
 assert.match(css,/\.dock\{border-radius:26px \/ 22px\}/);
 assert.match(css,/@media\(max-width:650px\)\{\.dock\{border-radius:20px\}\}/);
 assert.match(css,/@media\(max-width:360px\)\{\.dock\{border-radius:18px\}\}/);
});
