const SOURCE_MAX=30_000_000, PIXELS_MAX=65_000_000;
export const DIMENSION_MAX=1600, COMPRESSED_TARGET=750_000, COMPRESSED_MAX=5_000_000;
export function photoBounds(width,height,limit=DIMENSION_MAX) {
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width*height>PIXELS_MAX) throw new RangeError('Photo is too large to decode safely.');
 const scale=Math.min(1,limit/Math.max(width,height));
 return [Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))];
}
const canvasFor = (width,height) => {
 if(typeof OffscreenCanvas==='function') return new OffscreenCanvas(width,height);
 const c=document.createElement('canvas');c.width=width;c.height=height;return c;
};
const encode = (canvas,quality) => typeof canvas.convertToBlob==='function'
 ? canvas.convertToBlob({type:'image/webp',quality})
 : new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));

const RECOGNIZED_SRGB_ICC_SHA256 = Object.freeze(['12afb4d9953adee0607d347daee5b78b18d6b3cab2d572b88970703f5edb37bc']); // Exact locally verified Chromium sRGB profile only.
const webpFailure=()=>new Error('The browser made a WebP that cannot be safely normalized. Nothing was uploaded.');
const fourCC=(a,i)=>String.fromCharCode(a[i],a[i+1],a[i+2],a[i+3]);
const little24=(a,i)=>a[i]+256*a[i+1]+65536*a[i+2];
async function decodedSrgbPixels(blob,decode,canvasFactory,width,height){
 const image=await decode(blob);
 try{
  if(image.width!==width||image.height!==height)throw webpFailure();
  const c=canvasFactory(width,height),ctx=c.getContext('2d',{colorSpace:'srgb',willReadFrequently:true});
  if(!ctx||ctx.getContextAttributes?.()?.colorSpace!=='srgb')throw webpFailure();
  ctx.drawImage(image,0,0,width,height);
  return ctx.getImageData(0,0,width,height,{colorSpace:'srgb'}).data;
 }finally{image.close?.();}
}
async function sameSrgbPixels(before,after,decode,canvasFactory,width,height){
 const a=await decodedSrgbPixels(before,decode,canvasFactory,width,height);
 const b=await decodedSrgbPixels(after,decode,canvasFactory,width,height);
 return a.length===b.length&&a.every((v,i)=>v===b[i]);
}
export async function normalizeCanvasWebp(blob,{width,height,decode=globalThis.createImageBitmap,canvasFactory=canvasFor,recognizedProfiles=RECOGNIZED_SRGB_ICC_SHA256,comparePixels=sameSrgbPixels}={}){
 // This runs on fresh browser encoder output only; the server remains authoritative.
 if(!(blob instanceof Blob)||blob.type!=='image/webp'||blob.size<26||blob.size>COMPRESSED_MAX||
    !Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>DIMENSION_MAX||height>DIMENSION_MAX)throw webpFailure();
 const a=new Uint8Array(await blob.arrayBuffer()),d=new DataView(a.buffer,a.byteOffset,a.byteLength);
 if(fourCC(a,0)!=='RIFF'||fourCC(a,8)!=='WEBP'||d.getUint32(4,true)!==a.length-8)throw webpFailure();
 let flags=0,extended=false,alpha=false,image=false,icc=null,offset=12;
 while(offset+8<=a.length){
  const code=fourCC(a,offset),n=d.getUint32(offset+4,true),st=offset+8,end=st+n,padded=end+(n&1);
  if(padded>a.length||(n&1&&a[end]!==0))throw webpFailure();
  if(code==='VP8X'){
   if(extended||offset!==12||n!==10||(a[st]&0xcf)||a[st+1]||a[st+2]||a[st+3]||
      1+little24(a,st+4)!==width||1+little24(a,st+7)!==height)throw webpFailure();
   extended=true;flags=a[st];
  }else if(code==='ICCP'){
   if(!extended||!(flags&0x20)||icc||offset!==30||image||alpha||n<128||n>65536)throw webpFailure();
   const profile=new DataView(a.buffer,a.byteOffset+st,n);
   if(profile.getUint32(0,false)!==n||fourCC(a,st+16)!=='RGB '||!['XYZ ','Lab '].includes(fourCC(a,st+20))||fourCC(a,st+36)!=='acsp')throw webpFailure();
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a.subarray(st,end))),v=>v.toString(16).padStart(2,'0')).join('');
   if(!recognizedProfiles.includes(digest))throw webpFailure();
   icc={start:offset,end:padded};
  }else if(code==='ALPH'){
   if(!extended||!(flags&0x10)||alpha||image||n<1||((flags&0x20)&&!icc)||(a[st]&0xc0)||((a[st]>>4)&3)>1||(a[st]&3)>1||
      ((a[st]&3)===0&&n!==1+width*height))throw webpFailure();
   alpha=true;
  }else if(code==='VP8 '){
   if(image||n<10||((flags&0x20)&&!icc)||(a[st]&1)||a[st+3]!==0x9d||a[st+4]!==1||a[st+5]!==0x2a||
      (d.getUint16(st+6,true)&0x3fff)!==width||(d.getUint16(st+8,true)&0x3fff)!==height||
      Boolean(flags&0x10)!==alpha)throw webpFailure();
   image=true;
  }else if(code==='VP8L'){
   if(image||alpha||n<5||((flags&0x20)&&!icc)||a[st]!==0x2f||(a[st+4]>>>5)!==0)throw webpFailure();
   const bits=d.getUint32(st+1,true);
   if(1+(bits&0x3fff)!==width||1+((bits>>>14)&0x3fff)!==height||
      (extended&&Boolean(flags&0x10)!==Boolean(bits&0x10000000)))throw webpFailure();
   image=true;
  }else throw webpFailure();
  offset=padded;
 }
 if(offset!==a.length||!image||Boolean(flags&0x20)!==Boolean(icc))throw webpFailure();
 if(!icc)return blob;
 const out=new Uint8Array(a.length-(icc.end-icc.start));
 out.set(a.subarray(0,icc.start));out.set(a.subarray(icc.end),icc.start);
 out[20]&=0xdf;new DataView(out.buffer).setUint32(4,out.length-8,true);
 const normalized=new Blob([out],{type:'image/webp'});
 if(typeof decode!=='function'||!await comparePixels(blob,normalized,decode,canvasFactory,width,height))throw webpFailure();
 return normalized;
}

