import {createBlogApi, safeSlug, safeId, articlePage, articleSnapshot, threadComments, uploadLimits, sourcePhoto, approvedPhoto, validUpload, uploadAttachment} from './blog-api.mjs';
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
const coverId=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)?value:null;
const authoredAlt=value=>typeof value==='string'&&value.length<=300&&!/[\u0000-\u001f\u007f]/u.test(value)?value.trim():'';
function visual(cover,{hero=false,eager=false}={}){
 const frame=el('div','',{class:'blog-visual'+(hero?' blog-visual-hero':'')});
 const placeholder=el('span','Article visual unavailable',{class:'blog-visual-placeholder'});
 frame.append(placeholder);
 const approved=coverId(cover?.id);
 if(approved){
  // Authored descriptions are separate from file names. Legacy photos have no
  // invented alt; the article heading and explicit missing-description label remain.
  // Never accept a URL from JSON; generate the existing same-origin media route.
  const img=el('img','',{class:'blog-cover-image',src:'/blog/api/cover-images/'+encodeURIComponent(approved),alt:authoredAlt(cover.alt_text),loading:eager?'eager':'lazy',decoding:'async',width:'800',height:'450'});
  placeholder.hidden=true;img.addEventListener('error',()=>{img.hidden=true;placeholder.hidden=false;},{once:true});
  frame.append(img);
 }
 if(hero){
  const figure=el('figure','',{class:'blog-hero-figure'});figure.append(frame);
  if(approved){const label=line(cover.name,150)||'Image attachment';const desc=authoredAlt(cover.alt_text);figure.append(el('figcaption',label+(desc?' — '+desc:' — Image description not supplied'),{class:'blog-visual-caption'}));}
  return figure;
 }
 if(approved&&!authoredAlt(cover.alt_text))frame.append(el('span','Image description not supplied',{class:'blog-visual-legacy'}));
 return frame;
}
function attachments(out,items){
 const valid=(Array.isArray(items)?items:[]).slice(0,20).filter(object=>object?.status==='approved'&&safeId(object.id)&&line(object.name,150));
 if(!valid.length) return;
 const list=el('ul','',{class:'blog-attachments'});
 for(const item of valid){
  const li=el('li'),href='/blog/api/attachments/'+encodeURIComponent(item.id);
  if(item.photo===true&&item.mime==='image/webp') li.append(el('img','',{src:href,alt:authoredAlt(item.alt_text),loading:'lazy',decoding:'async'}),el('p',line(item.name,150)+(authoredAlt(item.alt_text)?'':' — Image description not supplied'),{class:'blog-visual-caption'}));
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
  await infiniteArticles(shell,status,href);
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
  const cover=(Array.isArray(post.attachments)?post.attachments:[]).find(item=>item?.status==='approved'&&item.photo===true&&item.mime==='image/webp'&&coverId(item.id));
  const hero=visual(cover,{hero:true,eager:true});
  if(heading)heading.before(hero);else article.prepend(hero);
  attachments(article,(Array.isArray(post.attachments)?post.attachments:[]).filter(item=>item.id!==cover?.id));
  if(!serverSlug)shell.append(back,article);
  voting(shell,post,session);
  await discuss(shell,post,session);
 } catch(error) {if(serverSlug&&error?.status===404)shell.replaceChildren();status.textContent=error?.status===404?'Article not found.':'Article unavailable. Try again later.';shell.prepend(el('a','Browse the blog',{href:'/blog/index.html',class:'textlink'}));}
}
// Append bounded public cursor batches. Keep legacy page links readable without
// visible pagination. Comments/private screens retain their existing loader.
async function infiniteArticles(parent,status,href){
 const list=el('ul','',{class:'blog-index','aria-busy':'true','aria-label':'Articles'});
 const sentinel=el('div','',{class:'blog-scroll-tail'});
 const message=el('p','',{class:'blog-scroll-status',role:'status'});
 const spinner=el('span','',{class:'blog-scroll-spinner','aria-hidden':'true'});
 const retry=el('button','Retry articles',{type:'button',class:'blog-button'});
 spinner.hidden=true;retry.hidden=true;sentinel.append(spinner,message,retry);parent.append(list,sentinel);
 let cursor=null,running=false,first=true,failed=false,done=false,disposed=false,observer=null,scheduled=false;
 const seen=new Set(),usedCursors=new Set();
 const validCursor=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\|[0-9a-f-]{36}$/i.test(value);
 const requested=articlePage(href.searchParams.get('page'));
 const snapshot=articleSnapshot(href.searchParams.get('before'));
 const legacy=href.searchParams.has('page')||snapshot!==null;
 const stopWatching=()=>{
  observer?.disconnect();globalThis.removeEventListener?.('scroll',check);globalThis.removeEventListener?.('resize',check);
 };
 const check=()=>{
  if(scheduled||disposed||done||failed||running)return;
  scheduled=true;(globalThis.requestAnimationFrame??(fn=>setTimeout(fn,0)))(()=>{
   scheduled=false;if(disposed||done||failed||running)return;
   const rect=sentinel.getBoundingClientRect?.();
   if(rect&&rect.top<=(globalThis.innerHeight||0)+160&&rect.bottom>=0)void load();
  });
 };
 const watch=()=>{
  if(disposed||done||failed)return;
  if(typeof globalThis.IntersectionObserver==='function'){
   observer??=new globalThis.IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.target===sentinel&&entry.isIntersecting))void load();
   },{rootMargin:'0px 0px 160px 0px'});
   // Re-observe after append: a short page might leave the sentinel in view.
   observer.unobserve(sentinel);observer.observe(sentinel);
  }else{
   globalThis.addEventListener?.('scroll',check,{passive:true});globalThis.addEventListener?.('resize',check,{passive:true});check();
  }
 };
 async function initialLegacy(){
  let result=await api.postsPage(requested,snapshot).catch(error=>{
   if(snapshot&&error?.status===400)return api.postsPage(requested,null);throw error;
  });
  const valid=value=>Array.isArray(value?.items)&&Number.isSafeInteger(value.page)&&value.page>0&&Number.isSafeInteger(value.total)&&value.total>=0&&
   Number.isSafeInteger(value.totalPages)&&value.totalPages===Math.max(1,Math.ceil(value.total/15))&&value.pageSize===15&&articleSnapshot(value.before);
  if(!valid(result)||result.page!==requested)throw new Error();
  if(result.page>result.totalPages){const last=result.totalPages;result=await api.postsPage(last,result.before);if(!valid(result)||result.page!==last)throw new Error();}
  if(result.page>result.totalPages||result.items.length!==Math.min(15,Math.max(0,result.total-(result.page-1)*15)))throw new Error();
  const last=result.items.at(-1);
  return {items:result.items,next:result.page<result.totalPages&&last?last.published_at+'|'+last.id:null};
 }
 async function load(){
  if(disposed||running||done||failed)return;
  running=true;observer?.unobserve(sentinel);list.setAttribute('aria-busy','true');
  spinner.hidden=false;retry.hidden=true;message.textContent=first?'Loading articles…':'Loading more articles…';
  try{
   const result=first&&legacy?await initialLegacy():await api.posts(cursor);
   if(disposed)return;
   if(!Array.isArray(result?.items)||result.items.length>15||
      (result.next!=null&&(!validCursor(result.next)||usedCursors.has(result.next)||(cursor&&result.next>=cursor)||!result.items.length)))throw new Error();
   const batch=[],ids=new Set();
   for(const item of result.items){
    if(!safeId(item?.id)||!safeSlug(item.slug)||!line(item.title,160))throw new Error();
    if(seen.has(item.id)||ids.has(item.id))continue;
    ids.add(item.id);
    const a=el('a',line(item.title,160),{href:'/blog/index.html?post='+encodeURIComponent(item.slug)});
    const li=el('li','',{class:'community-card'}),h=el('h2');
    h.append(a);li.append(visual(item.cover,{eager:seen.size+batch.length<1}),h);
    const excerpt=line(item.preview||item.excerpt,550);
    if(excerpt)li.append(el('p',excerpt,{class:'blog-card-preview'}));
    li.append(el('p',describe(item),{class:'blog-card-meta'}));
    batch.push(li);
   }
   // Reject an advancing-but-duplicate-only response instead of spinning forever.
   if(!batch.length&&result.next!=null)throw new Error();
   list.append(...batch);for(const id of ids)seen.add(id);
   first=false;cursor=result.next??null;if(cursor)usedCursors.add(cursor);
   status.textContent='';
   if(!cursor){
    done=true;stopWatching();
    message.textContent=seen.size?'You’re all caught up.':'No articles published yet.';
   }else message.textContent='Scroll for more articles';
  }catch(error){
   if(disposed)return;
   failed=true;stopWatching();retry.hidden=false;
   message.textContent=error?.status===429?line(error.message):'Could not load articles. Please try again.';
   status.textContent='';
  }finally{
   running=false;spinner.hidden=true;list.setAttribute('aria-busy','false');
   if(!disposed&&!failed&&!done)watch();
  }
 }
 retry.addEventListener('click',()=>{if(!failed||running)return;failed=false;void load();});
 globalThis.addEventListener?.('pagehide',event=>{if(!event.persisted){disposed=true;stopWatching();}});
 globalThis.addEventListener?.('pageshow',event=>{if(event.persisted&&!disposed&&!done&&!failed&&!running)watch();});
 await load();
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
 const photoAlt=uploadZone.querySelector('#draft-photo-alt');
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
  if(photoAlt)photoAlt.disabled=photo.disabled;
  file.disabled=fileButton.disabled=busy||generalCard.hidden||count>=generalLimit;
  uploadItems.replaceChildren(...(current?.attachments||[]).slice(0,20).filter(x=>line(x?.name,150)).map(x=>el('li',line(x.name,150)+(x.photo===true?' — '+(authoredAlt(x.alt_text)||'Image description not supplied'):''))));
 }
 function externalSet(post){
  if(current?.id!==post?.id){photo.value='';file.value='';if(photoAlt)photoAlt.value='';}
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
  const alt=isPhoto&&photoAlt?photoAlt.value.trim():null;
  if(!raw||!limits||busy||!safeId(current?.id)||stateOf(current)!=='draft')return;
  if(!isPhoto&&(!limits.admin||raw.type.startsWith('image/')||!validUpload(raw,limits))){
   uploadStatus.textContent='Choose a permitted file within your attachment limit. Use the photo picker for images.';return;
  }
  if(isPhoto&&!sourcePhoto(raw)){uploadStatus.textContent='Choose a JPG, PNG or WebP photo under 30 MB.';return;}
  if(alt&&(alt.length>300||/[\u0000-\u001f\u007f]/u.test(alt))){uploadStatus.textContent='Use a plain photo description of up to 300 characters.';return;}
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
   },alt||null);
   if(!safeId(result?.attachment?.id))throw new Error('The completed upload could not be verified.');
   current={...current,attachments:[...(current.attachments||[]),result.attachment]};
   uploadStatus.textContent=isPhoto?'Optimized photo attached.':'Attachment added.';
   input.value='';if(isPhoto&&photoAlt)photoAlt.value='';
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
