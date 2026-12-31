import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {serveBlog} from './blog-api.mjs';
import {blogAttachments} from './blog-attachments.mjs';
import {partKey} from './blog-uploads.mjs';

const photo=readFileSync(new URL('./test-photo.webp',import.meta.url));
const files=['0002_blog.sql','0003_blog_attachments.sql','0005_blog_draft_revision.sql','0007_blog_upload_request_key.sql','0010_blog_photo_alt.sql'];
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const date='2026-01-01 00:00:00';
const ip='203.0.113.8';
function counter(max){
 const calls=new Map();
 return {calls,max,count(){return [...calls.values()].reduce((a,b)=>a+b,0);},async limit({key}){
  assert.match(key,/^[0-9a-f]{64}$/);
  const n=(calls.get(key)||0)+1;calls.set(key,n);return {success:n<=max};
 }};
}
function fixture(){
 const db=new DatabaseSync(':memory:');
 for(const name of files)db.exec(readFileSync(new URL('./migrations/'+name,import.meta.url),'utf8'));
 const owner=id(1),media=new Map(),general=counter(120),covers=counter(150);
 let dbReads=0,kvReads=0,authReads=0;
 db.prepare('INSERT INTO blog_accounts(id,issuer,subject,display_name) VALUES(?,?,?,?)').run(owner,'https://identity.example.test','synthetic','Synthetic');
 const env={BLOG_ENABLED:'on',BLOG_MEDIA_ENABLED:'true',BLOG_PUBLIC_ORIGIN:'https://example.test',
  BLOG_API_IP_LIMITER:general,BLOG_COVER_IP_LIMITER:covers,BLOG_AUTH_ISSUER:'https://identity.example.test',
  BLOG_SIGN_IN_URL:'https://identity.example.test/sign-in',BLOG_AUTH:{async fetch(){authReads++;return new Response(null,{status:401});}},
  DB:{prepare(q){dbReads++;return {bind(...args){const st=db.prepare(q);return {first:()=>st.get(...args),all:()=>({results:st.all(...args)}),run:()=>({meta:{changes:st.run(...args).changes}})};}};}},
  BLOG_MEDIA:{async get(key){kvReads++;return media.get(key);}}};
 function post(n,status='published'){
  const p=id(n+100),slug='fixture-'+n;
  db.prepare('INSERT INTO blog_posts(id,author_id,slug,title,body,status,published_at) VALUES(?,?,?,?,?,?,?)').run(p,owner,slug,'Fixture '+n,'Original synthetic body',status,date);
  return p;
 }
 function attach(n,p,{status='approved',isPhoto=true,bytes=photo,created=date}={}){
  const aid=id(n+10000),mime=isPhoto?'image/webp':'text/plain',name=isPhoto?'fixture.webp':'fixture.txt';
  db.prepare('INSERT INTO blog_uploads(id,post_id,uploader_id,name,mime,byte_length,photo,parts,status,created_at,alt_text) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(aid,p,owner,name,mime,bytes.length,Number(isPhoto),1,status,created,isPhoto?'Synthetic diagram':null);
  db.prepare('INSERT INTO blog_upload_parts(upload_id,part,byte_length,stored) VALUES(?,?,?,?)').run(aid,0,bytes.length,1);
  media.set(partKey(aid,0),Uint8Array.from(bytes).buffer);
  return aid;
 }
 async function call(path,{method='GET',headers={},overrides={}}={}){
  return serveBlog(new Request('https://example.test/blog/api'+path,{method,headers:{'CF-Connecting-IP':ip,...headers}}),{...env,...overrides},{},{attachments:blogAttachments});
 }
 return {db,env,media,general,covers,post,attach,call,counts:()=>({dbReads,kvReads,authReads})};
}
async function allListings(f){
 let cursor=null;const out=[];let pages=0;
 do{
  const r=await f.call('/posts?limit=15'+(cursor?'&cursor='+encodeURIComponent(cursor):''));
  assert.equal(r.status,200);const v=await r.json();out.push(...v.items);cursor=v.next;pages++;
 }while(cursor);
 return {out,pages};
}
async function verifyPhoto(r){
 assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/webp');
 assert.equal(r.headers.get('cache-control'),'private, no-store');
 assert.equal(r.headers.get('content-length'),String(photo.length));
 assert.deepEqual(Buffer.from(await r.arrayBuffer()),photo);
}
test('114-cover public cursor listing stays on independent 120+150 limits with actual SQLite/KV adapter',async()=>{
 const f=fixture();try{
  for(let n=1;n<=114;n++)f.attach(n,f.post(n));
  const {out,pages}=await allListings(f);assert.equal(pages,8);assert.equal(out.length,114);
  assert.equal(new Set(out.map(x=>x.id)).size,114);assert.equal(new Set(out.map(x=>x.cover.id)).size,114);
  for(const item of out)await verifyPhoto(await f.call('/cover-images/'+item.cover.id));
  assert.equal(f.general.count(),8);assert.equal(f.covers.count(),114);assert.equal(f.counts().kvReads,114);
  assert.equal(f.counts().authReads,0);
  // Source and original general attachment route remain independently bounded.
  for(let i=8;i<120;i++)assert.equal((await f.call('/posts?limit=1')).status,200);
  const before=f.counts();assert.equal((await f.call('/attachments/'+out[0].cover.id)).status,429);
  assert.deepEqual(f.counts(),before);
  await verifyPhoto(await f.call('/cover-images/'+out[0].cover.id));assert.equal(f.covers.count(),115);
  for(let i=115;i<150;i++)await verifyPhoto(await f.call('/cover-images/'+out[i%114].cover.id));
  const denied=f.counts();assert.equal((await f.call('/cover-images/'+out[0].cover.id)).status,429);
  assert.deepEqual(f.counts(),denied);assert.equal(f.general.count(),121);assert.equal(f.covers.count(),151);
 }finally{f.db.close();}
});
test('original attachment route reproduces shared-budget exhaustion after 112 covers and eight listing pages',async()=>{
 const f=fixture();try{
  for(let n=1;n<=114;n++)f.attach(n,f.post(n));
  const {out,pages}=await allListings(f);assert.equal(pages,8);let ok=0,fail=0;
  for(const item of out){let r=await f.call('/attachments/'+item.cover.id);if(r.ok){await verifyPhoto(r);ok++;}else{assert.equal(r.status,429);fail++;}}
  assert.equal(ok,112);assert.equal(fail,2);assert.equal(f.general.count(),122);assert.equal(f.covers.count(),0);
 }finally{f.db.close();}
});
test('cover selects only the current approved public WebP; draft, archived, non-cover and TXT denied without a KV read',async()=>{
 const f=fixture();try{
  const p=f.post(1),first=f.attach(1,p),second=f.attach(2,p),source=f.attach(3,p,{isPhoto:false,bytes:Buffer.from('text')});
  const draft=f.attach(4,f.post(2,'draft')),archive=f.attach(5,f.post(3,'archived'));
  const pending=f.attach(6,p,{status:'pending'}),rejected=f.attach(7,p,{status:'rejected'}),deleting=f.attach(8,p,{status:'deleting'}),removed=f.attach(9,p,{status:'removed'});
  for(const a of [second,source,draft,archive,pending,rejected,deleting,removed,id(999999)]){
   const before=f.counts().kvReads,r=await f.call('/cover-images/'+a,{headers:{Authorization:'Bearer synthetic-no-owner-token'}});assert.equal(r.status,404);assert.equal(f.counts().kvReads,before);
  }
  assert.equal(f.counts().authReads,0);
  await verifyPhoto(await f.call('/cover-images/'+first,{headers:{Authorization:'Bearer synthetic-no-owner-token',Range:'bytes=0-5'}}));
  assert.equal(f.counts().authReads,0);
  // Original authorized public routes continue to serve the source and secondary photos.
  const old=await f.call('/attachments/'+source);assert.equal(old.status,200);assert.equal(old.headers.get('content-type'),'application/octet-stream');assert.equal(await old.text(),'text');
  await verifyPhoto(await f.call('/attachments/'+second));
  f.db.prepare("UPDATE blog_uploads SET status='removed' WHERE id=?").run(first);
  assert.equal((await f.call('/cover-images/'+first)).status,404);await verifyPhoto(await f.call('/cover-images/'+second));
  f.db.prepare("UPDATE blog_posts SET status='archived' WHERE id=?").run(p);assert.equal((await f.call('/cover-images/'+second)).status,404);
 }finally{f.db.close();}
});
test('missing binding/IP fails closed before storage; malformed and mutating route use unchanged general budget; KV errors return 503',async()=>{
 const f=fixture();try{
  const a=f.attach(1,f.post(1));let pre=f.counts();
  assert.equal((await f.call('/cover-images/'+a,{overrides:{BLOG_COVER_IP_LIMITER:undefined}})).status,503);
  assert.equal((await f.call('/cover-images/'+a,{headers:{'CF-Connecting-IP':''}})).status,503);
  assert.deepEqual(f.counts(),pre);
  assert.equal((await f.call('/cover-images/not-a-uuid')).status,404);
  assert.equal((await f.call('/cover-images/'+a,{method:'POST'})).status,403);
  assert.equal(f.general.count(),2);assert.equal(f.covers.count(),0);
  f.media.delete(partKey(a,0));
  const missing=await f.call('/cover-images/'+a);assert.equal(missing.status,503);assert.equal(missing.headers.get('cache-control'),'no-store');
  f.media.set(partKey(a,0),Uint8Array.from([1,2]).buffer);assert.equal((await f.call('/cover-images/'+a)).status,503);
  assert.equal((await f.call('/cover-images/'+a,{overrides:{BLOG_MEDIA_ENABLED:'false'}})).status,503);
 }finally{f.db.close();}
});

test('151 distinct covers remain bounded without consuming listing budget; new IP gets separate counter',async()=>{
 const f=fixture();try{
  for(let n=1;n<=151;n++)f.attach(n,f.post(n));
  const {out,pages}=await allListings(f);assert.equal(pages,11);assert.equal(out.length,151);
  for(let n=0;n<150;n++)await verifyPhoto(await f.call('/cover-images/'+out[n].cover.id));
  const before=f.counts();assert.equal((await f.call('/cover-images/'+out[150].cover.id)).status,429);assert.deepEqual(f.counts(),before);
  assert.equal(f.general.count(),11);assert.equal(f.covers.count(),151);
  await verifyPhoto(await f.call('/cover-images/'+out[150].cover.id,{headers:{'CF-Connecting-IP':'203.0.113.9'}}));
  assert.equal(f.covers.calls.size,2);
  assert.equal((await f.call('/posts?limit=1')).status,200);assert.equal(f.general.count(),12);
 }finally{f.db.close();}
});

test('cover keys isolate project origin and invalid config fails closed',async()=>{
 const f=fixture();try{
  const a=f.attach(1,f.post(1));
  await verifyPhoto(await f.call('/cover-images/'+a));
  const old=[...f.covers.calls.keys()][0];
  await verifyPhoto(await f.call('/cover-images/'+a,{overrides:{BLOG_PUBLIC_ORIGIN:'https://another-approved-origin.example.test'}}));
  const keys=[...f.covers.calls.keys()];
  assert.equal(keys.length,2);assert.notEqual(keys[1],old);
  const before=f.counts();
  assert.equal((await f.call('/cover-images/'+a,{overrides:{BLOG_PUBLIC_ORIGIN:'http://localhost:3001'}})).status,503);
  assert.deepEqual(f.counts(),before);
  assert.equal(f.general.count(),0);
 }finally{f.db.close();}
});
