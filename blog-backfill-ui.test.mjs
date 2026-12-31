import test from 'node:test';
import assert from 'node:assert/strict';
import {mountBackfill,mountModeration} from './src/blog-moderation.mjs';
import {createBlogApi} from './src/blog-api.mjs';
class El{
 constructor(tag){this.tag=tag;this.children=[];this.attrs=new Map;this.events=new Map;this.value='';this.disabled=false;this.textContent='';}
 append(...nodes){this.children.push(...nodes)}
 setAttribute(k,v){this.attrs.set(k,v)}
 hasAttribute(k){return this.attrs.has(k)}
 getAttribute(k){return this.attrs.get(k)}
 addEventListener(k,v){this.events.set(k,v)}
 replaceChildren(...nodes){this.children=nodes}
 querySelectorAll(tag){return this.children.flatMap(n=>[...(n.tag===tag?[n]:[]),...n.querySelectorAll(tag)])}
}
const withDom=async fn=>{const prior=globalThis.document;globalThis.document={createElement:t=>new El(t),activeElement:null};try{await fn()}finally{globalThis.document=prior}};
const post='6bd8fd45-6825-477e-afdc-640299d1ba8b',aid='95ff4be1-505a-4b76-af01-3a2383d8ba60';
const image=new File([new Uint8Array(30)],'diagram.webp',{type:'image/webp'});
test('owner form resolves exact published post, validates description, uploads pending only and requires separate review',()=>withDom(async()=>{
 const area=new El('div'),calls=[];
 const api={post:async slug=>({post:{id:post,slug,title:'Test article',attachments:[]}}),beginBackfill:async (p,m)=>{calls.push(['reserve',p,m]);return {attachment_id:aid,parts:1,part_size:5_000_000}},putBackfill:async(p,a,f)=>calls.push(['part',p,a,f.size]),finishBackfill:async(p,a)=>{calls.push(['complete',p,a]);return {attachment:{id:aid,status:'pending'}}}};
 mountBackfill(area,api,async()=>calls.push(['refresh']),{prepare:async()=>({blob:image,name:image.name})});
 const [,,,slug,lookup,,file,,alt,upload,status]=area.children[0].children;
 assert.equal(upload.disabled,true);
 slug.value='invalid/slash';await lookup.events.get('click')();assert.equal(upload.disabled,true);
 slug.value='test-article';await lookup.events.get('click')();assert.equal(upload.disabled,false);
 file.files=[image];alt.value='';await upload.events.get('click')();assert.equal(calls.length,0);
 alt.value='A useful diagram';await upload.events.get('click')();
 assert.deepEqual(calls.map(x=>x[0]),['reserve','part','complete','refresh']);
 assert.equal(calls[0][2].alt_text,'A useful diagram');
 assert.match(status.textContent,/pending/);assert.equal(upload.disabled,true);
}));
test('owner form displays lookup/transfer errors without completing or retrying automatically',()=>withDom(async()=>{
 const area=new El('div'),calls=[];
 const api={post:async s=>({post:{id:post,slug:s,title:'Test article',attachments:[]}}),beginBackfill:async()=>({attachment_id:aid,parts:1,part_size:5_000_000}),putBackfill:async()=>{calls.push('part');throw Error('Transfer failed.');},finishBackfill:async()=>calls.push('bad')};
 mountBackfill(area,api,async()=>{}, {prepare:async()=>({blob:image,name:image.name})});
 const [,,,slug,lookup,,file,,alt,upload,status]=area.children[0].children;
 slug.value='test';await lookup.events.get('click')();file.files=[image];alt.value='A diagram';await upload.events.get('click')();
 assert.deepEqual(calls,['part']);assert.equal(status.textContent,'Transfer failed.');assert.equal(upload.disabled,false);
}));
test('actual owner queue uses dedicated approval, no generic approval for backfill',()=>withDom(async()=>{
 const area=new El('div'),calls=[];
 const api={moderation:async t=>({items:t==='attachments'?[{id:aid,post_id:post,backfill:true,photo:true,status:'pending',name:'image.webp',alt_text:'Diagram'}]:[]}),approveBackfill:async(p,a)=>{calls.push([p,a]);return {status:'approved'}},moderate:async()=>calls.push(['wrong'])};
 await mountModeration(area,api);
 const approve=area.querySelectorAll('button').find(b=>b.textContent==='Approve');assert.ok(approve);
 assert.equal(area.querySelectorAll('button').some(b=>b.textContent==='Reject'),false);
 await approve.events.get('click')();
 assert.deepEqual(calls,[[post,aid]]);
}));
test('client always uses dedicated same-origin endpoints and no generic approval',async()=>{
 const calls=[];const api=createBlogApi(async(path,req)=>{calls.push([path,req.method]);return Response.json({});});
 await api.beginBackfill(post,{});await api.putBackfill(post,aid,image);await api.finishBackfill(post,aid);await api.approveBackfill(post,aid);
 const root='/blog/api/moderation/posts/'+post+'/cover-backfill';
 assert.deepEqual(calls,[[root,'POST'],[root+'/'+aid+'/parts/0','PUT'],[root+'/'+aid+'/complete','POST'],[root+'/'+aid+'/approve','POST']]);
});

test('malformed successful HTTP approval receipt stays explicitly unconfirmed and requires manual queue refresh',()=>withDom(async()=>{
 const area=new El('div'),approvals=[],reads=[];
 const api={moderation:async t=>{reads.push(t);return {items:t==='attachments'?[{id:aid,post_id:post,backfill:true,photo:true,status:'pending',name:'image.webp',alt_text:'Diagram'}]:[]}},approveBackfill:async(p,a)=>{approvals.push([p,a]);return {}},moderate:async()=>assert.fail('Generic approval must not run')};
 await mountModeration(area,api);
 const approve=area.querySelectorAll('button').find(b=>b.textContent==='Approve');
 const status=area.children[0].children[1];
 await approve.events.get('click')();
 assert.deepEqual(approvals,[[post,aid]]);
 assert.equal(reads.length,3,'Do not auto-refresh uncertain response');
 assert.equal(status.textContent,'Approval could not be verified. Refresh the queue before retrying.');
 assert.equal(approve.disabled,true);
 await approve.events.get('click')();
 assert.equal(approvals.length,1,'No repeat using stale approval control');
 const refresh=area.querySelectorAll('button').find(b=>b.textContent==='Refresh review queues');
 await refresh.events.get('click')();
 assert.equal(reads.length,6);
 assert.equal(approvals.length,1,'Manual refresh must not repeat approval');
 assert.equal(area.querySelectorAll('button').find(b=>b.textContent==='Approve').disabled,false);
}));
