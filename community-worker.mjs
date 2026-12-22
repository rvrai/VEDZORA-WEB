import {isBlogApi,serveBlog} from './admin/blog-api.mjs';
import {blogAttachments} from './admin/blog-attachments.mjs';
import {isEmailBlogAuthPath,serveEmailBlogAuth,createEmailAuthVerifier,emailAuthIssuer} from './admin/blog-email-auth.mjs';

function sameOrigin(value,origin){
 try{const url=new URL(value);return value===url.origin&&url.protocol==='https:'&&url.origin===origin;}catch{return false;}
}
export default {async fetch(request,env,ctx) {
 const current=new URL(request.url),path=current.pathname;
 const configured=env.BLOG_ENABLED==='on'&&env.BLOG_NATIVE_AUTH_ENABLED==='on'&&sameOrigin(env.BLOG_PUBLIC_ORIGIN,current.origin)&&emailAuthIssuer(env);
 if(isEmailBlogAuthPath(path)){
  if(!configured)return new Response('Blog sign-in is not enabled.',{status:404});
  return serveEmailBlogAuth(request,env);
 }
 if(isBlogApi(path)){
  const config=configured?{...env,BLOG_AUTH:createEmailAuthVerifier(env),BLOG_AUTH_ISSUER:emailAuthIssuer(env),BLOG_SIGN_IN_URL:env.BLOG_PUBLIC_ORIGIN+'/blog/author/'}:env;
  return serveBlog(request,config,ctx,{attachments:blogAttachments});
 }
 return env.ASSETS.fetch(request);
}};
