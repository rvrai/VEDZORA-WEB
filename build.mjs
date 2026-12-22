import fs from 'node:fs';
import {initialSiteContent} from './admin/site-content.mjs';
import {renderManagedRoute} from './src/site-render.mjs';
import {communityListing,communityAuthor} from './src/blog-templates.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { services } from './services.mjs';
import {defaults,validateContent,html as esc} from './content.mjs';
const saved=process.env.VEDZORA_CONTENT_FILE ? JSON.parse(fs.readFileSync(process.env.VEDZORA_CONTENT_FILE,'utf8')):defaults;
const model=validateContent(saved);
const currentServices=services.map(s=>{const c=model.services?.find(x=>x.slug===s.slug);return c?{...s,title:c.title,intro:c.description,tag:c.label}:s;});
const safeOrigin=(s)=>{if(!s)return '';const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Expected HTTPS origin');return u.origin;};
const apiOrigin=safeOrigin(process.env.VEDZORA_API_ORIGIN);
const siteKey=process.env.VEDZORA_TURNSTILE_SITE_KEY||'';
if(siteKey&&!/^[A-Za-z0-9_-]{10,75}$/.test(siteKey))throw Error('Invalid public site key.');
const config=apiOrigin&&siteKey;
const inbound=(kind)=>!config?'':`<form class="remote" data-inbound="${kind}"><label>Display name<input required name="displayName" maxlength="80"></label>${kind==='inquiry'?'<label>Work email<input name="email" type="email" required maxlength="150"></label>':''}<label>Message<textarea name="message" minlength="8" maxlength="1600" required rows="4"></textarea></label><p class="small caution">Do not share credentials, private records or customer data.</p><div class="turnstile-slot"></div><button class="cta" type="submit" disabled>${kind==='comment'?'Post comment':'Send inquiry'}</button><p role="status"></p></form>`;

const root=path.dirname(fileURLToPath(import.meta.url));
const pub=process.argv.includes('--production');
const base=pub?'https://vedzora.com':'';
const out=path.join(root,'dist');
const email='rvr@vedzora.com';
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
const hasApproach=model.sections.some(x=>x.id==='approach'&&x.enabled)&&(model.approach??defaults.approach).length>0;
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
const blogEnabled=process.env.VEDZORA_BLOG_COMMUNITY==='1';
if(!blogEnabled){
 for(const f of ['blog/author','community.css','blog-api.mjs','blog-ui.mjs','blog-format.mjs','editor.mjs','blog-photo.mjs','blog-auth-ui.mjs','blog-moderation.mjs'])
  fs.rmSync(path.join(out,f),{recursive:true,force:true});
}
const pixelPet='<div class="pet-anchor" data-pet-anchor aria-hidden="true"><span class="vedzora-pet" data-pet aria-hidden="true"><svg class="pet-sprite" viewBox="0 0 44 46" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><g class="pet-scroll-rope" fill="none" stroke="#d4af37" stroke-width="1.5"><path d="M37 1v40" opacity=".46"/><path class="pet-rope-weave" d="M37 1v40" stroke="#f4d78b" stroke-dasharray="2 4"/></g><g class="pet-busy-rope" fill="none" stroke="#d4af37" stroke-width="1.5"><path d="M1 37h18" opacity=".6"/><path class="pet-rope-weave" d="M1 37h18" stroke="#fff0bb" stroke-dasharray="2 3"/></g><g class="pet-body"><path fill="#061523" d="M16 3h4v4h9v3h4v16h-4v14h-4v4h-7v-4h-4v4H7v-4H4V26H1v-9h3v-7h4V7h8z"/><path fill="#d4af37" d="M16 3h4v4h-4z"/><path fill="#7be9c8" d="M8 8h21v3H8zM5 11h27v3H5z"/><path fill="#1e6080" d="M5 14h27v11H5z"/><path fill="#00c896" d="M8 15h21v8H8z"/><path fill="#073547" d="M10 16h17v6H10z"/><path fill="#cbfff1" d="M12 17h3v3h-3zM22 17h3v3h-3z"/><path fill="#d4af37" d="M7 23h4v2H7zM26 23h4v2h-4z"/><path fill="#3d8290" d="M9 26h19v12H9z"/><path fill="#0c3954" d="M12 26h13v12H12z"/><path fill="#d4af37" d="M17 31h5v4h-5zM12 36h13v2H12z"/><g class="pet-arm-left"><path fill="#00a989" d="M5 27h5v8H5z"/><path fill="#a4edd7" d="M5 34h5v3H5z"/></g><g class="pet-arm-right"><path fill="#00a989" d="M28 27h5v7h-5zM32 30h4v4h-4z"/><path fill="#a4edd7" d="M34 30h4v4h-4z"/></g><g class="pet-foot-left"><path fill="#0d324c" d="M9 38h7v4H6v-2h3z"/><path fill="#75bcb5" d="M6 42h10v2H6z"/></g><g class="pet-foot-right"><path fill="#0d324c" d="M20 38h7v4h-7z"/><path fill="#75bcb5" d="M20 42h10v2H20z"/></g></g></svg></span></div>';
function layout(title, desc, route, html){
 const canonical=pub?`<link rel="canonical" href="${base}${route}"><meta property="og:url" content="${base}${route}">`:'<meta name="robots" content="noindex, nofollow">';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta name="theme-color" content="#071b30">${canonical}${pub&&route.startsWith('/blog/')?'<meta name="robots" content="noindex, follow">':''}<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'${config?" https://challenges.cloudflare.com":""}; style-src 'self'; img-src 'self' data:; connect-src 'self'${apiOrigin?" "+apiOrigin:""}; frame-src ${config?"https://challenges.cloudflare.com":"'none'"}; form-action 'none'; upgrade-insecure-requests"><link rel="icon" type="image/png" sizes="64x64" href="/assets/vedzora-favicon.png"><script src="/theme-init.js"></script><link rel="stylesheet" href="/studio.css"><script src="/motion.js" defer></script>${route==='/'?'<link rel="stylesheet" href="/service-finder.css"><script type="module" src="/service-finder.mjs"></script><link rel="stylesheet" href="/pointer-motion.css"><script src="/pointer-motion.js" defer></script>':''}<script src="/studio.js" defer></script>${blogEnabled&&route.startsWith('/blog/')?'<link rel="stylesheet" href="/community.css"><script type="module" src="/blog-ui.mjs"></script>':''}${blogEnabled&&route==='/blog/author/'?'<script type="module" src="/editor.mjs"></script>':''}<link rel="stylesheet" href="/liquid-glass.css"><link rel="stylesheet" href="/pet.css"><script type="module" src="/design-shell.mjs"></script><script type="module" src="/pet.mjs"></script><title>${esc(title)}</title>${config?`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" defer></script>`:""}</head><body class="${route==='/'?'home':'subpage'}" data-route="${route}" data-api="${apiOrigin}" data-sitekey="${siteKey}"><a class="skip" href="#main">Skip to main content</a><header class="header"><div class="wrap nav">${brand}<div class="header-tools">${themeSwitch}<details class="mobile menu-drawer"><summary aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="bar1" d="M4 8h16"/><path class="bar2" d="M4 16h16"/></svg></summary><nav aria-label="Menu navigation">${nav(route)}</nav></details></div></div></header><nav class="dock" aria-label="Primary navigation">${nav(route,true)}</nav><main id="main">${routeMark}${html}</main><footer class="footer"><div class="wrap foot">${brand}<span>Independent software studio · Noida, India</span><a href="mailto:${email}">${email}</a></div></footer>${pixelPet}</body></html>`;
}
const finder = `<details class="service-finder" id="service-finder"><summary>Find a service</summary><div class="finder-panel"><form class="finder-form" role="search" aria-label="Find Vedzora services" hidden><label for="finder-query">Search services</label><div class="finder-controls"><input id="finder-query" type="search" autocomplete="off" maxlength="100" placeholder="e.g. Android or Shopify"><button type="submit" class="cta">Find services</button><button id="finder-shortlist" type="button" class="finder-secondary">Saved services (0)</button><button id="finder-clear" type="button" class="finder-secondary" hidden>Clear saved services</button></div></form><p class="finder-status" role="status"></p><div class="finder-results"><div class="finder-skeleton" aria-hidden="true" hidden></div><ul class="finder-list" aria-label="Service results"></ul></div><a class="textlink finder-fallback" href="/services/index.html">Browse all services</a><dialog id="finder-clear-dialog" class="finder-dialog" aria-labelledby="finder-clear-title" aria-describedby="finder-clear-note"><h3 id="finder-clear-title">Clear your saved services?</h3><p id="finder-clear-note">This only clears this browser’s shortlist. You can save services again.</p><div class="finder-dialog-actions"><button class="finder-secondary" id="finder-clear-cancel" type="button">Keep saved</button><button class="finder-secondary" id="finder-clear-confirm" type="button">Clear all</button><button class="finder-secondary" id="finder-clear-hold" type="button" aria-describedby="finder-hold-hint">Hold to clear</button></div><p id="finder-hold-hint">Optional: hold for one second, or use Clear all.</p></dialog></div></details>`;
const eyebrow=(t)=>`<p class="eyebrow">${t}</p>`;
const link=(u,t)=>`<a class="textlink" href="${esc(u)}">${esc(t)}</a>`;
const card=(s)=>`<article class="service"><p class="tag">${esc(s.tag)}</p><h3>${esc(s.title)}</h3><p>${esc(s.intro)}</p>${link('/services/'+s.slug+'/index.html','Explore service')}</article>`;
const end=`<section class="wrap band"><div>${eyebrow('Project enquiries')}<h2>Start with the workflow.</h2><p>Tell us what you want to change, what it needs to connect to and what a useful first release would look like.</p></div><a class="cta" href="/contact/index.html">Discuss your project</a></section>`;
const workcards=()=>(model.work??defaults.work).map(w=>`<article class="proof"><h3>${esc(w.title)}</h3><p>${esc(w.description)}</p>${w.url?link(w.url,'View project reference'):''}</article>`).join('');
const workReel=(id)=>{
 const count=(model.work??defaults.work).length;
 if(count===0)return '<p class="work-empty" data-work-empty>Project references will be added when ready. '+link('/contact/index.html','Discuss your project')+'.</p>';
 return '<div class="work-reel" data-reel role="group" aria-label="Work references"><div class="proofs reel-track" data-reel-track id="'+id+'">'+workcards()+'</div>'+(count>1?'<div class="reel-controls" data-reel-controls hidden><button type="button" class="glass-tool reel-arrow" data-reel-prev aria-label="Previous work reference" aria-controls="'+id+'"><span aria-hidden="true">‹</span></button><div class="reel-pagination" role="group" aria-label="Work reference pages">'+Array.from({length:count},(_,i)=>'<button type="button" class="reel-dot" data-reel-page="'+i+'" aria-label="Work reference '+(i+1)+' of '+count+'" aria-controls="'+id+'"><span aria-hidden="true"></span></button>').join('')+'</div><button type="button" class="glass-tool reel-arrow" data-reel-next aria-label="Next work reference" aria-controls="'+id+'"><span aria-hidden="true">›</span></button><p class="reel-status" data-reel-status aria-live="polite"></p></div>':'')+'</div>';
};
function write(route, realRoute,title,desc,html){const dest=path.join(out,route);fs.mkdirSync(path.dirname(dest),{recursive:true});
 if(realRoute==='/') {
   const arr=html.split('<!--section:');
   const sections=new Map(arr.slice(1).map(x=>{const i=x.indexOf('-->');return [x.slice(0,i),x.slice(i+3)];}));
   const chapters=model.sections.filter(x=>x.enabled).map(x=>{
     if(x.id==='testimonials') return model.testimonials.length?'<section class="wrap section"><h2>'+esc(x.title)+'</h2><div class="proofs">'+model.testimonials.map(t=>'<figure class="proof"><blockquote>'+esc(t.quote)+'</blockquote><figcaption>'+esc(t.name)+(t.role?' · '+esc(t.role):'')+'</figcaption></figure>').join('')+'</div></section>':'';
     if(x.id==='comments')return apiOrigin?'<section class="wrap section" id="public-comments" hidden><h2>'+esc(x.title)+'</h2><div id="approved-comments"></div></section>':'';
     if(x.id==='approach'&&model.approach?.length===0)return '';
     if(sections.has(x.id))return sections.get(x.id).replace(/<h2>[^<]+<[/]h2>/,'<h2>'+esc(x.title)+'</h2>');
     return x.body?'<section class="wrap section"><h2>'+esc(x.title)+'</h2><p>'+esc(x.body)+'</p></section>':'';
   }).filter(Boolean);
   html=arr[0]+chapters.map((section,i)=>chapterGraphic(i)+section).join('')+chapterGraphic(chapters.length)+end;
 }
 fs.writeFileSync(dest,layout(title+' | Vedzora',desc,realRoute,html));}
write('index.html','/','Android, commerce and workflow software','Independent studio for Android development, commerce integrations, and workflow automation.',`<section class="hero"><div class="wrap hero-grid"><div class="hero-copy">${eyebrow('Independent software studio')}<h1 class="hero-title">${words(model.hero.title)} <em>${words(model.hero.accent)}</em></h1><p class="lede">${esc(model.hero.description)}</p><div class="actions"><a class="cta" href="/contact/index.html">Discuss a project <span class="magnetic-mark" aria-hidden="true">↗</span></a>${link(hasApproach?'/index.html#approach':'/services/index.html',hasApproach?'Explore our approach':'Explore services')}</div></div><div class="stage"><div class="circuit-viewport">${techArt}</div><div class="stage-caption"><span>DESIGN · BUILD · VERIFY</span><span>NOIDA, INDIA</span></div></div></div></section>
<!--section:services--><section class="wrap section home-services"><div class="section-head"><div>${eyebrow('Capabilities')}<h2>Three ways we can help.</h2></div><p>New products, better mobile experiences and cleaner handoffs between the systems you already use.</p></div>${finder}<div class="services">${currentServices.map(card).join('')}</div></section>
<!--section:experience--><section class="feature"><div class="wrap section"><div class="section-head"><div>${eyebrow('Portfolio')}<h2>Relevant work</h2></div><p>Vedzora project references and delivered work.</p></div>${workReel('home-references')}</div></section>
<!--section:approach--><section class="wrap section" id="approach"><div class="section-head"><div>${eyebrow('Delivery approach')}<h2>A clear path to release.</h2></div><p>No big handoff at the end. Agree on the workflow, review a working example, and check the tricky cases before release.</p></div><ol class="steps">${(model.approach??defaults.approach).map(v=>`<li><h3>${esc(v.title)}</h3><p>${esc(v.description)}</p></li>`).join('')}</ol></section>`);
write('services/index.html','/services/','Engineering services','Explore native Android development, commerce integrations and practical automation.',`<section class="wrap sub">${eyebrow('Capabilities')}<h1>What we can build.</h1><p class="lede">Choose the kind of work that fits your project. We can start with one workflow rather than a full rebuild.</p></section><section class="wrap services section compact">${currentServices.map(card).join('')}</section>${end}`);
for (const s of currentServices) write('services/'+s.slug+'/index.html','/services/'+s.slug+'/',s.title,s.intro,`<section class="wrap sub"><nav class="crumb" aria-label="Breadcrumb">${link('/services/index.html','Services')}<span aria-hidden="true">/</span><span aria-current="page">${esc(s.tag)}</span></nav>${eyebrow(esc(s.tag))}<h1>${esc(s.title)}</h1><p class="lede">${esc(s.intro)}</p><p class="stack">${s.tools}</p></section><section class="wrap section compact"><h2>What we can deliver</h2><div class="services detail">${s.items.map(i=>`<article class="service"><h3>${i[0]}</h3><p>${i[1]}</p></article>`).join('')}</div></section>${end}`);
write('work/index.html','/work/','Relevant work','Vedzora project references and delivered work.',`<section class="wrap sub">${eyebrow('Selected work')}<h1>Relevant work.</h1><p class="lede">Project references and delivered work from Vedzora.</p></section><section class="wrap section compact">${workReel('work-references')}</section>${end}`);
write('blog/index.html','/blog/','Engineering blog','Script walkthroughs and practical engineering notes from Vedzora.',blogEnabled?communityListing:`<section class="wrap sub">${eyebrow('Vedzora blog')}<h1>Engineering notes.</h1><p class="lede">Script walkthroughs: what each script does, when to use it and what to check before running it.</p></section><section class="wrap section compact"><h2>No articles published yet</h2><p class="lede">In the meantime, explore ${link('/services/index.html','Vedzora’s engineering services')}.</p></section>`);
if(blogEnabled)write('blog/author/index.html','/blog/author/','Author workspace','Private author workspace for Vedzora engineering notes.',communityAuthor);
write('contact/index.html','/contact/','Discuss a project','Contact Vedzora about Android apps, commerce integrations or workflow software.',`<section class="wrap sub contact"><div>${eyebrow('Project enquiries')}<h1>${esc(model.contactTitle)}</h1><p class="lede">A short outline is enough. Mention the people using it, what needs to change and what a useful first version would do.</p><p>Prefer to email directly?</p>${link('mailto:'+email,email)}</div><div class="inquiry"><h2>Prepare a brief</h2><p class="small">This prepares a draft in your mail app. Nothing is sent until you choose Send there.</p><form id="project-form"><label for="service">What do you need?</label><select id="service" name="service"><option>Android app development</option><option>Commerce integrations</option><option>Workflow automation</option><option>Something else</option></select><label for="overview">Project outline <span>(optional)</span></label><textarea id="overview" name="overview" maxlength="1000" rows="5" placeholder="What should the first version do?"></textarea><p class="small caution">Don’t include passwords, access keys or customer data.</p><button type="submit" class="cta" disabled>Open email draft</button><noscript><p>JavaScript is off. Use the direct email link instead.</p></noscript><p class="small" id="contact-status" role="status"></p></form></div></section>${config?`<section class="wrap band"><div><h2>Send an inquiry online</h2><p>Your inquiry is visible only to Vedzora staff.</p>${inbound("inquiry")}</div></section>`:""}${config&&model.sections.some(s=>s.id==="comments"&&s.enabled)?`<section class="wrap band"><div><h2>Leave a comment</h2><p>Your display name and comment may be published.</p>${inbound("comment")}</div></section>`:""}${config?`<section class="wrap band"><div><h2>Send an inquiry online</h2><p>Your inquiry is visible only to Vedzora staff.</p>${inbound('inquiry')}</div></section>`:""}${config&&model.sections.some(s=>s.id==="comments"&&s.enabled)?`<section class="wrap band"><div><h2>Leave a comment</h2><p>Your display name and comment may be published.</p>${inbound('comment')}</div></section>`:""}`);
fs.copyFileSync(path.join(root,'src/studio.css'),path.join(out,'studio.css'));
fs.copyFileSync(path.join(root,'src/studio.js'),path.join(out,'studio.js'));
if(blogEnabled) for(const f of ['community.css','blog-api.mjs','blog-ui.mjs','blog-format.mjs','editor.mjs','blog-photo.mjs','blog-auth-ui.mjs','blog-moderation.mjs']) fs.copyFileSync(path.join(root,'src',f),path.join(out,f));
fs.copyFileSync(path.join(root,'src/motion.js'),path.join(out,'motion.js'));
for(const f of ["service-finder.css","service-finder.mjs","pointer-motion.css","pointer-motion.js","liquid-glass.css","theme-init.js","design-shell.mjs","pet.css","pet.mjs"])fs.copyFileSync(path.join(root,'src',f),path.join(out,f));
fs.writeFileSync(path.join(out,'service-index.json'),JSON.stringify(currentServices.map(s=>({id:s.slug,title:s.title,description:s.intro,terms:[s.tag,s.tools].join(' '),path:'/services/'+s.slug+'/'}))));
fs.mkdirSync(path.join(out,'assets'),{recursive:true});
fs.rmSync(path.join(out,'assets','vedzora-mark.svg'),{force:true});
for(const f of fs.readdirSync(path.join(root,'src/assets')))fs.copyFileSync(path.join(root,'src/assets',f),path.join(out,'assets',f));
fs.writeFileSync(path.join(out,'robots.txt'),pub?'User-agent: *\nAllow: /\nSitemap: https://vedzora.com/sitemap.xml\n':'User-agent: *\nDisallow: /\n');
if(pub)fs.writeFileSync(path.join(out,'sitemap.xml'),'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['/','/services/','/work/','/contact/', ...services.map(s=>'/services/'+s.slug+'/')].map(r=>'<url><loc>'+base+r+'</loc></url>').join('')+'</urlset>');

// The default build and runtime published snapshots use the same managed renderer.
// VEDZORA_CONTENT_FILE and external legacy API builds retain the older format as compatibility.
if(!process.env.VEDZORA_CONTENT_FILE&&!apiOrigin){
 const defaultSite=initialSiteContent();
 const routes=['/','/services/','/work/','/contact/','/blog/',...defaultSite.services.map(s=>'/services/'+s.slug+'/'),...(blogEnabled?['/blog/author/']:[])];
 for(const route of routes){
  const rendered=renderManagedRoute(defaultSite,route,{production:pub,blogEnabled});
  const file=path.join(out,route.slice(1),'index.html');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,rendered.body);
 }
 fs.writeFileSync(path.join(out,'service-index.json'),renderManagedRoute(defaultSite,'/service-index.json',{production:pub,blogEnabled}).body);
 if(pub)fs.writeFileSync(path.join(out,'sitemap.xml'),renderManagedRoute(defaultSite,'/sitemap.xml',{production:pub,blogEnabled}).body);
}
const ownerAssets=path.join(out,'owner-assets');
fs.rmSync(ownerAssets,{recursive:true,force:true});
if(blogEnabled){
 fs.mkdirSync(ownerAssets,{recursive:true});
 for(const [source,target] of [['owner-dashboard.mjs','dashboard.mjs'],['owner-dashboard.css','dashboard.css'],['blog-moderation.mjs','blog-moderation.mjs'],['blog-api.mjs','blog-api.mjs'],['blog-format.mjs','blog-format.mjs']])
  fs.copyFileSync(path.join(root,'src',source),path.join(ownerAssets,target));
}

let headers=fs.readFileSync(path.join(root,'src/_headers'),'utf8');
if(apiOrigin)headers=headers.replace("connect-src 'self'","connect-src 'self' "+apiOrigin);
if(config)headers=headers.replace("script-src 'self'","script-src 'self' https://challenges.cloudflare.com").replace('form-action','frame-src https://challenges.cloudflare.com; form-action');
fs.writeFileSync(path.join(out,'_headers'),headers);
