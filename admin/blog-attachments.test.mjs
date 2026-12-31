import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {blogAttachments as adapter} from './blog-attachments.mjs';

const photo=readFileSync(new URL('./test-photo.webp',import.meta.url));
const id='6bd8fd45-6825-477e-afdc-640299d1ba8b',owner='95ff4be1-505a-4b76-af01-3a2383d8ba60', admin='4d8edf6d-6bac-4112-885f-eed6bd1afcdb';
const author={id:owner,role:'member'},moderator={id:admin,role:'admin'};
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE blog_posts(id TEXT PRIMARY KEY,author_id TEXT NOT NULL,status TEXT NOT NULL); CREATE TABLE blog_accounts(id TEXT PRIMARY KEY);");
 const schema=readFileSync(new URL('./migrations/0002_blog.sql',import.meta.url),'utf8');
 db.exec(schema.match(/CREATE TABLE IF NOT EXISTS blog_audit \([\s\S]*?\n\);/)[0]);
 db.exec(readFileSync(new URL('./migrations/0003_blog_attachments.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('./migrations/0007_blog_upload_request_key.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('./migrations/0010_blog_photo_alt.sql',import.meta.url),'utf8'));
 db.prepare('INSERT INTO blog_posts VALUES(?,?,?)').run(id,owner,'draft');
 for(const who of [owner,admin])db.prepare('INSERT INTO blog_accounts VALUES(?)').run(who);
 const objects=new Map();
 const env={BLOG_MEDIA_ENABLED:'true',BLOG_MEDIA:{
   async put(key,data){objects.set(key,data.slice().buffer);},async get(key){return objects.get(key);},async delete(key){objects.delete(key);}
 },DB:{
   prepare(sql){
    const stmt=db.prepare(sql);
    return {bind(...args){return {run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}}),first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)})};}};
   }
 }};
 return {env,db,objects};
}
const request = (value, raw=false) => new Request('https://vedzora.test/',{method:'POST',body:raw?value:JSON.stringify(value)});
const p=(kind,actor,extra={})=>({kind,actor,postId:id,...extra});
test('actual WebP passes but bytes never become public before both moderation and publication',async()=>{
 const {env,db}=fixture();
 const open=await adapter.handle(request({name:'demo.webp',mime:'image/webp',size:photo.length,photo:true,request_key:crypto.randomUUID(),alt_text:'Three boxes connected in order'}),env,null,p('start',author));
 assert.equal(open.status,201,await open.clone().text());
 const {attachment_id:aid}=await open.json();
 const params={attachmentId:aid,part:0};
 assert.equal((await adapter.handle(request(photo,true),env,null,p('part',moderator,params))).status,404);
 assert.equal((await adapter.handle(request(photo,true),env,null,p('part',author,params))).status,200);
 assert.equal((await adapter.handle(request({},false),env,null,p('complete',author,params))).status,200);
 assert.equal((await adapter.handle(request({},false),env,null,p('download',null,params))).status,404);
 assert.equal((await adapter.handle(request({status:'approved'}),env,null,p('moderate',moderator,params))).status,200);
 assert.equal((await adapter.handle(request({},false),env,null,p('download',null,params))).status,404);
 db.prepare("UPDATE blog_posts SET status='published' WHERE id=?").run(id);
 const dl=await adapter.handle(request({},false),env,null,p('download',null,params));
 assert.equal(dl.status,200);assert.equal(dl.headers.get('content-type'),'image/webp');
 assert.deepEqual(Buffer.from(await dl.arrayBuffer()),photo);
 assert.equal((await adapter.list(env,id,{visibility:'public'})).length,1);assert.equal((await adapter.list(env,id,{visibility:'public'}))[0].alt_text,'Three boxes connected in order');
 assert.equal((await adapter.handle(request({status:'removed'}),env,null,p('moderate',moderator,params))).status,200);
 assert.equal((await adapter.handle(request({},false),env,null,p('download',null,params))).status,404);
});
test('rejects non-photo uploads by members and has no writes in disabled mode',async()=>{
 const {env,objects}=fixture(),template={name:'test.txt',mime:'text/plain',size:4,photo:false,request_key:crypto.randomUUID()};
 assert.equal((await adapter.handle(request(template),env,null,p('start',author))).status,403);
 env.BLOG_MEDIA_ENABLED='false';
 assert.equal((await adapter.handle(request(template),env,null,p('start',moderator))).status,503);
 assert.equal(objects.size,0);
});

