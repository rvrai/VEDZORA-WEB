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
export function mountBlogAuth(widget,send=createBlogAuthApi(),onSessionChange=()=>location.reload()){
 const forms=[...widget.querySelectorAll('[data-blog-auth-form]')],tabs=[...widget.querySelectorAll('[data-blog-auth-mode]')];
 const status=widget.querySelector('[data-blog-auth-status]'),notice=widget.querySelector('[data-blog-auth-notice]');
 if(!forms.length||!tabs.length||!status||!notice)return;
 let active='login',busy=false,lastEmail='';
 const fields=form=>[...form.querySelectorAll('input')];
 const input=(form,name)=>fields(form).find(field=>field.name===name);
 const activeForm=()=>forms.find(form=>form.dataset.blogAuthForm===active);
 const clearSecret=form=>{const secret=input(form,'password');if(secret)secret.value='';};
 function mode(name,{focus=false,keepStatus=false}={}){
  const form=forms.find(part=>part.dataset.blogAuthForm===name);
  if(!form)return;
  active=name;
  for(const other of forms){other.hidden=other!==form;clearSecret(other);}
  const email=input(form,'email');
  if(email&&lastEmail)email.value=lastEmail;
  for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.blogAuthMode===name));
  if(!keepStatus)status.textContent='';
  if(focus)(email?.value?(input(form,'password')||email):email)?.focus();
 }
 function setBusy(form,value){
  busy=value;form.setAttribute('aria-busy',String(value));
  for(const tab of tabs)tab.disabled=value;
  for(const field of fields(form))field.disabled=value;
  const button=form.querySelector('[type=submit]');
  button.disabled=value;
  button.textContent=value?'Please wait…':button.dataset.idleText;
 }
 for(const tab of tabs)tab.addEventListener('click',()=>{
  if(busy)return;
  const email=input(activeForm(),'email');
  if(email?.value.trim())lastEmail=email.value.trim();
  mode(tab.dataset.blogAuthMode,{focus:true});
 });
 for(const form of forms)form.addEventListener('submit',async(event)=>{
  event.preventDefault();if(busy||form.hidden)return;
  const name=form.dataset.blogAuthForm;
  const data=authPayload(name,Object.fromEntries(fields(form).map(field=>[field.name,field.value])));
  if(!data){status.textContent=name==='signup'?'Use a valid email and a password with at least 12 characters and no more than 72 bytes.':'Enter your email and password.';return;}
  lastEmail=data.email;
  setBusy(form,true);clearSecret(form);status.textContent='';
  let failed=false;
  try{
   await send(name,data);
   if(name==='signup'){
    notice.hidden=false;
    status.textContent='Check your inbox for a verification link.';
    mode('login',{focus:false,keepStatus:true});
    notice.querySelector('h3')?.focus();
   }else{
    status.textContent='Signed in. Opening your workspace…';
    await onSessionChange();
   }
  }catch(error){
   status.textContent=typeof error?.message==='string'?error.message.slice(0,240):authErrorMessage(name,0);
   failed=true;
  }finally{
   setBusy(form,false);
   if(failed)(input(form,'password')||input(form,'email'))?.focus();
  }
 });
 mode('login');widget.hidden=false;
}
