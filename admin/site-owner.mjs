import {adminAuth,adminIdentity,adminOrigin,sameAdminMutation,adminJson} from './site-auth.mjs';
import {schema,initialSiteContent,validateSiteContent} from './site-content.mjs';
import {serveBlog} from './blog-api.mjs';
import {blogAttachments} from './blog-attachments.mjs';
import {emailAuthIssuer} from './blog-email-auth.mjs';
import {ownerShell} from './site-owner-shell.mjs';
import {renderManagedRoute} from '../src/site-render.mjs';
const p=(env,q,...args)=>env.DB.prepare(q).bind(...args);
const first=(env,q,...args)=>p(env,q,...args).first();
const all=async(env,q,...args)=>(await p(env,q,...args).all()).results;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
async function body(req,max=100000){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')??''))fail(415,'Use JSON.');
 const reader=req.body?.getReader();if(!reader)fail(400,'Request body required.');
 let size=0,out='';const decoder=new TextDecoder('utf-8',{fatal:true});
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();fail(413,'Request too large.');}out+=decoder.decode(value,{stream:true});}
 const data=JSON.parse(out+decoder.decode());if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'Invalid request.');return data;
 }catch(e){if(e?.status)throw e;fail(400,'Invalid request.');}
}
const parseModel=s=>validateSiteContent(JSON.parse(s));
export async function readPublished(env){
 const row=await first(env,'SELECT published,published_revision FROM site_content_state WHERE id=1');
 return row?.published?{content:parseModel(row.published),revision:row.published_revision}:null;
}
async function state(env){
 const row=await first(env,'SELECT draft,published,revision,published_revision,changed_at FROM site_content_state WHERE id=1');
 return row?{draft:parseModel(row.draft),published:row.published?parseModel(row.published):null,revision:row.revision,publishedRevision:row.published_revision,changedAt:row.changed_at}:{draft:initialSiteContent(),published:null,revision:0,publishedRevision:null,changedAt:null};
}
const validRevision=r=>Number.isSafeInteger(r)&&r>=0;
function checkedModel(data){try{return validateSiteContent(data)}catch(e){fail(400,e.message)}}
async function mutate(env,actor,path,data){
 const expected=data.expectedRevision;
 if(!validRevision(expected))fail(400,'Reload the current revision.');
 const old=await state(env);
 if(old.revision!==expected)fail(409,'Content changed in another session. Reload before saving.');
 let draft,pub,publishedRevision,action;
 if(path==='/owner/api/draft'){
  draft=checkedModel(data.content);pub=old.published;publishedRevision=old.publishedRevision;action='save';
 }else if(path==='/owner/api/publish'){
  if(expected===0)fail(409,'Save the draft before publishing.');
  draft=old.draft;pub=draft;publishedRevision=expected+1;action='publish';
 }else if(path==='/owner/api/rollback'){
  if(!validRevision(data.publishedRevision)||data.publishedRevision<1)fail(400,'Choose a published revision.');
  const snap=await first(env,"SELECT published FROM site_content_history WHERE revision=? AND published_revision=revision AND action IN ('publish','rollback')",data.publishedRevision);
  if(!snap?.published)fail(404,'Published revision not found.');
  draft=parseModel(snap.published);pub=draft;publishedRevision=expected+1;action='rollback';
 }else fail(404,'Not found.');
 const rawDraft=JSON.stringify(draft),rawPub=pub?JSON.stringify(pub):null;
 // Optimistic compare-and-swap; audit trigger is atomic with the state update.
 const sql=expected===0
  ? 'INSERT INTO site_content_state(id,draft,published,revision,published_revision,actor,action) VALUES(1,?,?,1,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING revision'
  : 'UPDATE site_content_state SET draft=?,published=?,revision=revision+1,published_revision=?,actor=?,action=?,changed_at=CURRENT_TIMESTAMP WHERE id=1 AND revision=? RETURNING revision';
 const args=[rawDraft,rawPub,publishedRevision,actor.email,action,...(expected===0?[]:[expected])];
 const result=await first(env,sql,...args);
 if(!result)fail(409,'Content changed in another session. Reload before saving.');
 return await state(env);
}
const allowedAsset=/^\/(?:owner-assets\/(?:dashboard\.mjs|dashboard\.css|blog-moderation\.mjs|blog-api\.mjs|blog-format\.mjs)|(?:studio|liquid-glass|pet|pointer-motion|community|service-finder)\.css|assets\/[a-zA-Z0-9_.-]+\.(?:png|webp|svg))$/;
function shellResponse(markup,extra={}){
 return new Response(markup,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests",...extra}});
}
const moderationPath=/^\/blog\/api\/moderation\/(posts|comments|attachments)(?:\/[0-9a-f-]{36}(?:\/view)?)?$/;
export async function serveSiteOwner(req,env,ctx,options={}){
 if(!adminOrigin(req,env))return adminJson({error:'Not found.'},404);
 const url=new URL(req.url),path=url.pathname,method=req.method;
 try{
  if(method==='GET'&&path==='/')return shellResponse(ownerShell);
  if(method==='GET'&&path==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain','X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'}});
  if(method==='GET'&&allowedAsset.test(path)){
   const res=await env.ASSETS.fetch(req);const headers=new Headers(res.headers);headers.set('X-Robots-Tag','noindex, nofollow');headers.set('Cache-Control','no-store');return new Response(res.body,{status:res.status,headers});
  }
  if(path.startsWith('/owner/auth/'))return adminAuth(req,env,options);
  const actor=await adminIdentity(req,env);
  if(!actor)return adminJson({error:'Sign in as the verified owner.'},401);
  if(method!=='GET'&&!sameAdminMutation(req,env))return adminJson({error:'Invalid origin.'},403);
  const limiter=method==='GET'?env.BLOG_READ_LIMITER:env.BLOG_WRITE_LIMITER;
  if(!limiter?.limit)return adminJson({error:'Owner access temporarily unavailable.'},503);
  const quota=await limiter.limit({key:'site-owner:'+actor.subject});if(!quota?.success)return adminJson({error:'Too many requests. Try again shortly.'},429);
  if(moderationPath.test(path)&&['GET','POST'].includes(method)){
   // The existing moderation API still performs independent owner role, rate, origin and ID checks.
   const auth={verify:async()=>adminJson(actor),fetch:async()=>adminJson(actor)};
   const res=await serveBlog(req,{...env,BLOG_PUBLIC_ORIGIN:env.SITE_ADMIN_ORIGIN,BLOG_SIGN_IN_URL:env.SITE_ADMIN_ORIGIN+'/',BLOG_AUTH:auth,BLOG_AUTH_ISSUER:emailAuthIssuer(env)},ctx,{attachments:blogAttachments});
   const headers=new Headers(res.headers);headers.set('X-Robots-Tag','noindex, nofollow');return new Response(res.body,{status:res.status,headers});
  }
  if(method==='GET'&&path==='/owner/api/session')return adminJson({owner:actor.email});
  if(method==='GET'&&path==='/owner/api/state')return adminJson({...await state(env),schema});
  if(method==='GET'&&path==='/owner/api/overview'){
   const counts=await Promise.all([
    first(env,"SELECT COUNT(*) AS total FROM blog_posts WHERE status='published'"),
    first(env,"SELECT COUNT(*) AS total FROM blog_posts WHERE status='pending'"),
    first(env,"SELECT COUNT(*) AS total FROM blog_comments WHERE status='pending'"),
    first(env,"SELECT COUNT(*) AS total FROM messages WHERE kind='inquiry' AND status='pending'"),
    first(env,"SELECT COUNT(*) AS total FROM messages WHERE kind='comment' AND status='pending'")
   ]);
   return adminJson({publishedPosts:counts[0].total,pendingArticles:counts[1].total,pendingBlogComments:counts[2].total,pendingInquiries:counts[3].total,pendingSiteComments:counts[4].total});
  }
  if(method==='GET'&&path==='/owner/api/history'){
   const items=await all(env,"SELECT revision,published_revision,action,actor,changed_at FROM site_content_history ORDER BY revision DESC LIMIT 100");
   return adminJson({items});
  }
  if(method==='GET'&&path==='/owner/api/inbox'){
   const items=await all(env,"SELECT id,kind,display_name,email,body,status,created_at FROM messages ORDER BY created_at DESC,id DESC LIMIT 100");
   return adminJson({items});
  }
  if(method==='GET'&&path==='/owner/preview'){
   const current=await state(env),route=url.searchParams.get('route')??'/';
   const result=renderManagedRoute(current.draft,route,{production:false,blogEnabled:true});
   if(!result||result.type!=='text/html')return adminJson({error:'Preview route not available.'},404);
   // Preview is deliberately scriptless; it cannot invoke real live services or mutate data.
   return shellResponse(result.body,{'Content-Security-Policy':"default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",'X-Frame-Options':'SAMEORIGIN'});
  }
  if(method==='POST'&&['/owner/api/draft','/owner/api/publish','/owner/api/rollback'].includes(path)){
   const data=await body(req);return adminJson(await mutate(env,actor,path,data));
  }
  if(method==='POST'&&path==='/owner/api/message'){
   const d=await body(req,2000);
   if(!uuid.test(d.id??'')||!['approved','hidden','pending'].includes(d.status))fail(400,'Invalid message action.');
   const q=await first(env,"SELECT kind FROM messages WHERE id=?",d.id);
   if(!q||q.kind==='inquiry'&&d.status==='approved')fail(404,'Message action not available.');
   await env.DB.batch([p(env,'UPDATE messages SET status=? WHERE id=?',d.status,d.id),p(env,'INSERT INTO activity(id,actor,action,target) VALUES(?,?,?,?)',crypto.randomUUID(),actor.email,'message_'+d.status,d.id)]);
   return adminJson({ok:true});
  }
  return adminJson({error:'Not found.'},404);
 }catch(e){const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<600?e.status:503;return adminJson({error:status===503?'Owner dashboard temporarily unavailable.':e.message},status);}
}
