import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBlogApi,safeId,safeSlug,threadComments,uploadLimits,sourcePhoto,approvedPhoto,validUpload,uploadAttachment,retryAfterText} from './src/blog-api.mjs';

test('public client uses the fixed same-origin endpoint and rejects unsafe selectors',async()=>{
 const calls=[];
 const api=createBlogApi(async(url,request)=>{calls.push([url,request]);return new Response('{"post":{}}');});
 await api.post('hello-world');
 await api.comment('post_1','Hello','root_2');
 assert.equal(calls[0][0],'/blog/api/posts/hello-world');
 assert.equal(calls[0][1].credentials,'same-origin');
 assert.equal(calls[0][1].redirect,'error');
 assert.deepEqual(JSON.parse(calls[1][1].body),{body:'Hello',parent_id:'root_2'});
 assert.throws(()=>api.post('../drafts'));
 assert.throws(()=>api.comments('https://outside.example'));
 assert.equal(safeId('42'), '42');
 assert.equal(safeSlug('word--word'),null);
});
test('threads contain only a root and immediate replies; orphans/third level never render',()=>{
 const items=[{id:'r1',parent_id:null},{id:'r2',parent_id:'r1'},{id:'r3',parent_id:'r2'},{id:'orphan',parent_id:'missing'},{id:'r2',parent_id:null},{id:'self',parent_id:'self'}];
 assert.deepEqual(threadComments(items).map(({item,replies})=>[item.id,replies.map(x=>x.id)]),[['r1',['r2']]]);
});
test('capability-disabled and anonymous accounts cannot upload; members are photos-only',()=>{
 const caps={attachments:{enabled:true,allowed_types:['image/webp','application/pdf'],allowed_extensions:['.webp','.pdf'],max_bytes:100_000_000,max_files:12,photo_max_bytes:5_000_000,photo_max_files:3}};
 assert.equal(uploadLimits({user:null,capabilities:caps}),null);
 assert.equal(uploadLimits({user:{role:'admin'},capabilities:{attachments:{enabled:false}}}),null);
 const member=uploadLimits({user:{role:'member'},capabilities:caps});
 assert.deepEqual(member.types,['image/webp']);
 assert.equal(member.maxBytes,5_000_000);
 assert.equal(member.photoMaxFiles,3);
 assert.equal(validUpload({type:'application/pdf',name:'demo.pdf',size:100},member),false);
 assert.equal(validUpload({type:'application/pdf',name:'demo.pdf',size:100_000_001},uploadLimits({user:{role:'admin'},capabilities:caps})),false);
 assert.equal(sourcePhoto({type:'image/jpeg',name:'picture.jpg',size:29_999_999}),true);
 assert.equal(approvedPhoto({type:'image/jpeg',name:'picture.jpg',size:1_000},member),false);
 assert.equal(approvedPhoto({type:'image/webp',name:'picture.webp',size:5_000_000},member),true);
 assert.equal(approvedPhoto({type:'image/webp',name:'picture.webp',size:5_000_001},member),false);
});
test('upload uses zero-based exact chunks and never completes after a failed part',async()=>{
 const records=[],data=new Blob([new Uint8Array(11)],{type:'image/webp'});
 Object.defineProperty(data,'name',{value:'optimized.webp'});
 const beginAttachment=async(_,meta)=>{records.push(['start',meta]);return {attachment_id:'a',part_size:5,parts:3};};
 const finishAttachment=async()=>{records.push(['finish']);return {attachment:{id:'a'}};};
 const putPart=async(p,a,n,part)=>records.push([n,part.size]);
 const backend={beginAttachment,finishAttachment,putPart};
 assert.deepEqual(await uploadAttachment(backend,'post',data,true,(done,total)=>records.push(['progress',done,total])),{attachment:{id:'a'}});
 const key=records[0][1].request_key;
 assert.match(key,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
 assert.deepEqual(records, [['start',{name:'optimized.webp',mime:'image/webp',size:11,photo:true,request_key:key}],[0,5],['progress',5,11],[1,5],['progress',10,11],[2,1],['progress',11,11],['finish']]);
 records.length=0;
 await assert.rejects(uploadAttachment({...backend,putPart:async()=>{throw Error('bad part');}},'post',data,true));
 assert.notEqual(records[0][1].request_key,key);
 assert.equal(records.some(x=>x[0]==='finish'),false);
});
import {authPayload,authErrorMessage,createBlogAuthApi,mountBlogAuth,authLayoutDelta} from './src/blog-auth-ui.mjs';
test('account requests use first-party URLs with exact password; remote redirects are ignored',async()=>{
 const calls=[];
 const auth=createBlogAuthApi(async(url,opts)=>{
  calls.push([url,opts]);
  return new Response(JSON.stringify({ok:true,...(url.endsWith('/signup')?{next:'check_email',redirect:'https://example.test/'}:{})}),{status:url.endsWith('/signup')?202:200});
 });
 const email='sample@example.test',password=' test-only pass ';
 assert.deepEqual(await auth('signup',{email,password,role:'admin'}),{ok:true});
 await auth('login',{email,password});
 await auth('logout');
 await assert.rejects(auth('verify',{email,code:'001234'}),/Unsupported/);
 assert.deepEqual(calls.map(([url,opts])=>[url,JSON.parse(opts.body)]),[
  ['/blog/auth/signup',{email,password}],['/blog/auth/login',{email,password}],['/blog/auth/logout',{}]
 ]);
 assert.ok(calls.every(([,opts])=>opts.method==='POST'&&opts.credentials==='same-origin'&&opts.redirect==='error'));
 assert.equal(authPayload('signup',{email,password:'short'}),null);
 assert.equal(authPayload('signup',{email,password:'🤝'.repeat(19)}),null);
});
test('verification and rate limits use safe explanatory text, never raw backend output',async()=>{
 const auth=createBlogAuthApi(async()=>new Response('{"error":"private detail","code":"email_not_verified"}',{status:403}));
 await assert.rejects(auth('login',{email:'sample@example.test',password:'test password only'}),error=>!/private detail/.test(error.message)&&/verification link|link we sent/.test(error.message));
 assert.match(authErrorMessage('login',401),/Check your email and password/);
 assert.match(authErrorMessage('signup',429),/wait/);
});
test('single account card morphs modes with stable fields; password never remains visible across a switch',async()=>{
 const element=()=>({dataset:{},value:'',hidden:false,disabled:false,attrs:new Map(),listeners:new Map(),
  setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},addEventListener(k,v){this.listeners.set(k,v);},
  focus(){assert.equal(this.disabled,false);this.focused=true;},querySelector(){return null;}
 });
 const form=element(),email=element(),secret=element(),button=element(),buttonLabel=element(),eye=element(),eyeLabel=element(),hint=element(),passwordLabel=element();
 const signup=element(),login=element(),signupLine=element(),loginLine=element();
 signup.dataset.blogAuthMode='signup';login.dataset.blogAuthMode='login';signup.closest=()=>signupLine;login.closest=()=>loginLine;
 secret.type='password';button.querySelector=()=>buttonLabel;eye.querySelector=()=>eyeLabel;
 const formNodes={'[name=email]':email,'[name=password]':secret,'[data-password-toggle]':eye,'[data-password-field-label]':passwordLabel,'[data-password-hint]':hint,'[type=submit]':button};
 form.querySelector=selector=>formNodes[selector];
 const widget=element(),status=element(),notice=element(),noticeHeading=element(),heading=element(),description=element();
 widget.hidden=notice.hidden=true;notice.querySelector=()=>noticeHeading;
 widget.querySelector=selector=>({'[data-blog-auth-form]':form,'[data-blog-auth-status]':status,'[data-blog-auth-notice]':notice}[selector]);
 widget.querySelectorAll=()=>[signup,login];widget.closest=()=>({querySelector:s=>s.includes('heading')?heading:description});
 let failed=false,completions=0;const calls=[];
 const send=async(mode,payload)=>{calls.push([mode,payload]);if(failed)throw Error('Verify your email using the link we sent.');return {ok:true};};
 mountBlogAuth(widget,send,async()=>{completions++;});
 assert.equal(widget.hidden,false);assert.equal(notice.hidden,true);assert.equal(form.dataset.blogAuthForm,'login');assert.equal(heading.textContent,'Welcome back.');
 email.value='sample@example.test';secret.value='synthetic passphrase';
 eye.listeners.get('click')();assert.equal(secret.type,'text');assert.equal(eye.attrs.get('aria-pressed'),'true');
 signup.listeners.get('click')();assert.equal(form.dataset.blogAuthForm,'signup');assert.equal(heading.textContent,'Create your account.');
 assert.equal(secret.type,'password');assert.equal(secret.value,'synthetic passphrase');assert.equal(email.value,'sample@example.test');
 assert.equal(secret.attrs.get('minlength'),'12');assert.equal(secret.attrs.get('autocomplete'),'new-password');assert.equal(hint.hidden,false);
 login.listeners.get('click')();assert.equal(secret.value,'synthetic passphrase');assert.equal(secret.attrs.has('minlength'),false);assert.equal(hint.hidden,true);
 signup.listeners.get('click')();eye.listeners.get('click')();
 await form.listeners.get('submit')({preventDefault(){}});
 assert.equal(secret.value,'');assert.equal(secret.type,'password');assert.equal(form.dataset.blogAuthForm,'login');assert.equal(email.value,'sample@example.test');
 assert.equal(notice.hidden,false);assert.equal(noticeHeading.focused,true);assert.match(status.textContent,/verification link/);assert.equal(status.attrs.get('data-feedback'),'success');assert.equal(completions,0);
 assert.equal(calls[0][1].password,'synthetic passphrase');
 failed=true;secret.value='synthetic passphrase';
 await form.listeners.get('submit')({preventDefault(){}});
 assert.equal(secret.value,'');assert.equal(form.attrs.get('aria-busy'),'false');assert.equal(secret.focused,true);assert.equal(status.attrs.get('data-feedback'),'caution');
 failed=false;secret.value='synthetic passphrase';
 await form.listeners.get('submit')({preventDefault(){}});
 assert.equal(secret.value,'');assert.equal(completions,1);
 assert.deepEqual(calls.map(([mode])=>mode),['signup','login','login']);
 assert.deepEqual(authLayoutDelta({left:10,top:15},{left:10,top:65}),{x:0,y:-50});
});
test('single auth submit disables all controls and cannot start duplicate requests while pending',async()=>{
 const item=()=>({dataset:{},attrs:new Map(),listeners:new Map(),value:'',setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},addEventListener(k,v){this.listeners.set(k,v);},focus(){},querySelector(){return null;}});
 const form=item(),email=item(),secret=item(),eye=item(),label=item(),hint=item(),submit=item(),submitLabel=item(),status=item(),notice=item(),signup=item(),login=item();
 signup.dataset.blogAuthMode='signup';login.dataset.blogAuthMode='login';submit.querySelector=()=>submitLabel;
 form.querySelector=s=>({'[name=email]':email,'[name=password]':secret,'[data-password-toggle]':eye,'[data-password-field-label]':label,'[data-password-hint]':hint,'[type=submit]':submit}[s]);
 const widget={querySelector:s=>({'[data-blog-auth-form]':form,'[data-blog-auth-status]':status,'[data-blog-auth-notice]':notice}[s]),querySelectorAll:()=>[signup,login]};
 let resolve,calls=0;
 mountBlogAuth(widget,async()=>{calls++;return new Promise(done=>resolve=done);},async()=>{});
 email.value='sample@example.test';secret.value='synthetic password';
 const event={preventDefault(){}},first=form.listeners.get('submit')(event);
 assert.equal(secret.value,'');assert.equal(eye.disabled,true);assert.equal(submit.disabled,true);assert.equal(signup.disabled,true);
 assert.equal(status.attrs.get('data-feedback'),'busy');await form.listeners.get('submit')(event);
 signup.listeners.get('click')();assert.equal(form.dataset.blogAuthForm,'login');assert.equal(calls,1);
 resolve({ok:true});await first;assert.equal(eye.disabled,false);assert.equal(submit.disabled,false);
});

