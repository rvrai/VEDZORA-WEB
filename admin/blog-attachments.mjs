import {UploadError,uploadPlan,partKey,partLength,receiveUploadPart,attachmentHeaders,PART_BYTES,PHOTO_MAX,ADMIN_MAX,AUTHOR_PHOTOS_PER_POST,COMMUNITY_STORAGE_MAX} from './blog-uploads.mjs';

const files = env => env.BLOG_MEDIA_ENABLED==='true'&&env.BLOG_MEDIA&&env.DB;
const json = (val,status=200) => new Response(JSON.stringify(val),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const statement = (env,text,...args) => env.DB.prepare(text).bind(...args);
const first = (env,text,...args) => statement(env,text,...args).first();
const exec = async (env,text,...args) => (await statement(env,text,...args).run()).meta.changes;
const idOK = value => typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value);
const roleOf = actor => actor.role==='admin'?'admin':'author';
const url = id => '/blog/api/attachments/'+id;
const rowFields='u.id,u.post_id,u.uploader_id,u.name,u.mime,u.byte_length,u.photo,u.parts,u.status';
const rowPlan = r => ({name:r.name,mime:r.mime,bytes:r.byte_length,parts:r.parts,photo:!!r.photo});
const dto = r => ({id:r.id,name:r.name,mime:r.mime,size:r.byte_length,photo:!!r.photo,status:r.status,...(r.status==='approved'?{href:url(r.id)}:{})});
const photoLimit = AUTHOR_PHOTOS_PER_POST;
const attachmentLimit = 5;

async function body(req) {
  const reader=req.body?.getReader();
  if(!reader) throw new UploadError(400,'Provide attachment metadata.');
  const parts=[];let size=0;
  while(true){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>4096){await reader.cancel();throw new UploadError(413,'Attachment metadata is too large.');}
   parts.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  try{const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(value&&typeof value==='object'&&!Array.isArray(value))return value;}
  catch{}
  throw new UploadError(400,'Invalid attachment metadata.');
}

