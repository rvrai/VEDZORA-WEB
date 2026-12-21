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
 db.exec(readFileSync(new URL('./migrations/0003_blog_attachments.sql',import.meta.url),'utf8'));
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
 const open=await adapter.handle(request({name:'demo.webp',mime:'image/webp',size:photo.length,photo:true}),env,null,p('start',author));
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
 assert.equal((await adapter.list(env,id,{visibility:'public'})).length,1);
 assert.equal((await adapter.handle(request({status:'removed'}),env,null,p('moderate',moderator,params))).status,200);
 assert.equal((await adapter.handle(request({},false),env,null,p('download',null,params))).status,404);
});
test('rejects non-photo uploads by members and has no writes in disabled mode',async()=>{
 const {env,objects}=fixture(),template={name:'test.txt',mime:'text/plain',size:4,photo:false};
 assert.equal((await adapter.handle(request(template),env,null,p('start',author))).status,403);
 env.BLOG_MEDIA_ENABLED='false';
 assert.equal((await adapter.handle(request(template),env,null,p('start',moderator))).status,503);
 assert.equal(objects.size,0);
});

test('staging limiter has headroom for a full 100 MB upload',()=>{
 const conf=readFileSync(new URL('../wrangler.community.example.toml',import.meta.url),'utf8');
 const size=Number(conf.match(/name = "BLOG_WRITE_LIMITER"[^\[]+?limit = (\d+)/)?.[1]);
 assert.ok(size>=30,'20 parts plus reserve, complete and adjacent draft operations');
});
