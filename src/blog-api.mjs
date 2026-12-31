const queueName=type=>{if(['posts','comments','attachments'].includes(type))return type;throw new TypeError('Invalid queue');};
const PREFIX='/blog/api';
const draftRevision=revision=>Number.isSafeInteger(revision)&&revision>0?{revision}:{};
const ID=/^[A-Za-z0-9_-]{1,128}$/;
export const safeId=(value)=>typeof value==='string'&&ID.test(value)?value:null;
export const safeSlug=(value)=>typeof value==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)&&value.length<=100?value:null;
export class BlogError extends Error { constructor(status,message){super(message);this.status=status;} }
export function retryAfterText(raw,now=Date.now()){
 if(typeof raw!=='string'||!raw.trim())return '';
 const value=raw.trim();
 const seconds=/^\d{1,7}$/.test(value)?Number(value):Math.ceil((Date.parse(value)-now)/1000);
 if(!Number.isFinite(seconds)||seconds<=0)return '';
 if(seconds>=3600){const hours=Math.ceil(seconds/3600);return 'Try again in about '+hours+(hours===1?' hour.':' hours.');}
 if(seconds>=60){const minutes=Math.ceil(seconds/60);return 'Try again in about '+minutes+(minutes===1?' minute.':' minutes.');}
 return 'Try again in '+seconds+(seconds===1?' second.':' seconds.');
}
const messages={401:'Sign in first.',403:'Your account does not have access to this action.',404:'Not available.',409:'This has changed. Refresh and try again.',413:'This file is too large.',415:'That file type is not supported.',429:'Too many requests. Try again in a moment.'};
export const articlePage=value=>/^[1-9]\d{0,5}$/.test(String(value??''))?Number(value):1;
export function articleSnapshot(value){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value))return null;
 const time=Date.parse(value);
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,19)+'Z'===value?value:null;
}
export function articlePageLinks(current,total){
 if(!Number.isSafeInteger(current)||!Number.isSafeInteger(total)||current<1||current>total||total<1)return [];
 if(total<=7)return Array.from({length:total},(_,i)=>i+1);
 const numbers=[...new Set([1,total,...Array.from({length:5},(_,i)=>Math.max(2,Math.min(total-5,current-2))+i)])].sort((a,b)=>a-b);
 return numbers.flatMap((number,i)=>i&&number-numbers[i-1]>1?[null,number]:[number]);
}
export function articlePageHref(href,number,before){
 const url=new URL(href);
 url.searchParams.set('page',String(articlePage(number)));
 url.searchParams.delete('post');
 if(articleSnapshot(before))url.searchParams.set('before',before);else url.searchParams.delete('before');
 url.hash='';
 return url.pathname+url.search;
}
export function createBlogApi(fetcher=globalThis.fetch?.bind(globalThis)) {
 let refreshFlight=null,sessionProbe=null,epoch=0,cycle=0,lastRefreshError=null;
 const errorFor=(response)=>{
   const wait=response.status===429?retryAfterText(response.headers?.get('Retry-After')):'';
   return new BlogError(response.status,wait?'Too many requests. '+wait:messages[response.status]||'The blog could not complete that request. Try again.');
 };
 const refresh=()=>{
   if(refreshFlight)return refreshFlight;
   refreshFlight=(async()=>{
     const headers={Accept:'application/json','Content-Type':'application/json'};
     const result=await fetcher('/blog/auth/refresh',{method:'POST',body:'{}',headers,credentials:'same-origin',cache:'no-store',redirect:'error'});
     if(result.status===429)throw errorFor(result);
     if(!result.ok)return false;
     const value=await result.json();
     if(value?.ok!==true)return false;
     epoch++;
     return true;
   })().then(renewed=>{lastRefreshError=null;return renewed;},error=>{lastRefreshError=error;throw error;}).finally(()=>{cycle++;refreshFlight=null;});
   return refreshFlight;
 };
 const request=async(path,{method='GET',data,part,signal,allowRefresh=true}={})=>{
   const headers={'Accept':'application/json'};
   let body;
   if(part){body=part;headers['Content-Type']='application/octet-stream';}
   else if(data!==undefined){body=JSON.stringify(data);headers['Content-Type']='application/json';}
   const send=()=>fetcher(PREFIX+path,{method,body,headers,signal,credentials:'same-origin',cache:'no-store',redirect:'error'});
   const requestEpoch=epoch, requestCycle=cycle;
   let result=await send();
   if(allowRefresh&&result.status===401&&!signal?.aborted){
     let renewed=requestEpoch!==epoch;
     if(!renewed){
       if(requestCycle!==cycle){if(lastRefreshError?.status===429)throw lastRefreshError;}
       else try{renewed=await refresh();}catch(error){if(error?.status===429)throw error;}
     }
     // A single retry is safe here: the worker rejects 401 before any mutation.
     if(renewed&&!signal?.aborted)result=await send();
   }
   if(!result.ok)throw errorFor(result);
   return result.status===204 ? null : result.json();
 };
 const session=async()=>{
   const first=await request('/session',{allowRefresh:false});
   if(first?.user!==null)return first;
   sessionProbe??=refresh().then(renewed=>({renewed})).catch(error=>({renewed:false,throttled:error?.status===429?error.message:null}));
   const result=await sessionProbe;
   if(result.renewed)return request('/session',{allowRefresh:false});
   return result.throttled?{...first,refreshThrottledMessage:result.throttled}:first;
 };
 const id=(input)=>{if(!safeId(input))throw new BlogError(400,'Invalid item.');return encodeURIComponent(input);};
 const slug=(input)=>{if(!safeSlug(input))throw new BlogError(400,'Invalid article.');return encodeURIComponent(input);};
 const cursor=(c)=>typeof c==='string'&&c.length&&c.length<=1024?'?cursor='+encodeURIComponent(c):'';
 return {
  session,
  moderation:(type)=>request('/moderation/'+queueName(type)),
  beginBackfill:(post,data)=>request('/moderation/posts/'+id(post)+'/cover-backfill',{method:'POST',data}),
  putBackfill:(post,attach,part)=>request('/moderation/posts/'+id(post)+'/cover-backfill/'+id(attach)+'/parts/0',{method:'PUT',part}),
  finishBackfill:(post,attach)=>request('/moderation/posts/'+id(post)+'/cover-backfill/'+id(attach)+'/complete',{method:'POST'}),
  approveBackfill:(post,attach)=>request('/moderation/posts/'+id(post)+'/cover-backfill/'+id(attach)+'/approve',{method:'POST'}),
  moderate:(type,item,status)=>request('/moderation/'+queueName(type)+'/'+id(item),{method:'PATCH',data:{status}}),
  posts:(c)=>request('/posts'+cursor(c)),
  postsPage:(number,before)=>request('/posts?page='+articlePage(number)+(articleSnapshot(before)?'&before='+encodeURIComponent(before):'')),

  post:(s)=>request('/posts/'+slug(s)),
  comments:(post,c)=>request('/posts/'+id(post)+'/comments'+cursor(c)),
  vote:(post,value)=>request('/posts/'+id(post)+'/vote',{method:'PUT',data:{value}}),
  comment:(post,body,parent)=>request('/posts/'+id(post)+'/comments',{method:'POST',data:parent?{body,parent_id:id(parent)}:{body}}),
  drafts:(c)=>request('/drafts'+cursor(c)),
  draft:(post)=>request('/drafts/'+id(post)),
  save:(post,data,revision)=>post?request('/drafts/'+id(post),{method:'PATCH',data:{...data,...draftRevision(revision)}}):request('/drafts',{method:'POST',data}),
  submit:(post,revision)=>request('/drafts/'+id(post)+'/submit',{method:'POST',data:draftRevision(revision)}),
  beginAttachment:(post,data)=>request('/drafts/'+id(post)+'/attachments',{method:'POST',data}),
  putPart:(post,attach,number,part)=>request('/drafts/'+id(post)+'/attachments/'+id(attach)+'/parts/'+id(String(number)),{method:'PUT',part}),
  finishAttachment:(post,attach)=>request('/drafts/'+id(post)+'/attachments/'+id(attach)+'/complete',{method:'POST'})
 };
}
export function threadComments(list) {
 const all=new Map(), roots=new Map();
 for(const item of Array.isArray(list)?list:[]) if(safeId(item?.id)&&!all.has(item.id)) all.set(item.id,item);
 for(const item of all.values()) if(item.parent_id===null||item.parent_id===undefined) roots.set(item.id,{item,replies:[]});
 for(const item of all.values()) if(roots.has(item.parent_id)) roots.get(item.parent_id).replies.push(item);
 return [...roots.values()];
}
const smallImages=['image/jpeg','image/png','image/webp'];
export const sourcePhoto=(file)=>!!file && smallImages.includes(file.type) && /\.(?:jpe?g|png|webp)$/i.test(file.name) && file.size>0 && file.size<=30_000_000;
export const approvedPhoto=(file,cap)=>Boolean(cap?.types.includes('image/webp')&&cap.ext.includes('.webp')&&file?.type==='image/webp'&&/\.webp$/i.test(file.name)&&file.size>0&&file.size<=cap.photoMaxBytes);
export function uploadLimits(session) {
 const cap=session?.capabilities?.attachments;
 if(!session?.user||cap?.enabled!==true || !Number.isSafeInteger(cap.max_bytes) || cap.max_bytes<1 ||
    !Number.isSafeInteger(cap.max_files)||cap.max_files<1) return null;
 const admin=session.user.role==='admin';
 const types=Array.isArray(cap.allowed_types)?cap.allowed_types.filter(x=>typeof x==='string'&&/^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/.test(x)):[];
 const ext=Array.isArray(cap.allowed_extensions)?cap.allowed_extensions.filter(x=>typeof x==='string'&&/^\.[a-z0-9]{1,10}$/.test(x)):[];
 const permitted=admin?types:types.filter(x=>x==='image/webp');
 const extensions=admin?ext:ext.filter(x=>x==='.webp');
 if(!permitted.length||!extensions.length)return null;
 return {admin,types:permitted,ext:extensions,maxBytes:Math.min(cap.max_bytes,admin?100_000_000:5_000_000),maxFiles:Math.min(cap.max_files,admin?20:3),photoMaxBytes:Math.min(cap.photo_max_bytes||5_000_000,5_000_000),photoMaxFiles:Math.min(cap.photo_max_files||3,3)};
}
export const validUpload=(file,limits)=>Boolean(limits&&file?.size>0&&file.size<=limits.maxBytes&&limits.types.includes(file.type)&&
  limits.ext.some(ext=>file.name.toLowerCase().endsWith(ext)));
