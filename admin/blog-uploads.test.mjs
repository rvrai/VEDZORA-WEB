import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uploadPlan,partLength,partKey,receiveUploadPart,attachmentHeaders,matchesPhoto} from './blog-uploads.mjs';
const base={name:'file.txt',size:100_000_000,role:'admin',mime:'text/plain'};
function webp(type='VP8L'){
 const bytes=new Uint8Array(26);
 const writer=new DataView(bytes.buffer);
 for(const [offset,text] of [[0,'RIFF'],[8,'WEBP'],[12,type]])bytes.set(new TextEncoder().encode(text),offset);
 writer.setUint32(4,18,true);writer.setUint32(16,5,true);
 bytes[20]=0x2f;
 return bytes;
}
test('admin size and per-part limits enforce decimal 100 MB',()=>{
 const p=uploadPlan(base);
 assert.equal(p.parts,20);assert.equal(partLength(p,19),5_000_000);
 assert.throws(()=>uploadPlan({...base,size:100_000_001}),{status:413});
 assert.throws(()=>partLength(p,20),{status:400});
 assert.match(partKey('78abc0dc-7f83-40a7-83c5-be57d0435dd1',0),/\/0$/);
});
test('compressed photos cap at 5 MB for every role; authors cannot post arbitrary files',()=>{
 assert.throws(()=>uploadPlan({...base,role:'author'}),{status:403});
 for(const role of ['admin','author']){
  const p={role,name:'photo.webp',mime:'image/webp',size:5_000_000,photo:true};
  assert.equal(uploadPlan(p).parts,1);
  assert.throws(()=>uploadPlan({...p,size:5_000_001}),{status:413});
  assert.throws(()=>uploadPlan({...p,mime:'image/svg+xml'}),{status:role==='author'?403:415});
 }
});
test('structural image check rejects extra data, metadata and invalid boundaries',async()=>{
 const valid=webp();
 const p=uploadPlan({role:'author',name:'sample.webp',mime:'image/webp',size:valid.byteLength,photo:true});
 const req=bytes=>new Request('https://vedzora.test/upload',{method:'POST',body:bytes});
 assert.equal(matchesPhoto('image/webp',valid),true);
 assert.deepEqual(await receiveUploadPart(req(valid),p,0),valid);
 assert.equal(matchesPhoto('image/webp',webp('EXIF')),false);
 assert.equal(matchesPhoto('image/webp',new Uint8Array([...valid,0])),false);
 await assert.rejects(()=>receiveUploadPart(req(new Uint8Array(26)),p,0),{status:415});
 await assert.rejects(()=>receiveUploadPart(req(new Uint8Array(27)),p,0),{status:413});
 await assert.rejects(()=>receiveUploadPart(req(new Uint8Array(25)),p,0),{status:400});
});
test('only approved image shapes may be inline, other files are attachments',()=>{
 const a=attachmentHeaders(uploadPlan(base),{inline:true});
 assert.equal(a.get('content-type'),'application/octet-stream');
 assert.equal(a.get('content-disposition'),'attachment; filename="file.txt"');
 assert.equal(a.get('x-content-type-options'),'nosniff');
 const p=uploadPlan({role:'author',name:'one.webp',size:26,mime:'image/webp',photo:true});
 assert.match(attachmentHeaders(p,{inline:true}).get('content-disposition'),/^inline/);
});
