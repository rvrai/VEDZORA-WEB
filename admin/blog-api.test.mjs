import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { serveBlog, isBlogApi } from './blog-api.mjs';
import {blogAttachments as adapter} from './blog-attachments.mjs';

const host='https://cms.vedzora.com', production='https://vedzora.com', issuer='https://identity.example.test';
const account=(subject,email,extra={})=>({issuer,subject,email,email_verified:true,display_name:subject,...extra});
const identities={
 alice:account('Alice','alice@example.test'),bob:account('Bob','bob@example.test'),
 owner:account('Owner','owner@example.test'), unverified:account('Unverified','owner@example.test',{email_verified:false}),
 replay:account('Replay','owner@example.test',{issuer:'https://wrong.example.test'}),
 private:account('Private','private@example.test',{display_name:'private@example.test'})
};
const sql=readFileSync(new URL('./migrations/0002_blog.sql',import.meta.url),'utf8');
function harness(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(sql);sqlite.exec(readFileSync(new URL('./migrations/0005_blog_draft_revision.sql',import.meta.url),'utf8'));
 let authCalls=0;
 const env={BLOG_ENABLED:'on',BLOG_PUBLIC_ORIGIN:production,BLOG_AUTH_ISSUER:issuer,BLOG_SIGN_IN_URL:issuer+'/signin',
  BLOG_OWNER_EMAILS:'owner@example.test',
  BLOG_AUTH:{async fetch(req){
   authCalls++;
   assert.equal(req.url,'https://blog-auth.internal/verify');assert.equal(req.redirect,'error');
   const name=req.headers.get('Authorization')?.replace('Bearer ','')??req.headers.get('Cookie')?.replace('Session=','');
   const p=identities[name];return p?Response.json(p):new Response(null,{status:401});
  }},
  BLOG_API_IP_LIMITER:{async limit({key}){assert.match(key,/^[0-9a-f]{64}$/);return {success:true};}},
  BLOG_READ_LIMITER:{async limit({key}){assert.match(key,/^[0-9a-f]{64}$/);return {success:true};}},
  BLOG_WRITE_LIMITER:{async limit({key}){assert.match(key,/^[0-9a-f-]{36}$/);return {success:true};}},
  DB:{
   prepare(sql){return {bind(...args){
    return {first:()=>sqlite.prepare(sql).get(...args)??null,all:()=>({results:sqlite.prepare(sql).all(...args)}),run:()=>({meta:{changes:sqlite.prepare(sql).run(...args).changes}})};
   }};},
   async batch(stmts){
    sqlite.exec('BEGIN');
    try{const out=await Promise.all(stmts.map(s=>s.run()));sqlite.exec('COMMIT');return out;}
    catch(error){sqlite.exec('ROLLBACK');throw error;}
   }
  }
 };
 async function call(method,path,{actor,body,origin=method==='GET'?null:production,headers={},overrides={},attachments,requestHost=host}={}){
  const hs={'CF-Connecting-IP':'203.0.113.8',...headers,...(actor?{Authorization:'Bearer '+actor}:{}),...(origin?{Origin:origin}:{})};
  if(body!==undefined)hs['Content-Type']='application/json';
  const result=await serveBlog(new Request(requestHost+'/blog/api'+path,{method,headers:hs,body:body===undefined?undefined:JSON.stringify(body)}),{...env,...overrides},{},{attachments});
  const value=result.headers.get('Content-Type')?.includes('application/json')?await result.json():null;
  return {result,value,status:result.status};
 }
 return {env,sqlite,call,authCalls:()=>authCalls};
}
let sequence=0;
async function create(h,actor='alice'){
 const r=await h.call('POST','/drafts',{actor,body:{title:'First <example> '+(++sequence),excerpt:'A preview',body:'Example:\n<svg onload="test">\n\tconst x = 42;'}});
 assert.equal(r.status,201);return r.value.post;
}
async function publish(h){
 const p=await create(h);
 assert.equal((await h.call('POST','/drafts/'+p.id+'/submit',{actor:'alice'})).status,200);
 assert.equal((await h.call('PATCH','/moderation/posts/'+p.id,{actor:'owner',body:{status:'published'}})).status,200);
 return p;
}
test('default disabled, exact CORS, no identity from arbitrary headers or unverified provider assertions',async()=>{
 const h=harness();
 assert.equal(isBlogApi('/blog/api/session'),true);assert.equal(isBlogApi('/blog/apiv2'),false);
 assert.equal((await h.call('GET','/posts',{overrides:{BLOG_ENABLED:'off'}})).status,404);
 const preflight=await h.call('OPTIONS','/posts');assert.equal(preflight.status,204);
 assert.equal(preflight.result.headers.get('Access-Control-Allow-Origin'),production);
 assert.equal(preflight.result.headers.get('Access-Control-Allow-Credentials'),'true');
 assert.equal((await h.call('OPTIONS','/posts',{origin:'https://other.example.test'})).status,403);
 assert.equal((await h.call('POST','/drafts',{actor:'owner',origin:'https://other.example.test',body:{}})).status,403);
 assert.equal(h.authCalls(),0);
 const noAuth=await h.call('GET','/session',{headers:{'X-Email':'owner@example.test','X-Role':'admin'}});
 assert.equal(noAuth.value.user,null);assert.equal(noAuth.value.capabilities.attachments.enabled,false);
 assert.equal((await h.call('POST','/drafts',{actor:'unverified',body:{}})).status,401);
 assert.equal((await h.call('POST','/drafts',{actor:'replay',body:{}})).status,401);
 assert.equal((await h.call('POST','/drafts',{actor:'alice',body:{},overrides:{BLOG_WRITE_LIMITER:null}})).status,503);
 assert.equal((await h.call('POST','/drafts',{actor:'alice',body:{},overrides:{BLOG_WRITE_LIMITER:{limit:async()=>({success:false})}}})).status,429);
 const p=await h.call('GET','/session',{actor:'private'});assert.equal(p.value.user.display_name,'Vedzora member');
 assert.equal(p.value.user.role,'member');assert.ok(!JSON.stringify(p.value).includes('private@example.test'));
});
test('only owners can edit drafts and only owner moderators can publish; content is stored plain and audit stays private',async()=>{
 const h=harness(),d=await create(h);
 assert.equal(d.status,'draft');assert.equal(d.author_id,undefined);
 assert.deepEqual((await h.call('GET','/posts')).value,{items:[],next:null});
 assert.equal((await h.call('GET','/posts/'+d.slug)).status,404);
 assert.equal((await h.call('GET','/session',{actor:'bob'})).value.user.role,'member');
 assert.equal((await h.call('GET','/drafts/'+d.id,{actor:'bob'})).status,404);
 assert.equal((await h.call('PATCH','/drafts/'+d.id,{actor:'bob',body:{title:'Changed'}})).status,404);
 assert.equal((await h.call('PATCH','/drafts/'+d.id,{actor:'alice',body:{title:'Edited'}})).value.post.title,'Edited');
 assert.equal((await h.call('POST','/drafts/'+d.id+'/submit',{actor:'alice'})).value.post.status,'pending');
 assert.equal((await h.call('PATCH','/drafts/'+d.id,{actor:'alice',body:{title:'Late edit'}})).status,409);
 assert.equal((await h.call('PATCH','/moderation/posts/'+d.id,{actor:'alice',body:{status:'published'}})).status,403);
 assert.equal((await h.call('GET','/session',{actor:'owner'})).value.user.role,'admin');
 assert.equal((await h.call('GET','/moderation/posts',{actor:'owner'})).value.items.length,1);
 assert.equal((await h.call('PATCH','/moderation/posts/'+d.id,{actor:'owner',body:{status:'published'}})).status,200);
 const pub=(await h.call('GET','/posts/'+d.slug)).value.post;
 assert.equal(pub.body,d.body);assert.equal(pub.author_name,'Alice');assert.equal(pub.author_id,undefined);assert.equal(pub.status,undefined);assert.equal(pub.viewer_vote,0);
 const audit=h.sqlite.prepare('SELECT event,before_status,after_status FROM blog_audit ORDER BY rowid').all();
 assert.deepEqual(audit.map(x=>[x.event,x.before_status,x.after_status]),[['author_transition','draft','pending'],['moderation','pending','published']]);
 assert.equal((await h.call('DELETE','/drafts/'+d.id,{actor:'alice'})).status,409);
});
test('one vote per account switches or clears atomically and never tallies private posts',async()=>{
 const h=harness(),d=await create(h);
 assert.equal((await h.call('PUT','/posts/'+d.id+'/vote',{actor:'alice',body:{value:1}})).status,404);
 const p=await publish(h),vote=(actor,value)=>h.call('PUT','/posts/'+p.id+'/vote',{actor,body:{value}});
 assert.deepEqual((await vote('alice',1)).value,{likes:1,dislikes:0,value:1});
 assert.deepEqual((await vote('alice',-1)).value,{likes:0,dislikes:1,value:-1});
 assert.deepEqual((await vote('bob',1)).value,{likes:1,dislikes:1,value:1});
 assert.equal((await h.call('GET','/posts/'+p.slug,{actor:'alice'})).value.post.viewer_vote,-1);
 assert.equal((await h.call('GET','/posts/'+p.slug)).value.post.viewer_vote,0);
 assert.deepEqual((await vote('alice',0)).value,{likes:1,dislikes:0,value:0});
 assert.equal((await vote('alice','1')).status,400);
 assert.equal(h.sqlite.prepare('SELECT count(*) AS n FROM blog_votes').get().n,1);
});
test('comments are moderated and replies enforce exactly one visible level on the same post',async()=>{
 const h=harness(),p=await publish(h),post2=await publish(h);
 const add=(on,body,parent_id)=>h.call('POST','/posts/'+on.id+'/comments',{actor:'bob',body:{body,parent_id}});
 const mod=(id,status)=>h.call('PATCH','/moderation/comments/'+id,{actor:'owner',body:{status}});
 const view=p=>h.call('GET','/posts/'+p.id+'/comments');
 const parent=(await add(p,'Hello')).value.comment;
 assert.equal(parent.status,'pending');assert.deepEqual((await view(p)).value.items,[]);
 assert.equal((await add(p,'Pending cannot receive replies',parent.id)).status,409);
 assert.equal((await mod(parent.id,'visible')).status,200);
 assert.equal((await add(post2,'Cross post',parent.id)).status,409);
 const child=(await add(p,'One reply',parent.id)).value.comment;
 assert.equal((await mod(child.id,'visible')).status,200);
 assert.equal((await add(p,'Too deep',child.id)).status,409);
 assert.deepEqual((await view(p)).value.items.map(x=>x.id).sort(),[parent.id,child.id].sort());
 assert.equal((await mod(parent.id,'hidden')).status,200);
 assert.deepEqual((await view(p)).value.items,[]);
 assert.throws(()=>h.sqlite.prepare("INSERT INTO blog_comments(id,post_id,author_id,parent_id,body) VALUES('bad',?,?,?,'bad')").run(p.id,h.sqlite.prepare('SELECT author_id FROM blog_posts WHERE id=?').get(p.id).author_id,child.id),/top-level/);
});
test('opaque cursor pagination, adapter capability and attachment ownership and role are enforced',async()=>{
 const h=harness();await publish(h);await publish(h);
 const one=await h.call('GET','/posts?limit=1');assert.equal(one.value.items.length,1);assert.ok(one.value.next);
 const two=await h.call('GET','/posts?limit=1&cursor='+encodeURIComponent(one.value.next));
 assert.equal(two.value.items.length,1);assert.notEqual(two.value.items[0].id,one.value.items[0].id);
 assert.equal((await h.call('GET','/posts?cursor=bad')).status,400);
 const p=await create(h), seen=[];
 const caps={enabled:true,allowed_types:['image/webp'],photo_max_bytes:5000000,max_files:3};
 const attachments={capabilities:(env,actor)=>actor?caps:{},
  async list(env,id,{visibility}){return [{id,visibility}];},
  async handle(req,env,ctx,params){seen.push(params);return Response.json({ok:true});}
 };
 assert.equal((await h.call('GET','/session',{actor:'alice',attachments})).value.capabilities.attachments.photo_max_bytes,5000000);
 assert.equal((await h.call('POST','/drafts/'+p.id+'/attachments',{actor:'bob',body:{},attachments})).status,404);
 assert.equal((await h.call('POST','/drafts/'+p.id+'/attachments',{actor:'alice',body:{},attachments})).status,200);
 const id=crypto.randomUUID();
 assert.equal((await h.call('PUT','/drafts/'+p.id+'/attachments/'+id+'/parts/0',{actor:'alice',attachments})).status,200);
 assert.equal((await h.call('PATCH','/moderation/attachments/'+id,{actor:'bob',body:{status:'approved'},attachments})).status,403);
 assert.equal((await h.call('PATCH','/moderation/attachments/'+id,{actor:'owner',body:{status:'approved'},attachments})).status,200);
 assert.deepEqual(seen.map(x=>[x.kind,x.actor.role,x.part??null]),[['start','member',null],['part','member',0],['moderate','admin',null]]);
 assert.deepEqual((await h.call('GET','/drafts/'+p.id,{actor:'alice',attachments})).value.post.attachments,[{id:p.id,visibility:'owner'}]);
});

