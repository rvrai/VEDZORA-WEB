import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { serveBlog, isBlogApi } from './blog-api.mjs';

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
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(sql);
 let authCalls=0;
 const env={BLOG_ENABLED:'on',BLOG_PUBLIC_ORIGIN:production,BLOG_AUTH_ISSUER:issuer,BLOG_SIGN_IN_URL:issuer+'/signin',
  BLOG_OWNER_EMAILS:'owner@example.test',
  BLOG_AUTH:{async fetch(req){
   authCalls++;
   assert.equal(req.url,'https://blog-auth.internal/verify');assert.equal(req.redirect,'error');
   const name=req.headers.get('Authorization')?.replace('Bearer ','')??req.headers.get('Cookie')?.replace('Session=','');
   const p=identities[name];return p?Response.json(p):new Response(null,{status:401});
  }},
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
 async function call(method,path,{actor,body,origin=method==='GET'?null:production,headers={},overrides={},attachments}={}){
  const hs={...headers,...(actor?{Authorization:'Bearer '+actor}:{}),...(origin?{Origin:origin}:{})};
  if(body!==undefined)hs['Content-Type']='application/json';
  const result=await serveBlog(new Request(host+'/blog/api'+path,{method,headers:hs,body:body===undefined?undefined:JSON.stringify(body)}),{...env,...overrides},{},{attachments});
  const value=result.headers.get('Content-Type')?.includes('application/json')?await result.json():null;
  return {result,value,status:result.status};
 }
 return {env,sqlite,call,authCalls:()=>authCalls};
}
async function create(h,actor='alice'){
 const r=await h.call('POST','/drafts',{actor,body:{title:'First <example>',excerpt:'A preview',body:'Example:\n<svg onload="test">\n\tconst x = 42;'}});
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
