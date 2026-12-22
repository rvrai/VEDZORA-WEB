import {retryAfterText} from './blog-api.mjs';
const endpoints=Object.freeze({signup:'/blog/auth/signup',login:'/blog/auth/login',logout:'/blog/auth/logout'});
const passwordMaxBytes=72;
export function authPayload(mode,fields){
 if(mode==='logout')return {};
 if(mode!=='signup'&&mode!=='login')return null;
 const email=typeof fields.email==='string'?fields.email.trim():'',password=typeof fields.password==='string'?fields.password:'';
 if(!email||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return null;
 if(!password||new TextEncoder().encode(password).length>passwordMaxBytes||(mode==='signup'&&Array.from(password).length<12))return null;
 return {email,password};
}
export function authErrorMessage(mode,status,code){
 if(status===429)return 'Too many attempts. Please wait before trying again.';
 if(status===503||status===404)return 'Account access is unavailable right now. Please try again later.';
 if(status===400)return 'Check the fields and try again.';
 if(mode==='login'&&(code==='email_not_verified'))return 'Verify your email using the link we sent, then sign in. If the link expired, contact Vedzora for help.';
 if(mode==='login'&&(status===401||status===403))return 'Sign-in did not work. Check your email and password, and make sure you have opened the verification link.';
 return 'Could not complete that request. Try again.';
}
export function createBlogAuthApi(fetcher=globalThis.fetch?.bind(globalThis)){
 return async(mode,fields={})=>{
  if(!Object.hasOwn(endpoints,mode))throw Error('Unsupported account action.');
  const data=authPayload(mode,fields);
  if(!data)throw Error(authErrorMessage(mode,400));
  let response;
  try{
   response=await fetcher(endpoints[mode],{
    method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},
    credentials:'same-origin',cache:'no-store',redirect:'error',body:JSON.stringify(data)
   });
  }catch{throw Error(authErrorMessage(mode,503));}
  let result;
  try{result=await response.json();}catch{result=null;}
  if(!response.ok){
   const wait=response.status===429?retryAfterText(response.headers?.get('Retry-After')):'';
   throw Error(wait?'Too many attempts. '+wait:authErrorMessage(mode,response.status,result?.code??result?.error));
  }
  if(result?.ok!==true||(mode==='signup'&&result.next!=='check_email'))throw Error(authErrorMessage(mode,503));
  return {ok:true};
 };
}
// First/last layout measurement, relative to the same account card.
export function authLayoutDelta(before,after){
 if(!before||!after)return {x:0,y:0};
 const x=before.left-after.left,y=before.top-after.top;
 return {x:Number.isFinite(x)?x:0,y:Number.isFinite(y)?y:0};
}
export function mountBlogAuth(widget,send=createBlogAuthApi(),onSessionChange=()=>location.reload()){
 const form=widget.querySelector('[data-blog-auth-form]'),switches=[...widget.querySelectorAll('[data-blog-auth-mode]')];
 const status=widget.querySelector('[data-blog-auth-status]'),notice=widget.querySelector('[data-blog-auth-notice]');
 if(!form||!switches.length||!status||!notice)return;
 const email=form.querySelector('[name=email]'),secret=form.querySelector('[name=password]');
 const visibility=form.querySelector('[data-password-toggle]'),passwordLabel=form.querySelector('[data-password-field-label]');
 const hint=form.querySelector('[data-password-hint]'),submit=form.querySelector('[type=submit]'),submitLabel=submit?.querySelector('[data-auth-submit-label]');
 if(!email||!secret||!visibility||!passwordLabel||!hint||!submit||!submitLabel)return;
 const entry=widget.closest?.('.author-entry');
 const heading=entry?.querySelector('[data-author-heading]'),description=entry?.querySelector('[data-author-description]');
 const media=widget.ownerDocument?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
 let active='login',busy=false,animations=[];
 const cancelMotion=()=>{for(const animation of animations)animation.cancel();animations=[];};
 const snapshot=()=>{
  cancelMotion();
  if(!entry?.animate||!media||media.matches)return null;
  const card=entry.getBoundingClientRect();
  return {card,blocks:[...entry.querySelectorAll('[data-auth-motion]')].map(element=>{
   const rect=element.getBoundingClientRect();
   return {element,rect:{left:rect.left-card.left,top:rect.top-card.top}};
  })};
 };
 const morph=(first)=>{
  if(!first||media?.matches)return;
  const last=entry.getBoundingClientRect(),options={duration:320,easing:'cubic-bezier(.2,.78,.26,1)'};
  // Real card geometry changes while stable control nodes move, without a reload.
  if(Math.abs(first.card.height-last.height)>1)animations.push(entry.animate([{height:first.card.height+'px'},{height:last.height+'px'}],options));
  for(const {element,rect} of first.blocks){
   const finish=element.getBoundingClientRect(),delta=authLayoutDelta(rect,{left:finish.left-last.left,top:finish.top-last.top});
   if((Math.abs(delta.x)>1||Math.abs(delta.y)>1)&&element.animate)animations.push(element.animate([{transform:'translate('+delta.x+'px,'+delta.y+'px)'},{transform:'none'}],options));
  }
 };
 media?.addEventListener?.('change',()=>{if(media.matches)cancelMotion();});
 const showSecret=(shown=false)=>{
  secret.type=shown?'text':'password';
  visibility.setAttribute('aria-pressed',String(shown));
  const label=visibility.querySelector('[data-password-label]');
  if(label)label.textContent=shown?'Hide':'Show';
 };
 const clearSecret=()=>{secret.value='';showSecret(false);};
 const setStatus=(message,state='neutral')=>{status.setAttribute('data-feedback',state);status.textContent=message;};
 function mode(name,{focus=false,keepStatus=false,animate=false,verification=false}={}){
  if(name!=='signup'&&name!=='login')return;
  const first=animate?snapshot():null;
  const signup=name==='signup';
  active=name;form.dataset.blogAuthForm=name;
  // Keep the same actual field nodes and values during an explicit mode change.
  // Conceal passwords when switching, and still erase them before sending.
  showSecret(false);
  secret.setAttribute('autocomplete',signup?'new-password':'current-password');
  secret.setAttribute('placeholder',signup?'At least 12 characters':'Enter your password');
  if(signup){secret.setAttribute('minlength','12');secret.setAttribute('aria-describedby','blog-password-help');}
  else{secret.removeAttribute('minlength');secret.removeAttribute('aria-describedby');}
  passwordLabel.textContent=signup?'Choose a password':'Password';
  hint.hidden=!signup;
  submit.dataset.idleText=signup?'Create account':'Sign in';
  submitLabel.textContent=submit.dataset.idleText;
  for(const control of switches){
   const line=control.closest?.('[data-auth-switch-line]');
   if(line)line.hidden=control.dataset.blogAuthMode===name;
  }
  if(heading)heading.textContent=signup?'Create your account.':'Welcome back.';
  if(description)description.textContent=signup?'Join Vedzora to save drafts and share engineering notes after verifying your email.':'Sign in to your Vedzora author workspace.';
  if(signup)notice.hidden=true;
  if(verification)notice.hidden=false;
  if(!keepStatus)setStatus('');
  morph(first);
  if(focus)(email.value?secret:email).focus();
 }
 function setBusy(value){
  busy=value;form.setAttribute('aria-busy',String(value));
  for(const control of switches)control.disabled=value;
  email.disabled=secret.disabled=visibility.disabled=submit.disabled=value;
  submitLabel.textContent=value?'Please wait…':submit.dataset.idleText;
 }
 visibility.hidden=false;
 visibility.addEventListener('click',()=>{if(!busy)showSecret(secret.type==='password');});
 for(const control of switches)control.addEventListener('click',()=>{
  if(!busy&&control.dataset.blogAuthMode!==active)mode(control.dataset.blogAuthMode,{focus:true,animate:true});
 });
 form.addEventListener('submit',async(event)=>{
  event.preventDefault();if(busy)return;
  const name=active,data=authPayload(name,{email:email.value,password:secret.value});
  if(!data){setStatus(name==='signup'?'Use a valid email and a password with at least 12 characters and no more than 72 bytes.':'Enter your email and password.','caution');return;}
  setBusy(true);clearSecret();setStatus(name==='signup'?'Requesting a verification link…':'Checking your credentials…','busy');
  let failed=false;
  try{
   await send(name,data);
   if(name==='signup'){
    setStatus('Check your inbox for a verification link.','success');
    mode('login',{keepStatus:true,animate:true,verification:true});
    notice.querySelector('h3')?.focus();
   }else{
    setStatus('Signed in. Opening your workspace…','success');
    await onSessionChange();
   }
  }catch(error){
   setStatus(typeof error?.message==='string'?error.message.slice(0,240):authErrorMessage(name,0),'caution');
   failed=true;
  }finally{
   setBusy(false);
   if(failed)secret.focus();
  }
 });
 mode('login');widget.hidden=false;
}
