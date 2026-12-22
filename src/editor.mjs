import {authorTools,renderBlogDraft} from './blog-format.mjs';

const editor=document.querySelector('[data-author-editor]');
if(editor){
  const body=editor.querySelector('#draft-body');
  const preview=editor.querySelector('#draft-preview');
  const count=editor.querySelector('#draft-count');
  const insert = (before,after,sample,multi=false) => {
    const first=body.selectionStart,last=body.selectionEnd;
    const selected=body.value.slice(first,last);
    const content=multi ? (selected || sample).split('\n').join(before) : selected || sample;
    if(body.value.length-last+first+before.length+content.length+after.length>body.maxLength) return;
    body.setRangeText(before+content+after,first,last,'end');
    body.focus();
    if(!selected) body.setSelectionRange(first+before.length,first+before.length+content.length);
    show();
  };
  const show=()=>{
    // The renderer escapes all input and emits a fixed HTML allowlist.
    preview.innerHTML=body.value.trim()?renderBlogDraft(body.value):'<p>Start writing to see your preview.</p>';
    count.textContent=body.value.length.toLocaleString()+' / 100,000 characters';
  };
  for(const button of editor.querySelectorAll('[data-format]')){
    const format=button.dataset.format, tool=authorTools[format];
    if(!tool) continue;
    button.addEventListener('click',()=>insert(...tool,format==='list'||format==='quote'));
  }
  body.addEventListener('input',show);
  body.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey) return;
    const tool={b:authorTools.bold,i:authorTools.italic}[e.key.toLowerCase()];
    if(tool){e.preventDefault();insert(...tool);}
  });
  show();
}

