export const app={
 html:'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/admin/style.css"><script src="/admin/script.js" defer></script><title>Vedzora content admin</title></head><body><header><h1>Vedzora content admin</h1><p id="version" role="status">Loading protected workspace…</p></header><main><section><h2>Homepage content</h2><form id="content"><label>Headline <input name="headline" required maxlength="100"></label><label>Highlight <input name="accent" required maxlength="100"></label><label>Intro <textarea name="intro" required maxlength="520"></textarea></label><label>Contact heading <input name="contact" maxlength="140" required></label><fieldset><legend>Sections</legend><div id="sections"></div><button type="button" id="add">Add section</button></fieldset><fieldset><legend>Services, work examples and delivery steps</legend><div id="editorial"></div></fieldset><fieldset><legend>Testimonials</legend><p>Only add real statements with permission.</p><div id="testimonials"></div><button type="button" id="add-testimonial">Add testimonial</button></fieldset><button id="save" type="submit">Save draft</button><button id="publish" type="button">Publish snapshot</button><p id="feedback" role="status"></p><p>Publishing records a snapshot. The public site changes on the next successful production build.</p></form></section><section><h2>Inquiries and comments</h2><p>Only approved comments are public by default. Inquiries stay private.</p><button id="refresh" type="button">Refresh messages</button><div id="messages"></div></section><section><h2>Audit history</h2><div id="activity"></div></section></main></body></html>',
 css:'*{box-sizing:border-box}body{background:#0b1220;color:#eef7ff;font:17px/1.6 system-ui;max-width:68rem;margin:auto;padding:1rem}h1,h2{line-height:1.15}main{display:grid;gap:1rem}section,fieldset{border:1px solid #4f6180;border-radius:.75rem;padding:1rem;margin:1rem 0}label{display:block;margin:.45rem 0}input:not([type=checkbox]),textarea{display:block;width:100%;padding:.6rem;background:#172138;color:#eef7ff;border:1px solid #798eb0;border-radius:.35rem;font:inherit}textarea{min-height:4rem}button{background:#b7f3e0;color:#162b32;border:0;padding:.53rem .85rem;margin:.35rem .4rem .35rem 0;font:inherit;border-radius:.35rem;min-height:44px}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #c3b0ff;outline-offset:2px}li{margin:.4rem 0}footer{margin-top:2rem}',
 js:String.raw`
'use strict';
const el=(s)=>document.querySelector(s);
const feedback=el('#feedback'), form=el('#content');
let model;
function node(tag, value){const n=document.createElement(tag);if(value!==undefined)n.textContent=value;return n;}
async function api(p,data){const res=await fetch('/admin/'+p,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const val=await res.json();if(!res.ok)throw Error(val.error||'Request failed');return val;}
function field(root,label,val,max,fn,multi=false){const l=node('label',label), input=node(multi?'textarea':'input');input.value=val;input.maxLength=max;input.addEventListener('input',()=>fn(input.value));l.append(input);root.append(l);}
function button(root,label,go){const b=node('button',label);b.type='button';b.addEventListener('click',go);root.append(b);}
function renderSections(){
 const list=el('#sections');list.replaceChildren();
 model.sections.forEach((s,i)=>{const box=node('fieldset');box.append(node('legend',s.id));
 field(box,'Heading',s.title,140,value=>s.title=value);
 if(!['services','experience','approach','testimonials','comments'].includes(s.id))field(box,'Section text',s.body||'',900,value=>{if(value)s.body=value;else delete s.body},true);
 const toggle=node('input');toggle.type='checkbox';toggle.checked=s.enabled;toggle.addEventListener('change',()=>s.enabled=toggle.checked);const lab=node('label','Visible when published');lab.prepend(toggle);box.append(lab);
 if(i>0)button(box,'Move up',()=>{[model.sections[i-1],model.sections[i]]=[model.sections[i],model.sections[i-1]];renderSections()});
 if(i<model.sections.length-1)button(box,'Move down',()=>{[model.sections[i+1],model.sections[i]]=[model.sections[i],model.sections[i+1]];renderSections()});
 if(!['services','experience','approach','testimonials','comments'].includes(s.id))button(box,'Remove',()=>{model.sections.splice(i,1);renderSections()});
 list.append(box);});
}
function renderTestimonials(){const list=el('#testimonials');list.replaceChildren();model.testimonials.forEach((t,i)=>{const box=node('fieldset');box.append(node('legend','Testimonial '+(i+1)));
 field(box,'Display name',t.name,90,v=>t.name=v);field(box,'Role',t.role||'',120,v=>t.role=v);field(box,'Exact quote',t.quote,900,v=>t.quote=v,true);
 const checkbox=node('input');checkbox.type='checkbox';checkbox.checked=t.consent;checkbox.addEventListener('change',()=>t.consent=checkbox.checked);const l=node('label','Permission confirmed');l.prepend(checkbox);box.append(l);
 button(box,'Remove',()=>{model.testimonials.splice(i,1);renderTestimonials()});list.append(box);});}
function renderEditorial(){
 const root=el('#editorial');root.replaceChildren();
 for(const [group,label] of [['services','Services'],['work','Experience'],['approach','Delivery steps']]){
  const wrap=node('fieldset');wrap.append(node('legend',label));model[group]??=[];
  model[group].forEach((item,i)=>{const box=node('fieldset');box.append(node('legend',item.slug||label+' '+(i+1)));
   field(box,'Title',item.title,140,v=>item.title=v);
   field(box,'Description',item.description,800,v=>item.description=v,true);
   if(group==='services')field(box,'Label',item.label,140,v=>item.label=v);
   else{
    if(group==='work')field(box,'Reference URL (optional)',item.url||'',500,v=>{if(v)item.url=v;else delete item.url});
    button(box,'Remove',()=>{model[group].splice(i,1);renderEditorial()});
   }
   wrap.append(box);
  });
  if(group!=='services')button(wrap,'Add '+(group==='work'?'example':'step'),()=>{if(model[group].length<30){model[group].push({title:'',description:''});renderEditorial()}});
  root.append(wrap);
 }
}
function render(s){model=s.draft;el('#version').textContent='Published snapshot: '+s.version;
 form.elements.headline.value=model.hero.title;form.elements.accent.value=model.hero.accent;form.elements.intro.value=model.hero.description;form.elements.contact.value=model.contactTitle;
 renderSections();renderTestimonials();renderEditorial();}
function pageData(){model.hero={title:form.elements.headline.value,accent:form.elements.accent.value,description:form.elements.intro.value};model.contactTitle=form.elements.contact.value;return model;}
async function save(path){if(!model)return;const save=el('#save'), pub=el('#publish');save.disabled=pub.disabled=true;feedback.textContent='Saving…';try{const state=await api(path,pageData());render(state);feedback.textContent=path==='publish'?'Snapshot published. Run the production build to update the public pages.':'Draft saved.';await audit();}catch(e){feedback.textContent=e.message;}finally{save.disabled=pub.disabled=false;}}
form.addEventListener('submit',e=>{e.preventDefault();save('draft');});
el('#publish').addEventListener('click',()=>{if(form.reportValidity()&&window.confirm('Publish this content snapshot for the next build?'))save('publish')});
el('#add').addEventListener('click',()=>{if(model&&model.sections.length<20){model.sections.push({id:'section-'+crypto.randomUUID().slice(0,8),title:'New section',body:'',enabled:false});renderSections();}});
el('#add-testimonial').addEventListener('click',()=>{if(model&&model.testimonials.length<30){model.testimonials.push({name:'',role:'',quote:'',consent:false});renderTestimonials();}});
async function messages(){const list=el('#messages');try{const out=await api('messages');list.replaceChildren();if(!out.items.length)list.append(node('p','No inquiries or comments yet.'));for(const m of out.items){const a=node('article');a.append(node('h3',m.display_name+' · '+m.kind+' · '+m.status),node('p',m.body));if(m.kind==='inquiry'&&m.email)a.append(node('p',m.email));if(m.kind==='comment'){for(const action of ['approved','hidden'])button(a,action==='approved'?'Approve':'Hide',async()=>{try{await api('comment-status',{id:m.id,status:action});await messages();await audit();}catch(e){feedback.textContent=e.message;}});}list.append(a);}}catch(e){list.textContent=e.message;}}
async function audit(){const list=el('#activity');try{const out=await api('activity');list.replaceChildren();if(!out.items.length)list.append(node('p','No changes yet.'));for(const m of out.items)list.append(node('p',m.created_at+' · '+m.actor+' · '+m.action+' · '+m.target));}catch(e){list.textContent=e.message;}}
el('#refresh').addEventListener('click',messages);
api('state').then(render).catch(e=>el('#version').textContent=e.message);messages();audit();
`};
