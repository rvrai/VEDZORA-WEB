import {services} from './services.mjs';
export const defaults = {
 hero: {title:'Build software your team',accent:'can rely on.',description:'Vedzora builds native Android apps, commerce integrations and workflow tools. Start with a specific problem, a focused first release and a clear handover.'},
 sections: [
  {id:'services',title:'Three ways we can help.',enabled:true},
  {id:'experience',title:'Judge us by the work.',enabled:true},
  {id:'approach',title:'A clear path to release.',enabled:true},
  {id:'testimonials',title:'Testimonials',enabled:true},
  {id:'comments',title:'Comments',enabled:true}
 ],
 testimonials: [],
 services: services.map(s=>({slug:s.slug,label:s.tag,title:s.title,description:s.intro})),
 work: [
  {title:'Android workflows for field sales',description:'Prior employer work at Rupyz FinTech: beat planning, travel expenses, location hierarchy, customer management, dynamic forms and cart.',url:'https://rupyz.com/field-sales-management-software-fmcg-india/'},
  {title:'Parental controls on Android',description:'Prior TechAhead work on Kido Protect: accessibility-service functionality, screen and app monitoring, and time limits.',url:'https://play.google.com/store/apps/details?id=com.kidoprotect.app'},
  {title:'Photo grids for print',description:'Personal project: Print Studio, a browser tool for configurable photo slots and printable page layouts.',url:'https://rvrai.github.io/Print-Studio-Smart-Photo-Grid-AI-Print-Layout-Designer/'}
 ],
 approach: [
  {title:'Define it',description:'Set the first milestone, systems involved and acceptance criteria.'},
  {title:'Prove it',description:'Build a working flow and review failures, permissions and edge cases.'},
  {title:'Hand it over',description:'Deliver the source, setup notes and a clear list of what remains.'}
 ],
 contactTitle:'Tell us what you’re building.'
};
const text=(v,min=1,max=300)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
export function validateContent(v){
 if(!v || typeof v!=='object'||!v.hero||!text(v.hero.title,1,100)||!text(v.hero.accent,1,100)||!text(v.hero.description,1,520)||!text(v.contactTitle,1,140)||!Array.isArray(v.sections)||v.sections.length>20||!Array.isArray(v.testimonials)||v.testimonials.length>30) throw new Error('Content fields do not match the schema.');
 const ids=new Set();
 const sections=v.sections.map(s=>{
   if(!s||typeof s.id!=='string'||!/^[a-z][a-z0-9-]{0,35}$/.test(s.id)||ids.has(s.id)||!text(s.title,1,140)||typeof s.enabled!=='boolean'||(s.body!==undefined&&!text(s.body,1,900)))throw new Error('A section is invalid or duplicated.');
   ids.add(s.id);return {id:s.id,title:s.title.trim(),enabled:s.enabled,...(s.body?{body:s.body.trim()}: {})};
 });
 const testimonials=v.testimonials.map(t=>{
   if(!t||t.consent!==true||!text(t.name,1,90)||!text(t.quote,1,900)||!text(t.role??'',0,120))throw new Error('Testimonials need a real byline, quote and explicit permission.');
   return {name:t.name.trim(),quote:t.quote.trim(),role:(t.role??'').trim(),consent:true};
 });
 const clean={hero:{title:v.hero.title.trim(),accent:v.hero.accent.trim(),description:v.hero.description.trim()},sections,testimonials,contactTitle:v.contactTitle.trim()};
 for(const service of ['services','work','approach']) if(v[service]!==undefined){
   if(!Array.isArray(v[service])||v[service].length>30)throw new Error('Invalid list: '+service);
   clean[service]=v[service].map(q=>{
     const keys=service==='services'?['slug','label','title','description']:['title','description'];
     if(!q||!keys.every(k=>text(q[k],1,k==='description'?800:140))) throw new Error('Invalid entry: '+service);
     if(service==='services'&&!['android','commerce','automation'].includes(q.slug))throw new Error('Unknown service slug.');
     if(q.url!==undefined&&(!text(q.url,1,500)||!q.url.startsWith('https://')))throw new Error('Only HTTPS reference URLs are allowed.');
     return Object.fromEntries([...keys,'url'].filter(k=>q[k]!==undefined).map(k=>[k,q[k].trim()]));
   });
 }
 return clean;
}
export const html=(v)=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
