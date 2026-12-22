import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {serveSiteOwner} from '../admin/site-owner.mjs';
import {serveManagedPublic} from '../admin/site-public.mjs';
const admin='https://admin-testing.vedzora.com',publicOrigin='https://testing.vedzora.com';
const owner='browser-fixture-owner@example.test',password='Mock browser fixture only',uid='browserFixtureOwner';
const root=path.resolve('dist'),db=new DatabaseSync(':memory:');
for(const name of fs.readdirSync('admin/migrations').filter(x=>x.endsWith('.sql')).sort())db.exec(fs.readFileSync('admin/migrations/'+name,'utf8'));
const rate={async limit(){return {success:true};}};
async function asset(request){
 const u=new URL(request.url),relative=decodeURIComponent(u.pathname).replace(/^\/+/,'');
 let file=path.resolve(root,relative||'index.html');
 if(u.pathname.endsWith('/'))file=path.join(root,relative,'index.html');
 if(file!==root&&!file.startsWith(root+path.sep))return new Response('Not found',{status:404});
 try{
  const stat=fs.statSync(file);
  if(stat.isDirectory())file=path.join(file,'index.html');
  const type=({'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'})[path.extname(file)]||'text/plain';
  return new Response(fs.readFileSync(file),{headers:{'Content-Type':type}});
 }catch{return new Response('Not found',{status:404});}
}
const env={
 SITE_ADMIN_ENABLED:'on',SITE_CONTENT_ENABLED:'on',SITE_ADMIN_ORIGIN:admin,BLOG_PUBLIC_ORIGIN:publicOrigin,BLOG_ENABLED:'on',BLOG_NATIVE_AUTH_ENABLED:'on',
 BLOG_FIREBASE_PROJECT_ID:'vedzora-testing-fixture',BLOG_FIREBASE_API_KEY:'AIza'+'a'.repeat(35),BLOG_OWNER_EMAILS:owner,
 BLOG_AUTH_LIMITER:rate,BLOG_LOGIN_LIMITER:rate,BLOG_API_IP_LIMITER:rate,BLOG_WRITE_LIMITER:rate,BLOG_READ_LIMITER:rate,BLOG_UPLOAD_LIMITER:rate,
 ASSETS:{fetch:asset},
 DB:{prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:db.prepare(sql).run(...args).changes}})};}};},async batch(stmts){db.exec('BEGIN');try{const result=[];for(const s of stmts)result.push(await s.run());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}}
};
async function provider(raw,init){
 const u=new URL(raw);assert.equal(u.origin,'https://identitytoolkit.googleapis.com');
 if(u.pathname.endsWith('accounts:signInWithPassword')){
  const b=JSON.parse(init.body);if(b.email!==owner||b.password!==password)return Response.json({error:{message:'INVALID_LOGIN_CREDENTIALS'}},{status:400});
  return Response.json({idToken:'fixture-token',localId:uid,email:owner});
 }
 if(u.pathname.endsWith('accounts:lookup'))return Response.json({users:[{localId:uid,email:owner,emailVerified:true}]});
 throw Error('Unexpected provider call');
}
async function start(port,origin,isAdmin){
 const server=http.createServer(async(msg,res)=>{
  try{
   const chunks=[];for await(const chunk of msg)chunks.push(chunk);
   const headers=new Headers();for(const [key,value] of Object.entries(msg.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join('; '):value);
   const local='http://'+msg.headers.host;if(headers.get('Origin')===local)headers.set('Origin',origin);
   headers.set('CF-Connecting-IP','203.0.113.12');
   const body=chunks.length?Buffer.concat(chunks):undefined;
   const request=new Request(origin+msg.url,{method:msg.method,headers,...(body?{body}:{})});
   let result=isAdmin?await serveSiteOwner(request,env,{}, {fetcher:provider}):await serveManagedPublic(request,env);
   if(!result)result=await asset(request);
   res.statusCode=result.status;for(const [key,value] of result.headers)if(key!=='set-cookie')res.setHeader(key,value);
   if(result.headers.getSetCookie().length)res.setHeader('Set-Cookie',result.headers.getSetCookie());
   res.end(Buffer.from(await result.arrayBuffer()));
  }catch(e){console.error(e.message);res.statusCode=500;res.end('Fixture error');}
 });
 await new Promise(resolve=>server.listen(port,'0.0.0.0',resolve));return server;
}
await start(8765,admin,true);await start(8766,publicOrigin,false);console.log('owner browser fixture listening');
