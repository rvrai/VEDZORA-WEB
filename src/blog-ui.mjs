import {createBlogApi, safeSlug, safeId, articlePage, articleSnapshot, articlePageLinks, articlePageHref, threadComments, uploadLimits, sourcePhoto, approvedPhoto, validUpload, uploadAttachment} from './blog-api.mjs';
import {renderBlogDraft} from './blog-format.mjs';
import {prepareBlogPhoto} from './blog-photo.mjs';
import {createBlogAuthApi,mountBlogAuth} from './blog-auth-ui.mjs';

const root=document.querySelector('[data-community]');
const api=createBlogApi(), authApi=createBlogAuthApi();
if(root) void initialize(root);
function el(tag,text='',attributes={}){
 const node=document.createElement(tag);
 if(text) node.textContent=String(text);
 for(const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
 return node;
}
function restoreFocus(button,wasFocused){
 if(wasFocused&&document.activeElement===document.body&&button.isConnected&&!button.hidden&&!button.disabled)button.focus();
}
function line(value,max=240){return typeof value==='string'?value.slice(0,max):'';}
function stateOf(post){return post?.status||post?.state||'';}
function readDate(value){
 const date=new Date(value);
 return typeof value==='string'&&!Number.isNaN(date.getTime())?date.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'';
}
function describe(post){return [line(post.author_name,80),readDate(post.published_at)].filter(Boolean).join(' · ');}
function statusAt(parent){const node=el('p','',{role:'status',class:'community-status'});parent.append(node);return node;}
function fillMarkup(node,body){node.innerHTML=renderBlogDraft(line(body,100000));}
function attachments(out,items){
 const valid=(Array.isArray(items)?items:[]).slice(0,20).filter(object=>safeId(object?.id)&&line(object.name,150));
 if(!valid.length) return;
 const list=el('ul','',{class:'blog-attachments'});
 for(const item of valid){
  const li=el('li'),href='/blog/api/attachments/'+encodeURIComponent(item.id);
  if(item.photo===true&&item.mime==='image/webp') li.append(el('img','',{src:href,alt:line(item.name,150),loading:'lazy',decoding:'async'}));
  else li.append(el('a',line(item.name,150),{href,download:''}));
  list.append(li);
 }
 out.append(list);
}
async function initialize(area){
 const status=area.querySelector('[role="status"]');
 status.textContent=area.dataset.community==='author'?'Checking your account…':'Loading articles…';
 if(area.dataset.community==='author')status.setAttribute('data-feedback','busy');
 const session=await api.session().then(value=>({...value,available:true})).catch(()=>({user:null,available:false}));
 if(area.dataset.community==='author'){
  await authors(area,status,session);
  return;
 }
 const href=new URL(location.href),serverSlug=safeSlug(area.dataset.articleSlug),slug=serverSlug||safeSlug(href.searchParams.get('post'));
 const auth=area.querySelector('.community-account'), shell=area.querySelector('.community-content');
 if(session.user) auth.append(el('a','Author workspace',{class:'textlink',href:'/blog/author/index.html'}));
 else if(session.available) auth.append(el('a','Sign in or create an account',{href:'/blog/author/index.html',class:'textlink'}));
 if(!slug){
  await numberedArticles(shell,status,href);
  return;
 }
 status.textContent='Loading article…';
 area.dataset.articleSlug=slug;
 try {
  const {post}=await api.post(slug);
  if(!safeId(post?.id)||!line(post.title,160)) throw new Error();
  status.textContent='';
  const back=el('a','Back to engineering notes',{href:'/blog/index.html',class:'textlink'});
  const heading=area.querySelector('h1');
  if(heading){heading.textContent=line(post.title,160);document.title=heading.textContent+' | Vedzora';}
  const intro=area.querySelector('.lede');
  if(intro) intro.textContent=describe(post);
  const article=serverSlug?shell.querySelector('.blog-post-body'):el('article','',{class:'blog-post-body'});
  if(!article)throw new Error();
  fillMarkup(article,post.body);
  attachments(article,post.attachments);
  if(!serverSlug)shell.append(back,article);
  voting(shell,post,session);
  await discuss(shell,post,session);
 } catch(error) {if(serverSlug&&error?.status===404)shell.replaceChildren();status.textContent=error?.status===404?'Article not found.':'Article unavailable. Try again later.';shell.prepend(el('a','Browse the blog',{href:'/blog/index.html',class:'textlink'}));}
}
// Only the public article index uses numbered pages. Comments retain cursor loading.
async function numberedArticles(parent,status,href){
 const list=el('ul','',{class:'blog-index','aria-busy':'true','aria-label':'Articles'});
 const nav=el('nav','',{class:'blog-pagination','aria-label':'Article pages'});
 nav.hidden=true;parent.append(list,nav);
 const requested=articlePage(href.searchParams.get('page'));
 const snapshot=articleSnapshot(href.searchParams.get('before'));
 const retry=el('button','Retry articles',{type:'button',class:'blog-button'});
 retry.hidden=true;retry.addEventListener('click',()=>location.reload());parent.append(retry);
 try{
  let model=await api.postsPage(requested,snapshot).catch(error=>{
   // The server clock is authoritative; recover a manually supplied future snapshot once.
   if(snapshot&&error?.status===400)return api.postsPage(requested,null);
   throw error;
  });
  const valid=(value)=>Array.isArray(value?.items)&&Number.isSafeInteger(value.page)&&value.page>0&&
   Number.isSafeInteger(value.total)&&value.total>=0&&Number.isSafeInteger(value.totalPages)&&value.totalPages>=1&&
   Number.isSafeInteger(value.pageSize)&&value.pageSize>=1&&value.pageSize<=30&&
   value.totalPages===Math.max(1,Math.ceil(value.total/value.pageSize))&&articleSnapshot(value.before);
  if(!valid(model)||model.page!==requested)throw new Error();
  // An archived article may shrink the page count; safely clamp stale deep links once.
  if(model.page>model.totalPages){
   const last=model.totalPages;
   model=await api.postsPage(last,model.before);
   if(!valid(model)||model.page!==last||model.page>model.totalPages)throw new Error();
  }
  const {page,totalPages,total,pageSize,before}=model;
  if(model.items.length!==Math.min(pageSize,Math.max(0,total-(page-1)*pageSize)))throw new Error();
  const seen=new Set();
  for(const item of model.items){
   if(!safeSlug(item?.slug)||!line(item.title,160)||seen.has(item.slug))throw new Error();
   seen.add(item.slug);
   const a=el('a',line(item.title,160),{href:'/blog/index.html?post='+encodeURIComponent(item.slug)});
   const li=el('li','',{class:'community-card'}),h=el('h2');
   h.append(a);li.append(h,el('p',describe(item),{class:'blog-card-meta'}));
   const excerpt=line(item.preview||item.excerpt,550);
   if(excerpt)li.append(el('p',excerpt,{class:'blog-card-preview'}));
   list.append(li);
  }
  if(!total)list.append(el('li','No articles published yet.'));
  if(total){
   const start=(page-1)*pageSize+1,end=start+model.items.length-1;
   status.textContent='Showing '+start+'–'+end+' of '+total+' articles · Page '+page+' of '+totalPages;
  }else status.textContent='';
  const link=(label,target,aria,disabled=false)=>{
   if(disabled)return el('span',label,{class:'blog-page-link','aria-disabled':'true','aria-label':aria});
   if(target===page)return el('span',label,{class:'blog-page-link','aria-current':'page','aria-label':aria});
   return el('a',label,{class:'blog-page-link',href:articlePageHref(href.href,target,before),'aria-label':aria});
  };
  nav.append(link('Previous',page-1,'Previous article page',page===1));
  for(const number of articlePageLinks(page,totalPages)){
   if(number===null)nav.append(el('span','…',{class:'blog-page-gap','aria-hidden':'true'}));
   else nav.append(link(String(number),number,'Page '+number));
  }
  nav.append(link('Next',page+1,'Next article page',page===totalPages));
  // Standard links retain browser history, open-in-new-tab, and shareable page URLs.
  // Pin this history entry to the same cutoff; "Latest articles" starts a fresh view.
  const stable=articlePageHref(href.href,page,before);
  if(location.pathname+location.search!==stable)history.replaceState(history.state,'',stable);
  nav.hidden=totalPages<=1;
  if(totalPages>1||snapshot){
   const latest=new URL(href.href);latest.searchParams.delete('page');latest.searchParams.delete('before');latest.searchParams.delete('post');latest.hash='';
   parent.append(el('a','Latest articles',{class:'textlink blog-latest',href:latest.pathname+latest.search}));
  }
 }catch(error){
  list.replaceChildren();nav.hidden=true;retry.hidden=false;
  status.textContent=error?.status===429?line(error.message):'Could not load articles. Please try again.';
 }finally{list.setAttribute('aria-busy','false');}
}
async function pages(parent,status,load,render,label){
 const more=el('button','Load more '+label,{type:'button',class:'blog-button'});
 more.hidden=true;parent.append(more);
 let cursor=null,running=false,first=true;
 const next=async()=>{
  if(running)return;
  const hadFocus=document.activeElement===more;
  running=true;more.disabled=true;status.textContent='Loading '+label+'…';
  try{
   const result=await load(cursor);
   render(result,!first);first=false;
   cursor=typeof result.next==='string'?result.next:null;
   if(!cursor&&!more.hidden&&hadFocus&&(document.activeElement===more||document.activeElement===document.body)){
    const value=parent.querySelector('h2, a');if(value){if(!value.matches('button,a,input,textarea,select'))value.setAttribute('tabindex','-1');value.focus();}
   }
   more.hidden=!cursor;more.textContent='Load more '+label;status.textContent='';
  }catch(error){more.hidden=false;more.textContent='Retry '+label;status.textContent=error?.status===429?line(error.message):'Could not load '+label+'. Please try again.';}
  finally{running=false;more.disabled=false;restoreFocus(more,hadFocus);}
 };
 more.addEventListener('click',next);await next();
}
function voting(parent,post,session){
 const panel=el('section','',{class:'blog-voting','aria-labelledby':'article-vote-heading'});
 panel.append(el('h2','Rate this article',{id:'article-vote-heading'}));
 const row=el('div','',{class:'blog-controls'});
 const like=el('button','',{type:'button',class:'blog-button','aria-label':'Helpful'});
 const dislike=el('button','',{type:'button',class:'blog-button','aria-label':'Not helpful'});
 let selected=[0,1,-1].includes(post.viewer_vote)?post.viewer_vote:0,busy=false;
 const feedback=statusAt(panel);
 const show=(data)=>{
  const a=Number.isSafeInteger(data.likes)&&data.likes>=0?data.likes:0;
  const b=Number.isSafeInteger(data.dislikes)&&data.dislikes>=0?data.dislikes:0;
  like.textContent='Helpful ('+a+')';dislike.textContent='Not helpful ('+b+')';
  like.setAttribute('aria-pressed',String(selected===1));dislike.setAttribute('aria-pressed',String(selected===-1));
 };
 show(post);
 if(session.user){
  for(const [button,choice] of [[like,1],[dislike,-1]])button.addEventListener('click',async()=>{
   if(busy)return;
   const hadFocus=document.activeElement===button;
   busy=true;
   for(const b of [like,dislike])b.disabled=true;
   feedback.textContent='Saving vote…';
   try{
    const result=await api.vote(post.id,selected===choice?0:choice);
    selected=result.value;show(result);
    feedback.textContent=selected?'Vote saved.':'Vote removed.';
   }catch(error){feedback.textContent=line(error.message)||'Could not save your vote.';}
   finally{busy=false;for(const b of [like,dislike])b.disabled=false;restoreFocus(button,hadFocus);}
  });
 } else {
  like.disabled=dislike.disabled=true;feedback.textContent='Sign in to vote.';
 }
 row.append(like,dislike);panel.append(row);parent.append(panel);
}
function writeComment(parent,post,parentID,session){
 if(!session.user)return;
 const form=el('form','',{class:'blog-comment-form'});
 const name=parentID?'Your reply':'Your comment';
 const label=el('label',name,{for:'comment-'+(parentID||'top')});
 const input=el('textarea','',{id:'comment-'+(parentID||'top'),required:'',rows:'3',maxlength:'4000'});
 const submit=el('button',parentID?'Submit reply':'Submit comment',{type:'submit',class:'blog-button'});
 form.append(label,input,submit);
 const status=statusAt(form);let busy=false;
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!input.value.trim())return;
  const original=input.value,hadFocus=document.activeElement===submit;
  busy=true;submit.disabled=true;submit.textContent='Submitting…';status.textContent='Submitting for moderation…';
  try{
   await api.comment(post.id,original.trim(),parentID);
   const unchanged=input.value===original;
   if(unchanged)form.reset();
   status.textContent='Submitted for moderation. It will appear if approved.'+(unchanged?'':' Your newer text is still here.');
  }catch(error){status.textContent=(line(error.message)||'Could not submit.')+' Your text is still here.';}
  finally{busy=false;submit.disabled=false;submit.textContent=parentID?'Submit reply':'Submit comment';restoreFocus(submit,hadFocus);}
 });
 if(parentID){
  const details=el('details');details.append(el('summary','Reply'),form);parent.append(details);
 }else parent.append(form);
}
async function discuss(parent,post,session){
 const panel=el('section','',{class:'blog-discussion','aria-labelledby':'discussion-heading'});
 panel.append(el('h2','Discussion',{id:'discussion-heading'}));
 const feedback=statusAt(panel),list=el('ul','',{class:'blog-thread'});
 if(session.user) writeComment(panel,post,null,session);
 else panel.append(el('p','Sign in to comment or reply.'));
 panel.append(list);parent.append(panel);
 const items=new Map();
 const renderComment=(entry)=>{
  const article=el('article','',{class:'blog-comment'});
  article.append(el('p',[line(entry.author_name,80),readDate(entry.created_at)].filter(Boolean).join(' · '),{class:'blog-byline'}),el('p',line(entry.body,4000),{class:'blog-comment-text'}));
  return article;
 };
 await pages(panel,feedback,(cursor)=>api.comments(post.id,cursor),(result)=>{
  for(const entry of Array.isArray(result.items)?result.items:[]) if(safeId(entry?.id))items.set(entry.id,entry);
  const wasFocused=document.activeElement;
  const focusedId=wasFocused?.id,editing=focusedId?.startsWith('comment-')?wasFocused.value:null;
  const prior=new Map([...list.querySelectorAll('details[open] textarea')].map(field=>[field.id,field.value]));
  list.replaceChildren(...threadComments([...items.values()]).map(({item,replies})=>{
   const li=el('li'),article=renderComment(item);li.append(article);
   if(replies.length){
    const children=el('ul','',{class:'blog-replies','aria-label':'Replies'});for(const reply of replies){const row=el('li');row.append(renderComment(reply));children.append(row);}li.append(children);
   }
   writeComment(li,post,item.id,session);
   const field=li.querySelector('textarea');
   if(field&&prior.has(field.id)){field.value=prior.get(field.id);li.querySelector('details').open=true;}
   return li;
  }));
  if(!list.children.length) list.append(el('li','No approved comments yet.'));
  if(editing!==null && focusedId){
   const current=document.getElementById(focusedId);
   if(current&&current!==wasFocused){current.value=editing;current.focus();}
  }
 },'comments');
}
async function authors(area,status,session){
 const workspace=area.querySelector('.author-workspace'),auth=area.querySelector('.community-account');
 if(!session.user){
  if(!session.available){area.dataset.authorView='unavailable';status.setAttribute('data-feedback','caution');status.textContent='Account access is unavailable right now. Please try again later.';return;}
  area.dataset.authorView='auth';status.setAttribute('data-feedback',session.refreshThrottledMessage?'caution':'neutral');status.textContent=session.refreshThrottledMessage||'';
  const widget=area.querySelector('[data-blog-auth]');
  if(widget)mountBlogAuth(widget,authApi,()=>location.reload());
  return;
 }
 area.dataset.authorView='workspace';status.removeAttribute('data-feedback');
 const signOut=el('button','Sign out',{type:'button',class:'blog-button'});
 auth.append(el('p','Signed in as '+line(session.user.display_name,80)),signOut);
 const form=workspace.querySelector('#author-form');
 const chooser=workspace.querySelector('#draft-choice');
 const open=workspace.querySelector('#open-draft');
 const fields=form.querySelector('fieldset');
 const title=form.querySelector('#draft-title'), body=form.querySelector('#draft-body'), excerpt=form.querySelector('#draft-excerpt');
 const save=form.querySelector('#save-draft'), submit=form.querySelector('#submit-draft');
 const uploadZone=workspace.querySelector('.author-upload');
 const photoCard=uploadZone.querySelector('.author-photo');
 const generalCard=uploadZone.querySelector('.author-attachment');
 const photo=uploadZone.querySelector('#draft-photo'), file=uploadZone.querySelector('#draft-attachment');
 const photoButton=uploadZone.querySelector('#upload-photo'), fileButton=uploadZone.querySelector('#upload-attachment');
 const uploadStatus=uploadZone.querySelector('[role="status"]');
 const uploadItems=uploadZone.querySelector('#draft-attachments');
 const limits=uploadLimits(session);
 let current=null,busy=false,dirty=false,request=0;
 signOut.addEventListener('click',async()=>{
  if(busy||(dirty&&!window.confirm('Sign out and discard unsaved changes?')))return;
  const hadFocus=document.activeElement===signOut;
  busy=true;showFields();signOut.textContent='Signing out…';
  try{await authApi('logout');dirty=false;location.reload();}
  catch(error){
   status.textContent=line(error.message)||'Could not sign out.';busy=false;showFields();
   signOut.textContent='Sign out';restoreFocus(signOut,hadFocus);
  }
 });
 function showFields(){
  const edit=!current||stateOf(current)==='draft';
  const active=edit&&!busy;
  fields.disabled=!active;open.disabled=busy;chooser.disabled=busy;signOut.disabled=busy;
  save.disabled=!active;
  submit.disabled=!active||!safeId(current?.id)||dirty;
  const canUpload=!!(limits&&current&&safeId(current.id)&&edit);
  photoCard.hidden=!canUpload||!limits?.types.includes('image/webp')||!limits?.ext.includes('.webp');
  const general=limits?.types.filter(x=>!x.startsWith('image/'))||[];
  generalCard.hidden=!canUpload||!limits?.admin||!general.length;
  file.accept=general.join(',');
  uploadZone.hidden=photoCard.hidden&&generalCard.hidden;
  const count=(current?.attachments||[]).length;
  const photoCount=(current?.attachments||[]).filter(a=>a.photo===true||a.photo===1).length;
  const photoLimit=limits?.photoMaxFiles||0,generalLimit=limits?.maxFiles||0;
  photo.disabled=photoButton.disabled=busy||photoCard.hidden||photoCount>=photoLimit;
  file.disabled=fileButton.disabled=busy||generalCard.hidden||count>=generalLimit;
  uploadItems.replaceChildren(...(current?.attachments||[]).slice(0,20).filter(x=>line(x?.name,150)).map(x=>el('li',line(x.name,150))));
 }
 function externalSet(post){
  current=post;
  title.value=line(post?.title,160);excerpt.value=line(post?.excerpt,500);body.value=line(post?.body,100000);
  body.dispatchEvent(new Event('input',{bubbles:true}));dirty=false;
  showFields();
 }
 async function drafts(){
  let rows=[];
  try{
   const result=await api.drafts();
   rows=Array.isArray(result.items)?result.items.filter(d=>safeId(d?.id)):[];
  }catch(error){
   chooser.hidden=open.hidden=true;
   status.textContent=(error?.status===429?line(error.message)+' ':'')+'Could not load existing drafts. You can retry by refreshing after saving any new work.';
   return;
  }
  chooser.hidden=open.hidden=false;
  const selected=current?.id||'';
  chooser.replaceChildren(el('option','New draft',{value:''}),...rows.map(row=>{
   const state=stateOf(row);
   return el('option',(line(row.title,160)||'Untitled')+(state&&state!=='draft'?' ('+line(state,30)+')':''),{value:row.id});
  }));
  if(selected&&rows.some(row=>row.id===selected))chooser.value=selected;
 }
 form.addEventListener('input',()=>{dirty=true;showFields();});
 window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
 open.addEventListener('click',async()=>{
  if(busy)return;
  if(dirty&&!window.confirm('Discard unsaved changes to this draft?'))return;
  const id=chooser.value; const ticket=++request;
  busy=true;showFields();status.textContent='Loading draft…';
  try{
   const result=id?await api.draft(id):{post:null};
   if(ticket===request){externalSet(result.post);status.textContent=id?'Draft loaded.':'New draft ready.';}
  }catch(error){status.textContent=line(error.message)||'Could not load this draft.';}
  finally{busy=false;showFields();}
 });
 const currentData=()=>({title:title.value.trim(),excerpt:excerpt.value.trim(),body:body.value});
 form.addEventListener('submit',async event=>{
  event.preventDefault(); if(busy||!title.value.trim()||!body.value.trim())return;
  if(current&&stateOf(current)!=='draft')return;
  busy=true;showFields();status.textContent='Saving draft…';
  try{
   const response=await api.save(current?.id||null,currentData(),current?.revision);
   if(!safeId(response.post?.id))throw new Error('Draft save could not be verified.');
   externalSet(response.post);status.textContent='Draft saved.';
   await drafts();
  }catch(error){
   status.textContent=error?.status===409?'This draft has changed elsewhere. Your edits are still here. Copy them before opening the latest saved version.':(line(error.message)||'Could not save.')+' Your text is still here.';
  }
  finally{busy=false;showFields();}
 });
 submit.addEventListener('click',async()=>{
  if(busy||dirty||!safeId(current?.id)||stateOf(current)!=='draft')return;
  busy=true;showFields();status.textContent='Submitting draft…';
  try{
   const response=await api.submit(current.id,current.revision);
   externalSet(response.post);status.textContent='Submitted for moderation. Your article is not public yet.';
   await drafts();
  } catch(error){status.textContent=error?.status===409?'This draft has changed elsewhere. Open the latest saved version and review it before submitting.':line(error.message)||'Could not submit this draft.';}
  finally{busy=false;showFields();}
 });
 async function upload(input,isPhoto){
  const raw=input.files?.[0];
  if(!raw||!limits||busy||!safeId(current?.id)||stateOf(current)!=='draft')return;
  if(!isPhoto&&(!limits.admin||raw.type.startsWith('image/')||!validUpload(raw,limits))){
   uploadStatus.textContent='Choose a permitted file within your attachment limit. Use the photo picker for images.';return;
  }
  if(isPhoto&&!sourcePhoto(raw)){uploadStatus.textContent='Choose a JPG, PNG or WebP photo under 30 MB.';return;}
  busy=true;showFields();
  uploadStatus.textContent=isPhoto?'Optimizing photo…':'Starting upload…';
  try{
   let selected=raw;
   if(isPhoto){
    const optimized=await prepareBlogPhoto(raw);
    selected=new File([optimized.blob],optimized.name,{type:'image/webp'});
    if(!approvedPhoto(selected,limits))throw new Error('The optimized photo did not meet your account limit. Nothing was uploaded.');
   }
   const result=await uploadAttachment(api,current.id,selected,isPhoto,(sent,total)=>{
    uploadStatus.textContent=sent===total?'Finalizing upload…':'Uploading: '+Math.floor(sent/total*100)+'% confirmed.';
   });
   if(!safeId(result?.attachment?.id))throw new Error('The completed upload could not be verified.');
   current={...current,attachments:[...(current.attachments||[]),result.attachment]};
   uploadStatus.textContent=isPhoto?'Optimized photo attached.':'Attachment added.';
   input.value='';
  }catch(error){uploadStatus.textContent=line(error.message)||'Upload failed. Try again.';}
  finally{busy=false;showFields();}
 }
 photoButton.addEventListener('click',()=>void upload(photo,true));
 fileButton.addEventListener('click',()=>void upload(file,false));
 workspace.hidden=false;status.textContent='Load an existing draft or start a new one.';
 showFields();await drafts();
 if(session.user.role==='admin'){
  try{const {mountModeration}=await import('./blog-moderation.mjs');await mountModeration(area,api);}
  catch{const ownerStatus=statusAt(area);ownerStatus.textContent='Moderation is temporarily unavailable.';}
 }
}
