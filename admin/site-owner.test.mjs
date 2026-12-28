import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {adminIdentity} from './site-auth.mjs';
import {serveSiteOwner} from './site-owner.mjs';
import {serveManagedPublic} from './site-public.mjs';
import {initialSiteContent,validateSiteContent} from './site-content.mjs';
import {renderManagedRoute} from '../src/site-render.mjs';
import {createEmailAuthVerifier} from './blog-email-auth.mjs';
import worker from '../community-worker.mjs';
const admin='https://admin-testing.vedzora.com',site='https://testing.vedzora.com',owner='synthetic-owner@example.test',project='vedzora-testing-example',uid='syntheticOwner123',password='Synthetic mock password';
const migrations=['0001_content.sql','0002_blog.sql','0003_blog_attachments.sql','0004_blog_email_auth.sql','0005_blog_draft_revision.sql','0006_blog_session_refresh.sql','0007_blog_upload_request_key.sql','0008_blog_login_budget.sql','0009_site_owner.sql'];
function fixture(){
 const db=new DatabaseSync(':memory:');for(const name of migrations)db.exec(readFileSync(new URL('./migrations/'+name,import.meta.url),'utf8'));
 const rate={async limit(){return {success:true};}};
 const env={
 SITE_ADMIN_ENABLED:'on',SITE_CONTENT_ENABLED:'on',SITE_ADMIN_ORIGIN:admin,BLOG_PUBLIC_ORIGIN:site,BLOG_ENABLED:'on',BLOG_NATIVE_AUTH_ENABLED:'on',
 BLOG_FIREBASE_PROJECT_ID:project,BLOG_FIREBASE_API_KEY:'AIza'+'a'.repeat(35),BLOG_OWNER_EMAILS:owner,
 BLOG_AUTH_LIMITER:rate,BLOG_LOGIN_LIMITER:rate,BLOG_API_IP_LIMITER:rate,BLOG_WRITE_LIMITER:rate,BLOG_READ_LIMITER:rate,BLOG_UPLOAD_LIMITER:rate,
 ASSETS:{fetch:async()=>new Response('Static fallback',{headers:{'Content-Type':'text/html'}})},
 DB:{prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:db.prepare(sql).run(...args).changes}})};}};},async batch(stmts){db.exec('BEGIN');try{const result=[];for(const s of stmts)result.push(await s.run());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}}
 };
 let verified=true,calls=[];
 async function fetcher(raw,init){
  const u=new URL(raw);assert.equal(u.origin,'https://identitytoolkit.googleapis.com');assert.equal(init.redirect,'manual');
  calls.push(u.pathname);
  if(u.pathname.endsWith('accounts:signInWithPassword')){assert.equal(JSON.parse(init.body).password,password);return Response.json({idToken:'mock-provider-token',localId:uid,email:owner});}
  if(u.pathname.endsWith('accounts:lookup'))return Response.json({users:[{localId:uid,email:owner,emailVerified:verified}]});
  throw Error('Unexpected identity request');
 }
 const request=(path,{method='GET',data,cookie,origin=admin,host=admin,headers={},ip='203.0.113.12'}={})=>new Request(host+path,{method,headers:{'CF-Connecting-IP':ip, ...(cookie?{Cookie:cookie}:{}), ...(data!==undefined?{'Content-Type':'application/json',Origin:origin,'Sec-Fetch-Site':'same-origin'}:{}),...headers},...(data!==undefined?{body:JSON.stringify(data)}:{})});
 const call=(path,options)=>serveSiteOwner(request(path,options),env,{}, {fetcher});
 const login=(opts={})=>call('/owner/auth/login',{method:'POST',data:{email:owner,password},...opts});
 const cookieOf=r=>r.headers.get('Set-Cookie')?.split(';')[0];
 return {db,env,request,call,login,cookieOf,calls,unverified:()=>{verified=false;}};
}
test('owner login is exact origin and identity; separate opaque strict cookie, no owner signup, no role spoofing or blog cookie',async()=>{
 const f=fixture();let r=await f.call('/');assert.equal(r.status,200);assert.match(await r.text(),/Owner sign-in/);assert.match(r.headers.get('X-Robots-Tag'),/noindex/);
 assert.equal((await f.call('/owner/api/state',{headers:{Authorization:'Bearer anything','X-Email':owner}})).status,401);
 assert.equal((await f.call('/owner/api/state',{cookie:'__Host-vedzora-blog='+'a'.repeat(64)})).status,401);
 assert.equal((await f.login({host:site,origin:site})).status,404);
 assert.equal((await f.login({origin:'https://attacker.test'})).status,403);
 assert.equal((await f.call('/owner/auth/signup',{method:'POST',data:{email:owner,password}})).status,404);
 assert.equal((await f.login({data:{email:'non-owner@example.test',password,role:'admin'}})).status,401);assert.equal(f.calls.length,0);
 r=await f.login();assert.equal(r.status,200);const cookie=f.cookieOf(r);assert.match(cookie,/^__Host-vedzora-admin=[a-f0-9]{64}$/);assert.match(r.headers.get('Set-Cookie'),/Secure; HttpOnly; Path=\/; SameSite=Strict/);assert.doesNotMatch(r.headers.get('Set-Cookie'),/Domain=/i);
 const stored=f.db.prepare('SELECT * FROM site_admin_sessions').get();assert.notEqual(stored.token_hash,cookie.split('=')[1]);assert.doesNotMatch(JSON.stringify(stored),/mock-provider-token|Synthetic mock password/);
 assert.equal((await createEmailAuthVerifier(f.env).verify(new Headers({Cookie:cookie}))).status,401);
 assert.equal((await f.call('/owner/api/session',{cookie})).status,200);
 assert.equal((await f.call('/owner/api/session',{cookie:cookie+'; '+cookie})).status,401);
 assert.equal((await f.call('/owner/api/session',{cookie,host:site})).status,404);
 assert.equal((await f.call('/blog/api/moderation/posts',{cookie})).status,200);
 assert.equal((await f.call('/blog/api/drafts',{cookie})).status,404);
 r=await worker.fetch(f.request('/owner/api/state',{cookie,host:site}),f.env,{});assert.equal(r.status,404);
 r=await f.call('/owner/auth/logout',{cookie,method:'POST',data:{}});assert.equal(r.status,200);assert.match(r.headers.get('Set-Cookie'),/Max-Age=0/);
 assert.equal((await f.call('/owner/api/state',{cookie})).status,401);
});
test('unverified, suspended, disabled and expired owner sessions fail closed',async()=>{
 const f=fixture();f.unverified();assert.equal((await f.login()).status,403);
 const g=fixture();const result=await g.login(),cookie=g.cookieOf(result);assert.equal(result.status,200);
 g.db.exec("UPDATE blog_accounts SET state='suspended'");assert.equal((await g.call('/owner/api/state',{cookie})).status,401);
 const h=fixture(),r=await h.login(),c=h.cookieOf(r);h.db.exec('UPDATE site_admin_sessions SET created_at=1,expires_at=2');assert.equal((await h.call('/owner/api/state',{cookie:c})).status,401);
 assert.equal((await serveSiteOwner(h.request('/'),{...h.env,SITE_ADMIN_ENABLED:'off'},{})).status,404);
});
test('draft saved privately, publication atomic revision guards, safe public renderer, removal and rollback',async()=>{
 const f=fixture(),logged=await f.login(),cookie=f.cookieOf(logged),ownerCall=(path,method='GET',data)=>f.call(path,{cookie,method,data});
 const a=await ownerCall('/owner/api/state');assert.equal(a.status,200);const initial=await a.json();assert.equal(initial.revision,0);assert.equal(initial.draft.work.length,0);
 assert.equal(await serveManagedPublic(f.request('/',{host:site}),f.env),null);
 const draft=initial.draft;draft.hero.title='Changed hero <script>alert(1)</script>';draft.pages.home.title='Custom title';
 draft.services.push({slug:'new-service',label:'New service',title:'Real custom service',description:'Verified scope',tools:'Kotlin',detailHeading:'Deliverables',items:[{title:'Feature',description:'Real description'}]});
 draft.sections.unshift({id:'custom-note',title:'Owner-controlled section',eyebrow:'',description:'',body:'Safe custom body',enabled:true});
 draft.sections.find(s=>s.id==='approach').enabled=false;
 assert.equal((await ownerCall('/owner/api/draft','POST',{content:draft,expectedRevision:0})).status,200);
 assert.equal(await serveManagedPublic(f.request('/',{host:site}),f.env),null);
 assert.equal((await ownerCall('/owner/api/draft','POST',{content:draft,expectedRevision:0})).status,409);
 assert.equal((await f.call('/owner/api/publish',{cookie,method:'POST',origin:site,data:{expectedRevision:1}})).status,403);
 assert.equal((await ownerCall('/owner/api/publish','POST',{expectedRevision:1})).status,200);
 let r=await serveManagedPublic(f.request('/',{host:site}),f.env),html=await r.text();assert.equal(r.status,200);assert.equal(r.headers.get('X-Site-Revision'),'2');assert.match(html,/Custom title/);assert.match(html,/Owner-controlled section/);assert.match(html,/Changed.*&lt;script&gt;/s);assert.doesNotMatch(html,/<script>alert/);assert.doesNotMatch(html,/id="approach"/);
 r=await serveManagedPublic(f.request('/services/new-service/',{host:site}),f.env);assert.equal(r.status,200);assert.match(await r.text(),/Real custom service/);
 const map=renderManagedRoute(draft,'/sitemap.xml',{production:true});assert.match(map.body,/https:\/\/vedzora.com\/services\/new-service\//);
 draft.services=draft.services.filter(s=>s.slug!=='new-service');draft.hero.title='Second revision';
 assert.equal((await ownerCall('/owner/api/draft','POST',{content:draft,expectedRevision:2})).status,200);
 assert.equal((await ownerCall('/owner/api/publish','POST',{expectedRevision:3})).status,200);
 assert.equal((await serveManagedPublic(f.request('/services/new-service/',{host:site}),f.env)).status,404);
 assert.equal((await ownerCall('/owner/api/rollback','POST',{expectedRevision:4,publishedRevision:2})).status,200);
 assert.equal((await serveManagedPublic(f.request('/services/new-service/',{host:site}),f.env)).status,200);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM site_content_history').get().n,5);
 const preview=await ownerCall('/owner/preview?route=%2F');assert.match(preview.headers.get('Content-Security-Policy'),/default-src 'none'/);assert.equal(preview.headers.get('X-Robots-Tag'),'noindex, nofollow');
});
test('invalid links, duplicate slugs, fake testimonials and missing custom body fail validation',()=>{
 const model=initialSiteContent();model.work=[{title:'Bad link',description:'Bad URL',url:'javascript:alert(1)'}];assert.throws(()=>validateSiteContent(model),/HTTPS/);
 model.work=[];model.services.push(model.services[0]);assert.throws(()=>validateSiteContent(model),/Duplicate/);
 model.services.pop();model.testimonials=[{name:'Unknown',role:'',quote:'Unverified',consent:false}];assert.throws(()=>validateSiteContent(model),/permission/);
 model.testimonials=[];model.sections.push({id:'custom',title:'Custom',enabled:true,eyebrow:'',description:'',body:''});assert.throws(()=>validateSiteContent(model),/body/);
});
test('public messages are off until configured captcha and published enabled comment section, approval never automatic',async()=>{
 const f=fixture(),cookie=f.cookieOf(await f.login()),draft=initialSiteContent();
 await f.call('/owner/api/draft',{cookie,method:'POST',data:{content:draft,expectedRevision:0}});
 await f.call('/owner/api/publish',{cookie,method:'POST',data:{expectedRevision:1}});
 const submit=()=>f.request('/public/comments',{host:site,origin:site,method:'POST',data:{name:'Synthetic author',message:'Synthetic comment for test',token:'synthetic-test-token'}});
 let r=await serveManagedPublic(submit(),f.env);assert.equal(r.status,403);
 const env={...f.env,SITE_PUBLIC_SUBMISSIONS:'on',SITE_TURNSTILE_SITE_KEY:'test-site-key-12345',SITE_TURNSTILE_SECRET:'test-secret-not-real'};
 r=await serveManagedPublic(submit(),env,{fetcher:async()=>Response.json({success:true,hostname:'wrong.example',action:'comment'})});assert.equal(r.status,403);
 r=await serveManagedPublic(submit(),env,{fetcher:async(raw,init)=>{assert.equal(raw,'https://challenges.cloudflare.com/turnstile/v0/siteverify');assert.equal(init.redirect,'error');return Response.json({success:true,hostname:'testing.vedzora.com',action:'comment'});}});assert.equal(r.status,201);
 assert.equal((await r.json()).status,'pending');
 const query=f.request('/public/comments',{host:site});r=await serveManagedPublic(query,env);assert.equal((await r.json()).items.length,0);
 const item=f.db.prepare('SELECT id FROM messages').get();assert.equal((await f.call('/owner/api/message',{cookie,method:'POST',data:{id:item.id,status:'approved'}})).status,200);
 r=await serveManagedPublic(query,env);assert.equal((await r.json()).items.length,1);
 r=await serveManagedPublic(f.request('/',{host:site}),env);assert.match(await r.text(),/Synthetic comment for test/);
});


test('production discovery text tracks published service routes, excludes private routes and skips previews',()=>{
 const model=initialSiteContent();
 model.services[0].title='Renamed [public] service';
 model.services[0].description='A public description with <markup>.';
 model.services[0].slug='new-service';
 const page=renderManagedRoute(model,'/llms.txt',{production:true});
 assert.equal(page.status,200);assert.equal(page.type,'text/plain');
 assert.match(page.body,/^# Vedzora\n/);assert.match(page.body,/https:\/\/vedzora\.com\/services\/new-service\//);
 assert.match(page.body,/Renamed public service/);assert.doesNotMatch(page.body,/\[public\]|<markup>|admin\.|\/owner|\/blog\/author|\/public\//);
 assert.doesNotMatch(page.body,/\/services\/android\//);
 assert.equal(renderManagedRoute(model,'/llms.txt',{production:false}),null);
 const home=renderManagedRoute(model,'/',{production:true});
 const matched=home.body.match(/<script type="application\/ld\+json">([^]*?)<\/script>/);
 assert.ok(matched);const schema=JSON.parse(matched[1]);
 assert.deepEqual(schema['@graph'].map(item=>item['@type']),['Organization','WebSite']);
 assert.doesNotMatch(renderManagedRoute(model,'/',{production:false}).body,/application\/ld\+json/);
});

test('published articles automatically receive canonical SEO, crawlable HTML and sitemap; all private states remain inaccessible',async()=>{
 const f=fixture(),cookie=f.cookieOf(await f.login());
 const writer=f.db.prepare("SELECT id FROM blog_accounts LIMIT 1").get().id;
 const insert=f.db.prepare("INSERT INTO blog_posts(id,author_id,slug,title,excerpt,body,status) VALUES(?,?,?,?,?,?,?)");
 const publicId='00000000-0000-4000-8000-000000000001';
 insert.run(publicId,writer,'kotlin-cache','Kotlin cache','', 'Learn **cache invalidation** with safe examples. <script>alert(1)</script> [Reference](https://example.test/a)','pending');
 insert.run('00000000-0000-4000-8000-000000000002',writer,'private-draft','Private draft','Private summary','NEVER_PUBLIC_DRAFT','draft');
 insert.run('00000000-0000-4000-8000-000000000003',writer,'pending-review','Pending','Pending summary','NEVER_PUBLIC_PENDING','pending');
 const prod='https://vedzora.com',env={...f.env,BLOG_PUBLIC_ORIGIN:prod};
 const get=(path,opts={})=>worker.fetch(f.request(path,{host:prod,...opts}),env,{});
 assert.equal((await get('/blog/posts/kotlin-cache/')).status,404);
 const published=await f.call('/blog/api/moderation/posts/'+publicId,{cookie,method:'POST',data:{status:'published'}});
 assert.equal(published.status,200);
 let r=await get('/blog/posts/kotlin-cache/');assert.equal(r.status,200);
 const html=await r.text();
 assert.match(html,/<link rel="canonical" href="https:\/\/vedzora\.com\/blog\/posts\/kotlin-cache\/"\s*>/);
 assert.match(html,/<title>Kotlin cache \| Vedzora<\/title>/);
 assert.match(html,/<meta name="description" content="Learn cache invalidation with safe examples\./);
 assert.match(html,/<strong>cache invalidation<\/strong>/);assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.doesNotMatch(html,/<script>alert|NEVER_PUBLIC|synthetic-owner@example\.test|noindex/);
 const schema=JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)[1]);
 assert.equal(schema['@type'],'BlogPosting');assert.equal(schema.headline,'Kotlin cache');assert.equal(schema.url,prod+'/blog/posts/kotlin-cache/');assert.ok(schema.datePublished);
 assert.equal(r.headers.get('Cache-Control'),'no-store');
 r=await get('/blog/index.html?post=kotlin-cache');assert.equal(r.status,302);assert.equal(r.headers.get('Location'),prod+'/blog/posts/kotlin-cache/');
 r=await get('/blog/posts/kotlin-cache/',{method:'HEAD'});assert.equal(r.status,200);assert.equal(await r.text(),'');
 for(const slug of ['private-draft','pending-review','unknown']){
  r=await get('/blog/posts/'+slug+'/',{cookie});assert.equal(r.status,404);assert.match(r.headers.get('X-Robots-Tag'),/noindex/);assert.doesNotMatch(await r.text(),/NEVER_PUBLIC/);
 }
 r=await get('/sitemap.xml');let map=await r.text();assert.match(map,/blog\/posts\/kotlin-cache\//);assert.doesNotMatch(map,/private-draft|pending-review|\/blog\/author|owner/);
 const preview=await worker.fetch(f.request('/blog/posts/kotlin-cache/',{host:site}),f.env,{});assert.equal(preview.status,404);assert.match(preview.headers.get('X-Robots-Tag'),/noindex/);
 const archived=await f.call('/blog/api/moderation/posts/'+publicId,{cookie,method:'POST',data:{status:'archived'}});assert.equal(archived.status,200);
 assert.equal((await get('/blog/posts/kotlin-cache/')).status,404);
 assert.doesNotMatch(await (await get('/sitemap.xml')).text(),/kotlin-cache/);
});
test('author-provided published summary takes priority; metadata never executes content',()=>{
 const article={slug:'safe-post',title:'Real title',excerpt:'Author-approved short summary',body:'Body text',status:'published',author_name:'mailbox@example.test',published_at:'2026-12-28 00:00:00'};
 const rendered=renderManagedRoute(initialSiteContent(),'/blog/posts/safe-post/',{production:true,article});
 assert.match(rendered.body,/<meta name="description" content="Author-approved short summary">/);
 assert.doesNotMatch(rendered.body,/mailbox@example\.test/);
 const hidden=renderManagedRoute(initialSiteContent(),'/blog/posts/safe-post/',{production:true,article:{...article,status:'pending'}});
 assert.equal(hidden.status,404);assert.doesNotMatch(hidden.body,/Body text|Author-approved short summary/);
});

test('FYERS worker returns exact signed app association and isolated no-store text fallback',async()=>{
 const env={ASSETS:{fetch:async()=>{throw new Error('unexpected asset fallback');}}};
 const url='https://vedzora.com';
 const assoc=await worker.fetch(new Request(url+'/.well-known/assetlinks.json'),env,{});
 assert.equal(assoc.status,200);assert.match(assoc.headers.get('content-type'),/^application\/json/);
 assert.deepEqual(await assoc.json(),JSON.parse(readFileSync(new URL('../src/fyers/assetlinks.json',import.meta.url),'utf8')));
 const fallback=await worker.fetch(new Request(url+'/fyers/callback?auth_code=synthetic-code&state=synthetic-state'),env,{});
 assert.equal(fallback.status,200);assert.match(fallback.headers.get('content-type'),/^text\/plain/);assert.equal(fallback.headers.get('cache-control'),'no-store, no-transform');assert.equal(fallback.headers.get('referrer-policy'),'no-referrer');
 const text=await fallback.text();assert.match(text,/Vedzora Data Collector/);assert.doesNotMatch(text,/synthetic-code|synthetic-state|<script/);
 const head=await worker.fetch(new Request(url+'/.well-known/assetlinks.json',{method:'HEAD'}),env,{});assert.equal(await head.text(),'');
 const post=await worker.fetch(new Request(url+'/fyers/callback',{method:'POST',body:'synthetic'}),env,{});assert.equal(post.status,405);
});
