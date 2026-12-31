import {renderBlogDraft} from './blog-format.mjs';
import {safeId,safeSlug,sourcePhoto,uploadCoverBackfill} from './blog-api.mjs';
import {prepareBlogPhoto} from './blog-photo.mjs';
function node(tag,text,attrs={}){
 const el=document.createElement(tag);
 if(text)el.textContent=String(text);
 for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
 return el;
}
const line=(v,n=200)=>typeof v==='string'?v.slice(0,n):'';
const labels=[
 ['posts','Articles for review',[['Publish','published'],['Return to author','rejected']]],
 ['comments','Comments for review',[['Approve','visible'],['Hide','hidden']]],
 ['attachments','Attachments',[['Approve','approved'],['Reject','rejected'],['Delete file','removed']]]
];
export function mountBackfill(area,api,refresh,{prepare=prepareBlogPhoto}={}){
 const section=node('section','',{'class':'community-card'}), status=node('p','',{role:'status'});
 const slug=node('input','',{type:'text',id:'cover-backfill-slug',placeholder:'published-article-slug',maxlength:'100'}),
  lookup=node('button','Find published article',{type:'button','class':'blog-button','data-cover-backfill':''}),
  file=node('input','',{type:'file',id:'cover-backfill-photo',accept:'image/jpeg,image/png,image/webp'}),
  alt=node('textarea','',{id:'cover-backfill-alt',maxlength:'300',rows:'3'}),
  upload=node('button','Attach photo for owner review',{type:'button','class':'blog-button','data-cover-backfill':''});
 let current=null,busy=false;
 const sync=()=>{slug.disabled=lookup.disabled=busy;file.disabled=alt.disabled=upload.disabled=busy||!current;};
 section.append(node('h3','Add a cover to a published article'),node('p','Use the exact article slug. The article itself will not be edited. The new image stays private until reviewed.'),node('label','Article slug',{for:'cover-backfill-slug'}),slug,lookup,node('label','Photo',{for:'cover-backfill-photo'}),file,node('label','Describe this image',{for:'cover-backfill-alt'}),alt,upload,status);
 area.append(section);sync();
 slug.addEventListener('input',()=>{current=null;file.value=alt.value='';sync();status.textContent='Find the article before selecting a photo.';});
 lookup.addEventListener('click',async()=>{
  if(busy)return;
  current=null;const value=slug.value.trim();
  if(!safeSlug(value)){status.textContent='Enter the exact published article slug.';sync();return;}
  busy=true;sync();status.textContent='Finding published article…';
  try{const result=await api.post(value),post=result?.post;
   if(!safeId(post?.id)||post.slug!==value)throw new Error('Published article could not be verified.');
   if(Array.isArray(post.attachments)&&post.attachments.some(i=>i.photo===true&&i.status==='approved'))throw new Error('This article already has an approved photo.');
   current=post.id;status.textContent='Selected: '+line(post.title,160);
  }catch(e){status.textContent=line(e.message)||'Article not available.';}
  finally{busy=false;sync();}
 });
 upload.addEventListener('click',async()=>{
  if(busy||!current)return;
  const raw=file.files?.[0],desc=alt.value.trim(),post=current;
  if(!sourcePhoto(raw)||!desc||desc.length>300||/[\u0000-\u001f\u007f]/u.test(desc)){status.textContent='Choose a JPG, PNG or WebP photo and a plain description (up to 300 characters).';return;}
  busy=true;sync();status.textContent='Optimizing photo…';
  try{
   const optimized=await prepare(raw);
   const selected=new File([optimized.blob],optimized.name,{type:'image/webp'});
   status.textContent='Reserving cover…';
   await uploadCoverBackfill(api,post,selected,desc,()=>{status.textContent='Finalizing cover…';});
   current=null;file.value=alt.value='';status.textContent='Photo is pending. Review the image and approve it separately below.';
   await refresh();
  }catch(e){status.textContent=line(e.message)||'Cover upload failed.';}
  finally{busy=false;sync();}
 });
}
export async function mountModeration(area,api){
 const panel=node('section','',{'class':'blog-discussion','aria-labelledby':'owner-blog-heading'});
 panel.append(node('h2','Owner moderation',{id:'owner-blog-heading'}));
 const status=node('p','',{role:'status','class':'community-status'}),groups=new Map();
 let reviewing=false,refreshing=false;
 const syncButtons=()=>{for(const button of panel.querySelectorAll('button'))if(!button.hasAttribute('data-cover-backfill'))button.disabled=reviewing||refreshing||button.hasAttribute('data-cover-unconfirmed');};
 panel.append(status);area.append(panel);
 for(const [type,title] of labels){
  const section=node('section','',{'class':'community-card'}),list=node('ul');
  section.append(node('h3',title),list);groups.set(type,list);panel.append(section);
 }
 async function refresh(){
  if(refreshing)return;
  refreshing=true;syncButtons();
  status.textContent='Loading review queues…';let error=false,rate='';
  await Promise.all(labels.map(async([type,title,choices])=>{
   const list=groups.get(type);
   try{
    const data=await api.moderation(type);
    const items=(Array.isArray(data?.items)?data.items:[]).filter(i=>safeId(i?.id)).slice(0,25);
    list.replaceChildren();
    if(!items.length)list.append(node('li','Nothing to review.'));
    for(const item of items){
     const li=node('li','',{'class':'community-card'});
     li.append(node('p',line(item.title||item.name||item.author_name,160)));
     if(type==='attachments'&&item.photo===true)li.append(node('p',line(item.alt_text,300)||'Image description not supplied'));
     if(item.post_title)li.append(node('p',line(item.post_title,160)));
     if(item.body){
      const details=node('details'),content=node('div');
      if(type==='posts')content.innerHTML=renderBlogDraft(line(item.body,100000));
      else content.textContent=line(item.body,4000);
      details.append(node('summary','Read before deciding'),content);li.append(details);
     }
     if(type==='attachments'&&item.status==='pending'){
      const href='/blog/api/moderation/attachments/'+encodeURIComponent(item.id)+'/view';
      li.append(node('a',item.photo?'View checked photo':'Download for review',{href,target:'_blank',rel:'noopener noreferrer'}));
     }
     for(const [label,next] of choices){
      if(type==='attachments'&&next!=='removed'&&item.status!=='pending')continue;
      if(type==='attachments'&&item.backfill===true&&(next==='rejected'||(next==='approved'&&!safeId(item.post_id))))continue;
      const button=node('button',label,{type:'button','class':'blog-button'});
      button.addEventListener('click',async()=>{
       if(reviewing||refreshing||button.hasAttribute('data-cover-unconfirmed'))return;
       if(next==='removed'&&!globalThis.confirm('Delete this stored file?'))return;
       const hadFocus=document.activeElement===button;
       reviewing=true;syncButtons();status.textContent='Saving review decision…';
       const coverApproval=type==='attachments'&&item.backfill===true&&next==='approved';
       try{
        if(coverApproval){
         const outcome=await api.approveBackfill(item.post_id,item.id);
         if(outcome?.status!=='approved')throw new Error('Unverified cover approval');
        }else await api.moderate(type,item.id,next);
        await refresh();
       }catch(e){
        if(coverApproval){
         button.setAttribute('data-cover-unconfirmed','');
         status.textContent='Approval could not be verified. Refresh the queue before retrying.';
        }else status.textContent=line(e.message)||'Could not save the review decision.';
       }
       finally{
        reviewing=false;syncButtons();
        if(hadFocus&&document.activeElement===document.body)(button.isConnected?button:reload).focus();
       }
      });
      li.append(button);
     }
     list.append(li);syncButtons();
    }
   }catch(e){error=true;if(e?.status===429)rate=line(e.message);list.replaceChildren(node('li','Queue unavailable.'));}
  }));
  refreshing=false;syncButtons();
  status.textContent=error?(rate||'Some review queues could not be loaded.'):'Review queues updated.';
 }
 const reload=node('button','Refresh review queues',{type:'button','class':'blog-button'});
 reload.addEventListener('click',async()=>{
  if(reviewing||refreshing)return;
  const hadFocus=document.activeElement===reload;
  await refresh();
  if(hadFocus&&document.activeElement===document.body)reload.focus();
 });panel.append(reload);
 mountBackfill(panel,api,refresh);
 await refresh();
}
