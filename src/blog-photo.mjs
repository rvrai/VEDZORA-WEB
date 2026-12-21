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
   const ctx=canvas.getContext('2d');
   if(!ctx) throw new Error('Photo processing is unavailable.');
   ctx.drawImage(image,0,0,width,height);
   for(const quality of [.84,.72,.6,.47]){
    const blob=await encode(canvas,quality);
    if(!blob||blob.type!=='image/webp'||!blob.size) throw new Error('This browser cannot make a compressed WebP. The original was not uploaded.');
    if(!best||blob.size<best.size) best=blob;
    if(blob.size<=COMPRESSED_TARGET) return result(file,blob,width,height);
   }
   if(width===image.width&&height===image.height&&dimension<960) break;
  }
  if(best&&best.size<=COMPRESSED_MAX){
   const small=await decode(best);
   try{return result(file,best,small.width,small.height);}finally{small.close?.();}
  }
  throw new RangeError('Could not compress this photo enough. Try a cropped or smaller image; the original was not uploaded.');
 } finally { image.close?.(); }
}
function result(source,blob,width,height) {
 const stem=(source.name??'photo').replace(/\.[^.]+$/,'').replace(/[^a-z0-9 _-]/gi,'-').trim().slice(0,125)||'photo';
 return {blob,name:stem+'.webp',width,height};
}

