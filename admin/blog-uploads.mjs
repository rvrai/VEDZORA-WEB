const photos = new Set(['image/webp']);
export const PHOTO_MAX = 5_000_000;
export const ADMIN_MAX = 100_000_000;
export const PART_BYTES = 5_000_000;
export const AUTHOR_PHOTOS_PER_POST = 3;
export const COMMUNITY_STORAGE_MAX = 400_000_000;

export class UploadError extends Error {
  constructor(status, message) { super(message); this.status=status; }
}
const bad = (status,message) => { throw new UploadError(status,message); };
const photoFormat = mime => photos.has(mime);
export function uploadPlan({role,name,mime,size,photo=false}) {
  if(role!=='admin' && role!=='author') bad(403,'Sign in to upload.');
  if(typeof name!=='string'||!name.trim()||name.length>200||/[<>\\/\u0000-\u001f\u007f]/u.test(name)) bad(400,'Choose a valid filename.');
  if(typeof mime!=='string') bad(400,'Choose a supported file type.');
  if(role==='author' && (!photo||!photoFormat(mime))) bad(403,'Authors can upload only compressed WebP photos.');
  if(photo&&!photoFormat(mime)) bad(415,'Only compressed WebP may be embedded as a photo.');
  if(!Number.isSafeInteger(size)||size<1) bad(400,'File is empty or has an invalid size.');
  if(!photo && !/^(?:application\/pdf|text\/plain)(?:;\s*charset=utf-8)?$/i.test(mime)) bad(415,'Choose a PDF or plain text attachment.');
  const cap=photo?PHOTO_MAX:ADMIN_MAX;
  if(size>cap) bad(413,'This file exceeds the upload limit.');
  return {name:name.trim(),mime:mime.split(';',1)[0].toLowerCase(),bytes:size,photo,parts:Math.ceil(size/PART_BYTES)};
}

export function partLength(plan,part) {
  if(!Number.isInteger(part)||part<0||part>=plan.parts) bad(400,'Invalid upload part.');
  return Math.min(PART_BYTES,plan.bytes-part*PART_BYTES);
}
const ascii = (bytes,start,chars) => [...chars].every((v,i)=>bytes[start+i]===v.charCodeAt(0));
// This is a container allowlist, not a malware or steganography scanner.
export function matchesPhoto(mime,bytes) {
  if(mime!=='image/webp'||bytes.length<26||!ascii(bytes,0,'RIFF')||!ascii(bytes,8,'WEBP')) return false;
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(data.getUint32(4,true)!==bytes.length-8) return false;
  const le24=at=>bytes[at]+bytes[at+1]*256+bytes[at+2]*65536;
  let size,xsize,extended=false,alpha=false,index=12;
  while(index+8<=bytes.length) {
   const code=String.fromCharCode(...bytes.subarray(index,index+4)),len=data.getUint32(index+4,true),st=index+8,end=st+len;
   if(end+(len&1)>bytes.length||(len&1&&bytes[end]!==0)) return false;
   if(code==='VP8X'){
    if(extended||index!==12||len!==10||bytes[st]&0xef||bytes[st+1]||bytes[st+2]||bytes[st+3])return false;
    extended=true;xsize=[1+le24(st+4),1+le24(st+7)];
   } else if(code==='ALPH'){
    if(!extended||alpha||size||len<1) return false;alpha=true;
   } else if(code==='VP8 '){
    if(size||len<10||bytes[st]&1||bytes[st+3]!==0x9d||bytes[st+4]!==1||bytes[st+5]!==0x2a)return false;
    size=[data.getUint16(st+6,true)&0x3fff,data.getUint16(st+8,true)&0x3fff];
   } else if(code==='VP8L'){
    if(size||alpha||len<5||bytes[st]!==0x2f||(bytes[st+4]>>>5)!==0)return false;
    const bits=data.getUint32(st+1,true);
    size=[1+(bits&0x3fff),1+((bits>>>14)&0x3fff)];
   } else return false;
   index=end+(len&1);
  }
  return index===bytes.length&&!!size&&size.every(v=>v>0&&v<=1600)&&(!xsize||size.every((v,i)=>v===xsize[i]));
}

export async function receiveUploadPart(request, plan, part) {
  const expected=partLength(plan,part);
  const header=request.headers.get('Content-Length');
  if(header!==null&&(!/^\d+$/.test(header)||Number(header)!==expected)) bad(400,'Part size does not match the reservation.');
  if(!request.body) bad(400,'The part is empty.');
  const buf=new Uint8Array(expected);
  const reader=request.body.getReader();
  let used=0;
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done) break;
      if(used+value.byteLength>expected){await reader.cancel();bad(413,'Upload part is too large.');}
      buf.set(value,used);used+=value.byteLength;
    }
  } finally { reader.releaseLock(); }
  if(used!==expected) bad(400,'The upload part is incomplete.');
  if(plan.photo&&!matchesPhoto(plan.mime,buf)) bad(415,'Photo must be a re-encoded still WebP, no extra metadata or appended data.');
  if(plan.mime==='application/pdf'&&part===0&&!ascii(buf,0,'%PDF-')) bad(415,'The file does not match PDF format.');
  if(plan.mime==='text/plain'){
   if(buf.includes(0)) bad(415,'The file does not match plain text format.');
   try{
    // Permit a multibyte UTF-8 codepoint to straddle independent part boundaries.
    let lead=0; if(part>0)while(lead<3&&lead<buf.length&&(buf[lead]&0xc0)===0x80)lead++;
    new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(lead),{stream:part<plan.parts-1});
   }catch{bad(415,'The attachment is not UTF-8 text.');}
  }
  return buf;
}

// Caller must authenticate, authorize ownership, reserve aggregate storage in
// D1, and serialize writes to immutable part keys before using this adapter.
export function partKey(blobId,part) {
  if(!/^[a-z0-9-]{14,80}$/i.test(blobId)||!Number.isInteger(part)||part<0||part>=Math.ceil(ADMIN_MAX/PART_BYTES)) bad(400,'Invalid attachment identifier.');
  return 'blog-files/v1/'+blobId+'/'+part;
}

export function attachmentHeaders(plan,{inline=false}={}) {
  const photo=inline&&plan.photo&&photoFormat(plan.mime);
  const safe=plan.name.replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,150)||'download';
  return new Headers({
    'Content-Type':photo?plan.mime:'application/octet-stream',
    'Content-Disposition':(photo?'inline':'attachment')+'; filename="'+safe+'"',
    'Content-Length':String(plan.bytes),
    'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; sandbox",
    'Cache-Control':'private, no-store'
  });
}
