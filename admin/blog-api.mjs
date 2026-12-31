// Vedzora Blog API. Credentials are verified only by a configured trusted Service Binding.
const prefix='/blog/api';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const coverPath=/^\/cover-images\/([^/]+)$/;
const slugPattern=/^[a-z0-9-]{1,100}$/;
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const bad=(status,message)=>{throw Object.assign(new Error(message),{status});};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const params=(env,query,...args)=>env.DB.prepare(query).bind(...args);
const list=async(env,query,...args)=>(await params(env,query,...args).all()).results;
const get=(env,query,...args)=>params(env,query,...args).first();
const write=(env,query,...args)=>params(env,query,...args).run();
const updated=r=>Number(r?.meta?.changes??r?.changes??0)>0;
const requireId=id=>{if(!uuid.test(id??''))bad(404,'Not found.');return id;};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const urlHttps=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u:null;}catch{return null;}};
const safeOrigin=value=>{const u=urlHttps(value);return u&&u.origin===value?value:null;};
const cors=(req,env)=>req.headers.get('Origin')&&req.headers.get('Origin')===safeOrigin(env.BLOG_PUBLIC_ORIGIN)?{
 'Access-Control-Allow-Origin':req.headers.get('Origin'),'Access-Control-Allow-Credentials':'true',
 'Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS',
 'Access-Control-Allow-Headers':'Content-Type, Authorization, X-File-Name',
 'Access-Control-Max-Age':'600'
}:{};
const finish=(req,env,res)=>{
 const headers=new Headers(res.headers);
 headers.append('Vary','Origin');
 for(const [k,v] of Object.entries(cors(req,env)))headers.set(k,v);
 return new Response(res.body,{status:res.status,headers});
};
const trustedOrigin=(req,env)=>{
 const origin=req.headers.get('Origin');
 return Boolean(origin&&(origin===new URL(req.url).origin||origin===safeOrigin(env.BLOG_PUBLIC_ORIGIN)));
};
async function input(req, max=420000){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')??''))bad(415,'Use JSON.');
 const reader=req.body?.getReader();
 if(!reader)bad(400,'Missing request body.');
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let bytes=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   bytes+=value.byteLength;
   if(bytes>max){await reader.cancel().catch(()=>{});bad(413,'Request is too large.');}
   text+=decoder.decode(value,{stream:true});
  }
  const parsed=JSON.parse(text+decoder.decode());
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))bad(400,'Invalid request.');
  return parsed;
 }catch(error){if(error?.status)throw error;bad(400,'Invalid JSON.');}
}
function field(value,min,max,label){
 if(typeof value!=='string')bad(400,label+' is required.');
 const result=value.trim();
 // Store plain text, including code and line breaks. HTML is not interpreted on this API.
 if(result.length<min||result.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(result))bad(400,'Check '+label.toLowerCase()+'.');
 return result;
}
const enc=new TextEncoder();
async function throttle(binding,key){
 if(!binding?.limit)bad(503,'Rate limiting is unavailable.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(key))), b=>b.toString(16).padStart(2,'0')).join('');
 if(!(await binding.limit({key:hash}))?.success)bad(429,'Too many requests. Try again shortly.');
}
async function throttleIp(req,env,coverOnly=false){
 const ip=req.headers.get('CF-Connecting-IP')?.toLowerCase()??'';
 // Supplied by Cloudflare on the public edge, not forwarded from caller data.
 if(!ip||ip.length>45||!/^[0-9a-f:.]+$/.test(ip))bad(503,'Rate limiting is unavailable.');
 if(coverOnly){
  // Stable project + configured public origin separates counters even if another binding shares a namespace.
  const origin=safeOrigin(env.BLOG_PUBLIC_ORIGIN);
  if(!origin)bad(503,'Rate limiting is unavailable.');
  await throttle(env.BLOG_COVER_IP_LIMITER,'rvrai/VEDZORA-WEB:blog-cover:v1:'+origin+':ip:'+ip);
 }
 else await throttle(env.BLOG_API_IP_LIMITER,'blog-api:ip:'+ip);
}
const readOptionalIdentity=(req,env)=>identity(req,env,{readRate:true}).catch(e=>{if(e?.status===429)throw e;return null;});
function authReady(env){return Boolean(env.BLOG_AUTH?.fetch&&env.BLOG_AUTH_ISSUER&&urlHttps(env.BLOG_AUTH_ISSUER)&&urlHttps(env.BLOG_SIGN_IN_URL));}
function roleFor(verifiedEmail,env,req){
 const allow=(env.BLOG_OWNER_EMAILS??'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(allow.includes(verifiedEmail))return 'admin';
 // Staging public-blog moderation only; never enlarge the exact-one Owner Studio allowlist.
 const extra=(typeof env.BLOG_ADDITIONAL_OWNER_EMAIL==='string'?env.BLOG_ADDITIONAL_OWNER_EMAIL:'').trim().toLowerCase();
 const staged=env.BLOG_PUBLIC_ORIGIN==='https://staging.vedzora.com'&&env.BLOG_FIREBASE_PROJECT_ID==='vedzora-staging'&&
   new URL(req.url).origin==='https://staging.vedzora.com';
 return staged&&extra.length<=254&&/^[^\s,@]+@[^\s,@]+\.[^\s,@]+$/.test(extra)&&verifiedEmail===extra?'admin':'member';
}
async function identity(req,env,{create=false,required=false,readRate=false}={}){
 if(!authReady(env)){
  if(required)bad(503,'Sign-in is not configured.');
  return null;
 }
 const forwarded=new Headers();
 for(const key of ['Cookie','Authorization','Cf-Access-Jwt-Assertion']){
  const value=req.headers.get(key);if(value)forwarded.set(key,value);
 }
 if(![...forwarded.keys()].length){if(required)bad(401,'Sign in first.');return null;}
 // Service binding only; no network destination or signer is taken from user input.
 const auth=typeof env.BLOG_AUTH.verify==='function'?await env.BLOG_AUTH.verify(forwarded):
  await env.BLOG_AUTH.fetch(new Request('https://blog-auth.internal/verify',{method:'GET',headers:forwarded,redirect:'error'}));
 if(auth.status===401||auth.status===403){if(required)bad(401,'Sign in first.');return null;}
 if(!auth.ok)bad(503,'Sign-in is temporarily unavailable.');
 let session;try{session=await auth.json();}catch{bad(503,'Sign-in is temporarily unavailable.');}
 const email=typeof session?.email==='string'?session.email.trim().toLowerCase():'';
 if(session?.issuer!==env.BLOG_AUTH_ISSUER||session.email_verified!==true||!emailPattern.test(email)||email.length>254||typeof session.subject!=='string'||!session.subject.trim()||session.subject.length>255||/[\u0000-\u001f\u007f]/u.test(session.subject)){
  if(required)bad(401,'A verified account is required.');return null;
 }
 if(readRate)await throttle(env.BLOG_READ_LIMITER,'blog-api:reader:'+session.issuer+':'+session.subject);
 let row=await get(env,'SELECT id,display_name,state FROM blog_accounts WHERE issuer=? AND subject=?',session.issuer,session.subject);
 if(!row&&create){
  const supplied=typeof session.display_name==='string'?session.display_name.replace(/[\u0000-\u001f\u007f]/gu,' ').trim().slice(0,80):'';
  // A mailbox is private. Never fall back to its address as a public author name.
  const name=supplied&&!supplied.includes('@')?supplied:'Vedzora member';
  await write(env,'INSERT INTO blog_accounts(id,issuer,subject,display_name) VALUES(?,?,?,?) ON CONFLICT(issuer,subject) DO NOTHING',crypto.randomUUID(),session.issuer,session.subject,name);
  row=await get(env,'SELECT id,display_name,state FROM blog_accounts WHERE issuer=? AND subject=?',session.issuer,session.subject);
 }
 if(!row||row.state!=='active'){if(required)bad(403,'Account unavailable.');return null;}
 return {id:row.id,display_name:row.display_name,role:roleFor(email,env,req)};
}
async function requestActor(req,env,useUploadLimit){
 if(!trustedOrigin(req,env))bad(403,'Invalid origin.');
 const actor=await identity(req,env,{create:true,required:true});
 const limiter=useUploadLimit?(env.BLOG_UPLOAD_LIMITER??env.BLOG_WRITE_LIMITER):env.BLOG_WRITE_LIMITER;
 if(!limiter?.limit)bad(503,'Posting is temporarily unavailable.');
 const r=await limiter.limit({key:actor.id});
 if(!r?.success)bad(429,'Too many requests. Try again shortly.');
 return actor;
}
const publicPostCols=`p.id,p.slug,p.title,p.excerpt,p.published_at,a.display_name AS author_name,
 (SELECT count(*) FROM blog_votes v WHERE v.post_id=p.id AND v.vote=1) AS likes,
 (SELECT count(*) FROM blog_votes v WHERE v.post_id=p.id AND v.vote=-1) AS dislikes`;
const ownPostCols='id,slug,title,excerpt,body,status,created_at,updated_at,published_at,revision';
const orderToken=/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\|([0-9a-f-]{36})$/i;
function pagination(url){
 const raw=url.searchParams.get('limit');
 if(raw!==null&&!/^\d{1,2}$/.test(raw))bad(400,'Invalid page size.');
 const limit=raw===null?15:Math.max(1,Math.min(30,Number(raw)));
 const cursor=url.searchParams.get('cursor');
 const m=cursor===null?null:orderToken.exec(cursor);
 if(cursor!==null&&(!m||!uuid.test(m[2])))bad(400,'Invalid cursor.');
 return {limit,cursor:m?[m[1],m[2]]:null};
}
// Numbered public listing only. The exclusive UTC second cutoff keeps later
// publications from shifting pages in an active browsing session.
function numberedPagination(url){
 const raw=url.searchParams.get('page'),supplied=url.searchParams.get('before');
 if(!/^[1-9]\d{0,5}$/.test(raw??'')||url.searchParams.has('cursor')||
    url.searchParams.getAll('page').length!==1||url.searchParams.getAll('before').length>1)bad(400,'Invalid article page.');
 const now=new Date().toISOString().slice(0,19)+'Z';
 if(supplied!==null){
  const time=Date.parse(supplied);
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(supplied)||!Number.isFinite(time)||
     new Date(time).toISOString().slice(0,19)+'Z'!==supplied||supplied>now)bad(400,'Invalid article snapshot.');
 }
 const before=supplied??now;
 const {limit}=pagination(url);
 return {number:Number(raw),limit,before,cutoff:before.slice(0,19).replace('T',' ')};
}
// Build a bounded, factual preview from the already-approved public article.
// Short author summaries remain visible; add real article prose, never fabricated text.
function listingPreview(excerpt,body){
 const clean=value=>String(value??'').replace(/\u0060{3}[^]*?(?:\u0060{3}|$)/g,' ').replace(/\[([^\]\n]+)\]\([^)\n]+\)/g,'$1').replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+/g,' ').replace(/[#*_\u0060]/g,' ').replace(/\s+/g,' ').trim();
 const first=clean(excerpt),prose=clean(body);
 const combined=first.length>=300||!prose?first:!first||prose.startsWith(first)?prose:first+' '+prose;
 const chars=Array.from(combined);
 if(chars.length<=460)return combined;
 const clipped=chars.slice(0,459).join('');
 return (clipped.replace(/\s+\S*$/,'')||clipped)+'…';
}
function page(rows,limit,dateKey){
 const items=rows.slice(0,limit),last=items.at(-1);
 return {items,next:rows.length>limit&&last?last[dateKey]+'|'+last.id:null};
}
const disabledAttachments={enabled:false,allowed_types:[],allowed_extensions:[],max_bytes:0,max_files:0,photo_max_bytes:0,photo_max_files:0};
async function addCovers(attachments,env,items){
 if(!attachments?.covers||!items.length)return items;
 let rows;try{rows=await attachments.covers(env,items.map(item=>item.id));}catch{return items;}
 const byPost=new Map((Array.isArray(rows)?rows:[]).map(cover=>[cover.post_id,cover]));
 return items.map(item=>{
  const cover=byPost.get(item.id);
  return cover&&typeof cover.id==='string'&&uuid.test(cover.id)?{...item,cover:{id:cover.id, ...(typeof cover.alt_text==='string'?{alt_text:cover.alt_text}:{})}}:item;
 });
}
async function addAttachments(attachments,env,post,actor,visibility){
 if(!attachments?.list)return {...post,attachments:[]};
 const items=await attachments.list(env,post.id,{actor,visibility});
 return {...post,attachments:Array.isArray(items)?items:[]};
}
async function ownPost(env,id,actor,editable=false){
 requireId(id);
 const post=await get(env,`SELECT ${ownPostCols},author_id FROM blog_posts WHERE id=? AND author_id=?`,id,actor.id);
 if(!post)bad(404,'Post not found.');
 if(editable&&!['draft','rejected'].includes(post.status))bad(409,'This post cannot be edited in its current state.');
 return post;
}
function payload(row){const {author_id,...post}=row;return post;}
function makeSlug(title,id){
 const key=title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,76).replace(/-+$/,'')||'post';
 return key+'-'+id.slice(0,12);
}
function audit(env,actor,event,type,id,from,to){
 return params(env,`INSERT INTO blog_audit(id,actor_id,event,target_type,target_id,before_status,after_status)
 SELECT ?,?,?,?,?,?,? WHERE changes() > 0`,crypto.randomUUID(),actor.id,event,type,id,from,to);
}
async function transition(env,actor,table,type,id,from,to,owner=false,revision){
 // Table and column fragments are selected by internal route code only, never by inputs.
 const extra=table==='blog_posts'?(to==='published'?",revision=revision+1,updated_at=CURRENT_TIMESTAMP,published_at=CURRENT_TIMESTAMP":",revision=revision+1,updated_at=CURRENT_TIMESTAMP"):'';
 const ownership=owner?' AND author_id=?':'';
 const matchRevision=table==='blog_posts'&&revision!==undefined?' AND revision=?':'';
 const visibility=table==='blog_comments'&&to==='visible'?" AND EXISTS(SELECT 1 FROM blog_posts WHERE id=blog_comments.post_id AND status='published') AND (parent_id IS NULL OR EXISTS(SELECT 1 FROM blog_comments parent WHERE parent.id=blog_comments.parent_id AND parent.post_id=blog_comments.post_id AND parent.parent_id IS NULL AND parent.status='visible'))":'';
 const step=params(env,`UPDATE ${table} SET status=?${extra} WHERE id=? AND status=?${ownership}${visibility}${matchRevision}`,to,id,from,...(owner?[actor.id]:[]),...(matchRevision?[revision]:[]));
 const result=await env.DB.batch([step,audit(env,actor,owner?'author_transition':'moderation',type,id,from,to)]);
 if(!updated(result[0]))bad(409,'This item changed. Reload and try again.');
}
async function verifyPublished(env,id){
 requireId(id);if(!await get(env,"SELECT id FROM blog_posts WHERE id=? AND status='published'",id))bad(404,'Post not found.');
}
async function visibleParent(env,postId,id){
 requireId(id);
 const row=await get(env,"SELECT id FROM blog_comments WHERE id=? AND post_id=? AND parent_id IS NULL AND status='visible'",id,postId);
 if(!row)bad(409,'Replies must target a visible top-level comment on this post.');
}
const moderation={
 post:{table:'blog_posts',state:{pending:['published','rejected','archived'],published:['archived'],rejected:['archived']}},
 comment:{table:'blog_comments',state:{pending:['visible','hidden','removed'],visible:['hidden','removed'],hidden:['visible','removed']}}
};
async function readRoute(req,env,ctx,attachments,path,url){
 if(path==='/session'){
  const actor=await identity(req,env,{create:true,readRate:true});
  const caps=attachments?.capabilities?await attachments.capabilities(env,actor):null;
  return json({user:actor,sign_in_url:authReady(env)?urlHttps(env.BLOG_SIGN_IN_URL).href:null,capabilities:{attachments:{...disabledAttachments,...caps}}});
 }
 if(path==='/posts'){
  if(url.searchParams.has('page')){
   const {number,limit,before,cutoff}=numberedPagination(url);
   const eligible="FROM blog_posts p JOIN blog_accounts a ON a.id=p.author_id WHERE p.status='published' AND p.published_at<?";
   // D1 batch is atomic: both reads use the same snapshot of currently visible posts.
   const [countResult,rowResult]=await env.DB.batch([
    params(env,'SELECT count(*) AS total '+eligible,cutoff),
    params(env,`SELECT ${publicPostCols},substr(p.body,1,2200) AS preview_source ${eligible} ORDER BY p.published_at DESC,p.id DESC LIMIT ? OFFSET ?`,cutoff,limit,(number-1)*limit)
   ]);
   const total=Number(countResult.results?.[0]?.total);
   if(!Number.isSafeInteger(total)||total<0||!Array.isArray(rowResult.results))bad(503,'Blog is temporarily unavailable.');
   const items=rowResult.results.map(({preview_source,...row})=>({...row,preview:listingPreview(row.excerpt,preview_source)}));
   return json({items:await addCovers(attachments,env,items),page:number,total,totalPages:Math.max(1,Math.ceil(total/limit)),pageSize:limit,before});
  }
  const {limit,cursor}=pagination(url);
  const rows=await list(env,`SELECT ${publicPostCols},substr(p.body,1,2200) AS preview_source FROM blog_posts p JOIN blog_accounts a ON a.id=p.author_id WHERE p.status='published'
   ${cursor?'AND (p.published_at<? OR (p.published_at=? AND p.id<?))':''} ORDER BY p.published_at DESC,p.id DESC LIMIT ?`,...(cursor?[cursor[0],cursor[0],cursor[1]]:[]),limit+1);
  const result=page(rows.map(({preview_source,...row})=>({...row,preview:listingPreview(row.excerpt,preview_source)})),limit,'published_at');
  return json({...result,items:await addCovers(attachments,env,result.items)});
 }
 let m=path.match(/^\/posts\/([^/]+)\/comments$/);
 if(m){
  const id=m[1];await verifyPublished(env,id);
  const {limit,cursor}=pagination(url);
  const rows=await list(env,`SELECT c.id,c.parent_id,c.body,c.created_at,a.display_name AS author_name FROM blog_comments c
   JOIN blog_accounts a ON a.id=c.author_id WHERE c.post_id=? AND c.status='visible'
   AND EXISTS(SELECT 1 FROM blog_posts p WHERE p.id=c.post_id AND p.status='published')
   AND (c.parent_id IS NULL OR EXISTS(SELECT 1 FROM blog_comments parent WHERE parent.id=c.parent_id AND parent.post_id=c.post_id AND parent.status='visible'))
   ${cursor?'AND (c.created_at>? OR (c.created_at=? AND c.id>?))':''} ORDER BY c.created_at,c.id LIMIT ?`,id,...(cursor?[cursor[0],cursor[0],cursor[1]]:[]),limit+1);
  return json(page(rows,limit,'created_at'));
 }
 m=path.match(/^\/posts\/([^/]+)$/);
 if(m){
  if(!slugPattern.test(m[1]))bad(404,'Post not found.');
  const post=await get(env,`SELECT ${publicPostCols},p.body FROM blog_posts p JOIN blog_accounts a ON a.id=p.author_id WHERE p.status='published' AND p.slug=?`,m[1]);
  if(!post)bad(404,'Post not found.');
  const actor=await readOptionalIdentity(req,env);
  const vote=actor?await get(env,'SELECT vote FROM blog_votes WHERE post_id=? AND voter_id=?',post.id,actor.id):null;
  return json({post:await addAttachments(attachments,env,{...post,viewer_vote:vote?.vote??0},actor,'public')});
 }
 m=path.match(coverPath);
 if(m){
  if(!attachments?.handle)bad(404,'Attachment not found.');
  return attachments.handle(req,env,ctx,{kind:'cover-download',attachmentId:requireId(m[1])});
 }
 m=path.match(/^\/attachments\/([^/]+)$/);
 if(m){
  if(!attachments?.handle)bad(404,'Attachment not found.');
  return attachments.handle(req,env,ctx,{kind:'download',attachmentId:requireId(m[1]),actor:await readOptionalIdentity(req,env)});
 }
 if(path==='/drafts'||path.startsWith('/drafts/')||path.startsWith('/moderation/')){
  const actor=await identity(req,env,{required:true,readRate:true});
  if(path==='/drafts'){
   const {limit,cursor}=pagination(url);
   const rows=await list(env,`SELECT id,slug,title,excerpt,status,created_at,updated_at,published_at FROM blog_posts WHERE author_id=?
    ${cursor?'AND (created_at<? OR (created_at=? AND id<?))':''} ORDER BY created_at DESC,id DESC LIMIT ?`,actor.id,...(cursor?[cursor[0],cursor[0],cursor[1]]:[]),limit+1);
   return json(page(rows,limit,'created_at'));
  }
  m=path.match(/^\/drafts\/([^/]+)$/);
  if(m)return json({post:await addAttachments(attachments,env,payload(await ownPost(env,m[1],actor)),actor,'owner')});
  if(actor.role!=='admin')bad(403,'Owner access required.');
  if(path==='/moderation/posts'){
   return json({items:await list(env,`SELECT p.id,p.slug,p.title,p.excerpt,p.body,p.status,p.updated_at,a.display_name AS author_name FROM blog_posts p JOIN blog_accounts a ON a.id=p.author_id WHERE p.status='pending' ORDER BY p.updated_at DESC,p.id DESC LIMIT 25`)});
  }
  const mediaReview=path.match(/^\/moderation\/attachments\/([^/]+)\/view$/);
  if(mediaReview){
   if(!attachments?.handle)bad(404,'Attachment not found.');
   return attachments.handle(req,env,ctx,{kind:'review',attachmentId:requireId(mediaReview[1]),actor});
  }
  if(path==='/moderation/attachments')return json({items:attachments?.pending?await attachments.pending(env,actor):[]});
  if(path==='/moderation/comments'){
   return json({items:await list(env,`SELECT c.id,c.post_id,c.parent_id,c.body,c.status,c.created_at,a.display_name AS author_name FROM blog_comments c JOIN blog_accounts a ON a.id=c.author_id WHERE c.status='pending' ORDER BY c.created_at DESC,c.id DESC LIMIT 25`)});
  }
 }
 bad(404,'Not found.');
}
async function changeRoute(req,env,ctx,attachments,path){
 const method=req.method;
 const isUpload=(method==='POST'||method==='PUT')&&/^\/drafts\/[0-9a-f-]{36}\/attachments(?:\/[0-9a-f-]{36}\/(?:parts\/\d{1,4}|complete))?$/i.test(path);
 const backfillUpload=(method==='POST'||method==='PUT')&&/^\/moderation\/posts\/[0-9a-f-]{36}\/cover-backfill(?:\/[0-9a-f-]{36}\/(?:parts\/0|complete))?$/i.test(path);
 const actor=await requestActor(req,env,isUpload||backfillUpload);
 if(path==='/drafts'&&method==='POST'){
  const d=await input(req),id=crypto.randomUUID(),title=field(d.title,1,160,'Title'),body=field(d.body,1,100000,'Body');
  const excerpt=own(d,'excerpt')?field(d.excerpt,0,320,'Excerpt'):'';
  const fresh="author_id=? AND created_at>=datetime('now','-12 seconds') AND title=? AND excerpt=? AND body=?";
  const result=await write(env,`INSERT INTO blog_posts(id,author_id,slug,title,excerpt,body)
   SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM blog_posts WHERE ${fresh})`,id,actor.id,makeSlug(title,id),title,excerpt,body,actor.id,title,excerpt,body);
  if(updated(result))return json({post:payload(await ownPost(env,id,actor))},201);
  const existing=await get(env,`SELECT ${ownPostCols} FROM blog_posts WHERE ${fresh} ORDER BY created_at DESC,id LIMIT 1`,actor.id,title,excerpt,body);
  if(!existing)bad(409,'Draft changed. Refresh and try again.');
  return json({post:payload(existing)});
 }
 let m=path.match(/^\/drafts\/([^/]+)$/);
 if(m&&method==='PATCH'){
  const post=await ownPost(env,m[1],actor,true),d=await input(req);
  const title=own(d,'title')?field(d.title,1,160,'Title'):post.title;
  const body=own(d,'body')?field(d.body,1,100000,'Body'):post.body;
  const excerpt=own(d,'excerpt')?field(d.excerpt,0,320,'Excerpt'):post.excerpt;
  const same=entry=>entry.status==='draft'&&entry.title===title&&entry.body===body&&entry.excerpt===excerpt;
  const revision=d.revision??post.revision;
  if(!Number.isSafeInteger(revision)||revision<1)bad(400,'Invalid draft revision.');
  if(same(post))return json({post:payload(post)});
  if(revision!==post.revision)bad(409,'This post changed. Reload and try again.');
  const result=await write(env,"UPDATE blog_posts SET title=?,body=?,excerpt=?,status='draft',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status IN('draft','rejected') AND revision=?",title,body,excerpt,post.id,actor.id,revision);
  const current=await ownPost(env,post.id,actor);
  if(!updated(result)&&!same(current))bad(409,'This post changed. Reload and try again.');
  return json({post:payload(current)});
 }
 if(m&&method==='DELETE'){
  const p=await ownPost(env,m[1],actor,true);
  await transition(env,actor,'blog_posts','post',p.id,p.status,'archived',true,p.revision);
  return json({post:payload(await ownPost(env,p.id,actor))});
 }
 m=path.match(/^\/drafts\/([^/]+)\/submit$/);
 if(m&&method==='POST'){
  const post=await ownPost(env,m[1],actor);
  if(post.status==='pending')return json({post:payload(post)});
  if(!['draft','rejected'].includes(post.status))bad(409,'This post is no longer open for editing.');
  const data=req.body?await input(req,1000):{};
  const revision=data.revision??post.revision;
  if(!Number.isSafeInteger(revision)||revision<1)bad(400,'Invalid draft revision.');
  if(revision!==post.revision)bad(409,'This post changed. Reload and try again.');
  try{await transition(env,actor,'blog_posts','post',post.id,post.status,'pending',true,revision);}
  catch(e){if(e?.status!==409||(await ownPost(env,post.id,actor)).status!=='pending')throw e;}
  return json({post:payload(await ownPost(env,post.id,actor))});
 }
 m=path.match(/^\/posts\/([^/]+)\/vote$/);
 if(m&&method==='PUT'){
  const id=m[1];await verifyPublished(env,id);
  const {value}=await input(req,1000);
  if(![-1,0,1].includes(value))bad(400,'Vote must be -1, 0, or 1.');
  if(value===0){
   await write(env,"DELETE FROM blog_votes WHERE post_id=? AND voter_id=? AND EXISTS(SELECT 1 FROM blog_posts WHERE id=? AND status='published')",id,actor.id,id);
  }else{
   await write(env,`INSERT INTO blog_votes(post_id,voter_id,vote)
    SELECT id,?,? FROM blog_posts WHERE id=? AND status='published'
    ON CONFLICT(post_id,voter_id) DO UPDATE SET vote=excluded.vote`,actor.id,value,id);
  }
  const tally=await get(env,`SELECT (SELECT count(*) FROM blog_votes WHERE post_id=p.id AND vote=1) AS likes,(SELECT count(*) FROM blog_votes WHERE post_id=p.id AND vote=-1) AS dislikes,
   COALESCE((SELECT vote FROM blog_votes WHERE post_id=p.id AND voter_id=?),0) AS value FROM blog_posts p WHERE p.id=? AND p.status='published'`,actor.id,id);
  if(!tally)bad(404,'Post not found.');
  return json(tally);
 }
 m=path.match(/^\/posts\/([^/]+)\/comments$/);
 if(m&&method==='POST'){
  const postId=m[1];await verifyPublished(env,postId);
  const d=await input(req,20000),id=crypto.randomUUID(),body=field(d.body,1,4000,'Comment'),parent=d.parent_id??null;
  if(parent!==null){if(typeof parent!=='string')bad(400,'Invalid parent.');await visibleParent(env,postId,parent);}
  const fresh="post_id=? AND author_id=? AND parent_id IS ? AND created_at>=datetime('now','-12 seconds') AND body=?";
  const cols='id,post_id,parent_id,body,status,created_at';
  let result;
  try{result=await write(env,`INSERT INTO blog_comments(id,post_id,author_id,parent_id,body,status)
   SELECT ?,id,?,?,?,'pending' FROM blog_posts WHERE id=? AND status='published'
   AND NOT EXISTS(SELECT 1 FROM blog_comments WHERE ${fresh})`,id,actor.id,parent,body,postId,postId,actor.id,parent,body);}
  catch(error){if(parent!==null&&String(error).includes('Replies need a top-level comment'))bad(409,'Parent comment is no longer visible.');throw error;}
  const created=updated(result);
  if(!created)await verifyPublished(env,postId);
  const comment=created?await get(env,`SELECT ${cols} FROM blog_comments WHERE id=? AND author_id=?`,id,actor.id):
   await get(env,`SELECT ${cols} FROM blog_comments WHERE ${fresh} ORDER BY created_at DESC,id LIMIT 1`,postId,actor.id,parent,body);
  if(!comment)bad(409,'Comment changed. Refresh and try again.');
  return json({comment:{...comment,author_name:actor.display_name}},created?201:200);
 }
 m=path.match(/^\/drafts\/([^/]+)\/attachments(?:\/([^/]+)\/(parts\/(\d+)|complete))?$/);
 if(m&&attachments?.handle){
  const [,postId,attachmentId,action,part]=m;
  const kind=!action&&method==='POST'?'start':action?.startsWith('parts/')&&method==='PUT'?'part':action==='complete'&&method==='POST'?'complete':null;
  if(!kind)bad(404,'Not found.');
  if(attachmentId)requireId(attachmentId);
  if(part!==undefined&&!/^\d{1,4}$/.test(part))bad(400,'Invalid upload part.');
  const draft=await ownPost(env,postId,actor,true);
  return attachments.handle(req,env,ctx,{kind,postId,attachmentId,part:part===undefined?undefined:Number(part),actor,draft});
 }
 m=path.match(/^\/moderation\/posts\/([^/]+)\/cover-backfill(?:\/([^/]+)\/(parts\/0|complete|approve))?$/);
 if(m&&attachments?.handle){
  if(actor.role!=='admin')bad(403,'Owner access required.');
  const [,postId,attachmentId,action]=m;
  requireId(postId);if(attachmentId)requireId(attachmentId);
  const kind=!action&&method==='POST'?'backfill-start':action==='parts/0'&&method==='PUT'?'backfill-part':action==='complete'&&method==='POST'?'backfill-complete':action==='approve'&&method==='POST'?'backfill-approve':null;
  if(!kind)bad(404,'Not found.');
  return attachments.handle(req,env,ctx,{kind,postId,attachmentId,part:0,actor});
 }
 m=path.match(/^\/moderation\/(posts|comments|attachments)\/([^/]+)$/);
 if(m&&['PATCH','POST'].includes(method)){
  if(actor.role!=='admin')bad(403,'Owner access required.');
  const id=requireId(m[2]),type=m[1].slice(0,-1);
  if(type==='attachment'){
   if(!attachments?.handle)bad(404,'Attachment not found.');
   return attachments.handle(req,env,ctx,{kind:'moderate',attachmentId:id,actor});
  }
  const spec=moderation[type],d=await input(req,2000);
  if(typeof d.status!=='string')bad(400,'Status is required.');
  const row=await get(env,`SELECT * FROM ${spec.table} WHERE id=?`,id);
  if(!row)bad(404,'Item not found.');
  if(row.status===d.status)return json({id,status:row.status});
  if(!spec.state[row.status]?.includes(d.status))bad(409,'That moderation action is not available.');
  if(type==='comment'&&d.status==='visible'){
   await verifyPublished(env,row.post_id);
   if(row.parent_id)await visibleParent(env,row.post_id,row.parent_id);
  }
  try{await transition(env,actor,spec.table,type,id,row.status,d.status,false,row.revision);}
  catch(e){if(e?.status!==409||(await get(env,`SELECT status FROM ${spec.table} WHERE id=?`,id))?.status!==d.status)throw e;}
  return json({id,status:d.status});
 }
 bad(404,'Not found.');
}
export function isBlogApi(path){return path===prefix||path.startsWith(prefix+'/');}
export async function serveBlog(req,env,ctx,{attachments}={}){
 try{
  const url=new URL(req.url),path=url.pathname.slice(prefix.length);
  if(env.BLOG_ENABLED!=='on'||!env.DB)bad(404,'Blog API is disabled.');
  // Separate, bounded public-cover budget. Source downloads and mutations keep the existing one.
  const coverOnly=req.method==='GET'&&uuid.test(path.match(coverPath)?.[1]??'');
  await throttleIp(req,env,coverOnly);
  if(req.method==='OPTIONS'){
   if(!trustedOrigin(req,env))bad(403,'Invalid origin.');
   return finish(req,env,new Response(null,{status:204}));
  }
  const result=req.method==='GET'
   ?await readRoute(req,env,ctx,attachments,path,url)
   :await changeRoute(req,env,ctx,attachments,path);
  return finish(req,env,result);
 }catch(error){
  const status=Number.isInteger(error?.status)&&error.status>=400&&error.status<600?error.status:503;
  return finish(req,env,json({error:status===503?'Blog is temporarily unavailable.':error.message},status));
 }
}