export async function uploadAttachment(api,post,file,photo,onProgress=()=>{},altText=null) {
 const requestKey=globalThis.crypto?.randomUUID?.();
 if(!requestKey)throw new Error('Secure upload requests are not available in this browser.');
 const alt=typeof altText==='string'?altText.trim():null;
 if(altText!=null&&(!photo||!alt||alt.length>300||/[\u0000-\u001f\u007f]/u.test(alt)))throw new BlogError(400,'Use a plain photo description of up to 300 characters.');
 const meta=await api.beginAttachment(post,{name:file.name,mime:file.type,size:file.size,photo:photo===true,request_key:requestKey,...(alt?{alt_text:alt}:{})});
 const attachment=safeId(meta?.attachment_id), partSize=meta?.part_size, count=meta?.parts;
 if(!attachment||!Number.isSafeInteger(partSize)||partSize<1||partSize>5*1024*1024||
   !Number.isSafeInteger(count)||count!==Math.ceil(file.size/partSize)||count>125) throw new Error('Upload could not be started.');
 for(let part=0;part<count;part++){
  const start=part*partSize,end=Math.min(start+partSize,file.size);
  await api.putPart(post,attachment,part,file.slice(start,end));
  onProgress(end,file.size);
 }
 return api.finishAttachment(post,attachment);
}

