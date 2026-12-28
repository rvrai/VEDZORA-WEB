import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {serveBlog} from './admin/blog-api.mjs';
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
 const request=async(query)=>serveBlog(new Request('https://vedzora.test/blog/api/posts'+query,{headers:{'CF-Connecting-IP':'192.0.2.1'}}),env,{});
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

// Exercise actual browser module against an intentionally minimal DOM fixture.
// This checks the rendered elements and URLs, not CSS or physical browser layout.
class Element {
 constructor(tag){this.tagName=tag;this.attrs=new Map();this.children=[];this.textContent='';this.dataset={};this.hidden=false;this.listeners=new Map();}
 setAttribute(k,v){this.attrs.set(k,String(v));}
 getAttribute(k){return this.attrs.get(k)??null;}
 append(...values){this.children.push(...values);}
 replaceChildren(...values){this.children=[...values];}
 addEventListener(name,fn){this.listeners.set(name,fn);}
}
let serial=0;
async function renderFixture(urlText,{fail=false}={}){
 const area=new Element('section'),status=new Element('p'),account=new Element('div'),shell=new Element('div');
 area.dataset.community='public';
 area.querySelector=name=>({'[role="status"]':status,'.community-account':account,'.community-content':shell})[name];
 const location=new URL(urlText),replaced=[],calls=[];
 location.reload=()=>{replaced.push('reload')};
 const prior={document:globalThis.document,location:globalThis.location,history:globalThis.history,fetch:globalThis.fetch};
 globalThis.document={querySelector:()=>area,createElement:tag=>new Element(tag)};
 globalThis.location=location;
 globalThis.history={state:null,replaceState(_state,_unused,path){replaced.push(path);}};
 globalThis.fetch=async(path)=>{
  calls.push(path);
  if(path.endsWith('/session'))return new Response('{"user":{"role":"member"}}');
  if(fail)return new Response('{}',{status:503});
  const u=new URL(path,'https://vedzora.test'),n=Number(u.searchParams.get('page'));
  const before=u.searchParams.get('before')||cutoff,total=before.startsWith('2024')?0:71,pages=Math.max(1,Math.ceil(total/15));
  const count=Math.min(15,Math.max(0,total-(n-1)*15));
  return new Response(JSON.stringify({page:n,total,totalPages:pages,pageSize:15,before,items:Array.from({length:count},(_,i)=>({id:'id-'+i,slug:'article-'+((n-1)*15+i+1),title:'Fixture article '+((n-1)*15+i+1),excerpt:'Summary',author_name:'Fixture Author',published_at:'2025-01-01'}))}));
 };
 try{
  await import('./src/blog-ui.mjs?dom-fixture='+(++serial));
  for(let i=0;i<50&&shell.children[0]?.getAttribute('aria-busy')!=='false';i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(shell.children[0]?.getAttribute('aria-busy'),'false');
  return {shell,status,replaced,calls,account};
 }finally{for(const [key,value] of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
test('actual listing module renders accessible numbered navigation, exact page cards and pinned history',async()=>{
 const out=await renderFixture('https://vedzora.test/blog/?page=2&category=python&before='+encodeURIComponent(cutoff));
 const [list,nav,retry,latest]=out.shell.children;
 assert.equal(list.children.length,15);assert.equal(list.children[0].children[0].children[0].getAttribute('href'),'/blog/index.html?post=article-16');
 assert.equal(nav.tagName,'nav');assert.equal(nav.getAttribute('aria-label'),'Article pages');assert.equal(nav.hidden,false);
 assert.equal(nav.children.length,7);assert.equal(nav.children[2].getAttribute('aria-current'),'page');
 assert.equal(nav.children[2].getAttribute('aria-label'),'Page 2');
 assert.equal(nav.children[3].getAttribute('href'),'/blog/?page=3&category=python&before=2025-01-03T00%3A00%3A00Z');
 assert.equal(out.status.textContent,'Showing 16–30 of 71 articles · Page 2 of 5');
 assert.equal(retry.hidden,true);assert.equal(latest.getAttribute('href'),'/blog/?category=python');
 const first=await renderFixture('https://vedzora.test/blog/');
 assert.equal(first.shell.children[1].children[0].getAttribute('aria-disabled'),'true');
 assert.deepEqual(first.replaced,['/blog/?page=1&before=2025-01-03T00%3A00%3A00Z']);
});
test('actual listing module clamps stale deep link, handles empty and server error without pretending data loaded',async()=>{
 const stale=await renderFixture('https://vedzora.test/blog/?page=99&before='+encodeURIComponent(cutoff));
 assert.equal(stale.shell.children[0].children.length,11);
 assert.equal(stale.shell.children[1].children.at(-1).getAttribute('aria-disabled'),'true');
 assert.equal(stale.shell.children[1].children[5].getAttribute('aria-current'),'page');
 assert.equal(stale.calls.filter(x=>x.startsWith('/blog/api/posts')).length,2);
 assert.ok(stale.replaced[0].includes('page=5'));
 const empty=await renderFixture('https://vedzora.test/blog/?page=1&before=2024-01-01T00%3A00%3A00Z');
 assert.equal(empty.shell.children[0].children[0].textContent,'No articles published yet.');assert.equal(empty.shell.children[1].hidden,true);
 const failed=await renderFixture('https://vedzora.test/blog/',{fail:true});
 assert.equal(failed.shell.children[0].children.length,0);assert.equal(failed.shell.children[1].hidden,true);
 assert.equal(failed.shell.children[2].hidden,false);assert.equal(failed.status.textContent,'Could not load articles. Please try again.');
});
