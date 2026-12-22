import {renderBlogDraft} from './blog-format.mjs';
import {safeId} from './blog-api.mjs';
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
export async function mountModeration(area,api){
 const panel=node('section','',{'class':'blog-discussion','aria-labelledby':'owner-blog-heading'});
 panel.append(node('h2','Owner moderation',{id:'owner-blog-heading'}));
 const status=node('p','',{role:'status','class':'community-status'}),groups=new Map();
 let reviewing=false,refreshing=false;
 const syncButtons=()=>{for(const button of panel.querySelectorAll('button'))button.disabled=reviewing||refreshing;};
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
      const button=node('button',label,{type:'button','class':'blog-button'});
      button.addEventListener('click',async()=>{
       if(reviewing||refreshing)return;
       if(next==='removed'&&!globalThis.confirm('Delete this stored file?'))return;
       const hadFocus=document.activeElement===button;
       reviewing=true;syncButtons();status.textContent='Saving review decision…';
       try{await api.moderate(type,item.id,next);await refresh();}
       catch(e){status.textContent=line(e.message)||'Could not save the review decision.';}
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
 await refresh();
}
