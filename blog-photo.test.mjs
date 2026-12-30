import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareBlogPhoto,photoBounds,normalizeCanvasWebp} from './src/blog-photo.mjs';
import {matchesPhoto} from './admin/blog-uploads.mjs';
// Synthetic flat colour and generated 64x48 test patterns. ICC fixtures were generated
// by actual Chromium Canvas, not arbitrary bytes masquerading as a WebP.
const fixtures={"opaque-1600x1200":"UklGRp4NAABXRUJQVlA4IJINAAAQlwGdASpABrAEPp1OpE4lpCOiIAgAsBOJaW7hd2Ee3AAAE9gHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TEAAP7/p5v//kkermOg//iF3sYxO6wAAS0gQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","small-rgb-icc":"UklGRugCAABXRUJQVlA4WAoAAAAgAAAAPwAALwAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDgg+gAAABAJAJ0BKkAAMAA+TR6MRCKhoRqkACgExLMAYZjXfwD8ANNf+AFKA9JnKAfwDbAP2A3wDgAP2A62vyYgRvMpbKka+Y38O5s/kRKTno0Ppbsb8AD++Qqom5U43quYPCWMcn/plBTmHe6WWyYiNUvOPY+3c/Vr3yND2QfAWdcBphzJxccaCq7yn82lnKPz12gJPBviveYLfr/yv14BsHL/MEf9HJ3kGSifHjmkIrzSEUdmXIC1XVBistCxWUVOylEhcofFsDarHUrCA1IrFucirvHwDWVBihkZ2Bo3dgA/QCTmjF8X7o2IkjNu1X2YruEfXlD7jC9oT4AAAAA=","alpha-icc":"UklGRq4DAABXRUJQVlA4WAoAAAAwAAAAPwAALwAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZBTFBIbQAAAAEPMIAREcJRbFtxdNPTXyIhUpCWSEMKElj2DOR9ejQQ0f8J4Bfv0cm1mpxrnaXWWoEke8hiUCTAXSI8ZYHqsnrTKHn7UfZsVLzwP9mzUfL2o9WbRnjwlAXuEqFIgCwGSfaAAJxrnSXXasI98osAVlA4IEoBAABwCgCdASpAADAAPlEijUQjoiEYDVaoOAUEtgBebuitPzD+b71J33tAHqA8RDpAeYD9lvXV8QDhAPQA/QD0w/2Z+Bn9vv2q9xX+3//8C3C1KL5D8YnuPqAZkd/0QAD++ayH//ujyoivXL9cUNkkRb+w61m44Gg3vb/Sjd/0a12Gvmj9VMEeG4Z4qiWbUcr9IzYy5rpQE4gyp9BDGCXrWWKbmpfl/v//90edFLB12f7DqwbgfHsKuOkbyMO4o6zqqsRO0GmPyMCSzAUmCKx3iawxfsY8i5VTwtgKaLyVR2OSeYj+FGZcSBNsp/7e0mk6cTCVVSj+6RAE80hvdPEi9UE3LlbvU4wihrPExJWxu/i6NZAeib+BYjwqo4GpOWn2VuUkMTgoPb1qP6WD1rD9gvzv7Q7cOa/5TVbZH3tNsMdawBxoKEGcxOFAAAA="};
const bytes=name=>new Uint8Array(Buffer.from(fixtures[name],'base64'));
const webp=b=>new Blob([b],{type:'image/webp'});
const accept=blob=>blob.arrayBuffer().then(b=>matchesPhoto('image/webp',new Uint8Array(b)));
test('maintains aspect ratio and does not upscale',()=>{
 assert.deepEqual(photoBounds(5000,2500),[1600,800]);
 assert.deepEqual(photoBounds(500,250),[500,250]);
 assert.throws(()=>photoBounds(12000,12000),RangeError);
});
test('a 20 MB source yields only a small valid WebP',async()=>{
 const original=new Blob([new Uint8Array(20_000_000)],{type:'image/jpeg'});
 const encoded=webp(bytes('opaque-1600x1200'));let closed=0;
 const result=await prepareBlogPhoto(original,{decode:async()=>({width:4000,height:3000,close(){closed++;}}),canvasFactory:(width,height)=>({
   getContext(){return {drawImage(){assert.equal(width,1600);assert.equal(height,1200);}};},
   convertToBlob:async()=>encoded
 })});
 assert.notEqual(result.blob,original);assert.equal(result.blob,encoded);assert.equal(result.blob.size,3494);assert.equal(result.blob.type,'image/webp');assert.equal(closed,1);assert.equal(await accept(result.blob),true);
});
test('does not fall back to an original if encoding is unavailable',async()=>{
 const original=new Blob(['photo'],{type:'image/jpeg'});
 await assert.rejects(()=>prepareBlogPhoto(original,{decode:async()=>({width:400,height:300}),canvasFactory:()=>({
   getContext(){return {drawImage(){}};}, convertToBlob:async()=>original
 })}),/original was not uploaded/);
});
for(const name of ['small-rgb-icc','alpha-icc'])test('recognized Chromium ICC normalized '+name,async()=>{
 const input=bytes(name);const original=webp(input);let compared=0;
 assert.equal(await accept(original),false);
 // Browser pixel equality is covered by separate native browser QA; this seam proves
 // the normalizer calls and requires that check even after structural validation.
 const out=await normalizeCanvasWebp(original,{width:64,height:48,decode:()=>{},comparePixels:async(before,after,decode,canvas,width,height)=>{
  compared++;assert.equal(before,original);assert.equal(after.size,original.size-464);assert.equal(width,64);assert.equal(height,48);return true;
 }});
 assert.equal(compared,1);assert.equal(await accept(out),true);
 const normalized=new Uint8Array(await out.arrayBuffer());
 assert.equal(normalized[20],input[20]&0xdf);assert.deepEqual(normalized.subarray(30),input.subarray(494));
});
test('pixel equality failure closes upload',async()=>{
 await assert.rejects(()=>normalizeCanvasWebp(webp(bytes('small-rgb-icc')),{width:64,height:48,decode:()=>{},comparePixels:async()=>false}),/cannot be safely normalized/);
});
test('unrecognized ICC digest, metadata or reserved bits, truncation reject',async()=>{
 const input=bytes('small-rgb-icc');const bad=(i,mask)=>{const a=input.slice();a[i]^=mask;return a};
 for(const b of [bad(138,1),bad(20,8),bad(20,4),bad(20,2),bad(21,1),input.subarray(0,input.length-1),new Uint8Array([...input,0])]){
  let compared=false;await assert.rejects(()=>normalizeCanvasWebp(webp(b),{width:64,height:48,decode:()=>{},comparePixels:async()=>{compared=true;return true}}),/cannot be safely normalized/);assert.equal(compared,false);
 }
});
test('wrong dimensions and dummy WebP bytes reject',async()=>{
 await assert.rejects(()=>normalizeCanvasWebp(webp(bytes('small-rgb-icc')),{width:63,height:48}),/cannot be safely normalized/);
 await assert.rejects(()=>normalizeCanvasWebp(webp(new Uint8Array(600000)),{width:1600,height:1200}),/cannot be safely normalized/);
});
