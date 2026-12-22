import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {serveEmailBlogAuth,createEmailAuthVerifier,emailAuthIssuer} from './blog-email-auth.mjs';
const schema=readFileSync(new URL('./migrations/0004_blog_email_auth.sql',import.meta.url),'utf8');
const site='https://vedzora.com',project='vedzora-example-project',issuer='https://securetoken.google.com/'+project;
const email='author@example.test',uid='firebaseUid_123abc';
const password='   Passphrase with spaces   ';
const cookieName='__Host-vedzora-blog';
const token={idToken:'provider-opaque-token',refreshToken:'not-to-be-forwarded',localId:uid,email};
const lookup={users:[{localId:uid,email,emailVerified:true}]};
const rejection=(message)=>Response.json({error:{message}},{status:400});
function mock(){
 const db=new DatabaseSync(':memory:');db.exec(schema);db.exec(readFileSync(new URL('./migrations/0006_blog_session_refresh.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('./migrations/0008_blog_login_budget.sql',import.meta.url),'utf8'));
 const env={BLOG_ENABLED:'on',BLOG_NATIVE_AUTH_ENABLED:'on',BLOG_PUBLIC_ORIGIN:site,BLOG_FIREBASE_PROJECT_ID:project,
  BLOG_FIREBASE_API_KEY:'AIza'+'a'.repeat(35),
  BLOG_AUTH_LIMITER:{async limit({key}){assert.match(key,/^[a-f0-9]{64}$/);return {success:true};}},
  DB:{prepare(sql){return {bind(...args){
   return {first:()=>db.prepare(sql).get(...args)??null,run:()=>({meta:{changes:db.prepare(sql).run(...args).changes}})};
  }};},async batch(stmts){db.exec('BEGIN');try{const r=await Promise.all(stmts.map(s=>s.run()));db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}}
 };
 const calls=[], replies=new Map();
 const fallbacks={'accounts:signUp':token,'accounts:signInWithPassword':token,'accounts:lookup':lookup,'accounts:sendOobCode':{email}};
 const fetcher=async(raw,init)=>{
  const url=new URL(raw),route=decodeURIComponent(url.pathname.slice('/v1/'.length));
  assert.equal(url.origin,'https://identitytoolkit.googleapis.com');assert.equal(url.searchParams.get('key'),env.BLOG_FIREBASE_API_KEY);
  assert.equal(init.redirect,'manual');assert.equal(init.method,'POST');
  assert.equal(Object.keys(init.headers).length,2);
  const obj=JSON.parse(init.body);calls.push([route,obj]);const fn=replies.get(route);
  return fn?fn(obj):Response.json(fallbacks[route]);
 };
 async function call(action,data,{cookie,origin=site,method='POST',ip='203.0.113.8',overrides={},headers={}}={}){
  const h={'Content-Type':'application/json',Origin:origin,'Sec-Fetch-Site':'same-origin',...headers};
  if(ip)h['CF-Connecting-IP']=ip;if(cookie)h.Cookie=cookie;
  const result=await serveEmailBlogAuth(new Request(site+'/blog/auth/'+action,{method,headers:h,body:method==='POST'?JSON.stringify(data):undefined}),{...env,...overrides},{fetcher});
  return {value:await result.json(),status:result.status,set:result.headers.get('Set-Cookie')};
 }
 const verifier=(cookie,headers={})=>createEmailAuthVerifier(env).fetch(new Request('https://blog-auth.internal/verify',{headers:{...(cookie?{Cookie:cookie}:{}),...headers}}));
 return {db,env,calls,call,verifier,reply:(route,fn)=>replies.set('accounts:'+route,fn)};
}
const cookie=x=>x?.split(';')[0];
test('disabled by default, same-origin only, no typed OTP endpoint or untrusted provider destination',async()=>{
 const h=mock();assert.equal(emailAuthIssuer(h.env),issuer);
 assert.equal((await h.call('signup',{email,password},{overrides:{BLOG_NATIVE_AUTH_ENABLED:'off'}})).status,404);
 assert.equal((await h.call('login',{email,password},{origin:'https://other.test'})).status,403);
 assert.equal((await h.call('login',{email,password},{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
 assert.equal((await h.call('login',{email,password},{method:'GET'})).status,405);
 assert.equal((await h.call('verify',{email,code:'123456'})).status,404);
 assert.equal((await h.call('signup',{email,password:'tiny'})).status,400);
 assert.equal((await h.call('signup',{email,password:'é'.repeat(37)})).status,400);
 assert.equal((await h.call('login',{email,password},{overrides:{BLOG_FIREBASE_PROJECT_ID:'@attacker.example'}})).status,503);
 assert.equal((await h.call('login',{email,password},{overrides:{BLOG_FIREBASE_API_KEY:'not-a-web-api-key'}})).status,503);
 assert.equal(h.calls.length,0);
});
test('signup sends the Firebase native verification link, never issues a session or accepts a redirect from the browser',async()=>{
 const h=mock();
 const good=await h.call('signup',{email:' AUTHOR@EXAMPLE.TEST ',password,continueUrl:'https://attacker.test',role:'admin'});
 assert.equal(good.status,202);assert.deepEqual(good.value,{ok:true,next:'check_email'});assert.equal(good.set,null);
 assert.deepEqual(h.calls,[['accounts:signUp',{email,password,returnSecureToken:true}],['accounts:sendOobCode',{requestType:'VERIFY_EMAIL',idToken:token.idToken}]]);
 assert.equal(h.db.prepare('SELECT count(*) n FROM blog_email_sessions').get().n,0);
 h.reply('signUp',()=>rejection('EMAIL_EXISTS'));
 const repeat=await h.call('signup',{email,password});assert.deepEqual(repeat.value,good.value);assert.equal(repeat.status,202);
 assert.equal(h.calls.length,3);
 h.reply('signUp',()=>Response.json(token));
 const allowed=await h.call('signup',{email,password,continueUrl:'https://attacker.test'},{overrides:{BLOG_FIREBASE_CONTINUE:'on'}});
 assert.equal(allowed.status,202);assert.equal(h.calls.at(-1)[1].continueUrl,site+'/blog/author/');
});
test('Firebase lookup gates password login on emailVerified and matching identity; app session stays opaque',async()=>{
 const h=mock();
 h.reply('signInWithPassword',()=>rejection('INVALID_LOGIN_CREDENTIALS'));
 assert.equal((await h.call('login',{email,password})).status,401);
 h.reply('signInWithPassword',()=>Response.json(token));
 h.reply('lookup',()=>Response.json({users:[{localId:uid,email,emailVerified:false}]}));
 const unverified=await h.call('login',{email,password});assert.equal(unverified.status,403);
 assert.equal(unverified.value.code,'email_not_verified');assert.equal(unverified.set,null);
 h.reply('lookup',()=>Response.json({users:[{localId:'wrong',email,emailVerified:true}]}));
 assert.equal((await h.call('login',{email,password})).status,401);
 h.reply('lookup',()=>Response.json(lookup));
 const good=await h.call('login',{email,password});assert.equal(good.status,200);assert.deepEqual(good.value,{ok:true});
 assert.match(good.set,new RegExp('^'+cookieName+'=[a-f0-9]{64};'));
 assert.match(good.set,/; Path=\/; Secure; HttpOnly; SameSite=Lax/);
 const raw=cookie(good.set),stored=h.db.prepare('SELECT * FROM blog_email_sessions').get();
 assert.notEqual(stored.token_hash,raw.slice(cookieName.length+1));assert.equal(stored.token_hash.length,64);
 assert.ok(!JSON.stringify(stored).includes(token.idToken)&&!JSON.stringify(stored).includes(password));
 const user=await h.verifier(raw);
 assert.deepEqual(await user.json(),{issuer,subject:uid,email,email_verified:true});
 assert.equal((await h.verifier(null,{Authorization:'Bearer '+token.idToken,'X-Email':email})).status,401);
 assert.equal((await h.verifier(raw+'; '+raw)).status,401);
});
test('no paid provider actions: shared hard cap; credential-gated resend and no mail on login',async()=>{
 const h=mock();
 assert.equal((await h.call('signup',{email,password},{ip:null})).status,503);
 assert.equal((await h.call('signup',{email,password},{overrides:{BLOG_AUTH_LIMITER:null}})).status,503);
 assert.equal((await h.call('signup',{email,password},{overrides:{BLOG_AUTH_LIMITER:{limit:async()=>({success:false})}}})).status,429);
 assert.equal(h.calls.length,0);
 h.reply('lookup',()=>Response.json({users:[{localId:uid,email,emailVerified:false}]}));
 assert.equal((await h.call('login',{email,password})).status,403);
 assert.equal(h.calls.filter(([r])=>r.endsWith('sendOobCode')).length,0);
 h.reply('signInWithPassword',()=>rejection('INVALID_PASSWORD'));
 assert.equal((await h.call('resend',{email,password})).status,401);
 h.reply('signInWithPassword',()=>Response.json(token));
 const overrides={BLOG_AUTH_EMAIL_DAY_CAP:'1'};
 assert.equal((await h.call('resend',{email,password},{overrides})).status,202);
 assert.equal((await h.call('signup',{email,password},{overrides})).status,429);
 assert.equal(h.calls.filter(([r])=>r.endsWith('sendOobCode')).length,1);
 h.reply('lookup',()=>Response.json(lookup));
 const verified=await h.call('resend',{email,password},{overrides});
 assert.equal(verified.status,202);assert.equal(verified.set,null);
 assert.equal(h.calls.filter(([r])=>r.endsWith('sendOobCode')).length,1);
});
test('opaque app cookie is rotated, revoked at logout and rejected after expiry',async()=>{
 const h=mock(),first=await h.call('login',{email,password}),second=await h.call('login',{email,password},{cookie:cookie(first.set)});
 assert.notEqual(cookie(second.set),cookie(first.set));assert.equal((await h.verifier(cookie(first.set))).status,401);
 const raw=cookie(second.set);
 assert.equal((await h.call('logout',{}, {cookie:raw,origin:'https://attacker.test'})).status,403);
 assert.equal((await h.verifier(raw)).status,200);
 const logout=await h.call('logout',{}, {cookie:raw});assert.equal(logout.status,200);assert.match(logout.set,/Max-Age=0/);
 assert.equal((await h.verifier(raw)).status,401);
 const expired=await h.call('login',{email,password}),now=Math.floor(Date.now()/1000);
 h.db.prepare('UPDATE blog_email_sessions SET created_at=?,expires_at=?').run(now-20,now-1);
 assert.equal((await h.verifier(cookie(expired.set))).status,401);
});

const pairHeader=s=>[...(s||'').matchAll(/(__Host-vedzora-blog(?:-refresh)?=[a-f0-9]{64})/g)].map(m=>m[1]).join('; ');
test('separate opaque access and refresh cookies; one rotation wins and logout revokes the family',async()=>{
 const h=mock(),first=await h.call('login',{email,password});
 assert.equal(first.status,200);
 const original=pairHeader(first.set);assert.equal(original.split('; ').length,2);
 assert.match(first.set,/HttpOnly/);assert.match(first.set,/SameSite=Lax/);
 const row=h.db.prepare('SELECT * FROM blog_email_sessions').get();
 assert.ok(row.refresh_expires_at>row.expires_at);
 assert.ok(!original.includes(row.refresh_hash));assert.ok(!original.includes(row.token_hash));
 assert.equal((await h.call('refresh',{}, {cookie:original,origin:'https://example.test'})).status,403);
 assert.equal((await h.call('refresh',{}, {cookie:cookie(first.set)})).status,401);
 assert.equal((await h.verifier(original)).status,200);
 h.db.prepare('UPDATE blog_email_sessions SET created_at=0, expires_at=1').run();
 assert.equal((await h.verifier(original)).status,401);
 const results=await Promise.all([h.call('refresh',{}, {cookie:original}),h.call('refresh',{}, {cookie:original})]);
 const accepted=results.find(r=>r.status===200);assert.equal(results.filter(r=>r.status===200).length,1);
 assert.equal(results.find(r=>r.status!==200)?.status,401);
 const rotated=pairHeader(accepted.set);assert.notEqual(rotated,original);assert.equal((await h.verifier(rotated)).status,200);
 const changed=h.db.prepare('SELECT * FROM blog_email_sessions').get();
 assert.equal(changed.refresh_expires_at,row.refresh_expires_at);
 assert.equal((await h.verifier(original)).status,401);
 const signOut=await h.call('logout',{}, {cookie:original});
 assert.equal(signOut.status,200);assert.match(signOut.set,/__Host-vedzora-blog-refresh=; Max-Age=0/);
 assert.equal((await h.verifier(rotated)).status,401);
 assert.equal((await h.call('refresh',{}, {cookie:rotated})).status,401);
 assert.deepEqual(h.calls.map(c=>c[0]),['accounts:signInWithPassword','accounts:lookup']);
});
test('strict login limiter blocks before Firebase credentials are submitted',async()=>{
 const h=mock();
 const limited=await h.call('login',{email,password},{overrides:{BLOG_LOGIN_LIMITER:{limit:async()=>({success:false})}}});
 assert.equal(limited.status,429);assert.equal(h.calls.length,0);
});

test('provider redirects fail closed except a single equivalent HTTPS method-preserving endpoint',async()=>{
 const cases=[
  ['https://attacker.example/v1/accounts:signInWithPassword',307],
  ['http://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword',307],
  ['https://u:p@identitytoolkit.googleapis.com/v1/accounts:signInWithPassword',307],
  ['/v1/accounts:signUp',307],
  ['/v1/accounts%3AsignInWithPassword?other=1',307],
  ['/v1/accounts%3AsignInWithPassword?key=wrong',307],
  ['/v1/accounts%3AsignInWithPassword#fragment',307],
  ['/v1/accounts%3AsignInWithPassword',302]
 ];
 for(const [location,status] of cases){
  const h=mock();
  h.reply('signInWithPassword',()=>new Response(null,{status,headers:{Location:location}}));
  assert.equal((await h.call('login',{email,password})).status,503);
  assert.equal(h.calls.length,1,'no redirected credential request');
 }
 const good=mock();let attempts=0;
 good.reply('signInWithPassword',()=>++attempts===1?
  new Response(null,{status:307,headers:{Location:'/v1/accounts%3AsignInWithPassword'}}):
  Response.json(token));
 assert.equal((await good.call('login',{email,password})).status,200);
 assert.equal(attempts,2);
 const loop=mock();
 loop.reply('signInWithPassword',()=>new Response(null,{status:307,headers:{Location:'/v1/accounts%3AsignInWithPassword'}}));
 assert.equal((await loop.call('login',{email,password})).status,503);
 assert.equal(loop.calls.length,2,'redirect cap prevents further forwarding');
});

test('native in-process verifier authenticates only the opaque cookie via forwarded headers',async()=>{
 const h=mock();
 const signed=await h.call('login',{email,password});
 assert.equal(signed.status,200);
 const local=createEmailAuthVerifier(h.env);
 const good=await local.verify(new Headers({Cookie:cookie(signed.set)}));
 assert.equal(good.status,200);
 assert.equal((await good.json()).email_verified,true);
 const forged=await local.verify(new Headers({Authorization:'Bearer somebody',Cookie:'__Host-vedzora-blog='+'0'.repeat(64)}));
 assert.equal(forged.status,401);
});

test('D1 rejects sixth parallel credential attempt across email or IP; expiry resets without raw identities',async()=>{
 const h=mock();h.reply('signInWithPassword',()=>rejection('INVALID_LOGIN_CREDENTIALS'));
 const results=await Promise.all(Array.from({length:6},()=>h.call('login',{email,password})));
 assert.deepEqual(results.map(x=>x.status).sort(),[401,401,401,401,401,429]);
 assert.equal(h.calls.length,5);
 assert.equal((await h.call('resend',{email,password})).status,429);
 assert.equal((await h.call('login',{email:'different@example.test',password})).status,429);
 assert.equal((await h.call('login',{email,password},{ip:'203.0.113.9'})).status,429);
 const rows=h.db.prepare('SELECT * FROM blog_login_budget').all();
 assert.ok(rows.every(x=>/^[a-f0-9]{64}$/.test(x.key_hash)&&x.attempts<=5));
 assert.ok(!JSON.stringify(rows).includes(email));
 h.db.prepare('UPDATE blog_login_budget SET expires_at=?').run(Math.floor(Date.now()/1000)-1);
 assert.equal((await h.call('login',{email,password})).status,401);
 assert.equal(h.db.prepare('SELECT count(*) n FROM blog_login_budget').get().n,2);
});
