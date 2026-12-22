import {verifyOwnerCredentials,emailAuthIssuer} from './blog-email-auth.mjs';
const name='__Host-vedzora-admin';
const lifetime=1800;
const enc=new TextEncoder();
const hex=bytes=>[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
const hash=async value=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))));
const now=()=>Math.floor(Date.now()/1000);
const db=(env,q,...args)=>env.DB.prepare(q).bind(...args);
const eligible=env=>{
 const list=(env.BLOG_OWNER_EMAILS??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 return list.length===1&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(list[0])?list[0]:null;
};
export const adminOrigin=(req,env)=>{try{
 const u=new URL(req.url),configured=new URL(env.SITE_ADMIN_ORIGIN);
 return env.SITE_ADMIN_ENABLED==='on'&&u.protocol==='https:'&&configured.protocol==='https:'&&configured.origin===env.SITE_ADMIN_ORIGIN&&u.origin===configured.origin&&configured.origin!==env.BLOG_PUBLIC_ORIGIN&&Boolean(eligible(env))&&Boolean(emailAuthIssuer(env));
 }catch{return false;}};
export const sameAdminMutation=(req,env)=>adminOrigin(req,env)&&req.headers.get('Origin')===env.SITE_ADMIN_ORIGIN&&(!req.headers.get('Sec-Fetch-Site')||req.headers.get('Sec-Fetch-Site')==='same-origin');
const readToken=headers=>{const found=(headers.get('Cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
 const x=found.length===1?found[0].slice(name.length+1):'';return /^[a-f0-9]{64}$/.test(x)?x:null;};
const cookie=(token,seconds)=>name+'='+token+'; Max-Age='+seconds+'; Secure; HttpOnly; Path=/; SameSite=Strict'+(seconds===0?'; Expires=Thu, 01 Jan 1970 00:00:00 GMT':'');
const noStore={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
export const adminJson=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{...noStore,...headers}});
export async function adminIdentity(req,env){
 if(!adminOrigin(req,env)||!env.DB)return null;
 const token=readToken(req.headers);if(!token)return null;
 const row=await db(env,"SELECT s.issuer,s.subject,s.email FROM site_admin_sessions s JOIN blog_accounts a ON a.issuer=s.issuer AND a.subject=s.subject WHERE s.token_hash=? AND s.issuer=? AND s.email=? AND s.expires_at>? AND a.state='active'",await hash(token),emailAuthIssuer(env),eligible(env),now()).first();
 return row?{...row,email_verified:true}:null;
}
export async function adminAuth(req,env,opts={}){
 try{
  if(!sameAdminMutation(req,env)||req.method!=='POST')return adminJson({error:'Invalid origin or method.'},403);
  const path=new URL(req.url).pathname;
  const old=readToken(req.headers);
  if(path==='/owner/auth/logout'){
   if(old)await db(env,'DELETE FROM site_admin_sessions WHERE token_hash=?',await hash(old)).run();
   return adminJson({ok:true},200,{'Set-Cookie':cookie('',0)});
  }
  if(path!=='/owner/auth/login')return adminJson({error:'Not found.'},404);
  // Reuse provider verification and the strict existing D1 login budget, but not blog sessions.
  const owner=await verifyOwnerCredentials(req,{...env,BLOG_PUBLIC_ORIGIN:env.SITE_ADMIN_ORIGIN},opts);
  const existing=await db(env,'SELECT state FROM blog_accounts WHERE issuer=? AND subject=?',owner.issuer,owner.subject).first();
  if(existing&&existing.state!=='active')return adminJson({error:'Account unavailable.'},403);
  if(!existing)await db(env,"INSERT INTO blog_accounts(id,issuer,subject,display_name) VALUES(?,?,?,'Vedzora member') ON CONFLICT(issuer,subject) DO NOTHING",crypto.randomUUID(),owner.issuer,owner.subject).run();
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest=await hash(token),stamp=now(),oldDigest=old?await hash(old):'';
  await env.DB.batch([
   db(env,'DELETE FROM site_admin_sessions WHERE token_hash=?',oldDigest),
   db(env,'INSERT INTO site_admin_sessions(token_hash,issuer,subject,email,created_at,expires_at) VALUES(?,?,?,?,?,?)',digest,owner.issuer,owner.subject,owner.email,stamp,stamp+lifetime),
   db(env,'DELETE FROM site_admin_sessions WHERE token_hash IN(SELECT token_hash FROM site_admin_sessions WHERE expires_at<=? ORDER BY expires_at LIMIT 40)',stamp),
   db(env,'DELETE FROM site_admin_sessions WHERE token_hash IN(SELECT token_hash FROM site_admin_sessions WHERE issuer=? AND subject=? AND token_hash<>? ORDER BY created_at DESC,token_hash DESC LIMIT -1 OFFSET 3)',owner.issuer,owner.subject,digest)
  ]);
  return adminJson({ok:true},200,{'Set-Cookie':cookie(token,lifetime)});
 }catch(e){const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<600?e.status:503;return adminJson({error:status===503?'Owner sign-in is temporarily unavailable.':e.message},status);}
}
