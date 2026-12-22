import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateIndex,searchServices,readShortlist,writeShortlist,loadServiceIndex,initFinder,initClearDialog} from './src/service-finder.mjs';

const index = [
 {id:'android',title:'Native Android development',description:'Build a mobile workflow.',terms:'Kotlin Jetpack Compose',path:'/services/android/'},
 {id:'commerce',title:'Commerce and systems integration',description:'Connect buying and fulfilment.',terms:'Shopify REST APIs',path:'/services/commerce/'}
];
test('search lists actual services; matches titles, descriptions and tools, regardless of case', () => {
 assert.deepEqual(searchServices(index,''),index);
 assert.deepEqual(searchServices(index,'ANDROID Kotlin').map(item=>item.id),['android']);
 assert.deepEqual(searchServices(index,'fulfilment REST').map(item=>item.id),['commerce']);
 assert.deepEqual(searchServices(index,'never offered'),[]);
});
test('index parser rejects external destinations, duplicates and mismatched slugs', () => {
 assert.deepEqual(validateIndex(index),index);
 for(const path of ['//outside.test','/contact/','/services/commerce/','/services/android/../../']) {
  assert.throws(()=>validateIndex([{...index[0],path}]));
 }
 assert.throws(()=>validateIndex([index[0],index[0]]));
});
test('shortlist persists or falls back to current page when storage is blocked', () => {
 const cache = new Map();
 const storage = {getItem:key=>cache.get(key),setItem:(key,value)=>cache.set(key,value)};
 assert.equal(writeShortlist(storage,new Set(['android'])),true);
 assert.deepEqual([...readShortlist(storage)],['android']);
 assert.deepEqual([...readShortlist({getItem:()=>'{broken'})],[]);
 assert.equal(writeShortlist({setItem(){throw Error('blocked');}},new Set()),false);
});
test('only an actual deferred index request can resolve search data', async () => {
 const abort=new AbortController();
 let resolve;
 const mock=(url,options)=>{
  assert.equal(url,'/service-index.json');
  assert.equal(options.signal,abort.signal);
  return new Promise(r=>{resolve=r;});
 };
 let completed=false;
 const promised=loadServiceIndex(mock,abort.signal).then(data=>{completed=true;return data;});
 assert.equal(completed,false);
 resolve({ok:true,json:async()=>index});
 assert.deepEqual(await promised,index);
 await assert.rejects(loadServiceIndex(async()=>({ok:false}),abort.signal));
});
test('progress and skeleton begin/end with a real request and failure keeps a retry', async () => {
 const attr = new Map();
 function element() {
  const listeners = new Map();
  return {textContent:'',hidden:true,value:'',items:[],attrs:new Map(),listeners,
    setAttribute(k,v){this.attrs.set(k,v);},
    removeAttribute(k){this.attrs.delete(k);},
    addEventListener(k,v){listeners.set(k,v);},
    append(...nodes){this.items.push(...nodes);},
    replaceChildren(...nodes){this.items=nodes;},
    focus(){this.focused=true;}};
 }
 for(const name of ['form','input','button[type="submit"]','#finder-shortlist','[role="status"]','.finder-results','.finder-list','.finder-skeleton']) attr.set(name,element());
 const document = {querySelector:()=>({querySelector:key=>attr.get(key)}),createElement:element,createElementNS:element};
 const requests=[];
 const browser={AbortController,setTimeout,clearTimeout,fetch:()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))};
 initFinder(document,browser);
 const form=attr.get('form'), button=attr.get('button[type="submit"]'), skeleton=attr.get('.finder-skeleton');
 assert.equal(form.hidden,false);
 assert.equal(requests.length,0);
 attr.get('input').value='Kotlin';
 form.listeners.get('submit')({preventDefault(){}});
 assert.equal(requests.length,1);
 assert.equal(button.textContent,'Loading…');
 assert.equal(button.disabled,true);
 assert.equal(attr.get('#finder-shortlist').disabled,true);
 assert.equal(skeleton.hidden,false);
 form.listeners.get('submit')({preventDefault(){}});
 attr.get('#finder-shortlist').listeners.get('click')();
 assert.equal(requests.length,1);
 requests[0].reject(new Error('offline'));
 await new Promise(setImmediate);
 assert.equal(skeleton.hidden,true);
 assert.equal(button.disabled,false);
 assert.equal(attr.get('#finder-shortlist').disabled,false);
 assert.match(attr.get('[role="status"]').textContent,/unavailable.*Browse all services/);
 form.listeners.get('submit')({preventDefault(){}});
 requests[1].resolve({ok:true,json:async()=>index});
 await new Promise(setImmediate);
 assert.equal(skeleton.hidden,true);
 const list=attr.get('.finder-list'), shortlist=attr.get('#finder-shortlist'), save=list.items[0].items[1];
 assert.equal(list.items.length,1);
 save.listeners.get('click')();
 assert.equal(save.attrs.get('aria-pressed'),'true');
 assert.equal(shortlist.textContent,'Saved services (1)');
 shortlist.listeners.get('click')();
 assert.equal(list.items.length,1);
 list.items[0].items[1].listeners.get('click')();
 assert.equal(list.items.length,0);
 assert.equal(shortlist.focused,true);
});
test('clear shortlist supports ordinary confirmation and cancellable optional pointer hold', () => {
 const saved=new Set(['android','commerce']), timers=new Map(), events=new Map(), deferred=[];
 let count=0, cleared=0;
 const make=name=>({
   hidden:true,open:false,focused:false,textContent:'',
   addEventListener(k,v){events.set(name+':'+k,v);},
   setAttribute(){},removeAttribute(){},focus(){this.focused=true;},
   showModal(){this.open=true;},
   close(){this.open=false;deferred.push(events.get(name+':close'));}
 });
 const parts=new Map(['clear','clear-dialog','clear-cancel','clear-confirm','clear-hold','hold-hint'].map(n=>['#finder-'+n,make(n)]));
 const fallback=make('fallback');
 const clear=()=>{cleared++;saved.clear();refresh();};
 const refresh=initClearDialog({querySelector:key=>parts.get(key)},{
   setTimeout(cb,duration){assert.equal(duration,1000);timers.set(++count,cb);return count;},
   clearTimeout(id){timers.delete(id);}
 },saved,clear,fallback);
 assert.equal(parts.get('#finder-clear').hidden,false);
 events.get('clear:click')();
 assert.equal(parts.get('#finder-clear-cancel').focused,true);
 events.get('clear-hold:pointerdown')({isPrimary:true,button:0});
 assert.equal(timers.size,1);
 events.get('clear-hold:pointerleave')();
 assert.equal(timers.size,0);
 events.get('clear-hold:pointerdown')({isPrimary:true,button:0});
 events.get('clear-dialog:cancel')();
 assert.equal(timers.size,0);
 assert.equal(saved.size,2);
 events.get('clear-confirm:click')();
 deferred.shift()();
 assert.equal(cleared,1);
 assert.equal(parts.get('#finder-clear').hidden,true);
 assert.equal(fallback.focused,true);
 saved.add('android');saved.add('commerce');refresh();
 events.get('clear:click')();
 events.get('clear-hold:pointerdown')({isPrimary:true,button:0});
 [...timers.values()][0]();
 assert.equal(cleared,2);
 assert.equal(saved.size,0);
});