// Same compressor and exact single-part server contract; never auto-approve.
export async function uploadCoverBackfill(api,post,file,description,onProgress=()=>{}) {
 const alt=typeof description==='string'?description.trim():'';
 if(!safeId(post)||file?.type!=='image/webp'||!/[.]webp$/i.test(file.name)||!Number.isSafeInteger(file.size)||file.size<1||file.size>5_000_000||!alt||alt.length>300||/[\u0000-\u001f\u007f]/u.test(alt))throw new BlogError(400,'Provide a valid compressed photo and description.');
 const requestKey=globalThis.crypto?.randomUUID?.();
 if(!requestKey)throw new Error('Secure upload requests are not available in this browser.');
 const meta=await api.beginBackfill(post,{name:file.name,mime:file.type,size:file.size,photo:true,request_key:requestKey,alt_text:alt});
 if(!safeId(meta?.attachment_id)||meta.parts!==1||meta.part_size!==5_000_000)throw new Error('Cover reservation could not be verified.');
 await api.putBackfill(post,meta.attachment_id,file);onProgress();
 const done=await api.finishBackfill(post,meta.attachment_id);
 if(done?.attachment?.id!==meta.attachment_id||done.attachment.status!=='pending')throw new Error('Pending cover could not be verified.');
 return done.attachment;
}
