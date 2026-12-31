import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {serveBlog} from './admin/blog-api.mjs';
import {blogAttachments} from './admin/blog-attachments.mjs';
import {createBlogApi,articlePage,articleSnapshot,articlePageLinks,articlePageHref} from './src/blog-api.mjs';
const cutoff='2025-01-03T00:00:00Z';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE blog_accounts(id TEXT PRIMARY KEY, display_name TEXT);
 INSERT INTO blog_accounts VALUES('a','Fixture Author');
 CREATE TABLE blog_posts(id TEXT PRIMARY KEY,slug TEXT,title TEXT,excerpt TEXT,body TEXT,published_at TEXT,status TEXT,author_id TEXT);
 CREATE INDEX public_order ON blog_posts(status,published_at DESC,id DESC);
 CREATE TABLE blog_votes(post_id TEXT,vote INTEGER);`);
 const insert=db.prepare('INSERT INTO blog_posts VALUES(?,?,?,?,?,?,?,?)');
 for(let i=1;i<=71;i++)insert.run(id(i),'article-'+i,'Fixture article '+i,'Summary '+i,'Approved public text','2025-01-01 12:00:00','published','a');
 for(const [n,status] of [[80,'draft'],[81,'pending'],[82,'archived'],[83,'rejected']])
  insert.run(id(n),'private-'+n,'private secret '+n,'private summary','PRIVATE','2025-01-01 12:00:00',status,'a');
 const sql=[];
 const binding={prepare(query){return{bind(...args){sql.push({query,args});return{args,query,async all(){return {results:db.prepare(query).all(...args)}}}}}},async batch(statements){
  db.exec('BEGIN');
  try{const results=statements.map(s=>({results:db.prepare(s.query).all(...s.args)}));db.exec('COMMIT');return results}
  catch(e){db.exec('ROLLBACK');throw e;}
 }};
 const env={DB:binding,BLOG_ENABLED:'on',BLOG_PUBLIC_ORIGIN:'https://vedzora.test',BLOG_API_IP_LIMITER:{limit:async()=>({success:true})}};
 const request=async(query,attachments)=>serveBlog(new Request('https://vedzora.test/blog/api/posts'+query,{headers:{'CF-Connecting-IP':'192.0.2.1'}}),env,{},{attachments});
 return {db,insert,sql,env,request};
}
test('numbered pages cover exactly all 71 public articles across five pages, deterministic tie order',async()=>{
 const f=fixture(),ids=[];
 try{
  for(let n=1;n<=5;n++){
   const response=await f.request('?page='+n+'&before='+encodeURIComponent(cutoff));
   assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
   const page=await response.json();
   assert.equal(page.page,n);assert.equal(page.total,71);assert.equal(page.totalPages,5);assert.equal(page.pageSize,15);assert.equal(page.before,cutoff);
   assert.equal(page.items.length,n===5?11:15);
   assert.ok(page.items.every(x=>x.slug.startsWith('article-')&&!('preview_source' in x)&&!('body' in x)&&x.preview.includes('Approved public text')));
   ids.push(...page.items.map(x=>x.id));
  }
  assert.equal(new Set(ids).size,71);assert.deepEqual(ids,Array.from({length:71},(_,i)=>id(71-i)));
 }finally{f.db.close();}
});
test('snapshot excludes later publication and never discloses archived or draft articles',async()=>{
 const f=fixture();try{
  const q='?page=2&before='+encodeURIComponent(cutoff);
  const first=await (await f.request(q)).json();
  f.insert.run(id(99),'new-public','New public','summary','approved','2025-01-04 12:00:00','published','a');
  const again=await (await f.request(q)).json();assert.deepEqual(again,first);
  const fresh=await (await f.request('?page=1&before=2025-01-05T00%3A00%3A00Z')).json();
  assert.equal(fresh.total,72);assert.equal(fresh.items[0].slug,'new-public');
  f.db.prepare("UPDATE blog_posts SET status='archived' WHERE id=?").run(id(71));
  const archived=await (await f.request('?page=1&before='+encodeURIComponent(cutoff))).json();
  assert.equal(archived.total,70);assert.ok(!archived.items.some(x=>x.id===id(71)));
 }finally{f.db.close();}
});
test('out of range or empty response stays bounded; no private counts',async()=>{
 const f=fixture();try{
  const stale=await (await f.request('?page=999999&before='+encodeURIComponent(cutoff))).json();
  assert.equal(stale.total,71);assert.equal(stale.totalPages,5);assert.deepEqual(stale.items,[]);
  const empty=await (await f.request('?page=1&before=2024-01-01T00%3A00%3A00Z')).json();
  assert.equal(empty.total,0);assert.equal(empty.totalPages,1);assert.deepEqual(empty.items,[]);
 }finally{f.db.close();}
});
test('malformed, duplicated, future snapshot and mixed cursor/page requests fail closed',async()=>{
 const f=fixture();try{
  for(const q of ['?page=0','?page=-1','?page=01','?page=1.2','?page=1000000','?page=1&page=2','?page=1&cursor=anything','?page=1&before=bad','?page=1&before=2026-02-30T00%3A00%3A00Z','?page=1&before=9999-01-01T00%3A00%3A00Z','?page=1&before='+encodeURIComponent(cutoff)+'&before='+encodeURIComponent(cutoff)]){
   const r=await f.request(q);assert.equal(r.status,400,q);
  }
  assert.equal(f.sql.length,0);
 }finally{f.db.close();}
});
test('legacy posts cursor, ordering, limit and response shape remain compatible',async()=>{
 const f=fixture();try{
  const first=await(await f.request('')).json();
  assert.equal(first.items.length,15);assert.ok(first.next);assert.equal(first.page,undefined);
  const second=await(await f.request('?cursor='+encodeURIComponent(first.next))).json();
  assert.equal(second.items.length,15);assert.equal(second.items[0].id,id(56));
  assert.equal(new Set([...first.items,...second.items].map(x=>x.id)).size,30);
 }finally{f.db.close();}
});
test('numbered API retains existing rate limiting and disabled gate',async()=>{
 const f=fixture();try{
  f.env.BLOG_API_IP_LIMITER.limit=async()=>({success:false});
  assert.equal((await f.request('?page=1')).status,429);
  f.env.BLOG_ENABLED='off';assert.equal((await f.request('?page=1')).status,404);
  assert.equal(f.sql.length,0);
 }finally{f.db.close();}
});
test('client page parsing, complete five-page controls, long window, stable URL and separate legacy API',async()=>{
 assert.equal(articlePage('2'),2);for(const bad of ['0','01','-2','NaN','1000000'])assert.equal(articlePage(bad),1);
 assert.equal(articleSnapshot(cutoff),cutoff);
 assert.equal(articleSnapshot('2025-02-30T00:00:00Z'),null);
 assert.deepEqual(articlePageLinks(2,5),[1,2,3,4,5]);
 assert.deepEqual(articlePageLinks(50,100),[1,null,48,49,50,51,52,null,100]);
 assert.equal(articlePageHref('https://vedzora.test/blog/?category=python#main',3,cutoff),'/blog/?category=python&page=3&before=2025-01-03T00%3A00%3A00Z');
 const seen=[];const api=createBlogApi(async (url,opts)=>{seen.push([url,opts]);return new Response('{}')});
 await api.postsPage(3,cutoff);await api.posts('cursor-token');await api.comments('id','comment-token');await api.drafts('draft-token');
 assert.deepEqual(seen.map(x=>x[0]),['/blog/api/posts?page=3&before=2025-01-03T00%3A00%3A00Z','/blog/api/posts?cursor=cursor-token','/blog/api/posts/id/comments?cursor=comment-token','/blog/api/drafts?cursor=draft-token']);
 assert.ok(seen.every(x=>x[1].credentials==='same-origin'&&x[1].cache==='no-store'));
});

// Actual browser listing module with controllable IntersectionObserver, DOM,
// history, and network fixtures. This is not physical browser/layout testing.
class Element {
 constructor(tag){this.tagName=tag;this.attrs=new Map();this.children=[];this.textContent='';this.dataset={};this.hidden=false;this.listeners=new Map();}
 setAttribute(k,v){this.attrs.set(k,String(v));}
 getAttribute(k){return this.attrs.get(k)??null;}
 append(...values){this.children.push(...values);}
 prepend(...values){this.children.unshift(...values);}
 querySelector(){return null;}
 querySelectorAll(){return [];}
 replaceChildren(...values){this.children=[...values];}
 addEventListener(name,fn){this.listeners.set(name,fn);}
 getBoundingClientRect(){return {top:5000,bottom:5100};}
}
let serial=0;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const waitFor=async(fn)=>{for(let n=0;n<150;n++){if(fn())return;await tick();}throw new Error('fixture timed out');};
async function renderFixture(urlText,{failAt=-1,duplicate=false,stale=false,fallback=false,malformed=false}={}){
 const area=new Element('section'),status=new Element('p'),account=new Element('div'),shell=new Element('div');
 area.dataset.community='public';
 area.querySelector=name=>({'[role="status"]':status,'.community-account':account,'.community-content':shell})[name];
 const location=new URL(urlText),calls=[],events=new Map();let observer=null,failOnce=failAt,request=0;
 const prior={document:globalThis.document,location:globalThis.location,fetch:globalThis.fetch,IntersectionObserver:globalThis.IntersectionObserver,addEventListener:globalThis.addEventListener,removeEventListener:globalThis.removeEventListener,innerHeight:globalThis.innerHeight,requestAnimationFrame:globalThis.requestAnimationFrame};
 globalThis.document={querySelector:()=>area,createElement:tag=>new Element(tag)};
 globalThis.location=location;
 globalThis.addEventListener=(n,fn)=>events.set(n,fn);
 globalThis.removeEventListener=(n,fn)=>{if(events.get(n)===fn)events.delete(n);};
 globalThis.innerHeight=800;
 globalThis.requestAnimationFrame=fn=>setImmediate(fn);
 class FakeObserver{
  constructor(fn){this.fn=fn;observer=this;this.active=false;}
  observe(target){this.target=target;this.active=true;}
  unobserve(){this.active=false;}
  disconnect(){this.active=false;}
  near(){this.fn([{target:this.target,isIntersecting:true}]);}
  far(){this.fn([{target:this.target,isIntersecting:false}]);}
 }
 globalThis.IntersectionObserver=fallback?undefined:FakeObserver;
 const items=Array.from({length:71},(_,i)=>({id:id(71-i),slug:'article-'+(71-i),title:'Fixture article '+(71-i),excerpt:'Summary',author_name:'Fixture Author',published_at:'2025-01-01 12:00:00',...(i===0?{cover:{id:id(999),alt_text:'Three boxes connected in order',href:'https://evil.example/a'}}:i===1?{cover:{id:'https://evil.example/image'}}:{})}));
 const token=x=>x.published_at+'|'+x.id;
 globalThis.fetch=async(path)=>{
  calls.push(path);
  if(path.endsWith('/session'))return new Response('{"user":{"role":"member"}}');
  const u=new URL(path,'https://vedzora.test'),n=Number(u.searchParams.get('page'));
  const c=u.searchParams.get('cursor'), count=request++;
  await tick();
  if(count===failOnce){failOnce=-1;return new Response('{}',{status:503});}
  if(n){
   const total=u.searchParams.get('before')?.startsWith('2024')?0:71,pages=Math.max(1,Math.ceil(total/15));
   return new Response(JSON.stringify({page:n,total,totalPages:pages,pageSize:15,before:u.searchParams.get('before')||cutoff,items:items.slice((n-1)*15,Math.min(n*15,total))}));
  }
  let start=c?items.findIndex(x=>token(x)===c)+1:0;
  if(duplicate&&count===1)start=0;
  const batch=items.slice(start,start+15);
  const next=start+15<items.length?token(batch.at(-1)):null;
  if(malformed&&count===1)return new Response(JSON.stringify({items:[{id:'bad',slug:'bad',title:'Bad'},{id:'bad2',slug:'invalid/slash',title:'Bad 2'}],next:null}));
  return new Response(JSON.stringify({items:batch,next}));
 };
 try{
  await import('./src/blog-ui.mjs?infinite-fixture='+(++serial));
  await waitFor(()=>shell.children[0]?.getAttribute('aria-busy')==='false');
  const [list,sentinel]=shell.children;
  const [spinner,message,retry]=sentinel.children;
  const near=()=>{if(fallback){sentinel.getBoundingClientRect=()=>({top:500,bottom:540});events.get('scroll')?.();}else observer?.near();};
  const far=()=>observer?.far();
  return {list,sentinel,spinner,message,retry,near,far,calls,status,account,events,
    settle:()=>waitFor(()=>list.getAttribute('aria-busy')==='false'),
    restore:()=>{for(const [key,value] of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}};
 }catch(e){for(const [key,value] of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}throw e;}
}
test('actual public listing appends five batches of 71, no numbered controls, no duplicate concurrent loads',async()=>{
 const out=await renderFixture('https://vedzora.test/blog/');
 try{
  assert.equal(out.list.children.length,15);assert.equal(out.sentinel.tagName,'div');assert.equal(out.retry.hidden,true);
  const first=out.list.children[0],second=out.list.children[1];
  assert.equal(first.children[0].getAttribute('class'),'blog-visual');assert.equal(first.children[1].tagName,'h2');
  assert.equal(first.children[0].children[1].getAttribute('src'),'/blog/api/cover-images/'+id(999));
  assert.equal(first.children[0].children[1].getAttribute('alt'),'Three boxes connected in order');
  assert.equal(first.children[0].children[1].getAttribute('loading'),'eager');
  assert.equal(second.children[0].children.length,1);assert.equal(second.children[0].children[0].textContent,'Article visual unavailable');
  first.children[0].children[1].listeners.get('error')();assert.equal(first.children[0].children[0].hidden,false);
  out.far();await tick();assert.equal(out.calls.filter(x=>x.startsWith('/blog/api/posts')).length,1);
  for(const expected of [30,45,60,71]){
   out.near();out.near();out.near();assert.equal(out.list.getAttribute('aria-busy'),'true');assert.equal(out.spinner.hidden,false);
   await out.settle();assert.equal(out.list.children.length,expected);
  }
  assert.equal(out.message.textContent,'You’re all caught up.');assert.equal(out.spinner.hidden,true);
  const hrefs=out.list.children.map(x=>x.children[1].children[0].getAttribute('href'));
  assert.equal(new Set(hrefs).size,71);assert.equal(hrefs[0],'/blog/index.html?post=article-71');assert.equal(hrefs.at(-1),'/blog/index.html?post=article-1');
  out.near();await tick();assert.equal(out.calls.filter(x=>x.startsWith('/blog/api/posts')).length,5);
 }finally{out.restore();}
});
test('failure preserves cards, retry resumes same cursor; no autocall on error',async()=>{
 const out=await renderFixture('https://vedzora.test/blog/',{failAt:1});
 try{
  out.near();await out.settle();assert.equal(out.list.children.length,15);assert.equal(out.retry.hidden,false);assert.match(out.message.textContent,/Could not load/);
  out.near();await tick();assert.equal(out.calls.filter(x=>x.startsWith('/blog/api/posts')).length,2);
  out.retry.listeners.get('click')();await out.settle();assert.equal(out.list.children.length,30);assert.equal(out.retry.hidden,true);assert.equal(out.calls.at(-1),out.calls.at(-2));
 }finally{out.restore();}
});
test('legacy link starts at requested article segment, continues via cursor and handles stale page',async()=>{
 for(const [page,expected,after] of [[2,15,30],[99,11,11]]){
  const out=await renderFixture('https://vedzora.test/blog/?page='+page+'&before='+encodeURIComponent(cutoff));
  try{assert.equal(out.list.children.length,expected);out.near();await out.settle();assert.equal(out.list.children.length,after);assert.match(out.calls[1],/page=/);}
  finally{out.restore();}
 }
});
test('scroll fallback, duplicate and malformed response fail without append',async()=>{
 for(const config of [{fallback:true},{duplicate:true},{malformed:true}]){
  const out=await renderFixture('https://vedzora.test/blog/',config);
  try{out.near();await waitFor(()=>out.calls.filter(x=>x.startsWith('/blog/api/posts')).length===2);if(config.fallback)out.sentinel.getBoundingClientRect=()=>({top:5000,bottom:5100});await out.settle();
   assert.equal(out.list.children.length,config.fallback?30:15);assert.equal(out.retry.hidden,!!config.fallback);
   if(config.fallback)out.events.get('pagehide')?.({persisted:false});
  }finally{out.restore();}
 }
});
test('pagehide disposes pending response without stale appended cards',async()=>{
 const out=await renderFixture('https://vedzora.test/blog/');
 try{out.near();out.events.get('pagehide')?.({persisted:false});await out.settle();assert.equal(out.list.children.length,15);}
 finally{out.restore();}
});

test('public covers are deterministic approved still WebP only; one bounded query and no nonpublic IDs',async()=>{
 const f=fixture();try{
  f.db.exec(`CREATE TABLE blog_uploads(id TEXT PRIMARY KEY,post_id TEXT,name TEXT,status TEXT,photo INTEGER,mime TEXT,created_at TEXT,alt_text TEXT)`);
  const up=f.db.prepare('INSERT INTO blog_uploads VALUES(?,?,?,?,?,?,?,?)');
  for(const row of [[201,71,'pending',1,'image/webp','2024-01-01'],[202,71,'approved',0,'application/pdf','2024-01-01'],[203,71,'approved',1,'image/webp','2024-01-02'],[204,71,'approved',1,'image/webp','2024-01-02'],[205,80,'approved',1,'image/webp','2024-01-01'],[206,70,'rejected',1,'image/webp','2024-01-01'],[207,70,'approved',1,'image/png','2024-01-01']]){
   const [a,p,status,photo,mime,created]=row;up.run(id(a),id(p),'fixture.webp',status,photo,mime,created,a===203?'Three boxes connected in order':a===205?'private draft description':null);
  }
  f.env.BLOG_MEDIA_ENABLED='true';f.env.BLOG_MEDIA={};
  const direct=await blogAttachments.covers(f.env,[id(71),id(80),id(70),'invalid']);
  assert.deepEqual(direct,[{post_id:id(71),id:id(203),name:'fixture.webp',alt_text:'Three boxes connected in order'}]);
  const res=await (await f.request('',blogAttachments)).json();
  assert.deepEqual(res.items[0].cover,{id:id(203),alt_text:'Three boxes connected in order'});assert.equal(res.items[1].cover,undefined);
  assert(!JSON.stringify(res).includes(id(205)));assert(!JSON.stringify(res).includes('private draft description'));
  assert.equal(f.sql.filter(x=>x.query.includes('WITH ranked')).length,2);
  const page=await (await f.request('?page=1&before='+encodeURIComponent(cutoff),blogAttachments)).json();
  assert.deepEqual(page.items[0].cover,{id:id(203),alt_text:'Three boxes connected in order'});
  f.db.prepare("UPDATE blog_uploads SET status='removed' WHERE id=?").run(id(203));
  assert.deepEqual((await blogAttachments.covers(f.env,[id(71)]))[0].id,id(204));
  f.db.prepare("UPDATE blog_posts SET status='archived' WHERE id=?").run(id(71));
  assert.deepEqual(await blogAttachments.covers(f.env,[id(71)]),[]);
  f.env.BLOG_MEDIA_ENABLED='false';assert.deepEqual(await blogAttachments.covers(f.env,[id(70)]),[]);
 }finally{f.db.close();}
});

test('actual article hero route exposes approved authored alt and filename caption once, excludes unapproved attachments',async()=>{
 const area=new Element('section'),status=new Element('p'),account=new Element('div'),shell=new Element('div'),heading=new Element('h1'),lede=new Element('p'),article=new Element('article');
 area.dataset.community='public';area.dataset.articleSlug='fixture-post';shell.append(article);area.append(heading,lede,account,status,shell);heading.before=(...nodes)=>area.children.splice(area.children.indexOf(heading),0,...nodes);
 area.querySelector=name=>({'[role="status"]':status,'.community-account':account,'.community-content':shell,'h1':heading,'.lede':lede})[name];
 shell.querySelector=name=>name==='.blog-post-body'?article:null;
 const prior={document:globalThis.document,location:globalThis.location,fetch:globalThis.fetch};
 globalThis.document={querySelector:()=>area,createElement:tag=>new Element(tag)};
 globalThis.location=new URL('https://vedzora.test/blog/fixture-post/');
 globalThis.fetch=async p=>p.endsWith('/session')?new Response('{"user":{"role":"member"}}'):p.includes('/comments')?new Response('{"items":[],"next":null}'):new Response(JSON.stringify({post:{id:id(71),title:'Fixture post',body:'Body content',attachments:[
  {id:id(201),name:'pending.webp',status:'pending',photo:true,mime:'image/webp',alt_text:'private text'},
  {id:id(203),name:'diagram.webp',status:'approved',photo:true,mime:'image/webp',alt_text:'Three boxes connected in order'},
  {id:id(204),name:'second.webp',status:'approved',photo:true,mime:'image/webp'}
 ]}}));
 try{
  await import('./src/blog-ui.mjs?hero-fixture='+(++serial));await waitFor(()=>shell.children.length>=3);
  assert.equal(heading.textContent,'Fixture post');const hero=area.children[0];assert.equal(hero.tagName,'figure');assert.equal(area.children[1],heading);
  const [frame,caption]=hero.children,img=frame.children[1];
  assert.equal(img.getAttribute('src'),'/blog/api/cover-images/'+id(203));assert.equal(img.getAttribute('alt'),'Three boxes connected in order');
  assert.equal(img.getAttribute('loading'),'eager');assert.match(caption.textContent,/diagram.webp.*Three boxes connected in order/);
  const attachments=article.children[0];assert.equal(attachments.children.length,1);
  assert.equal(attachments.children[0].children[0].getAttribute('src'),'/blog/api/attachments/'+id(204));
  assert.match(attachments.children[0].children[1].textContent,/second.webp.*Image description not supplied/);
  const stringify=JSON.stringify(area);assert(!stringify.includes('pending.webp'));assert(!stringify.includes('private text'));
 }finally{for(const [key,value] of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});

test('authorized upload client forwards exact optional authored description only with photo metadata',async()=>{
 const {uploadAttachment}=await import('./src/blog-api.mjs');
 const f=new File([new Uint8Array([1,2,3])],'test.webp',{type:'image/webp'}),seen=[];
 const mock={beginAttachment:async(p,m)=>{seen.push(m);return {attachment_id:'valid-id',part_size:3,parts:1};},putPart:async()=>{},finishAttachment:async()=>({})};
 await uploadAttachment(mock,id(71),f,true,()=>{},'One arrow connects input to output');
 assert.equal(seen[0].alt_text,'One arrow connects input to output');
 await uploadAttachment(mock,id(71),f,true);assert(!('alt_text' in seen[1]));
 await assert.rejects(uploadAttachment(mock,id(71),f,false,()=>{},'bad'),e=>e.status===400);
 await assert.rejects(uploadAttachment(mock,id(71),f,true,()=>{},'a'.repeat(301)),e=>e.status===400);
 assert.equal(seen.length,2);
});

async function detailHeroFixture({ssr=false,approved=true}={}) {
 const area=new Element('section'),heading=new Element('h1'),lede=new Element('p'),account=new Element('div'),status=new Element('p'),shell=new Element('div');
 const serverArticle=new Element('article');if(ssr)shell.append(serverArticle);
 area.append(heading,lede,account,status,shell);
 heading.before=(...nodes)=>area.children.splice(area.children.indexOf(heading),0,...nodes);
 area.dataset.community='public';if(ssr)area.dataset.articleSlug='detail-fixture';
 area.querySelector=name=>({'[role="status"]':status,'h1':heading,'.lede':lede,'.community-account':account,'.community-content':shell})[name]??null;
 shell.querySelector=name=>name==='.blog-post-body'&&ssr?serverArticle:null;
 const prior={document:globalThis.document,location:globalThis.location,fetch:globalThis.fetch};
 globalThis.document={querySelector:()=>area,createElement:tag=>new Element(tag),activeElement:null};
 globalThis.location=new URL(ssr?'https://vedzora.test/blog/posts/detail-fixture/':'https://vedzora.test/blog/index.html?post=detail-fixture');
 const cover={id:id(901),name:'Test cover.webp',status:approved?'approved':'pending',photo:true,mime:'image/webp',alt_text:'Circle and square illustration'};
 const post={id:id(900),slug:'detail-fixture',title:'Exact article title',body:'Exact article body',published_at:'2025-01-01 12:00:00',attachments:[cover]};
 globalThis.fetch=async(path)=>{
  if(path.endsWith('/session'))return Response.json({user:null});
  if(path.includes('/comments'))return Response.json({items:[],next:null});
  if(path.endsWith('/posts/detail-fixture'))return Response.json({post});
  throw Error('Unexpected request '+path);
 };
 try {
  await import('./src/blog-ui.mjs?detail-hero-fixture='+(++serial));
  await waitFor(()=>heading.textContent==='Exact article title'&&shell.children.some(x=>x.getAttribute('class')==='blog-discussion'));
  const hero=area.children.find(x=>x.getAttribute('class')==='blog-hero-figure');
  assert.ok(hero,'detail cover or placeholder is in header');
  assert.equal(area.children.indexOf(hero)+1,area.children.indexOf(heading),'visual precedes H1 in DOM, not only body');
  const frame=hero.children[0];
  if(approved){assert.equal(frame.children[1].tagName,'img');assert.equal(frame.children[1].getAttribute('src'),'/blog/api/cover-images/'+id(901));assert.equal(frame.children[1].getAttribute('alt'),'Circle and square illustration');}
  else {assert.equal(frame.children.length,1);assert.equal(frame.children[0].textContent,'Article visual unavailable');}
  const article=ssr?serverArticle:shell.children.find(x=>x.getAttribute('class')==='blog-post-body');
  assert.ok(article);assert.match(article.innerHTML,/Exact article body/);
  assert.equal(article.children.filter(x=>x.getAttribute('class')==='blog-hero-figure').length,0,'no duplicate hero in article body');
 }finally{for(const [key,v] of Object.entries(prior)){if(v===undefined)delete globalThis[key];else globalThis[key]=v;}}
}
test('actual detail rendering: approved cover above H1 for static and SSR routes, placeholder also above H1',async()=>{
 for(const ssr of [false,true])for(const approved of [false,true])await detailHeroFixture({ssr,approved});
});
