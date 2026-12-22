import { isBlogApi, serveBlog } from './blog-api.mjs';
import { defaults, validateContent } from '../content.mjs';
import { app } from './ui.mjs';
const json=(obj,status=200,extra={})=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store',...extra}});
const clean=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
async function body(req,max=48000){
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw Error('Use JSON.');
 const reader=req.body?.getReader(); if(!reader)throw Error('Missing body.');
 let bytes=0, raw='';const decoder=new TextDecoder();
 while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>max){await reader.cancel();throw Error('Body too large.');}raw+=decoder.decode(value,{stream:true});}
 return JSON.parse(raw+decoder.decode());
}
async function adminIdentity(ctx,env){
 if(!env.ADMIN_EMAILS||!ctx.access||!env.ACCESS_AUDIENCE||ctx.access.aud!==env.ACCESS_AUDIENCE)return null;
 const email=(await ctx.access.getIdentity())?.email?.trim().toLowerCase();
 return email&&env.ADMIN_EMAILS.split(',').map(e=>e.trim().toLowerCase()).includes(email)?email:null;
}
const prep=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
async function state(env){
 const r=await env.DB.prepare('SELECT draft,published,version FROM content_state WHERE id=1').first();
 return {draft:r?{...defaults,...JSON.parse(r.draft)}:defaults,published:r?.published?JSON.parse(r.published):null,version:r?.version??0};
}
const log=(env,actor,action,target)=>prep(env,'INSERT INTO activity(id,actor,action,target) VALUES (?,?,?,?)',crypto.randomUUID(),actor,action,target);
function page(asset){
 return new Response(asset==='js'?app.js:asset==='css'?app.css:app.html,{headers:{'Content-Type':asset==='js'?'text/javascript; charset=utf-8':asset==='css'?'text/css; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
}
function publicCors(req,env){
 const o=req.headers.get('Origin');
 return o&&o===env.PUBLIC_ORIGIN?{'Access-Control-Allow-Origin':o,'Vary':'Origin'}:{};
}
async function submission(req,env,path){
 const cors=publicCors(req,env);
 if(!cors['Access-Control-Allow-Origin']||env.PUBLIC_SUBMISSIONS!=='on'||!env.TURNSTILE_SECRET||!env.VISITOR_LIMITER)return json({error:'Use the direct email link.'},403,cors);
 const ip=req.headers.get('CF-Connecting-IP');
 if(!ip)return json({error:'Use the direct email link.'},403,cors);
 const limited=await env.VISITOR_LIMITER.limit({key:ip});
 if(!limited.success)return json({error:'Try again later.'},429,cors);
 let item;try{item=await body(req,7500);}catch{return json({error:'Invalid message.'},400,cors);}
 const token=clean(item?.token,2048), name=clean(item?.name,80), message=clean(item?.message,1600);
 const kind=path.endsWith('comments')?'comment':'inquiry';
 const email=kind==='inquiry'?clean(item?.email,150):null;
 if(!token||!name||message.length<8||kind==='inquiry'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:'Check the required fields.'},400,cors);
 const check=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token})});
 const valid=await check.json();
 if(!valid.success||valid.hostname!==new URL(env.PUBLIC_ORIGIN).hostname||valid.action!==kind)return json({error:'Verification required.'},403,cors);
 const status=kind==='comment'&&env.AUTO_PUBLISH_COMMENTS==='on'?'approved':'pending';
 await prep(env,'INSERT INTO messages(id,kind,display_name,email,body,status) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),kind,name,email,message,status).run();
 return json({status},201,cors);
}
async function handle(req,env,ctx){
 const url=new URL(req.url), p=url.pathname, method=req.method;
 if(isBlogApi(p))return serveBlog(req,env,ctx);
 const isAdmin=p==='/admin'||p.startsWith('/admin/');
 if(isAdmin){
  const by=await adminIdentity(ctx,env);if(!by)return json({error:'Not authorised.'},403);
  if(method==='GET'&&(p==='/admin'||p==='/admin/'))return page();
  if(method==='GET'&&p==='/admin/script.js')return page('js');
  if(method==='GET'&&p==='/admin/style.css')return page('css');
  if(method==='GET'&&p==='/admin/state')return json(await state(env));
  if(method==='GET'&&p==='/admin/messages')return json({items:(await env.DB.prepare('SELECT id,kind,display_name,email,body,status,created_at FROM messages ORDER BY created_at DESC LIMIT 70').all()).results});
  if(method==='GET'&&p==='/admin/activity')return json({items:(await env.DB.prepare('SELECT actor,action,target,created_at FROM activity ORDER BY created_at DESC LIMIT 70').all()).results});
  if(method!=='POST')return json({error:'Not found.'},404);
  if(req.headers.get('Origin')!==url.origin)return json({error:'Invalid origin.'},403);
  let data;try{data=await body(req);}catch{return json({error:'Invalid request.'},400);}
  if(p==='/admin/draft'||p==='/admin/publish'){
   try{data=validateContent(data);}catch(e){return json({error:e.message},400);}
   const asText=JSON.stringify(data);
   const publish=p.endsWith('/publish');
   const query=publish?'INSERT INTO content_state(id,draft,published,version) VALUES(1,?,?,1) ON CONFLICT(id) DO UPDATE SET draft=excluded.draft,published=excluded.published,version=content_state.version+1,updated_at=CURRENT_TIMESTAMP':'INSERT INTO content_state(id,draft) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET draft=excluded.draft,updated_at=CURRENT_TIMESTAMP';
   await env.DB.batch([prep(env,query,...(publish?[asText,asText]:[asText])),log(env,by,publish?'publish_snapshot':'save_draft','content')]);
   return json(await state(env));
  }
  if(p==='/admin/comment-status'&&['approved','hidden'].includes(data?.status)&&typeof data?.id==='string'&&/^[0-9a-f-]{36}$/i.test(data.id)){
   const allowed=await prep(env,'SELECT id FROM messages WHERE id=? AND kind=?',data.id,'comment').first();
   if(!allowed)return json({error:'Comment not found.'},404);
   await env.DB.batch([prep(env,"UPDATE messages SET status=? WHERE id=? AND kind='comment'",data.status,data.id),log(env,by,'comment_'+data.status,data.id)]);
   return json({ok:true});
  }
  return json({error:'Not found.'},404);
 }
 const cors=publicCors(req,env);
 if(method==='GET'&&p==='/public/snapshot'){
  const value=await state(env);
  return value.published?json(value.published,200,{'Cache-Control':'public, max-age=60',...cors}):json({error:'No published snapshot.'},404,cors);
 }
 if(method==='GET'&&p==='/public/comments'){
  const st=await state(env);
  if(!st.published?.sections.some(s=>s.id==='comments'&&s.enabled))return json({enabled:false,items:[]},200,cors);
  return json({enabled:true,items:(await env.DB.prepare("SELECT display_name,body,created_at FROM messages WHERE kind='comment' AND status='approved' ORDER BY created_at DESC LIMIT 30").all()).results},200,{'Cache-Control':'public, max-age=30',...cors});
 }
 if(p==='/public/comments'||p==='/public/inquiries'){
  if(method==='OPTIONS'&&cors['Access-Control-Allow-Origin'])return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}});
  if(method==='POST'){
   if(p.endsWith('comments')&&!(await state(env)).published?.sections.some(s=>s.id==='comments'&&s.enabled))return json({error:'Comments are closed.'},403,cors);
   return submission(req,env,p);
  }
 }
 return json({error:'Not found.'},404,cors);
}
export default {async fetch(req,env,ctx){try{return await handle(req,env,ctx);}catch{return json({error:'Temporarily unavailable. You can email rvr@vedzora.com directly.'},503);}}};