test('staging limiter has headroom for a full 100 MB upload',()=>{
 const conf=readFileSync(new URL('../wrangler.community.example.toml',import.meta.url),'utf8');
 const size=Number(conf.match(/name = "BLOG_UPLOAD_LIMITER"[^\[]+?limit = (\d+)/)?.[1]);
 assert.ok(size>=30,'20 parts plus reserve, complete and adjacent draft operations');
});

test('same upload request key reserves one slot under concurrent repeats',async()=>{
 const {env,db}=fixture(), input={name:'demo.webp',mime:'image/webp',size:photo.length,photo:true,request_key:crypto.randomUUID()};
 const run=(body)=>adapter.handle(request(body),env,null,p('start',author));
 const rows=await Promise.all([run(input),run(input)]);
 assert.equal(rows.filter(r=>r.status===201).length,1);
 assert.equal(rows.filter(r=>r.status===200).length,1);
 const result=await Promise.all(rows.map(r=>r.json()));assert.equal(result[0].attachment_id,result[1].attachment_id);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM blog_uploads').get().n,1);
 assert.equal((await run({...input,name:'different.webp'})).status,409);
});

test('owner can complete a full decimal 100 MB file in 20 bounded parts',async()=>{
 const {env,db}=fixture();
 db.prepare('UPDATE blog_posts SET author_id=? WHERE id=?').run(admin,id);
 const create=await adapter.handle(request({name:'admin-qa.txt',mime:'text/plain',size:100_000_000,photo:false,request_key:crypto.randomUUID()}),env,null,p('start',moderator));
 assert.equal(create.status,201);
 const {attachment_id:attachmentId,parts,part_size}=await create.json();
 assert.equal(parts,20);assert.equal(part_size,5_000_000);
 const bytes=new Uint8Array(part_size).fill(65);
 for(let part=0;part<parts;part++){
  const res=await adapter.handle(request(bytes,true),env,null,p('part',moderator,{attachmentId,part}));
  assert.equal(res.status,200);
 }
 const finish=await adapter.handle(request({}),env,null,p('complete',moderator,{attachmentId}));
 assert.equal(finish.status,200);assert.equal((await finish.json()).attachment.size,100_000_000);
 assert.equal((await adapter.handle(request({name:'too-large.txt',mime:'text/plain',size:100_000_001,photo:false,request_key:crypto.randomUUID()}),env,null,p('start',moderator))).status,413);
});

test('optional authored alt is bounded, stored only on photos, protected until publication approval and immutable per reservation key',async()=>{
 const {env,db}=fixture(),base={name:'diagram.webp',mime:'image/webp',size:photo.length,photo:true,request_key:crypto.randomUUID()};
 const start=(data,actor=author)=>adapter.handle(request(data),env,null,p('start',actor));
 for(const alt of [42,'a'.repeat(301),'line\ncontrol','   ']) assert.equal((await start({...base,alt_text:alt})).status,400);
 assert.equal((await start({name:'test.txt',mime:'text/plain',size:4,photo:false,request_key:crypto.randomUUID(),alt_text:'description'},moderator)).status,400);
 const desc='A three-step diagram: input, processing, output';
 const res=await start({...base,alt_text:desc});assert.equal(res.status,201,await res.clone().text());
 const a=(await res.json()).attachment_id;
 assert.equal(db.prepare('SELECT alt_text FROM blog_uploads WHERE id=?').get(a).alt_text,desc);
 assert.equal((await start({...base,alt_text:desc})).status,200);
 assert.equal((await start({...base,alt_text:'changed'})).status,409);
 assert.deepEqual(await adapter.list(env,id,{visibility:'public'}),[]);
 assert.deepEqual(await adapter.covers(env,[id]),[]);
 assert.equal((await adapter.list(env,id,{visibility:'owner',actor:author}))[0].alt_text,desc);
 assert.deepEqual(await adapter.list(env,id,{visibility:'owner',actor:{id:'another',role:'member'}}),[]);
});