test('concurrent authenticated 401s share one same-origin cookie refresh and each retry at most once',async()=>{
 let completeRefresh,refreshCalls=0,refreshDone=false,requestCalls=0;
 const api=createBlogApi(async(url,opts)=>{
  if(url==='/blog/auth/refresh'){
   refreshCalls++;assert.equal(opts.credentials,'same-origin');assert.equal(opts.body,'{}');assert.equal(opts.redirect,'error');
   return new Promise(resolve=>completeRefresh=()=>{refreshDone=true;resolve(new Response('{"ok":true}'));});
  }
  requestCalls++;
  assert.equal(url,'/blog/api/posts/p1/vote');
  assert.deepEqual(JSON.parse(opts.body),{value:1});
  return new Response('{"value":1}',{status:refreshDone?200:401});
 });
 const first=api.vote('p1',1),second=api.vote('p1',1);
 await new Promise(setImmediate);
 assert.equal(refreshCalls,1);assert.equal(requestCalls,2);completeRefresh();
 assert.deepEqual(await Promise.all([first,second]),[{value:1},{value:1}]);
 assert.equal(requestCalls,4);
 const seen=[];
 const expired=createBlogApi(async url=>{seen.push(url);return new Response('{"ok":true}',{status:url.endsWith('/refresh')?200:401});});
 await assert.rejects(expired.vote('p1',-1),error=>error.status===401);
 assert.deepEqual(seen,['/blog/api/posts/p1/vote','/blog/auth/refresh','/blog/api/posts/p1/vote']);
});
test('a null session attempts one refresh; anonymous 401 does not become a page error',async()=>{
 let refreshes=0;
 const anon=createBlogApi(async url=>{
  if(url.endsWith('/refresh')){refreshes++;return new Response('{}',{status:401});}
  return new Response('{"user":null}');
 });
 assert.deepEqual(await anon.session(),{user:null});assert.deepEqual(await anon.session(),{user:null});assert.equal(refreshes,1);
 let sessionChecks=0;
 const verified=createBlogApi(async url=>url.endsWith('/refresh')?new Response('{"ok":true}'):new Response(++sessionChecks===1?'{"user":null}':'{"user":{"id":"a"}}'));
 assert.deepEqual(await verified.session(),{user:{id:'a'}});assert.equal(sessionChecks,2);
});
test('neither 429 nor a network failure wakes refresh or repeats a mutation',async()=>{
 let calls=0;
 const slow=createBlogApi(async()=>{calls++;return new Response('{}',{status:429,headers:{'Retry-After':'65'}});});
 await assert.rejects(slow.vote('p1',1),error=>error.status===429&&error.message.includes('2 minutes'));assert.equal(calls,1);
 calls=0;const offline=createBlogApi(async()=>{calls++;throw Error('network');});
 await assert.rejects(offline.comment('p1','comment'),/network/);assert.equal(calls,1);
 const trace=[];const refreshLimited=createBlogApi(async url=>{trace.push(url);return new Response('{}',url.endsWith('/refresh')?{status:429,headers:{'Retry-After':'6'}}:{status:401});});
 await assert.rejects(refreshLimited.vote('p1',1),e=>e.status===429&&/6 seconds/.test(e.message));
 assert.deepEqual(trace,['/blog/api/posts/p1/vote','/blog/auth/refresh']);
 assert.equal(retryAfterText('Wed, 21 Oct 2015 07:28:00 GMT',Date.parse('Wed, 21 Oct 2015 07:27:00 GMT')),'Try again in about 1 minute.');
 assert.equal(retryAfterText('malformed'),'');
});

