const PREFIX='/blog/api';
const ID=/^[A-Za-z0-9_-]{1,128}$/;
export const safeId=(value)=>typeof value==='string'&&ID.test(value)?value:null;
export const safeSlug=(value)=>typeof value==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)&&value.length<=100?value:null;
export class BlogError extends Error { constructor(status,message){super(message);this.status=status;} }
const messages={401:'Sign in first.',403:'Your account does not have access to this action.',404:'Not available.',409:'This has changed. Refresh and try again.',413:'This file is too large.',415:'That file type is not supported.',429:'Too many requests. Try again in a moment.'};
export function createBlogApi(fetcher=globalThis.fetch?.bind(globalThis)) {
 const request=async(path,{method='GET',data,part,signal}={})=>{
   const headers={'Accept':'application/json'};
   let body;
   if(part){body=part;headers['Content-Type']='application/octet-stream';}
   else if(data!==undefined){body=JSON.stringify(data);headers['Content-Type']='application/json';}
   const result=await fetcher(PREFIX+path,{method,body,headers,signal,credentials:'same-origin',cache:'no-store',redirect:'error'});
   if(!result.ok) throw new BlogError(result.status,messages[result.status]||'The blog could not complete that request. Try again.');
   return result.status===204 ? null : result.json();
 };
 const id=(input)=>{if(!safeId(input))throw new BlogError(400,'Invalid item.');return encodeURIComponent(input);};
 const slug=(input)=>{if(!safeSlug(input))throw new BlogError(400,'Invalid article.');return encodeURIComponent(input);};
 const cursor=(c)=>typeof c==='string'&&c.length&&c.length<=1024?'?cursor='+encodeURIComponent(c):'';
 return {
  session:()=>request('/session'),
  posts:(c)=>request('/posts'+cursor(c)),
  post:(s)=>request('/posts/'+slug(s)),
  comments:(post,c)=>request('/posts/'+id(post)+'/comments'+cursor(c)),
  vote:(post,value)=>request('/posts/'+id(post)+'/vote',{method:'PUT',data:{value}}),
  comment:(post,body,parent)=>request('/posts/'+id(post)+'/comments',{method:'POST',data:parent?{body,parent_id:id(parent)}:{body}}),
  drafts:(c)=>request('/drafts'+cursor(c)),
  draft:(post)=>request('/drafts/'+id(post)),
  save:(post,data)=>post?request('/drafts/'+id(post),{method:'PATCH',data}):request('/drafts',{method:'POST',data}),
  submit:(post)=>request('/drafts/'+id(post)+'/submit',{method:'POST'}),
  beginAttachment:(post,data)=>request('/drafts/'+id(post)+'/attachments',{method:'POST',data}),
  putPart:(post,attach,number,part)=>request('/drafts/'+id(post)+'/attachments/'+id(attach)+'/parts/'+id(String(number)),{method:'PUT',part}),
  finishAttachment:(post,attach)=>request('/drafts/'+id(post)+'/attachments/'+id(attach)+'/complete',{method:'POST'})
 };
}
export function safeSignInURL(value,origin) {
 if(typeof value!=='string'||!value||value.length>2400) return null;
 try {
  const url=new URL(value,origin);
  if(url.username||url.password||url.protocol!=='https:') return null;
  if(url.origin===origin && (/^\/cdn-cgi\/access\/(?:login|authorize)(?:\/|$)/.test(url.pathname)||/^\/blog\/api\/(?:login|sign-in|auth|session)(?:\/|$)/.test(url.pathname))) return url.href;
  if(/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(url.hostname) && /^\/(?:cdn-cgi\/access\/)?(?:login|authorize)(?:\/|$)/.test(url.pathname)) return url.href;
  return null;
 } catch { return null; }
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
export async function uploadAttachment(api,post,file,photo,onProgress=()=>{}) {
 const meta=await api.beginAttachment(post,{name:file.name,mime:file.type,size:file.size,photo:photo===true});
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
