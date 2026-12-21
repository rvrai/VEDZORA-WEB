import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBlogApi,safeId,safeSlug,safeSignInURL,threadComments,uploadLimits,sourcePhoto,approvedPhoto,validUpload,uploadAttachment} from './src/blog-api.mjs';

test('public client uses the fixed same-origin endpoint and rejects unsafe selectors',async()=>{
 const calls=[];
 const api=createBlogApi(async(url,request)=>{calls.push([url,request]);return new Response('{"post":{}}');});
 await api.post('hello-world');
 await api.comment('post_1','Hello','root_2');
 assert.equal(calls[0][0],'/blog/api/posts/hello-world');
 assert.equal(calls[0][1].credentials,'same-origin');
 assert.equal(calls[0][1].redirect,'error');
 assert.deepEqual(JSON.parse(calls[1][1].body),{body:'Hello',parent_id:'root_2'});
 assert.throws(()=>api.post('../drafts'));
 assert.throws(()=>api.comments('https://outside.example'));
 assert.equal(safeId('42'), '42');
 assert.equal(safeSlug('word--word'),null);
});
test('only login paths on the site or within the first-party identity portal are allowed',()=>{
 const origin='https://vedzora.com';
 assert.equal(safeSignInURL('/blog/api/login',origin),origin+'/blog/api/login');
 assert.equal(safeSignInURL('https://team.cloudflareaccess.com/cdn-cgi/access/login/vedzora.com',origin),'https://team.cloudflareaccess.com/cdn-cgi/access/login/vedzora.com');
 for(const url of ['https://example.com/login','javascript:alert(1)','https://vedzora.com/private','//team.cloudflareaccess.com.evil.example/login','https://user@vedzora.com/blog/api/login','//team.cloudflareaccess.com/private']) assert.equal(safeSignInURL(url,origin),null);
});
test('threads contain only a root and immediate replies; orphans/third level never render',()=>{
 const items=[{id:'r1',parent_id:null},{id:'r2',parent_id:'r1'},{id:'r3',parent_id:'r2'},{id:'orphan',parent_id:'missing'},{id:'r2',parent_id:null},{id:'self',parent_id:'self'}];
 assert.deepEqual(threadComments(items).map(({item,replies})=>[item.id,replies.map(x=>x.id)]),[['r1',['r2']]]);
});
test('capability-disabled and anonymous accounts cannot upload; members are photos-only',()=>{
 const caps={attachments:{enabled:true,allowed_types:['image/webp','application/pdf'],allowed_extensions:['.webp','.pdf'],max_bytes:100_000_000,max_files:12,photo_max_bytes:5_000_000,photo_max_files:3}};
 assert.equal(uploadLimits({user:null,capabilities:caps}),null);
 assert.equal(uploadLimits({user:{role:'admin'},capabilities:{attachments:{enabled:false}}}),null);
 const member=uploadLimits({user:{role:'member'},capabilities:caps});
 assert.deepEqual(member.types,['image/webp']);
 assert.equal(member.maxBytes,5_000_000);
 assert.equal(member.photoMaxFiles,3);
 assert.equal(validUpload({type:'application/pdf',name:'demo.pdf',size:100},member),false);
 assert.equal(validUpload({type:'application/pdf',name:'demo.pdf',size:100_000_001},uploadLimits({user:{role:'admin'},capabilities:caps})),false);
 assert.equal(sourcePhoto({type:'image/jpeg',name:'picture.jpg',size:29_999_999}),true);
 assert.equal(approvedPhoto({type:'image/jpeg',name:'picture.jpg',size:1_000},member),false);
 assert.equal(approvedPhoto({type:'image/webp',name:'picture.webp',size:5_000_000},member),true);
 assert.equal(approvedPhoto({type:'image/webp',name:'picture.webp',size:5_000_001},member),false);
});
test('upload uses zero-based exact chunks and never completes after a failed part',async()=>{
 const records=[],data=new Blob([new Uint8Array(11)],{type:'image/webp'});
 Object.defineProperty(data,'name',{value:'optimized.webp'});
 const beginAttachment=async(_,meta)=>{records.push(['start',meta]);return {attachment_id:'a',part_size:5,parts:3};};
 const finishAttachment=async()=>{records.push(['finish']);return {attachment:{id:'a'}};};
 const putPart=async(p,a,n,part)=>records.push([n,part.size]);
 const backend={beginAttachment,finishAttachment,putPart};
 assert.deepEqual(await uploadAttachment(backend,'post',data,true,(done,total)=>records.push(['progress',done,total])),{attachment:{id:'a'}});
 assert.deepEqual(records, [['start',{name:'optimized.webp',mime:'image/webp',size:11,photo:true}],[0,5],['progress',5,11],[1,5],['progress',10,11],[2,1],['progress',11,11],['finish']]);
 records.length=0;
 await assert.rejects(uploadAttachment({...backend,putPart:async()=>{throw Error('bad part');}},'post',data,true));
 assert.equal(records.some(x=>x[0]==='finish'),false);
});