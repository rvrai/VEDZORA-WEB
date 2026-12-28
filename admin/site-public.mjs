import {readPublished} from './site-owner.mjs';
import {initialSiteContent} from './site-content.mjs';
import {renderManagedRoute,normalizeManagedRoute} from '../src/site-render.mjs';
const p=(e,q,...args)=>e.DB.prepare(q).bind(...args);
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const isSitePath=path=>path==='/public/inquiries'||path==='/public/comments';
const allowedOrigin=(req,env)=>{
 const u=new URL(req.url);
 return u.protocol==='https:'&&(u.origin===env.BLOG_PUBLIC_ORIGIN||(env.BLOG_PUBLIC_ORIGIN==='https://vedzora.com'&&u.origin==='https://www.vedzora.com'));
};
const siteKey=env=>typeof env.SITE_TURNSTILE_SITE_KEY==='string'&&/^[A-Za-z0-9_-]{10,75}$/.test(env.SITE_TURNSTILE_SITE_KEY)?env.SITE_TURNSTILE_SITE_KEY:'';
export const submissionsEnabled=(req,env)=>env.SITE_PUBLIC_SUBMISSIONS==='on'&&new URL(req.url).origin===env.BLOG_PUBLIC_ORIGIN&&Boolean(siteKey(env)&&env.SITE_TURNSTILE_SECRET&&env.BLOG_WRITE_LIMITER?.limit);
const enabledComments=snapshot=>Boolean(snapshot?.content.sections.some(s=>s.id==='comments'&&s.enabled));
const comments=async env=>(await p(env,"SELECT display_name,body,created_at FROM messages WHERE kind='comment' AND status='approved' ORDER BY created_at DESC LIMIT 30").all()).results;
const safeHeaders=(key,origin,html)=>{
 let policy="default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; script-src 'self'"+(key?' https://challenges.cloudflare.com':'')+"; style-src 'self'; img-src 'self' data:; connect-src 'self'; "+(key?'frame-src https://challenges.cloudflare.com; ':'frame-src \'none\'; ')+ "form-action 'none'; upgrade-insecure-requests";
 return {'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()',...(html?{'Content-Security-Policy':policy}:{}),...(origin==='https://vedzora.com'||origin==='https://www.vedzora.com'?{}:{'X-Robots-Tag':'noindex, nofollow'})};
};
async function readBody(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')??''))throw Error('Invalid body.');
 const reader=req.body?.getReader();if(!reader)throw Error('Invalid body.');
 let length=0,str='';const d=new TextDecoder('utf-8',{fatal:true});
 for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>7500){await reader.cancel();throw Error('Too large.');}str+=d.decode(value,{stream:true});}
 const model=JSON.parse(str+d.decode());if(!model||typeof model!=='object'||Array.isArray(model))throw Error('Invalid body.');
 return model;
}
const clean=(v,max)=>typeof v==='string'&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v)&&v.trim().length<=max?v.trim():'';
export async function serveManagedPublic(req,env,{fetcher=(...args)=>fetch(...args)}={}){
 const u=new URL(req.url),path=u.pathname;
 const canonicalArticle=path.startsWith('/blog/posts/');
 const legacyArticle=/^\/blog\/(?:index\.html)?$/.test(path)&&u.searchParams.has('post');
 const production=env.BLOG_PUBLIC_ORIGIN==='https://vedzora.com';
 const blogSeo=production&&env.BLOG_ENABLED==='on'&&env.SITE_CONTENT_ENABLED==='on'&&env.DB&&allowedOrigin(req,env);
 const articleError=status=>new Response(req.method==='HEAD'?null:status===404?'Article not found.':'Article temporarily unavailable.',{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
 if(canonicalArticle||legacyArticle&&blogSeo){
  if(!blogSeo||!['GET','HEAD'].includes(req.method))return articleError(404);
  const slug=legacyArticle?u.searchParams.get('post'):normalizeManagedRoute(path)?.split('/')[3];
  if(typeof slug!=='string'||slug.length>100||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return articleError(404);
  try{
   const ip=req.headers.get('CF-Connecting-IP');
   if(!ip||ip.length>45||!/^[0-9a-f:.]+$/i.test(ip)||!env.BLOG_API_IP_LIMITER?.limit)return articleError(503);
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip)))].map(x=>x.toString(16).padStart(2,'0')).join('');
   if(!(await env.BLOG_API_IP_LIMITER.limit({key:'article-page:'+hash}))?.success)return articleError(429);
   const article=await p(env,"SELECT p.slug,p.title,p.excerpt,p.body,p.status,p.published_at,a.display_name AS author_name FROM blog_posts p JOIN blog_accounts a ON a.id=p.author_id WHERE p.status='published' AND p.slug=?",slug).first();
   if(!article)return articleError(404);
   const route='/blog/posts/'+slug+'/';
   if(legacyArticle||path!==route||u.origin!=='https://vedzora.com'||u.search)return new Response(null,{status:302,headers:{Location:'https://vedzora.com'+route,'Cache-Control':'no-store'}});
   const published=await readPublished(env);
   const content=renderManagedRoute(published?.content??initialSiteContent(),route,{production:true,blogEnabled:true,article});
   return new Response(req.method==='HEAD'?null:content.body,{status:content.status,headers:{...safeHeaders('',u.origin,true),'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8'}});
  }catch{return articleError(503);}
 }
 if(!allowedOrigin(req,env)||env.SITE_CONTENT_ENABLED!=='on'||!env.DB)return null;
 const route=normalizeManagedRoute(path);
 if(!route&&!isSitePath(path))return null;
 let published;
 try{published=await readPublished(env);}
 catch{return isSitePath(path)?json({error:'Online submissions unavailable.'},503):null;}
 if(isSitePath(path)){
  if(req.method==='GET'&&path.endsWith('comments')){
   if(!enabledComments(published))return json({enabled:false,items:[]});
   try{return json({enabled:true,items:await comments(env)});}catch{return json({error:'Comments temporarily unavailable.'},503);}
  }
  if(req.method!=='POST')return json({error:'Not found.'},404);
  if(!published||!submissionsEnabled(req,env)||req.headers.get('Origin')!==u.origin||
    (req.headers.get('Sec-Fetch-Site')&&req.headers.get('Sec-Fetch-Site')!=='same-origin'))return json({error:'Use the direct email link.'},403);
  const kind=path.endsWith('comments')?'comment':'inquiry';
  if(kind==='comment'&&!enabledComments(published))return json({error:'Comments are closed.'},403);
  try{
   const ip=req.headers.get('CF-Connecting-IP');
   if(!ip||ip.length>45||!/^[0-9a-f:.]+$/i.test(ip))return json({error:'Use the direct email link.'},403);
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip)))].map(x=>x.toString(16).padStart(2,'0')).join('');
   const allowed=await env.BLOG_WRITE_LIMITER.limit({key:'site-submission:'+hash});
   if(!allowed?.success)return json({error:'Try again later.'},429);
   const body=await readBody(req),token=clean(body.token,2048),name=clean(body.name,80),message=clean(body.message,1600);
   const email=kind==='inquiry'?clean(body.email,150):null;
   if(!name||message.length<8||!token||kind==='inquiry'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:'Check the required fields.'},400);
   const response=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'error',body:new URLSearchParams({secret:env.SITE_TURNSTILE_SECRET,response:token})});
   const verified=response.ok?await response.json():null;
   if(!verified?.success||verified.hostname!==u.hostname||verified.action!==kind)return json({error:'Verification required.'},403);
   await p(env,'INSERT INTO messages(id,kind,display_name,email,body,status) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),kind,name,email,message,'pending').run();
   return json({status:'pending'},201);
  }catch{return json({error:'Unable to submit. Use the direct email link.'},503);}
 }
 // The original static deployment stays the fallback until the owner publishes.
 if(!['GET','HEAD'].includes(req.method)||!published&&!(blogSeo&&route==='/sitemap.xml'))return null;
 try{
  const key=submissionsEnabled(req,env)?siteKey(env):'';
  let visibleComments=[];if(route==='/'&&enabledComments(published))try{visibleComments=await comments(env);}catch{}
  let articleSlugs=[];
  if(blogSeo&&route==='/sitemap.xml')articleSlugs=(await p(env,"SELECT slug FROM blog_posts WHERE status='published' ORDER BY published_at DESC,id DESC LIMIT 10000").all()).results.map(row=>row.slug);
  const content=renderManagedRoute(published?.content??initialSiteContent(),route,{production,blogEnabled:env.BLOG_ENABLED==='on',apiOrigin:key?u.origin:'',siteKey:key,comments:visibleComments,articleSlugs});
  if(!content)return null;
  const headers={...safeHeaders(key,u.origin,content.type==='text/html'),'Content-Type':content.type+'; charset=utf-8',...(published?{'X-Site-Revision':String(published.revision)}:{})};
  if(content.status===404||route==='/blog/author/')headers['X-Robots-Tag']='noindex, nofollow';
  return new Response(req.method==='HEAD'?null:content.body,{status:content.status,headers});
 }catch{return null;}
}