test('all API paths have an IP budget, and verified read budgets follow identity across sessions',async()=>{
 const h=harness(),seen=[];
 const blocked={limit:async({key})=>{seen.push(key);return {success:false};}};
 const failingDb={prepare(){assert.fail('D1 must not run when edge budget is denied');}};
 const overrides={BLOG_API_IP_LIMITER:blocked,DB:failingDb};
 assert.equal((await h.call('GET','/posts',{overrides})).status,429);
 assert.equal((await h.call('OPTIONS','/posts',{overrides})).status,429);
 assert.equal((await h.call('POST','/drafts',{actor:'alice',body:{},overrides})).status,429);
 assert.equal(h.authCalls(),0);
 assert.equal(new Set(seen).size,1);
 assert.equal((await h.call('GET','/posts',{headers:{'CF-Connecting-IP':''},overrides})).status,503);
 const denied={BLOG_READ_LIMITER:blocked};
 assert.equal((await h.call('GET','/session',{actor:'alice',overrides:denied})).status,429);
 assert.equal((await h.call('GET','/session',{actor:'alice',headers:{'CF-Connecting-IP':'203.0.113.9'},overrides:denied})).status,429);
 assert.equal(seen.at(-1),seen.at(-2));
 assert.notEqual(seen[0],seen.at(-1));
 assert.equal((await h.call('GET','/posts',{overrides:denied})).status,200);
});
test('concurrent identical create, submit, publish and comment requests have no duplicate effect',async()=>{
 const h=harness(),body={title:'Distinct fixture',body:'Plain post'},actor='alice';
 const same=fn=>Promise.all([fn(),fn()]);
 const drafts=await same(()=>h.call('POST','/drafts',{actor,body}));
 assert.deepEqual(drafts.map(r=>r.status).sort(),[200,201]);
 const p=drafts[0].value.post;
 assert.equal(p.id,drafts[1].value.post.id);
 assert.equal(h.sqlite.prepare('SELECT count(*) n FROM blog_posts').get().n,1);
 const submits=await same(()=>h.call('POST','/drafts/'+p.id+'/submit',{actor}));
 assert.deepEqual(submits.map(r=>r.status),[200,200]);
 const publishes=await same(()=>h.call('PATCH','/moderation/posts/'+p.id,{actor:'owner',body:{status:'published'}}));
 assert.deepEqual(publishes.map(r=>r.status),[200,200]);
 assert.equal(h.sqlite.prepare('SELECT count(*) n FROM blog_audit').get().n,2);
 const comments=await same(()=>h.call('POST','/posts/'+p.id+'/comments',{actor,body:{body:'One duplicate-safe comment'}}));
 assert.deepEqual(comments.map(r=>r.status).sort(),[200,201]);
 assert.equal(comments[0].value.comment.id,comments[1].value.comment.id);
 assert.equal(h.sqlite.prepare('SELECT count(*) n FROM blog_comments').get().n,1);
});

