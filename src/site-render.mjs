import {petMarkup,companionToggle} from './pet-markup.mjs';
import {communityListing,communityAuthor} from './blog-templates.mjs';
import {renderBlogDraft} from './blog-format.mjs';
import {html as esc} from '../content.mjs';
import {validateSiteContent} from '../admin/site-content.mjs';
import {renderSupportSection} from './support-section.mjs';
// Pure renderer for published owner snapshots, shared with the static build.
export function normalizeManagedRoute(path){
 if(typeof path!=='string'||!path.startsWith('/'))return null;
 if(path==='/index.html')return '/';
 if(/^\/(services|work|contact|blog)\/?$/.test(path))return path.endsWith('/')?path:path+'/';
 if(/^\/(services|work|contact|blog)\/index\.html$/.test(path))return path.slice(0,-10);
 if(/^\/blog\/posts\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(path)&&path.split('/')[3].length<=100)return path.endsWith('/')?path:path+'/';
 if(/^\/services\/[a-z][a-z0-9-]{0,35}\/(?:index\.html)?$/.test(path))return path.endsWith('index.html')?path.slice(0,-10):path;
 if(path==='/llms.txt'||path==='/service-index.json'||path==='/sitemap.xml'||path==='/'||path==='/blog/author/'||path==='/blog/author/index.html')return path==='/blog/author/index.html'?'/blog/author/':path;
 return null;
}
// Public discovery text uses only fields already exposed on marketing pages.
export function renderLlmsTxt(services,work=[]){
 const plain=value=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\[\]<>\\`*_]/g,'').replace(/\s+/g,' ').trim();
 const base='https://vedzora.com';
 const links=['# Vedzora','','> Independent software studio. Explore the published services and contact Vedzora to discuss your software project.','','## Project development services','','- [Services]('+base+'/services/): Overview of software engineering capabilities.'];
 for(const service of services){
  const title=plain(service.title),description=plain(service.description??service.intro);
  if(!/^[a-z][a-z0-9-]{0,35}$/.test(service.slug)||!title)continue;
  links.push('- ['+title+']('+base+'/services/'+service.slug+'/): '+description);
 }
 links.push('','## About and contact','','- [Vedzora home]('+base+'/): Studio information and delivery approach.','- [Discuss a project]('+base+'/contact/): Contact the studio about a new project or an existing workflow.');
 if(work.length)links.push('- [Relevant work]('+base+'/work/): Published project references.');
 links.push('- [Sitemap]('+base+'/sitemap.xml): Canonical indexable public routes.');
 return links.join('\n')+'\n';
}
// The existing author title and optional short summary are the SEO inputs.
// Derive a summary only from approved visible prose, not code, links or account fields.
const validArticleSlug=slug=>typeof slug==='string'&&slug.length<=100&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
const plainMeta=value=>String(value??'').replace(/\u0060{3}[^]*?\u0060{3}/g,' ').replace(/\[([^\]\n]+)\]\([^)\n]+\)/g,'$1').replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+/g,' ').replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+/g,' ').replace(/[#*_\u0060]/g,' ').replace(/\s+/g,' ').trim();
const snippet=(value,max)=>Array.from(value).length<=max?value:Array.from(value).slice(0,max-1).join('').replace(/\s+\S*$/,'')+'…';
export function articleMetadata(post){
 const headline=snippet(plainMeta(post.title)||'Engineering note',160);
 const description=snippet(plainMeta(post.excerpt)||plainMeta(post.body)||headline,160);
 const author=plainMeta(post.author_name)||'Vedzora member';
 const date=typeof post.published_at==='string'&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(post.published_at)?post.published_at.replace(' ','T')+'Z':null;
 return {headline,description,author,date};
}
export function renderManagedRoute(value,requested,{production=false,blogEnabled=true,apiOrigin='',siteKey='',comments=[],article=null,articleSlugs=[]}={}){
 const model=validateSiteContent(value),route=normalizeManagedRoute(requested);
 if(!route)return null;
 const pub=production,base=pub?'https://vedzora.com':'',email=model.contact.email;
 const currentServices=model.services.map(s=>({...s,tag:s.label,intro:s.description}));
 if(apiOrigin){
  try{const u=new URL(apiOrigin);if(u.protocol!=='https:'||u.origin!==apiOrigin)throw Error();}
  catch{throw Error('Invalid same-origin submissions configuration.');}
 }
 if(siteKey&&!/^[A-Za-z0-9_-]{10,75}$/.test(siteKey))throw Error('Invalid site key.');
 const config=Boolean(apiOrigin&&siteKey);
 const enabled=id=>model.sections.some(s=>s.id===id&&s.enabled);
 const result=(body,type='text/html',status=200)=>({body,type,status});
 if(route==='/llms.txt')return pub?result(renderLlmsTxt(currentServices,model.work),'text/plain'):null;
 if(route==='/service-index.json')return result(JSON.stringify(currentServices.map(s=>({id:s.slug,title:s.title,description:s.intro,terms:[s.tag,s.tools].join(' '),path:'/services/'+s.slug+'/'}))),'application/json');
 if(route==='/sitemap.xml'){
  if(!pub)return null;
  const urls=['/','/services/','/work/','/contact/',...currentServices.map(s=>'/services/'+s.slug+'/'),...(blogEnabled?[...new Set(articleSlugs.filter(validArticleSlug))].map(slug=>'/blog/posts/'+slug+'/'):[])];
  return result('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(p=>'<url><loc>'+base+p+'</loc></url>').join('')+'</urlset>','application/xml');
 }
const inbound=(kind)=>!config?'':`<form class="remote" data-inbound="${kind}"><label>Display name<input required name="displayName" maxlength="80"></label>${kind==='inquiry'?'<label>Work email<input name="email" type="email" required maxlength="150"></label>':''}<label>Message<textarea name="message" minlength="8" maxlength="1600" required rows="4"></textarea></label><p class="small caution">Do not share credentials, private records or customer data.</p><div class="turnstile-slot"></div><button class="cta" type="submit" disabled>${kind==='comment'?'Post comment':'Send inquiry'}</button><p role="status"></p></form>`;
const techArt=`<svg class="hero-art" viewBox="0 0 530 550" role="img" aria-label="Abstract layered circuit contours in emerald with gold connection points"><defs><linearGradient id="trace" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#009e79"/><stop offset="13%" stop-color="#00aa81"/><stop offset="34%" stop-color="#00bb8d"/><stop offset="55%" stop-color="#00c896"/><stop offset="89%" stop-color="#57e3b8"/><stop offset="100%" stop-color="#6cf2c7"/></linearGradient><radialGradient id="halo"><stop offset="0%" stop-color="#00c896" stop-opacity=".20"/><stop offset="34%" stop-color="#00c896" stop-opacity=".13"/><stop offset="55%" stop-color="#00c896" stop-opacity=".08"/><stop offset="89%" stop-opacity="0"/><stop offset="100%" stop-opacity="0"/></radialGradient></defs><circle cx="290" cy="255" r="255" fill="url(#halo)"/><g fill="none" stroke="url(#trace)" stroke-width="2" stroke-linejoin="round"><path opacity=".28" d="M45 405l213-118 221 93-218 119zM45 368l213-118 221 93-218 119zM45 331l213-118 221 93-218 119z"/><path opacity=".5" d="M45 294l213-118 221 93-218 119zM45 257l213-118 221 93-218 119zM45 220l213-118 221 93-218 119z"/><path d="M77 206l180-103 185 79-183 104zM112 203l143-81 152 65-146 81zM148 201l105-61 108 47-103 60zM184 200l69-40 65 28-67 39z"/><path id="hero-circuit-network" pathLength="1" opacity=".8" d="M208 194l42-24 45 18-42 24zM294 188l63 27 63-30m-235 15-57 33-67-28m198 81v101m183-205 42-23 28 12M45 220l-22-10 84-48m336 130 58 22v38m-398 18-52 27v33m221 24v55m99-125 53 24 51-28"/></g><path class="trace-signal trace-primary" pathLength="1" d="M23 210l84-48 48 11 45-26 43 19 51 22 63 27 63-30 63 23"/><path class="trace-signal trace-secondary" pathLength="1" d="M50 430v-33l52-27 62-35 46-26 48-28 79 33 55 23 53 22 56-11"/><path class="trace-signal trace-tertiary" pathLength="1" d="M45 368l213-118 221 93-218 119z"/><g class="circuit-nodes" fill="#d4af37"><circle cx="208" cy="194" r="4"/><circle cx="294" cy="188" r="4"/><circle cx="420" cy="185" r="4"/><circle cx="50" cy="430" r="4"/><circle cx="501" cy="352" r="4"/><circle cx="84" cy="182" r="3"/><circle cx="273" cy="509" r="4"/></g></svg>`;
const brand='<a class="brand" href="/index.html" aria-label="Vedzora home"><img src="/assets/vedzora-wire-monogram.webp" alt="" width="432" height="288"></a>';
const glyphs={
 home:'<path d="M3 11 12 3l9 8v9h-6v-6H9v6H3z"/>',
 services:'<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
 work:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18m-11 0v2h4v-2"/>',
 approach:'<path d="M4 6h7m-7 6h12M4 18h16"/><circle cx="15" cy="6" r="2"/><circle cx="19" cy="12" r="2"/>',
 blog:'<path d="M5 3h10l4 4v14H5zM15 3v5h4M8 12h8m-8 4h8"/>',
 contact:'<path d="M4 5h16v14H4zM4 6l8 7 8-7"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
 moon:'<path d="M20 15A9 9 0 0 1 9 4a8.8 8.8 0 1 0 11 11Z"/>'
};
const icon=(id)=>'<svg class="glass-icon icon-'+id+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+glyphs[id]+'</svg>';
const hasApproach=model.sections.some(x=>x.id==='approach'&&x.enabled)&&model.approach.length>0;
const navItems=[
 ['home','/index.html','Home','Home','/'],
 ['services','/services/index.html','Services','Services','/services/'],
 ['work','/work/index.html','Work','Experience','/work/'],
 ...(hasApproach?[['approach','/index.html#approach','Approach','Approach','']]:[]),
 ['blog','/blog/index.html','Blog','Engineering blog','/blog/'],
 ['contact','/contact/index.html','Contact','Discuss a project','/contact/']
];
const nav=(route,dock=false)=>'<span class="nav-pill" aria-hidden="true"></span>'+navItems.map(([id,href,short,long,section])=>{
 const current=section&&route===section?'page':section&&section!=='/'&&route.startsWith(section)?'true':'';
 return '<a href="'+href+'" data-nav-id="'+id+'"'+(current?' aria-current="'+current+'"':'')+'>'+icon(id)+'<span class="nav-label">'+(dock?short:long)+'</span></a>';
}).join('');
const themeSwitch='<button class="glass-tool theme-switch" id="theme-switch" type="button" aria-label="Day mode" aria-pressed="false" hidden>'+icon('moon')+icon('sun')+'<span class="tool-label" data-theme-label>Night</span></button>';
const words=(s)=>s.split(/\s+/).map((word,i)=>'<span class="hero-word"><span class="word-copy">'+esc(word)+'</span><span class="word-signal" aria-hidden="true">'+['≋╱::','⊹·≋','╱:⊹','∷╱','≋·⊹'][i%5]+'</span></span>').join(' ');
const routeMark='<svg class="route-circuit" viewBox="0 0 420 38" aria-hidden="true" focusable="false"><path d="M1 25h93l15-11h75l11 7h74l12-8h138M29 30h87l12-8h26m143 3h42l14-7h32"/><path class="route-current" pathLength="1" d="M1 25h93l15-11h75l11 7h74l12-8h138"/></svg>';
const bridges=[
 'M0 77h204l68-23h184l40-21h216l78 24h190M28 89h193l71-23h170l46-22h194l83 24h159M220 101l84-23h172l52-22h166l86 24h133',
 'M0 96h148l112-30h141l69-34h194l81 33h235M36 105h129l101-27h146l67-35h176l83 35h194M211 110l68-20h143l70-35h156l85 35h151',
 'M0 53h176l72 30h137l63-35h184l51 21h297M72 42h108l79 30h118l65-35h199l47 20h254M258 93h136l65-34h166l58 21h201'
];
const chapterGraphic=(i)=>'<div class="chapter-transition chapter-'+(i%3)+'" aria-hidden="true"><svg viewBox="0 0 980 126" focusable="false"><path class="chapter-traces" d="'+bridges[i%3]+'"/><g class="chapter-points"><circle cx="272" cy="54" r="3"/><circle cx="506" cy="44" r="3"/><circle cx="733" cy="88" r="3"/></g></svg></div>';

function layout(title, desc, route, html, articleSchema=null){
 const structuredData=pub&&articleSchema?'<script type="application/ld+json">'+JSON.stringify(articleSchema).replace(/</g,'\\u003c')+'</script>':pub&&route==='/'?'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':[{'@type':'Organization','@id':'https://vedzora.com/#organization',name:'Vedzora',url:'https://vedzora.com/',logo:'https://vedzora.com/assets/vedzora-wire-monogram.webp',description:desc},{'@type':'WebSite','@id':'https://vedzora.com/#website',name:'Vedzora',url:'https://vedzora.com/',publisher:{'@id':'https://vedzora.com/#organization'}}]}).replace(/</g,'\\u003c')+'</script>':'';
 const canonical=pub?`<link rel="canonical" href="${base}${route}"><meta property="og:url" content="${base}${route}">`:'<meta name="robots" content="noindex, nofollow">';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="${articleSchema?'article':'website'}"><meta name="theme-color" content="#071b30">${canonical}${structuredData}${pub&&route.startsWith('/blog/')&&!articleSchema?'<meta name="robots" content="noindex, follow">':''}<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'${config?" https://challenges.cloudflare.com":""}; style-src 'self'; img-src 'self' data:; connect-src 'self'${apiOrigin?" "+apiOrigin:""}; frame-src ${config?"https://challenges.cloudflare.com":"'none'"}; form-action 'none'; upgrade-insecure-requests"><link rel="icon" type="image/png" sizes="64x64" href="/assets/vedzora-favicon.png"><script src="/theme-init.js"></script><link rel="stylesheet" href="/studio.css"><script src="/motion.js" defer></script>${route==='/'?'<link rel="stylesheet" href="/service-finder.css"><script type="module" src="/service-finder.mjs"></script><link rel="stylesheet" href="/pointer-motion.css"><script src="/pointer-motion.js" defer></script>':''}<script src="/studio.js" defer></script>${blogEnabled&&route.startsWith('/blog/')?'<link rel="stylesheet" href="/community.css"><script type="module" src="/blog-ui.mjs"></script>':''}${blogEnabled&&route==='/blog/author/'?'<script type="module" src="/editor.mjs"></script>':''}<link rel="stylesheet" href="/liquid-glass.css"><link rel="stylesheet" href="/pet.css"><script type="module" src="/design-shell.mjs"></script><script type="module" src="/pet.mjs"></script><title>${esc(title)}</title>${config?`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" defer></script>`:""}</head><body class="${route==='/'?'home':'subpage'}" data-route="${route}" data-api="${apiOrigin}" data-sitekey="${siteKey}" data-contact-email="${esc(email)}"><a class="skip" href="#main">Skip to main content</a><header class="header"><div class="wrap nav">${brand}<div class="header-tools">${themeSwitch}<details class="mobile menu-drawer"><summary aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="bar1" d="M4 8h16"/><path class="bar2" d="M4 16h16"/></svg></summary><nav aria-label="Menu navigation">${nav(route)}</nav></details></div></div></header><nav class="dock" aria-label="Primary navigation">${nav(route,true)}</nav><main id="main">${routeMark}${html}</main><footer class="footer"><div class="wrap foot">${brand}<span>${esc(model.footer.label)}</span><a href="mailto:${esc(email)}">${esc(email)}</a>${companionToggle}</div></footer>${petMarkup}</body></html>`;
}
const finder = `<details class="service-finder" id="service-finder"><summary>Find a service</summary><div class="finder-panel"><form class="finder-form" role="search" aria-label="Find Vedzora services" hidden><label for="finder-query">Search services</label><div class="finder-controls"><input id="finder-query" type="search" autocomplete="off" maxlength="100" placeholder="e.g. Android or Shopify"><button type="submit" class="cta">Find services</button><button id="finder-shortlist" type="button" class="finder-secondary">Saved services (0)</button><button id="finder-clear" type="button" class="finder-secondary" hidden>Clear saved services</button></div></form><p class="finder-status" role="status"></p><div class="finder-results"><div class="finder-skeleton" aria-hidden="true" hidden></div><ul class="finder-list" aria-label="Service results"></ul></div><a class="textlink finder-fallback" href="/services/index.html">Browse all services</a><dialog id="finder-clear-dialog" class="finder-dialog" aria-labelledby="finder-clear-title" aria-describedby="finder-clear-note"><h3 id="finder-clear-title">Clear your saved services?</h3><p id="finder-clear-note">This only clears this browser’s shortlist. You can save services again.</p><div class="finder-dialog-actions"><button class="finder-secondary" id="finder-clear-cancel" type="button">Keep saved</button><button class="finder-secondary" id="finder-clear-confirm" type="button">Clear all</button><button class="finder-secondary" id="finder-clear-hold" type="button" aria-describedby="finder-hold-hint">Hold to clear</button></div><p id="finder-hold-hint">Optional: hold for one second, or use Clear all.</p></dialog></div></details>`;
const eyebrow=(t)=>t?`<p class="eyebrow">${esc(t)}</p>`:'';
const link=(u,t)=>`<a class="textlink" href="${esc(u)}">${esc(t)}</a>`;
const card=(s)=>`<article class="service"><p class="tag">${esc(s.tag)}</p><h3>${esc(s.title)}</h3><p>${esc(s.intro)}</p>${link('/services/'+s.slug+'/index.html','Explore service')}</article>`;
const end=`<section class="wrap band"><div>${eyebrow(model.cta.eyebrow)}<h2>${esc(model.cta.title)}</h2><p>${esc(model.cta.description)}</p></div><a class="cta" href="/contact/index.html">${esc(model.cta.button)}</a></section>`;
const workcards=()=>(model.work).map(w=>`<article class="proof"><h3>${esc(w.title)}</h3><p>${esc(w.description)}</p>${w.url?link(w.url,'View project reference'):''}</article>`).join('');
const workReel=(id)=>{
 const count=(model.work).length;
 if(count===0)return '<p class="work-empty" data-work-empty>Project references will be added when ready. '+link('/contact/index.html','Discuss your project')+'.</p>';
 return '<div class="work-reel" data-reel role="group" aria-label="Work references"><div class="proofs reel-track" data-reel-track id="'+id+'">'+workcards()+'</div>'+(count>1?'<div class="reel-controls" data-reel-controls hidden><button type="button" class="glass-tool reel-arrow" data-reel-prev aria-label="Previous work reference" aria-controls="'+id+'"><span aria-hidden="true">‹</span></button><div class="reel-pagination" role="group" aria-label="Work reference pages">'+Array.from({length:count},(_,i)=>'<button type="button" class="reel-dot" data-reel-page="'+i+'" aria-label="Work reference '+(i+1)+' of '+count+'" aria-controls="'+id+'"><span aria-hidden="true"></span></button>').join('')+'</div><button type="button" class="glass-tool reel-arrow" data-reel-next aria-label="Next work reference" aria-controls="'+id+'"><span aria-hidden="true">›</span></button><p class="reel-status" data-reel-status aria-live="polite"></p></div>':'')+'</div>';
};

 const full=(meta,html)=>result(layout(meta.title+' | Vedzora',meta.description,route,html));
 const intro=page=>'<section class="wrap sub">'+eyebrow(page.eyebrow)+'<h1>'+esc(page.heading)+'</h1><p class="lede">'+esc(page.description)+'</p></section>';
 const endForPage=enabled('cta')?end:'';
 const listCards=currentServices.map(card).join('');
 if(route==='/'){
  const sections=[];
  for(const s of model.sections.filter(x=>x.enabled)){
   let html='';
   const head='<div class="section-head"><div>'+eyebrow(s.eyebrow)+'<h2>'+esc(s.title)+'</h2></div>'+(s.description?'<p>'+esc(s.description)+'</p>':'')+'</div>';
   if(s.id==='hero')html='<section class="hero"><div class="wrap hero-grid"><div class="hero-copy">'+eyebrow(model.hero.eyebrow)+'<h1 class="hero-title">'+words(model.hero.title)+' <em>'+words(model.hero.accent)+'</em></h1><p class="lede">'+esc(model.hero.description)+'</p><div class="actions"><a class="cta" href="/contact/index.html">'+esc(model.hero.primary)+' <span class="magnetic-mark" aria-hidden="true">↗</span></a>'+link(hasApproach?'/index.html#approach':'/services/index.html',hasApproach?model.hero.secondary:model.hero.fallback)+'</div></div><div class="stage"><div class="circuit-viewport">'+techArt+'</div><div class="stage-caption"><span>'+esc(model.hero.caption)+'</span><span>'+esc(model.hero.location)+'</span></div></div></div></section>';
   else if(s.id==='services'&&currentServices.length)html='<section class="wrap section home-services">'+head+finder+'<div class="services">'+listCards+'</div></section>';
   else if(s.id==='experience')html='<section class="feature"><div class="wrap section">'+head+workReel('home-references')+'</div></section>';
   else if(s.id==='approach'&&model.approach.length)html='<section class="wrap section" id="approach">'+head+'<ol class="steps">'+model.approach.map(v=>'<li><h3>'+esc(v.title)+'</h3><p>'+esc(v.description)+'</p></li>').join('')+'</ol></section>';
   else if(s.id==='testimonials'&&model.testimonials.length)html='<section class="wrap section">'+head+'<div class="proofs">'+model.testimonials.map(t=>'<figure class="proof"><blockquote>'+esc(t.quote)+'</blockquote><figcaption>'+esc(t.name)+(t.role?' · '+esc(t.role):'')+'</figcaption></figure>').join('')+'</div></section>';
   else if(s.id==='comments'&&comments.length)html='<section class="wrap section" id="public-comments">'+head+'<div id="approved-comments">'+comments.slice(0,30).map(v=>'<article class="comment"><h3>'+esc(v.display_name)+'</h3><p>'+esc(v.body)+'</p></article>').join('')+'</div></section>';
   else if(s.id==='cta')html=end;
   else if(!['hero','services','experience','approach','testimonials','comments','cta'].includes(s.id)&&s.body)html='<section class="wrap section" id="custom-'+esc(s.id)+'">'+head+'<p>'+esc(s.body)+'</p></section>';
   if(html)sections.push(html);
  }
  return full(model.pages.home,sections.map((s,i)=>i?chapterGraphic(i-1)+s:s).join('')+renderSupportSection(pub));
 }
 if(route==='/services/')return full(model.pages.services.seo,intro(model.pages.services)+(currentServices.length?'<section class="wrap services section compact">'+listCards+'</section>':'')+endForPage);
 if(/^\/services\/[a-z][a-z0-9-]{0,35}\/$/.test(route)){
  const s=currentServices.find(x=>x.slug===route.split('/')[2]);
  if(!s)return result(layout('Not found | Vedzora','This service is unavailable.',route,'<section class="wrap sub"><h1>Service unavailable</h1>'+link('/services/index.html','Browse services')+'</section>'),'text/html',404);
  return full({title:s.title,description:s.intro},'<section class="wrap sub"><nav class="crumb" aria-label="Breadcrumb">'+link('/services/index.html','Services')+'<span aria-hidden="true">/</span><span aria-current="page">'+esc(s.tag)+'</span></nav>'+eyebrow(s.tag)+'<h1>'+esc(s.title)+'</h1><p class="lede">'+esc(s.intro)+'</p>'+(s.tools?'<p class="stack">'+esc(s.tools)+'</p>':'')+'</section>'+(s.items.length?'<section class="wrap section compact"><h2>'+esc(s.detailHeading)+'</h2><div class="services detail">'+s.items.map(i=>'<article class="service"><h3>'+esc(i.title)+'</h3><p>'+esc(i.description)+'</p></article>').join('')+'</div></section>':'')+endForPage);
 }
 if(route==='/work/')return full(model.pages.work.seo,intro(model.pages.work)+'<section class="wrap section compact">'+workReel('work-references')+'</section>'+endForPage);
 if(route.startsWith('/blog/posts/')){
  // Route rendering does not grant publication: the caller must supply a published row.
  if(!pub||!blogEnabled||article?.status!=='published'||!validArticleSlug(article.slug)||route!=='/blog/posts/'+article.slug+'/')return result(layout('Article not found | Vedzora','Article not found',route,'<section class="wrap sub"><h1>Article not found</h1><a href="/blog/">Browse the blog</a></section>'), 'text/html',404);
  const meta=articleMetadata(article),url=base+route;
  const schema={'@context':'https://schema.org','@type':'BlogPosting',headline:meta.headline,description:meta.description,mainEntityOfPage:{'@type':'WebPage','@id':url},url,author:{'@type':'Person',name:meta.author},publisher:{'@type':'Organization','@id':base+'/#organization',name:'Vedzora'},...(meta.date?{datePublished:meta.date}:{})};
  const body='<section class="wrap sub community" data-community="public" data-article-slug="'+esc(article.slug)+'"><p class="eyebrow">Vedzora blog</p><h1>'+esc(article.title)+'</h1><p class="lede">'+esc(meta.author)+(meta.date?' · '+esc(meta.date.slice(0,10)):'')+'</p><div class="community-account"></div><p class="community-status" role="status"></p><div class="community-content"><a class="textlink" href="/blog/">Back to engineering notes</a><article class="blog-post-body">'+renderBlogDraft(article.body)+'</article></div></section>';
  return result(layout(meta.headline+' | Vedzora',meta.description,route,body,schema));
 }
 if(route==='/blog/') {
  const page=model.pages.blog;const html=blogEnabled?communityListing.replace(/<p class="eyebrow">[^<]*<\/p>/,()=>eyebrow(page.eyebrow)).replace(/<h1>[^<]*<\/h1>/,()=>'<h1>'+esc(page.heading)+'</h1>').replace(/<p class="lede">[^<]*<\/p>/,()=>'<p class="lede">'+esc(page.description)+'</p>'):intro(page)+'<section class="wrap section compact"><h2>No articles published yet</h2><p>'+link('/services/index.html','Explore engineering services')+'</p></section>';
  return full(page.seo,html);
 }
 if(route==='/blog/author/'&&blogEnabled)return full({title:'Author workspace',description:'Private author workspace for Vedzora engineering notes.'},communityAuthor);
 if(route==='/contact/'){
  const page=model.pages.contact,c=model.contact;
  const html='<section class="wrap sub contact"><div>'+eyebrow(page.eyebrow)+'<h1>'+esc(page.heading)+'</h1><p class="lede">'+esc(page.description)+'</p><p>'+esc(c.emailPrompt)+'</p>'+link('mailto:'+email,email)+'</div><div class="inquiry"><h2>'+esc(c.briefTitle)+'</h2><p class="small">'+esc(c.briefDescription)+'</p><form id="project-form"><label for="service">What do you need?</label><select id="service" name="service">'+currentServices.map(s=>'<option>'+esc(s.title)+'</option>').join('')+'<option>Something else</option></select><label for="overview">'+esc(c.projectPrompt)+' <span>(optional)</span></label><textarea id="overview" name="overview" maxlength="1000" rows="5" placeholder="'+esc(c.projectPlaceholder)+'"></textarea><p class="small caution">Don’t include passwords, access keys or customer data.</p><button type="submit" class="cta" disabled>'+esc(c.sendLabel)+'</button><noscript><p>JavaScript is off. Use the direct email link instead.</p></noscript><p class="small" id="contact-status" role="status"></p></form></div></section>'+(config?'<section class="wrap band"><div><h2>'+esc(c.sendHeading)+'</h2><p>'+esc(c.sendDescription)+'</p>'+inbound('inquiry')+'</div></section>':'')+(config&&enabled('comments')?'<section class="wrap band"><div><h2>'+esc(c.commentHeading)+'</h2><p>'+esc(c.commentDescription)+'</p>'+inbound('comment')+'</div></section>':'');
  return full(page.seo,html);
 }
 return null;
}

