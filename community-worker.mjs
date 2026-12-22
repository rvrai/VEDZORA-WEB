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