async function start(req,env,{postId,actor}) {
 const {name,mime,size,photo,request_key:key}=await body(req),role=roleOf(actor);
 if(!idOK(key))throw new UploadError(400,'Invalid upload request key.');
 const plan=uploadPlan({role,name,mime,size,photo:photo===true});
 const id=crypto.randomUUID();
 const existing=async()=>{
  const old=await first(env,`SELECT ${rowFields} FROM blog_uploads u JOIN blog_posts p ON p.id=u.post_id WHERE u.post_id=? AND u.uploader_id=? AND u.request_key=? AND p.author_id=? AND p.status IN ('draft','rejected')`,postId,actor.id,key,actor.id);
  if(!old)return null;
  if(old.name!==plan.name||old.mime!==plan.mime||old.byte_length!==plan.bytes||!!old.photo!==plan.photo)throw new UploadError(409,'That upload request key was used for another file.');
  if(!['uploading','pending','approved'].includes(old.status))throw new UploadError(409,'That upload was closed. Start a new upload.');
  return json({attachment_id:old.id,parts:old.parts,part_size:PART_BYTES});
 };
 const prior=await existing();if(prior)return prior;
 const changes=await exec(env,`INSERT OR IGNORE INTO blog_uploads(id,post_id,uploader_id,name,mime,byte_length,photo,parts,request_key)
 SELECT ?,p.id,?,?,?,?,?,?,? FROM blog_posts p
 WHERE p.id=? AND p.author_id=? AND p.status IN ('draft','rejected')
 AND ?+COALESCE((SELECT SUM(byte_length) FROM blog_uploads WHERE status<>'removed'),0) <= ?
 AND (SELECT COUNT(*) FROM blog_uploads WHERE post_id=p.id AND photo=? AND status<>'removed') < ?
 AND (SELECT COUNT(*) FROM blog_uploads WHERE uploader_id=? AND status='uploading') < 5`,
 id,actor.id,plan.name,plan.mime,plan.bytes,Number(plan.photo),plan.parts,key,postId,actor.id,plan.bytes,COMMUNITY_STORAGE_MAX,Number(plan.photo),plan.photo?photoLimit:attachmentLimit,actor.id);
 if(!changes){const replay=await existing();if(replay)return replay;throw new UploadError(409,'The draft is not uploadable or the storage allowance is full.');}
 return json({attachment_id:id,parts:plan.parts,part_size:PART_BYTES},201);
}
async function getOwned(env,{actor,postId,attachmentId}){
 const row=await first(env,`SELECT ${rowFields} FROM blog_uploads u JOIN blog_posts p ON p.id=u.post_id
 WHERE u.id=? AND p.id=? AND u.uploader_id=? AND p.author_id=? AND p.status IN ('draft','rejected')`,attachmentId,postId,actor.id,actor.id);
 if(!row) throw new UploadError(404,'Attachment not found.');
 return row;
}
async function part(req,env,p){
 const row=await getOwned(env,p),plan=rowPlan(row),index=Number(p.part);
 if(row.status!=='uploading') throw new UploadError(409,'This upload is already closed.');
 const expected=partLength(plan,index),key=partKey(row.id,index);
 const bytes=await receiveUploadPart(req,plan,index);
 const inserted=await exec(env,`INSERT OR IGNORE INTO blog_upload_parts(upload_id,part,byte_length)
 SELECT id,?,? FROM blog_uploads WHERE id=? AND status='uploading'`,index,expected,row.id);
 if(!inserted){
  const prior=await first(env,'SELECT stored FROM blog_upload_parts WHERE upload_id=? AND part=?',row.id,index);
  if(prior?.stored) return json({stored:true,part:index});
  throw new UploadError(409,'That part is already in progress.');
 }
 try{
  await env.BLOG_MEDIA.put(key,bytes);
  await exec(env,'UPDATE blog_upload_parts SET stored=1 WHERE upload_id=? AND part=?',row.id,index);
 }catch(error){
  try{await env.BLOG_MEDIA.delete(key);await exec(env,'DELETE FROM blog_upload_parts WHERE upload_id=? AND part=? AND stored=0',row.id,index);}catch{}
  throw new UploadError(503,'Storage is temporarily unavailable.');
 }
 return json({stored:true,part:index});
}
async function complete(env,p){
 const row=await getOwned(env,p);
 if(row.status==='pending') return json({attachment:dto(row)});
 const done=await exec(env,`UPDATE blog_uploads SET status='pending' WHERE id=? AND status='uploading'
 AND parts=(SELECT COUNT(*) FROM blog_upload_parts WHERE upload_id=? AND stored=1)
 AND byte_length=(SELECT SUM(byte_length) FROM blog_upload_parts WHERE upload_id=? AND stored=1)`,row.id,row.id,row.id);
 if(!done) throw new UploadError(409,'Upload is incomplete.');
 return json({attachment:dto({...row,status:'pending'})});
}
async function moderate(req,env,p){
 if(p.actor?.role!=='admin') throw new UploadError(403,'Only the owner can moderate attachments.');
 const {status}=await body(req);
 if(!['approved','rejected','removed'].includes(status)) throw new UploadError(400,'Unsupported moderation decision.');
 const row=await first(env,'SELECT id,status,parts FROM blog_uploads WHERE id=?',p.attachmentId);
 if(!row) throw new UploadError(404,'Attachment not found.');
 if(status==='removed'){
  if(row.status==='removed')return json({status});
  // Freeze visibility before touching storage. Release reserved bytes only after KV acknowledges deletion.
  // Do not race a part already being written.
  const changed=await exec(env,`UPDATE blog_uploads SET status='deleting' WHERE id=? AND status<>'removed'
  AND NOT EXISTS (SELECT 1 FROM blog_upload_parts WHERE upload_id=? AND stored=0)`,row.id,row.id);
  if(!changed) throw new UploadError(409,'Attachment is still being written.');
  const known=(await statement(env,'SELECT part FROM blog_upload_parts WHERE upload_id=?',row.id).all()).results;
  for(const item of known) await env.BLOG_MEDIA.delete(partKey(row.id,item.part));
  await exec(env,"UPDATE blog_uploads SET status='removed' WHERE id=? AND status='deleting'",row.id);
 }else{
  const changes=await exec(env,"UPDATE blog_uploads SET status=? WHERE id=? AND status IN ('pending','approved','rejected') AND parts=(SELECT COUNT(*) FROM blog_upload_parts WHERE upload_id=? AND stored=1)",status,row.id,row.id);
  if(!changes)throw new UploadError(409,'Attachment is not ready for moderation.');
 }
 return json({status});
}
async function download(env,p,review=false){
 if(review&&p.actor?.role!=='admin')throw new UploadError(403,'Owner access required.');
 const query=review?
  `SELECT ${rowFields} FROM blog_uploads u WHERE u.id=? AND u.status IN ('pending','approved')`:
  `SELECT ${rowFields} FROM blog_uploads u JOIN blog_posts p ON p.id=u.post_id WHERE u.id=? AND u.status='approved' AND p.status='published'`;
 const row=await first(env,query,p.attachmentId);
 if(!row) throw new UploadError(404,'Attachment not found.');
 const plan=rowPlan(row),photo=!!row.photo;
 let index=0;
 const firstPart=await env.BLOG_MEDIA.get(partKey(row.id,0),'arrayBuffer');
 if(!firstPart||firstPart.byteLength!==partLength(plan,0))throw new UploadError(503,'Attachment is not available yet. Try again shortly.');
 const stream=new ReadableStream({async pull(controller){
  try{
   const data=index===0?firstPart:await env.BLOG_MEDIA.get(partKey(row.id,index),'arrayBuffer');
   if(!data||data.byteLength!==partLength(plan,index))throw Error('Missing attachment part.');
   controller.enqueue(new Uint8Array(data));
   if(++index===plan.parts)controller.close();
  }catch(error){controller.error(error);}
 }});
 return new Response(stream,{headers:attachmentHeaders(plan,{inline:photo})});
}
export const blogAttachments={
 capabilities(env,actor){
  const enabled=!!(files(env)&&actor);
  const admin=enabled&&actor.role==='admin';
  const allowed_types=enabled?['image/webp',...(admin?['application/pdf','text/plain']:[])]:[];
  const allowed_extensions=enabled?['.webp',...(admin?['.pdf','.txt']:[])]:[];
  return {enabled,allowed_types,allowed_extensions,max_bytes:enabled?(admin?ADMIN_MAX:PHOTO_MAX):0,
   max_files:enabled?(admin?photoLimit+attachmentLimit:photoLimit):0,photo_max_bytes:enabled?PHOTO_MAX:0,photo_max_files:enabled?photoLimit:0};
 },
 async pending(env,actor){
  if(!files(env)||actor?.role!=='admin')return [];
  const result=await statement(env,`SELECT ${rowFields},p.title AS post_title FROM blog_uploads u JOIN blog_posts p ON p.id=u.post_id WHERE u.status IN ('pending','uploading','rejected','deleting') ORDER BY CASE u.status WHEN 'pending' THEN 0 ELSE 1 END,u.created_at,u.id LIMIT 25`).all();
  return result.results.map(r=>({...dto(r),post_title:r.post_title}));
 },
 async list(env,postId,{actor,visibility}={}){
  if(!files(env)||!idOK(postId))return [];
  const publicView=visibility==='public';
  if(!publicView&&!actor)return [];
  const result=publicView
   ? await statement(env,`SELECT ${rowFields} FROM blog_uploads u JOIN blog_posts p ON p.id=u.post_id WHERE u.post_id=? AND u.status='approved' AND p.status='published' ORDER BY u.created_at,u.id`,postId).all()
   : await statement(env,`SELECT ${rowFields} FROM blog_uploads u JOIN blog_posts p ON p.id=u.post_id WHERE u.post_id=? AND (p.author_id=? OR ?='admin') AND u.status<>'removed' ORDER BY u.created_at,u.id`,postId,actor.id,actor.role).all();
  return result.results.map(dto);
 },
 async handle(req,env,ctx,p){
  try{
   if(!files(env))throw new UploadError(503,'Attachments are disabled.');
   if(p.kind!=='start'&&!idOK(p.attachmentId))throw new UploadError(404,'Attachment not found.');
   if(p.kind==='download')return await download(env,p);
   if(p.kind==='review')return await download(env,p,true);
   if(!p.actor)throw new UploadError(401,'Sign in to upload.');
   if(p.kind==='moderate')return await moderate(req,env,p);
   if(!idOK(p.postId))throw new UploadError(404,'Draft not found.');
   if(p.kind==='start')return await start(req,env,p);
   if(p.kind==='part')return await part(req,env,p);
   if(p.kind==='complete')return await complete(env,p);
   throw new UploadError(404,'Attachment action not found.');
  }catch(error){
   if(error instanceof UploadError)return json({error:error.message},error.status);
   return json({error:'Attachment service is temporarily unavailable.'},503);
  }
 }
};
