import {serveSiteOwner} from './admin/site-owner.mjs';
import {serveManagedPublic} from './admin/site-public.mjs';
import {isBlogApi,serveBlog} from './admin/blog-api.mjs';
import {blogAttachments} from './admin/blog-attachments.mjs';
import {isEmailBlogAuthPath,serveEmailBlogAuth,createEmailAuthVerifier,emailAuthIssuer} from './admin/blog-email-auth.mjs';

function sameOrigin(value,origin){
 try{const url=new URL(value);return value===url.origin&&url.protocol==='https:'&&url.origin===origin;}catch{return false;}
}
export default {async fetch(request,env,ctx) {
 const current=new URL(request.url),path=current.pathname;
 // Exact owner-controlled App Link endpoints; no query, credentials, cookies or third-party scripts are processed.
 if(current.origin==='https://vedzora.com'&&(path==='/fyers/callback'||path==='/.well-known/assetlinks.json')){
  const read=request.method==='GET'||request.method==='HEAD';
  const headers={'Cache-Control':'no-store, no-transform','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
  if(!read)return new Response('Method not allowed.',{status:405,headers:{...headers,Allow:'GET, HEAD'}});
  const association=path==='/.well-known/assetlinks.json';
  const body=association?JSON.stringify([{relation:['delegate_permission/common.handle_all_urls'],target:{namespace:'android_app',package_name:'in.vedzora.collector',sha256_cert_fingerprints:['CF:D5:D9:D5:0C:34:B0:B2:23:8D:3C:82:B9:46:A3:7D:65:04:2C:5D:B0:4E:5F:0D:E8:60:D2:F3:33:0A:0B:52']}}]):'Open the Vedzora Data Collector app. If this browser page appeared after sign-in, return to the app and verify its Android App Links before starting a new sign-in. Do not share the previous authorization URL.';
  return new Response(request.method==='HEAD'?null:body,{headers:{...headers,'Content-Type':association?'application/json; charset=utf-8':'text/plain; charset=utf-8'}});
 }
 // The admin hostname is a distinct origin; nothing in the public cookie realm grants owner access.
 if(env.SITE_ADMIN_ORIGIN&&current.origin===env.SITE_ADMIN_ORIGIN)return serveSiteOwner(request,env,ctx);
 if(path==='/owner'||path.startsWith('/owner/')||path.startsWith('/owner-assets/'))return new Response('Not found.',{status:404,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
 const configured=env.BLOG_ENABLED==='on'&&env.BLOG_NATIVE_AUTH_ENABLED==='on'&&sameOrigin(env.BLOG_PUBLIC_ORIGIN,current.origin)&&emailAuthIssuer(env);
 if(isEmailBlogAuthPath(path)){
  if(!configured)return new Response('Blog sign-in is not enabled.',{status:404});
  return serveEmailBlogAuth(request,env);
 }
 if(isBlogApi(path)){
  const config=configured?{...env,BLOG_AUTH:createEmailAuthVerifier(env),BLOG_AUTH_ISSUER:emailAuthIssuer(env),BLOG_SIGN_IN_URL:env.BLOG_PUBLIC_ORIGIN+'/blog/author/'}:env;
  return serveBlog(request,config,ctx,{attachments:blogAttachments});
 }
 const managed=await serveManagedPublic(request,env);
 if(managed)return managed;
 return env.ASSETS.fetch(request);
}};