test('owner draft optimistic locking rejects stale edits and submission, without duplicate revisions',async()=>{
 const h=harness(),p=await create(h),actor='alice',path='/drafts/'+p.id;
 const edit=(title,revision)=>h.call('PATCH',path,{actor,body:{title,revision}});
 const first=await edit('New title',p.revision);
 assert.equal(first.status,200);assert.equal(first.value.post.revision,p.revision+1);
 assert.equal((await edit('Another tab',p.revision)).status,409);
 const same=await edit('New title',p.revision);
 assert.equal(same.status,200);assert.equal(same.value.post.revision,p.revision+1);
 assert.equal((await h.call('POST',path+'/submit',{actor,body:{revision:p.revision}})).status,409);
 const good=await h.call('POST',path+'/submit',{actor,body:{revision:first.value.post.revision}});
 assert.equal(good.value.post.revision,first.value.post.revision+1);
});

test('published list previews include meaningful public prose without disclosing full body or private drafts',async()=>{
 const h=harness(),body='Explain how a request cache works. '+ 'Set a TTL and choose a cache key carefully. '.repeat(20)+' PRIVATE_TAIL_SENTINEL';
 const r=await h.call('POST','/drafts',{actor:'alice',body:{title:'Request cache walkthrough',excerpt:'Cache primer.',body}});
 assert.equal(r.status,201);const d=r.value.post;
 const privateDraft=await h.call('POST','/drafts',{actor:'alice',body:{title:'Private draft',excerpt:'Private summary',body:'PRIVATE_DRAFT_SENTINEL'}});
 assert.equal(privateDraft.status,201);
 await h.call('POST','/drafts/'+d.id+'/submit',{actor:'alice'});
 await h.call('PATCH','/moderation/posts/'+d.id,{actor:'owner',body:{status:'published'}});
 const list=await h.call('GET','/posts');
 assert.equal(list.status,200);assert.equal(list.value.items.length,1);
 const item=list.value.items[0];
 assert.match(item.preview,/^Cache primer\. Explain how a request cache works\./);
 assert.ok(item.preview.length>180&&item.preview.length<=460);
 assert.equal(item.preview_source,undefined);assert.equal(item.body,undefined);
 assert.doesNotMatch(JSON.stringify(list.value),/PRIVATE_DRAFT_SENTINEL|PRIVATE_TAIL_SENTINEL/);
 assert.ok(item.published_at);
});