export async function prepareBlogPhoto(file,{decode=globalThis.createImageBitmap,canvasFactory=canvasFor}={}) {
 if(!(file instanceof Blob)||file.size<1||file.size>SOURCE_MAX||!['image/jpeg','image/png','image/webp'].includes(file.type))
   throw new TypeError('Choose a JPG, PNG or WebP photo up to 30 MB.');
 if(typeof decode!=='function') throw new Error('This browser cannot safely compress photos. Use a newer browser or convert it to WebP.');
 const image=await decode(file,{imageOrientation:'from-image'});
 try {
  let best;
  for(const dimension of [DIMENSION_MAX,1280,960,720]){
   const [width,height]=photoBounds(image.width,image.height,dimension);
   const canvas=canvasFactory(width,height);
   const ctx=canvas.getContext('2d',{colorSpace:'srgb'});
   if(!ctx) throw new Error('Photo processing is unavailable.');
   ctx.drawImage(image,0,0,width,height);
   for(const quality of [.84,.72,.6,.47]){
    const blob=await encode(canvas,quality);
    if(!blob||blob.type!=='image/webp'||!blob.size) throw new Error('This browser cannot make a compressed WebP. The original was not uploaded.');
    if(!best||blob.size<best.size) best=blob;
    if(blob.size<=COMPRESSED_TARGET) return result(file,await normalizeCanvasWebp(blob,{width,height,decode,canvasFactory}),width,height);
   }
   if(width===image.width&&height===image.height&&dimension<960) break;
  }
  if(best&&best.size<=COMPRESSED_MAX){
   const small=await decode(best);
   try{return result(file,await normalizeCanvasWebp(best,{width:small.width,height:small.height,decode,canvasFactory}),small.width,small.height);}finally{small.close?.();}
  }
  throw new RangeError('Could not compress this photo enough. Try a cropped or smaller image; the original was not uploaded.');
 } finally { image.close?.(); }
}
function result(source,blob,width,height) {
 const stem=(source.name??'photo').replace(/\.[^.]+$/,'').replace(/[^a-z0-9 _-]/gi,'-').trim().slice(0,125)||'photo';
 return {blob,name:stem+'.webp',width,height};
}
