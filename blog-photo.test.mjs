import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareBlogPhoto,photoBounds} from './src/blog-photo.mjs';
test('maintains aspect ratio and does not upscale',()=>{
 assert.deepEqual(photoBounds(5000,2500),[1600,800]);
 assert.deepEqual(photoBounds(500,250),[500,250]);
 assert.throws(()=>photoBounds(12000,12000),RangeError);
});
test('a 20 MB source yields only a small WebP',async()=>{
 const original=new Blob([new Uint8Array(20_000_000)],{type:'image/jpeg'});
 let closed=0;
 const result=await prepareBlogPhoto(original,{decode:async()=>({width:4000,height:3000,close(){closed++;}}),canvasFactory:(width,height)=>({
   getContext(){return {drawImage(){assert.equal(width,1600);assert.equal(height,1200);}};},
   convertToBlob:async()=>new Blob([new Uint8Array(600_000)],{type:'image/webp'})
 })});
 assert.notEqual(result.blob,original);assert.equal(result.blob.size,600000);assert.equal(result.blob.type,'image/webp');assert.equal(closed,1);
});
test('does not fall back to an original if encoding is unavailable',async()=>{
 const original=new Blob(['photo'],{type:'image/jpeg'});
 await assert.rejects(()=>prepareBlogPhoto(original,{decode:async()=>({width:400,height:300}),canvasFactory:()=>({
   getContext(){return {drawImage(){}};}, convertToBlob:async()=>original
 })}),/original was not uploaded/);
});
