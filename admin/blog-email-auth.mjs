// Native email auth is disabled by default. Firebase Auth alone handles passwords and built-in email action links.
const routePrefix='/blog/auth/';
const cookieName='__Host-vedzora-blog';
const refreshName='__Host-vedzora-blog-refresh';
const randomSessionToken=()=>asHex(crypto.getRandomValues(new Uint8Array(32)));
const sessionPattern=/^[a-f0-9]{64}$/;
const enc=new TextEncoder();
const asHex=bytes=>[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
const digest=async text=>asHex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text))));
const issue=(status,message)=>{throw Object.assign(new Error(message),{status});};
const statement=(env,q,...args)=>env.DB.prepare(q).bind(...args);
const first=(env,q,...args)=>statement(env,q,...args).first();
const run=(env,q,...args)=>statement(env,q,...args).run();
const response=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',...extra
}});
const open=env=>env.BLOG_ENABLED==='on'&&env.BLOG_NATIVE_AUTH_ENABLED==='on';
const identityToolkit='https://identitytoolkit.googleapis.com/v1';
const firebaseUid=/^[A-Za-z0-9_-]{1,128}$/;
function firebaseProject(env){
 const v=env.BLOG_FIREBASE_PROJECT_ID??'';
 return /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(v)?v:null;
}
export const emailAuthIssuer=env=>firebaseProject(env)?'https://securetoken.google.com/'+firebaseProject(env):null;
function providerKey(env){
 const key=env.BLOG_FIREBASE_API_KEY??'';
 return /^AIza[0-9A-Za-z_-]{32,50}$/.test(key)?key:null;
}
const strictOrigin=(req,env)=>{
 const url=new URL(req.url),origin=req.headers.get('Origin');
 const from=req.headers.get('Sec-Fetch-Site');
 return url.protocol==='https:'&&origin===url.origin&&
  (!env.BLOG_PUBLIC_ORIGIN||env.BLOG_PUBLIC_ORIGIN===url.origin)&&(!from||from==='same-origin');
};
function cookie(req,name=cookieName){
 const found=(req.headers.get('Cookie')??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
 if(found.length!==1)return null;
 const token=found[0].slice(name.length+1);
 return sessionPattern.test(token)?token:null;
}
const cookieHeader=(name,token,seconds)=>name+'='+token+'; Max-Age='+seconds+'; Path=/; Secure; HttpOnly; SameSite=Lax';
const clearHeader=name=>cookieHeader(name,'',0)+'; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
const withCookies=(result,cookies)=>{for(const item of cookies)result.headers.append('Set-Cookie',item);return result;};
const grant=(at,rt,access,refresh)=>[
 cookieHeader(cookieName,at,access),cookieHeader(refreshName,rt,refresh)
];
const clearPair=()=>[clearHeader(cookieName),clearHeader(refreshName)];
const nowSec=()=>Math.floor(Date.now()/1000);
const accessLife=env=>numberIn(env.BLOG_AUTH_ACCESS_SECONDS,900,300,3600);
const refreshLife=env=>numberIn(env.BLOG_AUTH_SESSION_SECONDS,28800,900,86400);
function numberIn(value,fallback,min,max){
 return typeof value==='string'&&/^\d{1,7}$/.test(value)?Math.min(max,Math.max(min,Number(value))):fallback;
}
function emailOf(value){
 if(typeof value!=='string')return null;
 const x=value.trim().toLowerCase();
 return x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)&&!/[\u0000-\u001f\u007f]/.test(x)?x:null;
}
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')??''))issue(415,'Use JSON.');
 const reader=req.body?.getReader();
 if(!reader)issue(400,'Enter the required fields.');
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let count=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   count+=value.byteLength;
   if(count>4096){await reader.cancel().catch(()=>{});issue(413,'Request is too large.');}
   text+=decoder.decode(value,{stream:true});
  }
  const data=JSON.parse(text+decoder.decode());
  if(!data||typeof data!=='object'||Array.isArray(data))issue(400,'Enter the required fields.');
  return data;
 }catch(e){if(e?.status)throw e;issue(400,'Invalid request.');}
}
async function enforceLimits(req,env,email,action){
 const ip=req.headers.get('CF-Connecting-IP')??'';
 if(!env.BLOG_AUTH_LIMITER?.limit||!ip||ip.length>45||!/^[0-9a-f:.]+$/i.test(ip))issue(503,'Registration and sign-in are temporarily unavailable.');
 const keys=await Promise.all([digest('blog-auth:ip:'+ip),digest('blog-auth:email:'+email)]);
 const result=await Promise.all([
  ...keys.map(key=>env.BLOG_AUTH_LIMITER.limit({key})),
  ...((action==='login'||action==='resend')&&env.BLOG_LOGIN_LIMITER?.limit?keys.map(key=>env.BLOG_LOGIN_LIMITER.limit({key})):[])
 ]);
 if(result.some(x=>!x?.success))issue(429,'Too many attempts. Try again later.');
 // Edge quotas are best-effort and per-location. Login and credential-gated
 // resend additionally share a serialized D1 budget by IP and normalized email.
 if(action==='login'||action==='resend'){
  const now=nowSec(),until=now+60;
  const sql=`INSERT INTO blog_login_budget(key_hash,attempts,expires_at) VALUES(?,1,?)
    ON CONFLICT(key_hash) DO UPDATE SET
    attempts=CASE WHEN blog_login_budget.expires_at<=? THEN 1 ELSE blog_login_budget.attempts+1 END,
    expires_at=CASE WHEN blog_login_budget.expires_at<=? THEN excluded.expires_at ELSE blog_login_budget.expires_at END
    WHERE blog_login_budget.expires_at<=? OR blog_login_budget.attempts<5 RETURNING attempts`;
  const budget=await Promise.all(keys.map(key=>first(env,sql,key,until,now,now,now)));
  // Delete only a bounded indexed batch of expired keys. No passwords, tokens,
  // raw email or IP are persisted. Never accept a login if either budget failed.
  await run(env,`DELETE FROM blog_login_budget WHERE key_hash IN
    (SELECT key_hash FROM blog_login_budget WHERE expires_at<=? ORDER BY expires_at LIMIT 32)`,now);
  if(budget.some(x=>!x))issue(429,'Too many attempts. Try again later.');
 }
}
async function reserveEmail(env){
 // UTC-day budget is shared by signup and explicit resend, before any mail API call.
 const day=new Date().toISOString().slice(0,10);
 const cap=numberIn(env.BLOG_AUTH_EMAIL_DAY_CAP,35,1,80);
 const row=await first(env,`INSERT INTO blog_email_budget(day,attempts) VALUES(?,1)
   ON CONFLICT(day) DO UPDATE SET attempts=blog_email_budget.attempts+1
   WHERE blog_email_budget.attempts<? RETURNING attempts`,day,cap);
 if(!row)issue(429,'Verification email limit reached. Try again tomorrow.');
}
const providerRoutes={
 signup:'accounts:signUp',login:'accounts:signInWithPassword',lookup:'accounts:lookup',email:'accounts:sendOobCode'
};
const firebaseCode=value=>{
 const msg=value?.error?.message;
 return typeof msg==='string'?msg.split(':',1)[0].trim():'';
};
async function providerCall(env,action,fields,fetcher){
 const key=providerKey(env),route=providerRoutes[action];
 if(!firebaseProject(env)||!key||!route)issue(503,'Registration and sign-in are temporarily unavailable.');
 const dest=new URL(identityToolkit+'/'+route);dest.searchParams.set('key',key);
 const init={method:'POST',redirect:'manual',
  headers:{'Content-Type':'application/json','Accept':'application/json'},
  body:JSON.stringify(fields)
 };
 async function request(target){return fetcher(target.href,init);}
 let res=await request(dest);
 if(res.status>=300&&res.status<400){
  let next=null,category='missing_location';
  try{
   const location=res.headers.get('Location');
   if(location){
    next=new URL(location,dest);
    if(next.origin!==dest.origin||next.protocol!=='https:'||next.username||next.password||next.hash)category='other_origin';
    else if(decodeURIComponent(next.pathname)!==decodeURIComponent(dest.pathname))category='other_path';
    else if([...next.searchParams.keys()].some(k=>k!=='key')||next.searchParams.getAll('key').length>1||
     (next.searchParams.has('key')&&next.searchParams.get('key')!==key))category='unexpected_query';
    else if(![307,308].includes(res.status))category='unsafe_redirect_status';
    else{
     next.searchParams.set('key',key);
     category=next.href===dest.href?'loop':'same_endpoint';
    }
   }
  }catch{category='invalid_location';}
  if(category!=='same_endpoint'||!next)issue(503,'Registration and sign-in are temporarily unavailable.');
  // A single validated equivalent Firebase HTTPS endpoint redirect may preserve POST; never forward credentials elsewhere.
  res=await request(next);
  if(res.status>=300&&res.status<400){
   issue(503,'Registration and sign-in are temporarily unavailable.');
  }
 }
 let value=null;try{value=await res.json();}catch{}
 const code=firebaseCode(value);
 if(res.status===429||['TOO_MANY_ATTEMPTS_TRY_LATER','QUOTA_EXCEEDED'].includes(code))issue(429,'Too many attempts. Try again later.');
 if(res.status>=500)issue(503,'Registration and sign-in are temporarily unavailable.');
 return {ok:res.ok,value,code};
}
function tokenFrom(result,email){
 const v=result.value;
 if(!result.ok||typeof v?.idToken!=='string'||!v.idToken||v.idToken.length>16000||typeof v.localId!=='string'||!firebaseUid.test(v.localId)||emailOf(v.email)!==email)
  issue(503,'Registration and sign-in are temporarily unavailable.');
 return {idToken:v.idToken,uid:v.localId};
}
async function mailVerification(req,env,idToken,fetcher){
 // Default Firebase-hosted link handler. A fixed first-party return is opt-in and has to
 // be in Firebase Authorized Domains; do not accept client-supplied redirect destinations.
 const fields={requestType:'VERIFY_EMAIL',idToken};
 if(env.BLOG_FIREBASE_CONTINUE==='on')fields.continueUrl=new URL('/blog/author/',req.url).href;
 const result=await providerCall(env,'email',fields,fetcher);
 if(!result.ok||!result.value)issue(503,'Verification email is temporarily unavailable.');
}
async function signUp(req,env,fields,fetcher){
 await reserveEmail(env);
 const result=await providerCall(env,'signup',{...fields,returnSecureToken:true},fetcher);
 if(!result.ok&&result.code==='EMAIL_EXISTS')return;
 if(!result.ok&&result.code==='WEAK_PASSWORD')issue(400,'Choose a stronger password.');
 const account=tokenFrom(result,fields.email);
 await mailVerification(req,env,account.idToken,fetcher);
}
async function passwordUser(env,fields,fetcher){
 const login=await providerCall(env,'login',{...fields,returnSecureToken:true},fetcher);
 // The provider's enumeration protection may combine errors into INVALID_LOGIN_CREDENTIALS.
 if(!login.ok&&['INVALID_LOGIN_CREDENTIALS','EMAIL_NOT_FOUND','INVALID_PASSWORD','USER_DISABLED','INVALID_EMAIL'].includes(login.code))
  issue(401,'Email or password could not be verified.');
 const account=tokenFrom(login,fields.email);
 const data=await providerCall(env,'lookup',{idToken:account.idToken},fetcher);
 const record=data.ok&&Array.isArray(data.value?.users)&&data.value.users.length===1?data.value.users[0]:null;
 if(!record||record.disabled===true||record.localId!==account.uid||emailOf(record.email)!==fields.email)
  issue(401,'Email or password could not be verified.');
 return {idToken:account.idToken,issuer:emailAuthIssuer(env),subject:account.uid,email:fields.email,email_verified:record.emailVerified===true};
}
async function newSession(req,env,id){
 if(!env.DB?.batch)issue(503,'Registration and sign-in are temporarily unavailable.');
 const max=refreshLife(env),access=Math.min(accessLife(env),max), now=nowSec();
 const token=randomSessionToken(),refresh=randomSessionToken(),hash=await digest(token);
 const prior=cookie(req),priorRefresh=cookie(req,refreshName);
 const [priorHash,priorRefreshHash,refreshHash]=await Promise.all([prior?digest(prior):'',priorRefresh?digest(priorRefresh):'',digest(refresh)]);
 const batch=[
  statement(env,'DELETE FROM blog_email_sessions WHERE token_hash=? OR refresh_hash=? OR previous_refresh_hash=?',priorHash,priorRefreshHash,priorRefreshHash),
  statement(env,`INSERT INTO blog_email_sessions(token_hash,issuer,subject,email,created_at,expires_at,refresh_hash,refresh_expires_at)
   VALUES(?,?,?,?,?,?,?,?)`,hash,id.issuer,id.subject,id.email,now,now+access,refreshHash,now+max),
  statement(env,`DELETE FROM blog_email_sessions WHERE token_hash IN(
    SELECT token_hash FROM blog_email_sessions WHERE COALESCE(refresh_expires_at,expires_at)<=? ORDER BY expires_at LIMIT 40
   )`,now),
  statement(env,`DELETE FROM blog_email_sessions WHERE token_hash IN(
    SELECT token_hash FROM blog_email_sessions WHERE issuer=? AND subject=? AND token_hash<>? ORDER BY COALESCE(refresh_expires_at,expires_at) DESC,token_hash LIMIT -1 OFFSET 4
   )`,id.issuer,id.subject,hash)
 ];
 await env.DB.batch(batch);
 return grant(token,refresh,access,max);
}
async function refreshSession(req,env){
 const previous=cookie(req,refreshName);
 if(!previous)issue(401,'Sign in again.');
 await enforceLimits(req,env,'refresh:'+previous,'refresh');
 const previousHash=await digest(previous),now=nowSec(),issuer=emailAuthIssuer(env);
 if(!issuer)issue(503,'Registration and sign-in are temporarily unavailable.');
 const token=randomSessionToken(),refresh=randomSessionToken();
 const [hash,refreshHash]=await Promise.all([digest(token),digest(refresh)]);
 // Atomic compare-and-swap: a refresh credential can succeed only once.
 const row=await first(env,`UPDATE blog_email_sessions
   SET token_hash=?,previous_refresh_hash=refresh_hash,refresh_hash=?,expires_at=MIN(refresh_expires_at,?)
   WHERE refresh_hash=? AND refresh_expires_at>? AND issuer=?
   RETURNING expires_at,refresh_expires_at`,hash,refreshHash,now+accessLife(env),previousHash,now,issuer);
 if(!row)issue(401,'Sign in again.');
 return grant(token,refresh,row.expires_at-now,row.refresh_expires_at-now);
}
async function revoke(req,env){
 const token=cookie(req),refresh=cookie(req,refreshName);
 if(!token&&!refresh)return;
 await enforceLimits(req,env,'logout:'+(refresh??token),'logout');
 const [a,b]=await Promise.all([token?digest(token):'',refresh?digest(refresh):'']);
 await run(env,'DELETE FROM blog_email_sessions WHERE token_hash=? OR refresh_hash=? OR previous_refresh_hash=?',a,b,b);
}
export function isEmailBlogAuthPath(path){return path==='/blog/auth'||path.startsWith(routePrefix);}
export async function serveEmailBlogAuth(req,env,{fetcher=(url,init)=>fetch(url,init)}={}){
 const path=new URL(req.url).pathname;
 const action=path.startsWith(routePrefix)?path.slice(routePrefix.length):'';
 try{
  if(!open(env)||!['signup','resend','login','logout','refresh'].includes(action))issue(404,'Not found.');
  if(req.method!=='POST')return response({error:'Method not allowed.'},405,{Allow:'POST'});
  if(!strictOrigin(req,env))issue(403,'Invalid origin.');
  if(!env.DB)issue(503,'Registration and sign-in are temporarily unavailable.');
  if(action==='logout'){
   await revoke(req,env);
   return withCookies(response({ok:true}),clearPair());
  }
  if(action==='refresh'){
   return withCookies(response({ok:true}),await refreshSession(req,env));
  }
  if(!firebaseProject(env)||!providerKey(env))issue(503,'Registration and sign-in are temporarily unavailable.');
  const data=await body(req);
  const email=emailOf(data.email);
  if(!email)issue(400,'Enter a valid email.');
  const password=data.password;
  if(typeof password!=='string'||password.includes('\u0000')||enc.encode(password).length>72||
     (action==='signup'?[...password].length<12:password.length===0))
   issue(400,action==='signup'?'Use at least 12 characters and at most 72 UTF-8 bytes.':'Enter a valid password.');
  const fields={email,password};
  await enforceLimits(req,env,email,action);
  if(action==='signup'){
   await signUp(req,env,fields,fetcher);
   return response({ok:true,next:'check_email'},202);
  }
  const user=await passwordUser(env,fields,fetcher);
  if(action==='resend'){
   // Resend requires valid credentials and never starts a session.
   if(!user.email_verified){await reserveEmail(env);await mailVerification(req,env,user.idToken,fetcher);}
   return response({ok:true,next:'check_email'},202);
  }
  if(!user.email_verified)return response({error:'Verify your email before signing in.',code:'email_not_verified'},403);
  return withCookies(response({ok:true}),await newSession(req,env,user));
 }catch(e){
  const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<600?e.status:503;
  return response({error:status===503?'Registration and sign-in are temporarily unavailable.':e.message},status);
 }
}
export function createEmailAuthVerifier(env){
 async function verify(headers){
  try{
   if(!open(env)||!env.DB||!emailAuthIssuer(env))return response({error:'Unavailable.'},503);
   const token=cookie({headers});if(!token)return response({error:'Sign in required.'},401);
   const user=await first(env,`SELECT issuer,subject,email FROM blog_email_sessions
    WHERE token_hash=? AND expires_at>? AND issuer=?`,await digest(token),Math.floor(Date.now()/1000),emailAuthIssuer(env));
   if(!user)return response({error:'Sign in required.'},401);
   return response({...user,email_verified:true});
  }catch{
   return response({error:'Unavailable.'},503);
  }
 }
 return {
  // In-process native verifier avoids constructing a synthetic service request URL.
  // This method is never exposed as a public route, and only consumes the forwarded headers.
  verify,
  async fetch(req){
   if(req.method!=='GET'||req.url!=='https://blog-auth.internal/verify')return response({error:'Not found.'},404);
   return verify(req.headers);
  }
 };
}

// Owner console uses the same verified provider, with separate session storage/cookie.
export async function verifyOwnerCredentials(req,env,{fetcher=(url,init)=>fetch(url,init)}={}){
 if(!open(env)||!strictOrigin(req,env)||req.method!=='POST')issue(403,'Invalid origin.');
 const data=await body(req),email=emailOf(data.email),password=data.password;
 if(!email||typeof password!=='string'||password.length===0||password.includes('\u0000')||enc.encode(password).length>72)issue(400,'Enter valid credentials.');
 await enforceLimits(req,env,email,'login');
 // The effective allowlist is trusted worker configuration, never request data.
 const owners=(env.BLOG_OWNER_EMAILS??'').split(',').map(emailOf).filter(Boolean);
 if(owners.length!==1||email!==owners[0])issue(401,'Email or password could not be verified.');
 const identity=await passwordUser(env,{email,password},fetcher);
 if(!identity.email_verified)issue(403,'Verify your email before signing in.');
 return {issuer:identity.issuer,subject:identity.subject,email:identity.email,email_verified:true};
}
