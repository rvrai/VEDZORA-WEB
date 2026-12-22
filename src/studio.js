'use strict';
const menu=document.querySelector('.mobile');
if(menu){
 menu.addEventListener('keydown', event =>{ if(event.key==='Escape'&&menu.open){menu.open=false;menu.querySelector('summary')?.focus();} });
 for(const a of menu.querySelectorAll('nav a'))a.addEventListener('click',()=>{menu.open=false});
}
const form=document.querySelector('#project-form');
if(form){
 const submit=form.querySelector('button');
 const feedback=document.querySelector('#contact-status');
 const suppliedEmail=document.body.dataset.contactEmail;
 const contactEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail??'')?suppliedEmail:'rvr@vedzora.com';
 const emailFor=(service,outline)=>'mailto:'+contactEmail+'?subject='+encodeURIComponent('Vedzora project enquiry: '+service)+'&body='+encodeURIComponent('Hi Vedzora,\n\nI’m interested in '+service+'.\n\n'+(outline||'')+'\n\nThanks,');
 submit.disabled=false;
 form.addEventListener('submit',event=>{
  event.preventDefault();
  const service=form.elements.service.options[form.elements.service.selectedIndex]?.value||'a project';
  const outline=form.elements.overview.value.trim().slice(0,1000);
  feedback.setAttribute('data-feedback','neutral');
  feedback.textContent='If your mail app did not open, use the direct email link.';
  window.location.href=emailFor(service,outline);
 });
}
const api=document.body.dataset.api;
const sitekey=document.body.dataset.sitekey;
if(api){
 const listSection=document.querySelector('#public-comments');
 const list=document.querySelector('#approved-comments');
 const loadComments=async()=>{
  if(!listSection||!list)return;
  try{
   const res=await fetch(api+'/public/comments',{credentials:'omit'});
   if(!res.ok)return;
   const data=await res.json();
   if(!data.enabled||!Array.isArray(data.items)||!data.items.length){listSection.hidden=true;return;}
   const items=data.items.slice(0,30).map(item=>{
    const unit=document.createElement('article');unit.className='comment';
    const name=document.createElement('h3');name.textContent=item.display_name;
    const body=document.createElement('p');body.textContent=item.body;
    unit.append(name,body);return unit;
   });
   list.replaceChildren(...items);listSection.hidden=false;
  }catch{ /* The published pages do not depend on this request. */ }
 };
 loadComments();
 for(const remote of document.querySelectorAll('form[data-inbound]')){
  const status=remote.querySelector('[role=status]'), button=remote.querySelector('button');
  const kind=remote.dataset.inbound;
  let token='';
  if(!window.turnstile||!sitekey){status.setAttribute('data-feedback','caution');status.textContent='Online form unavailable. Use the direct email link.';continue;}
  const widget=window.turnstile.render(remote.querySelector('.turnstile-slot'),{
   sitekey,action:kind,callback:t=>{token=t;button.disabled=false;},
   'expired-callback':()=>{token='';button.disabled=true;},
   'error-callback':()=>{token='';button.disabled=true;status.setAttribute('data-feedback','caution');status.textContent='Verification unavailable. You can still email Vedzora.';}
  });
  remote.addEventListener('submit',async e=>{
   e.preventDefault();
   if(!token)return;
   button.disabled=true;status.setAttribute('data-feedback','busy');status.textContent='Sending…';
   try{
    const input=new FormData(remote);
    const res=await fetch(api+'/public/'+(kind==='inquiry'?'inquiries':'comments'),{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:input.get('displayName'),email:input.get('email'),message:input.get('message'),token})});
    const data=await res.json();if(!res.ok)throw Error(data.error||'Please use direct email.');
    remote.reset();
    status.setAttribute('data-feedback','success');status.textContent=kind==='inquiry'?'Inquiry received.':(data.status==='approved'?'Comment posted.':'Comment received and awaiting review.');
    if(data.status==='approved')await loadComments();
   }catch(e){status.setAttribute('data-feedback','caution');status.textContent=e.message;}finally{token='';window.turnstile.reset(widget);}
  });
 }
}