test('editing and submitting an existing draft echoes only a positive safe saved revision',async()=>{
 const captured=[];
 const api=createBlogApi(async(url,opts)=>{captured.push([url,opts.method,JSON.parse(opts.body)]);return new Response('{"post":{"revision":8}}');});
 const data={title:'Title',body:'Body',excerpt:''};
 await api.save('draft_1',data,7);await api.submit('draft_1',8);await api.save('draft_1',data,undefined);await api.submit('draft_1',0);
 assert.deepEqual(captured,[
  ['/blog/api/drafts/draft_1','PATCH',{...data,revision:7}], ['/blog/api/drafts/draft_1/submit','POST',{revision:8}],
  ['/blog/api/drafts/draft_1','PATCH',data], ['/blog/api/drafts/draft_1/submit','POST',{}]
 ]);
});
test('a late 401 from the same batch does not start another failed refresh',async()=>{
 let first,second,refCount=0;
 const api=createBlogApi(url=>{
  if(url.endsWith('/refresh')){refCount++;return Promise.resolve(new Response('{}',{status:429,headers:{'Retry-After':'10'}}));}
  if(!first)return new Promise(resolve=>first=resolve);
  return new Promise(resolve=>second=resolve);
 });
 const a=api.vote('p',1),b=api.vote('p',-1);
 const firstCheck=assert.rejects(a,error=>error.status===429);
 const secondCheck=assert.rejects(b,error=>error.status===429);
 first(new Response('{}',{status:401}));await firstCheck;
 second(new Response('{}',{status:401}));await secondCheck;
 assert.equal(refCount,1);
});

test('reserving an attachment resends the same request key after the single authenticated retry',async()=>{
 const starts=[],data=new Blob(['photo'],{type:'image/webp'});
 Object.defineProperty(data,'name',{value:'photo.webp'});
 const api=createBlogApi(async(url,req)=>{
  if(url==='/blog/auth/refresh')return new Response('{"ok":true}');
  if(url.endsWith('/attachments')){
   starts.push(JSON.parse(req.body));
   return starts.length===1?new Response('{}',{status:401}):new Response('{"attachment_id":"one","part_size":5,"parts":1}');
  }
  if(url.endsWith('/complete'))return new Response('{"attachment":{"id":"one"}}');
  return new Response(null,{status:204});
 });
 await uploadAttachment(api,'draft',data,true);
 assert.equal(starts.length,2);assert.equal(starts[0].request_key,starts[1].request_key);
 assert.match(starts[0].request_key,/^[0-9a-f-]{36}$/i);
});

// The regular CI entrypoint also exercises the numbered public listing.
import './blog-pagination.test.mjs';
