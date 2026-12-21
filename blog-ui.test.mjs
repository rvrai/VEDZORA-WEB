import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBlogApi,safeId,safeSlug,threadComments,uploadLimits,sourcePhoto,approvedPhoto,validUpload,uploadAttachment} from './src/blog-api.mjs';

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
 assert.deepEqual(records, [['start',{name:'optimized.webp',mime:'image/webp',size:11,photo:true}],[0,5],['progress',5,11],[1,5],['progress',10,11],[2,1],['progress',11,11],['finish']]);
 records.length=0;
 await assert.rejects(uploadAttachment({...backend,putPart:async()=>{throw Error('bad part');}},'post',data,true));
 assert.equal(records.some(x=>x[0]==='finish'),false);
});
import {authPayload,authErrorMessage,createBlogAuthApi,mountBlogAuth} from './src/blog-auth-ui.mjs';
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
test('signup returns to first-party login and focuses link instructions instead of asking for a code',async()=>{
 const element=()=>({dataset:{},value:'',hidden:false,disabled:false,attrs:new Map(),listeners:new Map(),
  setAttribute(k,v){this.attrs.set(k,v);},addEventListener(k,v){this.listeners.set(k,v);},focus(){assert.equal(this.disabled,false);this.focused=true;}
 });
 const template=(mode)=>{
  const email=element(),secret=element(),button=element(),form=element();
  email.name='email';secret.name='password';button.dataset.idleText='Submit '+mode;form.dataset.blogAuthForm=mode;
  form.querySelectorAll=()=>[email,secret];form.querySelector=()=>button;
  const tab=element();tab.dataset.blogAuthMode=mode;return {form,email,secret,tab,button};
 };
 const signup=template('signup'),login=template('login'),rows=[signup,login],status=element(),notice=element(),heading=element();
 const widget=element();widget.hidden=notice.hidden=true;widget.querySelector=s=>s.includes('notice')?notice:status;notice.querySelector=()=>heading;
 widget.querySelectorAll=selector=>rows.map(row=>selector==='[data-blog-auth-form]'?row.form:row.tab);
 let failed=false,completions=0;const calls=[];
 const send=async(mode,payload)=>{calls.push([mode,payload]);if(failed)throw Error('Verify your email using the link we sent.');return {ok:true};};
 mountBlogAuth(widget,send,async()=>{completions++;});
 assert.equal(widget.hidden,false);assert.equal(notice.hidden,true);assert.equal(login.form.hidden,false);
 signup.tab.listeners.get('click')();
 signup.email.value='sample@example.test';signup.secret.value='synthetic passphrase';
 await signup.form.listeners.get('submit')({preventDefault(){}});
 assert.equal(signup.secret.value,'');assert.equal(login.form.hidden,false);assert.equal(signup.form.hidden,true);assert.equal(login.email.value,'sample@example.test');
 assert.equal(notice.hidden,false);assert.equal(heading.focused,true);assert.match(status.textContent,/verification link/);assert.equal(completions,0);
 failed=true;login.secret.value='synthetic passphrase';
 await login.form.listeners.get('submit')({preventDefault(){}});
 assert.equal(login.secret.value,'');assert.equal(login.form.attrs.get('aria-busy'),'false');assert.equal(login.secret.focused,true);
 failed=false;login.secret.value='synthetic passphrase';
 await login.form.listeners.get('submit')({preventDefault(){}});
 assert.equal(login.secret.value,'');assert.equal(completions,1);
 assert.deepEqual(calls.map(([mode])=>mode),['signup','login','login']);
});
