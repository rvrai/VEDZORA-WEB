import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {defaults,validateContent,html} from '../content.mjs';
const request=(path,opt={})=>new Request('https://cms.vedzora.com'+path,opt);
const response=(path,env={},ctx={},opt={})=>worker.fetch(request(path,opt),env,ctx);
const config={ADMIN_EMAILS:'owner@example.com',ACCESS_AUDIENCE:'unit-test-aud'};
const access={access:{aud:'unit-test-aud',getIdentity:async()=>({email:'owner@example.com'})}};
test('admin fails closed without platform Access',async()=>assert.equal((await response('/admin/',config)).status,403));
test('admin rejects wrong Access audience and users',async()=>{
 assert.equal((await response('/admin/',config,{access:{...access.access,aud:'wrong'}})).status,403);
 assert.equal((await response('/admin/',config,{access:{...access.access,getIdentity:async()=>({email:'other@example.com'})}})).status,403);
});
test('admin shell serves to allowlisted Access identity and disallows framing',async()=>{
 const result=await response('/admin/',config,access);
 assert.equal(result.status,200);assert.match(result.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 assert.match(await result.text(),/Vedzora content admin/);
 assert.equal((await response('/admin/style.css',config,access)).headers.get('Content-Type'),'text/css; charset=utf-8');
});
test('cross-origin mutations rejected before data access',async()=>{
 assert.equal((await response('/admin/publish',config,access,{method:'POST',headers:{Origin:'https://other.example'}})).status,403);
});
test('public inquiries fail closed when protection and config are off',async()=>{
 const res=await response('/public/inquiries',{PUBLIC_ORIGIN:'https://vedzora.com'}, {},{method:'POST',headers:{Origin:'https://vedzora.com'}});
 assert.equal(res.status,403);assert.equal(res.headers.get('Access-Control-Allow-Origin'),'https://vedzora.com');
});
test('snapshot only exposes the published value',async()=>{
 const env={DB:{prepare:()=>({first:async()=>({draft:'{"private":true}',published:'{"public":true}',version:3})})}};
 const result=await response('/public/snapshot',env);assert.deepEqual(await result.json(),{public:true});
});
test('public comment query exposes explicit columns and approved status only',async()=>{
 const env={DB:{prepare(query){if(query.startsWith('SELECT draft'))return{first:async()=>({draft:JSON.stringify(defaults),published:JSON.stringify(defaults),version:3})};
 assert.match(query,/^SELECT display_name,body,created_at/);assert.match(query,/status='approved'/);return{all:async()=>({results:[{display_name:'A',body:'Approved text'}]})};}}};
 const result=await response('/public/comments',env);assert.equal((await result.json()).items.length,1);
});
test('validate section ordering, reject duplicate IDs and unapproved testimonials, escape text',()=>{
 const d=structuredClone(defaults);d.sections.reverse();
 assert.deepEqual(validateContent(d).sections,d.sections);
 d.sections.push(d.sections[0]);assert.throws(()=>validateContent(d));
 assert.throws(()=>validateContent({...defaults,testimonials:[{name:'A',quote:'example',consent:false}]}));
 assert.equal(html('<img>'),'&lt;img&gt;');
});
