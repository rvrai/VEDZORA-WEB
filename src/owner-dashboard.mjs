import {mountModeration} from './blog-moderation.mjs';
const $=id=>document.getElementById(id);
const el=(tag,value='',attrs={})=>{const n=document.createElement(tag);if(value)n.textContent=value;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const button=(label,action,cls='')=>{const b=el('button',label,{type:'button',...(cls?{class:cls}:{})});b.addEventListener('click',action);return b;};
const tabs={overview:'Overview',sections:'Rearrange & show sections',hero:'Hero',services:'Services & details',work:'Relevant work',approach:'Delivery approach',testimonials:'Testimonials',pages:'Pages & SEO',contact:'Contact & inquiries',cta:'Project CTA',footer:'Footer',inbox:'Inbox & site comments',moderation:'Blog moderation',preview:'Saved draft preview',history:'Publishing history'};
let state=null,model=null,schema=null,active='overview',dirty=false,pending=false,screen=0;
const panel=$('panel');
const status=(message,error=false)=>{$('feedback').textContent=message;$('feedback').dataset.error=String(error);};
const loginStatus=(message,error=false)=>{$('login-status').textContent=message;$('login-status').dataset.error=String(error);};
const formatDate=value=>{const d=new Date(String(value).replace(' ','T')+(String(value).includes('Z')?'':'Z'));return Number.isNaN(d.valueOf())?String(value??''):d.toLocaleString();};
const copy=v=>JSON.parse(JSON.stringify(v));
function controls(){
 $('revision').textContent=state?'Draft revision '+state.revision+' · '+(state.publishedRevision?'Published '+state.publishedRevision:'No custom publication')+(dirty?' · unsaved changes':''):'Loading revision';
 $('save').disabled=pending||!dirty||!state;
 $('publish').disabled=pending||dirty||!state||state.revision===0||state.publishedRevision===state.revision;
 $('reload').disabled=pending;
 $('logout').disabled=pending;
 document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.tab===active)));
}
function mark(){dirty=true;controls();}
function signoutView(){
 ++screen;state=model=schema=null;dirty=false;pending=false;panel.replaceChildren();$('dashboard').hidden=true;$('identity').hidden=true;$('login').hidden=false;$('owner-email').textContent='';$('login-form').reset();
}
async function request(path,method='GET',data){
 const res=await fetch(path,{method,credentials:'same-origin',redirect:'error',headers:method==='GET'?{'Accept':'application/json'}:{'Content-Type':'application/json','Accept':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
 let result=null;try{result=await res.json()}catch{}
 if(!res.ok){if(res.status===401&&path!=='/owner/auth/login'){signoutView();loginStatus('Your private session ended. Sign in again.');}
 const e=Error(result?.error||'Request could not be completed.');e.status=res.status;throw e;}
 return result;
}
function accept(data){state=data;model=copy(data.draft);schema=data.schema||schema;dirty=false;controls();}
async function open(){
 const session=await request('/owner/api/session');
 const result=await request('/owner/api/state');accept(result);
 $('owner-email').textContent=session.owner;$('login').hidden=true;$('dashboard').hidden=false;$('identity').hidden=false;active='overview';await render();
}
$('login-form').addEventListener('submit',async e=>{
 e.preventDefault();if(pending)return;const fields=new FormData(e.currentTarget);const data={email:fields.get('email'),password:fields.get('password')};
 e.currentTarget.elements.password.value='';pending=true;const b=e.currentTarget.querySelector('button');b.disabled=true;loginStatus('Checking verified ownership…');
 try{await request('/owner/auth/login','POST',data);data.password='';await open();loginStatus('');}
 catch(err){loginStatus(err.message,true);}
 finally{data.password='';b.disabled=false;pending=false;controls();}
});
function keepChanges(){return !dirty||confirm('Discard unsaved changes?');}
$('logout').addEventListener('click',async()=>{if(pending||!keepChanges())return;pending=true;controls();
 try{await request('/owner/auth/logout','POST',{});signoutView();loginStatus('Signed out.');}
 catch(e){status(e.message,true);}finally{pending=false;controls();}
});
$('reload').addEventListener('click',async()=>{if(pending||!keepChanges())return;pending=true;controls();try{accept(await request('/owner/api/state'));status('Reloaded the current draft.');await render();}catch(e){status(e.message,true);}finally{pending=false;controls();}});
async function change(path,data,message){
 if(pending)return;pending=true;controls();status('Saving…');
 try{accept(await request(path,'POST',data));status(message);await render();}
 catch(e){status(e.message,true);}
 finally{pending=false;controls();}
}
$('save').addEventListener('click',()=>{if(dirty&&state)change('/owner/api/draft',{content:model,expectedRevision:state.revision},'Draft saved privately. Review the saved preview before publishing.');});
$('publish').addEventListener('click',()=>{if(!dirty&&state&&confirm('Publish this saved draft to the public website?'))change('/owner/api/publish',{expectedRevision:state.revision},'Published. The public website now uses the saved revision.');});
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{if(!pending&&model){active=b.dataset.tab;render();}}));
function empty(d){
 if(d.type==='object')return Object.fromEntries(Object.entries(d.fields).map(([k,f])=>[k,empty(f)]));
 if(d.type==='list')return [];
 if(d.type==='boolean')return false;
 return '';
}
function field(d,obj,key,label){
 const value=obj[key],title=d.label||label||key;
 if(d.type==='object'){
  const group=el('fieldset');if(label)group.append(el('legend',label));
  for(const [k,child] of Object.entries(d.fields))group.append(field(child,value,k,k.replace(/([A-Z])/g,' $1')));
  return group;
 }
 if(d.type==='list'){
  const box=el('fieldset');box.append(el('legend',title));const entries=el('div');
  const rerender=()=>{
   entries.replaceChildren();
   if(!value.length)entries.append(el('p','No entries. Add genuine content when ready.',{class:'empty'}));
   value.forEach((item,index)=>{
    const card=el('article','',{class:'list-entry'}),heading=el('header'),cap=el('h3',item.title||item.name||item.id||item.label||('Entry '+(index+1))),buttons=el('div','',{class:'controls'});
    const up=button('↑ Up',()=>{[value[index-1],value[index]]=[value[index],value[index-1]];mark();rerender();});up.disabled=index===0;
    const down=button('↓ Down',()=>{[value[index+1],value[index]]=[value[index],value[index+1]];mark();rerender();});down.disabled=index===value.length-1;
    const remove=button('Remove',()=>{if(confirm('Remove this item from the draft?')){value.splice(index,1);mark();rerender();}},'danger');
    buttons.append(up,down,remove);heading.append(cap,buttons);card.append(heading);
    if(d.item.type==='object'){for(const [k,def] of Object.entries(d.item.fields))card.append(field(def,item,k));}
    else card.append(field(d.item,value,index));entries.append(card);
   });
   add.disabled=value.length>=d.max;
  };
  const add=button('Add '+title.toLowerCase().replace(/s$/,''),()=>{
    if(value.length>=d.max)return;
    const item=empty(d.item);
    if(key==='sections'){item.id='section-'+Date.now().toString(36);item.title='New section';item.enabled=false;}
    value.push(item);mark();rerender();
  });
  box.append(entries,add);rerender();return box;
 }
 const l=el('label','',d.type==='boolean'?{class:'check'}:{}),input=document.createElement(d.type==='textarea'?'textarea':'input');
 if(d.type==='boolean'){input.type='checkbox';input.checked=Boolean(value);l.append(input,el('span',title));}
 else{
  if(d.type!=='textarea')input.type=d.type==='url'?'url':d.type==='email'?'email':'text';input.value=value??'';input.maxLength=d.max??500;input.required=Boolean(d.required);
  l.append(el('span',title+(d.required?'':' (optional)')),input);
 }
 input.addEventListener('input',()=>{obj[key]=d.type==='boolean'?input.checked:input.value;mark();});
 return l;
}
function editScreen(key){
 const hints={sections:'Change order with Up / Down, toggle visibility, or add a custom text section with a unique ID. Hero and final CTA have their own editors. Built-in section IDs are hero, services, experience, approach, testimonials, comments and cta.',services:'Manage all public service cards and service detail pages. Each service URL is the slug; changing or removing an existing slug changes its public route.',work:'No sample projects. Add only real public project references.',testimonials:'Obtain explicit permission before publishing a real testimonial.',pages:'Manage each page’s visible introduction and SEO content. Navigation and authentication labels are intentionally fixed interface controls.'};
 if(hints[key])panel.append(el('p',hints[key],{class:'muted'}));
 panel.append(field(schema[key],model,key,tabs[key]));
}
async function render(){
 if(!model)return;const id=++screen;controls();$('screen-title').textContent=tabs[active];panel.replaceChildren();
 try{
  if(schema[active]){editScreen(active);return;}
  if(active==='overview'){
   const out=await request('/owner/api/overview');if(id!==screen)return;
   const grid=el('div','',{class:'grid'});
   for(const [key,label] of Object.entries({publishedPosts:'Published articles',pendingArticles:'Articles in review',pendingBlogComments:'Blog comments in review',pendingInquiries:'New inquiries',pendingSiteComments:'Site comments in review'})){
    const m=el('section','',{class:'metric'});m.append(el('strong',String(out[key])),el('span',label));grid.append(m);
   }
   panel.append(el('p','Actual site records, not estimated traffic or sample data.',{class:'muted'}),grid,el('p','Edit each section independently. Saving changes only updates the private draft; publishing a saved revision updates the public site.'));
  }else if(active==='inbox'){
   const result=await request('/owner/api/inbox');if(id!==screen)return;
   panel.append(el('p','Inquiries are private. Site comments appear publicly only when approved and the section is visible.',{class:'muted'}));
   if(!result.items.length)panel.append(el('p','There are no messages yet.',{class:'empty'}));
   for(const row of result.items){
    const card=el('article','',{class:'card'});card.append(el('h3',row.display_name),el('p',row.kind+' · '+row.status+' · '+formatDate(row.created_at),{class:'muted'}),el('p',row.body,{class:'row'}));
    if(row.kind==='inquiry'&&row.email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))card.append(el('a','Open email reply',{href:'mailto:'+row.email}));
    const actions=el('div','',{class:'controls'});
    for(const next of row.kind==='comment'?['approved','hidden']:['hidden','pending'])if(next!==row.status)actions.append(button(next==='approved'?'Approve publicly':next==='hidden'?'Hide / archive':'Return to inbox',async()=>{
     if(pending||!confirm('Apply this message status?'))return;pending=true;controls();
     try{await request('/owner/api/message','POST',{id:row.id,status:next});await render();status('Message updated.');}catch(e){status(e.message,true);}finally{pending=false;controls();}
    }));
    card.append(actions);panel.append(card);
   }
  }else if(active==='moderation'){
   await mountModeration(panel,{moderation:t=>request('/blog/api/moderation/'+t),moderate:(t,item,next)=>request('/blog/api/moderation/'+t+'/'+encodeURIComponent(item),'POST',{status:next})});
  }else if(active==='preview'){
   panel.append(el('p','This sandboxed preview displays the last saved draft. Save first to reflect changes; nothing is published here.',{class:'muted'}));
   if(dirty)panel.append(el('p','You have unsaved changes.',{class:'status'}));
   const select=el('select','',{'aria-label':'Page to preview'});for(const route of ['/','/services/','/work/','/contact/','/blog/',...state.draft.services.map(s=>'/services/'+s.slug+'/')])select.append(el('option',route,{value:route}));
   const frame=el('iframe','',{class:'preview',title:'Private site draft preview',sandbox:'',src:'/owner/preview?route=%2F'});
   select.addEventListener('change',()=>frame.src='/owner/preview?route='+encodeURIComponent(select.value));panel.append(select,frame);
  }else if(active==='history'){
   const result=await request('/owner/api/history');if(id!==screen)return;
   if(!result.items.length)panel.append(el('p','No saved revisions yet.',{class:'empty'}));
   for(const item of result.items){
    const row=el('article','',{class:'row'});row.append(el('strong','Revision '+item.revision+' · '+item.action),el('p',formatDate(item.changed_at)+' · '+item.actor,{class:'muted'}));
    if(item.published_revision===item.revision&&item.published_revision!==state.publishedRevision)row.append(button('Restore publication',()=>{
     if(!dirty&&confirm('Restore this published snapshot as a new public revision?'))change('/owner/api/rollback',{expectedRevision:state.revision,publishedRevision:item.revision},'Previous publication restored.');
     else if(dirty)status('Save or discard your unsaved changes first.',true);
    }));
    panel.append(row);
   }
  }
 }catch(e){if(id===screen)status(e.message,true);}
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
open().catch(e=>{if(e.status!==401)loginStatus(e.message,true);});