test('owner published-photo backfill: exact route, original bytes, audit, no article edits, private until approval',async()=>{
 const h=harness(),db=h.sqlite;
 for(const m of ['0003_blog_attachments.sql','0007_blog_upload_request_key.sql','0010_blog_photo_alt.sql','0011_blog_cover_backfill_guard.sql'])db.exec(readFileSync(new URL('./migrations/'+m,import.meta.url),'utf8'));
 const objects=new Map();let uploadLimits=0;
 Object.assign(h.env,{BLOG_MEDIA_ENABLED:'true',BLOG_MEDIA:{async put(k,b){objects.set(k,b.slice().buffer)},async get(k){return objects.get(k)},async delete(k){objects.delete(k)}},BLOG_UPLOAD_LIMITER:{async limit(){uploadLimits++;return {success:true}}}});
 const photo=readFileSync(new URL('./test-photo.webp',import.meta.url));
 const post=await publish(h), other=await publish(h), auditFail=await publish(h), draft=await create(h);
 const orig=db.prepare('SELECT * FROM blog_posts WHERE id=?').get(post.id);
 const path='/moderation/posts/'+post.id+'/cover-backfill';
 const body={name:'diagram.webp',mime:'image/webp',size:photo.length,photo:true,request_key:crypto.randomUUID(),alt_text:'A three-step diagram'};
 const call=(method,path,actor='owner',body)=>h.call(method,path,{actor,body,attachments:adapter});
 assert.equal((await call('POST',path,'alice',body)).status,403);
 assert.equal((await h.call('POST',path,{actor:'owner',body,origin:'https://wrong.test',attachments:adapter})).status,403);
 assert.equal((await call('POST','/moderation/posts/'+draft.id+'/cover-backfill','owner',body)).status,409);
 assert.equal((await call('POST',path,'owner',{...body,photo:false})).status,400);
 assert.equal((await call('POST',path,'owner',{...body,alt_text:'a'.repeat(301)})).status,400);
 const open=await call('POST',path,'owner',body);assert.equal(open.status,201,JSON.stringify(open.value));const aid=open.value.attachment_id;
 assert.equal((await call('POST',path,'owner',body)).value.attachment_id,aid);
 assert.equal((await call('POST',path,'owner',{...body,alt_text:'Different'})).status,409);
 assert.equal((await call('POST',path,'owner',{...body,request_key:crypto.randomUUID()})).status,409);
 assert.equal((await call('POST',path+'/'+aid+'/complete','owner',{})).status,409);
 assert.equal((await call('POST','/moderation/posts/'+other.id+'/cover-backfill/'+aid+'/complete','owner',{})).status,404);
 const put=async(bytes)=>serveBlog(new Request(host+'/blog/api'+path+'/'+aid+'/parts/0',{method:'PUT',headers:{Authorization:'Bearer owner',Origin:production,'CF-Connecting-IP':'203.0.113.8','Content-Type':'application/octet-stream'},body:bytes}),h.env,{},{attachments:adapter});
 assert.equal((await put(new Uint8Array(photo.length))).status,415);
 assert.equal((await put(photo)).status,200);
 assert.equal((await call('POST',path+'/'+aid+'/complete','owner',{})).status,200);
 assert.equal((await call('POST','/moderation/attachments/'+aid,'owner',{status:'approved'})).status,409);
 assert.throws(()=>db.prepare("UPDATE blog_uploads SET status='approved' WHERE id=?").run(aid),/Dedicated published cover approval required/);
 assert.equal((await call('GET','/attachments/'+aid,'alice')).status,404);
 assert.deepEqual(await adapter.covers(h.env,[post.id]),[]);
 assert.deepEqual((await call('GET','/drafts/'+post.id,'alice')).value.post.attachments,[]);
 const queue=await call('GET','/moderation/attachments','owner');
 assert.equal(queue.value.items.find(x=>x.id===aid).backfill,true);
 assert.equal(queue.value.items.find(x=>x.id===aid).post_id,post.id);
 h.env.BLOG_OWNER_EMAILS='owner@example.test,bob@example.test';
 assert.equal((await call('POST',path+'/'+aid+'/approve','bob',{})).status,404);
 assert.equal((await call('POST',path+'/'+aid+'/approve','alice',{})).status,403);
 assert.equal((await call('POST',path+'/'+aid+'/approve','owner',{})).status,200);
 assert.equal((await call('GET','/attachments/'+aid,'alice')).status,200);
 assert.equal((await adapter.covers(h.env,[post.id]))[0].alt_text,body.alt_text);
 assert.deepEqual(db.prepare('SELECT * FROM blog_posts WHERE id=?').get(post.id),orig);
 assert.deepEqual(db.prepare("SELECT event FROM blog_audit WHERE target_id=? ORDER BY rowid").all(aid).map(r=>r.event),['cover_backfill_reserved','cover_backfill_completed','cover_backfill_approved']);
 assert.equal((await call('POST',path+'/'+aid+'/approve','owner',{})).status,409);
 assert.equal((await call('POST',path,'owner',body)).status,409);
 assert.ok(uploadLimits>0);
 db.exec("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON blog_audit WHEN NEW.event='cover_backfill_reserved' BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
 assert.equal((await call('POST','/moderation/posts/'+auditFail.id+'/cover-backfill','owner',{...body,request_key:crypto.randomUUID()})).status,503);
 assert.equal(db.prepare('SELECT count(*) n FROM blog_uploads WHERE post_id=?').get(auditFail.id).n,0);
 db.exec('DROP TRIGGER synthetic_audit_failure');
 const open2=await call('POST','/moderation/posts/'+other.id+'/cover-backfill','owner',{...body,request_key:crypto.randomUUID()});assert.equal(open2.status,201);
 // Archived post can no longer accept part, complete, approval or public read.
 db.prepare("UPDATE blog_posts SET status='archived' WHERE id=?").run(other.id);
 assert.equal((await call('POST','/moderation/posts/'+other.id+'/cover-backfill/'+open2.value.attachment_id+'/complete','owner',{})).status,404);
 assert.equal((await call('POST','/moderation/posts/'+other.id+'/cover-backfill/'+open2.value.attachment_id+'/approve','owner',{})).status,404);
});

test('separate extra verified owner grants public moderation only on exact staging configuration and origin',async()=>{
 const h=harness(),stage='https://staging.vedzora.com',s={BLOG_PUBLIC_ORIGIN:stage,BLOG_FIREBASE_PROJECT_ID:'vedzora-staging',BLOG_ADDITIONAL_OWNER_EMAIL:'Alice@EXAMPLE.TEST'};
 const get=(actor,requestHost=stage,overrides=s,headers={})=>h.call('GET','/session',{actor,requestHost,overrides,headers});
 assert.equal((await get('alice')).value.user.role,'admin');
 assert.equal((await get('bob')).value.user.role,'member');
 assert.equal((await get('owner')).value.user.role,'admin');
 assert.equal((await get(null)).value.user,null);
 assert.equal((await get('unverified')).value.user,null);
 assert.equal((await get('replay')).value.user,null);
 for(const overrides of [{...s,BLOG_PUBLIC_ORIGIN:production},{...s,BLOG_FIREBASE_PROJECT_ID:'vedzora'},{...s,BLOG_FIREBASE_PROJECT_ID:'vedzora-staging-other'},{...s,BLOG_ADDITIONAL_OWNER_EMAIL:''},{...s,BLOG_ADDITIONAL_OWNER_EMAIL:'alice@example.test,bob@example.test'},{...s,BLOG_ADDITIONAL_OWNER_EMAIL:'alice@example.test bob@example.test'}]){
  assert.equal((await get('alice',stage,overrides)).value.user.role,'member');
  assert.equal((await get('owner',stage,overrides)).value.user.role,'admin');
 }
 for(const target of [production,host,'https://admin-staging.vedzora.com','https://testing.vedzora.com','https://staging.vedzora.com.evil.test','http://staging.vedzora.com']){
  assert.equal((await get('alice',target,s,{'X-Forwarded-Host':'staging.vedzora.com'})).value.user.role,'member');
 }
 assert.equal((await h.call('GET','/moderation/posts',{actor:'alice',requestHost:stage,overrides:s})).status,200);
 assert.equal((await h.call('GET','/moderation/posts',{actor:'bob',requestHost:stage,overrides:s})).status,403);
 assert.equal((await h.call('GET','/moderation/posts',{actor:'alice',requestHost:production,overrides:s})).status,403);
 assert.equal(h.env.BLOG_OWNER_EMAILS,'owner@example.test');
});
