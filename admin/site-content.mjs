import {defaults as base} from '../content.mjs';
import {services as initialServices} from '../services.mjs';

// Schema is shared by validation and the owner editor, not a source of executable markup.
const str=(label,max=160,required=true)=>({type:'text',label,max,required});
const long=(label,max=900,required=true)=>({...str(label,max,required),type:'textarea'});
const url=(label,required=false)=>({type:'url',label,max:500,required});
const flag=(label)=>({type:'boolean',label});
const object=(fields)=>({type:'object',fields});
const list=(label,item,max=30)=>({type:'list',label,item,max});
const seo=()=>object({title:str('SEO page title',100),description:long('SEO description',320)});
const intro=()=>object({eyebrow:str('Eyebrow',80),heading:str('Heading',140),description:long('Introductory copy',520),seo:seo()});
const section=object({id:{type:'slug',label:'Section ID',required:true,max:36},title:str('Section heading',140),eyebrow:str('Eyebrow',80,false),description:long('Introductory copy',520,false),body:long('Custom section body',900,false),enabled:flag('Visible on website')});
const item=object({title:str('Title',140),description:long('Description',800)});
export const schema=Object.freeze({
 hero:object({title:str('Main heading',100),accent:str('Accented heading',100),description:long('Hero description',520),eyebrow:str('Eyebrow',80),primary:str('Primary CTA',80),secondary:str('Approach CTA',80),fallback:str('Services CTA',80),caption:str('Visual caption',80),location:str('Location caption',80)}),
 sections:list('Homepage sections',section,20),
 services:list('Services',object({slug:{type:'slug',label:'URL slug',max:36,required:true},label:str('Label',80),title:str('Title',140),description:long('Introduction',800),tools:long('Technologies',400,false),detailHeading:str('Delivery section heading',140),items:list('Deliverables',item,24)}),20),
 work:list('Work references',object({...item.fields,url:url('Public project URL')})),
 approach:list('Delivery steps',item),
 testimonials:list('Testimonials',object({name:str('Real byline',90),role:str('Role / organization',120,false),quote:long('Quote',900),consent:flag('Permission to publish obtained')})),
 pages:object({home:seo(),services:intro(),work:intro(),contact:intro(),blog:intro()}),
 contact:object({email:{type:'email',label:'Contact email',required:true,max:150},emailPrompt:str('Email prompt',140),briefTitle:str('Brief form heading',140),briefDescription:long('Email draft explanation',520),projectPrompt:str('Project outline label',140),projectPlaceholder:str('Project outline placeholder',140),sendLabel:str('Email draft button label',100),sendHeading:str('Online inquiry heading',140),sendDescription:long('Online inquiry description',520),commentHeading:str('Public comment heading',140),commentDescription:long('Public comment description',520)}),
 cta:object({eyebrow:str('CTA eyebrow',80),title:str('CTA heading',140),description:long('CTA copy',520),button:str('CTA button label',80)}),
 footer:object({label:str('Studio footer text',160)})
});
export function initialSiteContent(){
 const sectionMeta={
  services:{eyebrow:'Capabilities',description:'New products, better mobile experiences and cleaner handoffs between the systems you already use.'},
  experience:{eyebrow:'Portfolio',description:'Vedzora project references and delivered work.'},
  approach:{eyebrow:'Delivery approach',description:'No big handoff at the end. Agree on the workflow, review a working example, and check the tricky cases before release.'},
  testimonials:{eyebrow:'',description:''},comments:{eyebrow:'',description:''}
 };
 return validateSiteContent({
  hero:{...base.hero,eyebrow:'Independent software studio',primary:'Discuss a project',secondary:'Explore our approach',fallback:'Explore services',caption:'DESIGN · BUILD · VERIFY',location:'NOIDA, INDIA'},
  sections:[
   {id:'hero',title:'Hero',eyebrow:'',description:'',body:'',enabled:true},
   ...base.sections.map(s=>({...s,...sectionMeta[s.id],body:''})),
   {id:'cta',title:'Project enquiries',eyebrow:'',description:'',body:'',enabled:true}
  ],
  services:initialServices.map(s=>({slug:s.slug,label:s.tag,title:s.title,description:s.intro,tools:s.tools,detailHeading:'What we can deliver',items:s.items.map(([title,description])=>({title,description}))})),
  work:(base.work??[]).map(w=>({...w,url:w.url??''})),approach:base.approach,testimonials:base.testimonials,
  pages:{
   home:{title:'Android, commerce and workflow software',description:'Independent studio for Android development, commerce integrations, and workflow automation.'},
   services:{eyebrow:'Capabilities',heading:'What we can build.',description:'Choose the kind of work that fits your project. We can start with one workflow rather than a full rebuild.',seo:{title:'Engineering services',description:'Explore native Android development, commerce integrations and practical automation.'}},
   work:{eyebrow:'Selected work',heading:'Relevant work.',description:'Project references and delivered work from Vedzora.',seo:{title:'Relevant work',description:'Vedzora project references and delivered work.'}},
   contact:{eyebrow:'Project enquiries',heading:base.contactTitle,description:'A short outline is enough. Mention the people using it, what needs to change and what a useful first version would do.',seo:{title:'Discuss a project',description:'Contact Vedzora about Android apps, commerce integrations or workflow software.'}},
   blog:{eyebrow:'Vedzora blog',heading:'Engineering notes.',description:'Script walkthroughs: what each script does, when to use it and what to check before running it.',seo:{title:'Engineering blog',description:'Script walkthroughs and practical engineering notes from Vedzora.'}}
  },
  contact:{email:'rvr@vedzora.com',emailPrompt:'Prefer to email directly?',briefTitle:'Prepare a brief',briefDescription:'This prepares a draft in your mail app. Nothing is sent until you choose Send there.',projectPrompt:'Project outline',projectPlaceholder:'What should the first version do?',sendLabel:'Open email draft',sendHeading:'Send an inquiry online',sendDescription:'Your inquiry is visible only to Vedzora staff.',commentHeading:'Leave a comment',commentDescription:'Your display name and comment may be published.'},
  cta:{eyebrow:'Project enquiries',title:'Start with the workflow.',description:'Tell us what you want to change, what it needs to connect to and what a useful first release would look like.',button:'Discuss your project'},
  footer:{label:'Independent software studio · Noida, India'}
 });
}
const cleanText=(v,d,path)=>{
 if(typeof v!=='string'||v.length>d.max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v))throw Error(path+' is invalid or too long.');
 const s=v.trim();if(d.required&&!s)throw Error(path+' is required.');
 if(d.type==='slug'&&!/^[a-z][a-z0-9-]{0,35}$/.test(s))throw Error(path+' needs a lowercase URL slug.');
 if(d.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))throw Error(path+' is not a valid email.');
 if(d.type==='url'&&s){let a;try{a=new URL(s)}catch{}if(!a||a.protocol!=='https:'||a.username||a.password)throw Error(path+' must be a public HTTPS URL.');}
 return s;
};
function normalize(v,d,path){
 if(d.type==='boolean'){if(typeof v!=='boolean')throw Error(path+' is required.');return v;}
 if(d.type==='object'){
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error(path+' is invalid.');
  return Object.fromEntries(Object.entries(d.fields).map(([k,f])=>[k,normalize(v[k],f,path+' / '+(f.label||k))]));
 }
 if(d.type==='list'){
  if(!Array.isArray(v)||v.length>d.max)throw Error(path+' exceeds the list limit.');
  return v.map((e,i)=>normalize(e,d.item,path+' '+(i+1)));
 }
 return cleanText(v,d,path);
}
function unique(items,k){if(new Set(items.map(x=>x[k])).size!==items.length)throw Error('Duplicate '+k+' is not allowed.');}
export function validateSiteContent(v){
 const model=normalize(v,object(schema),'Site');
 unique(model.sections,'id');unique(model.services,'slug');
 if(model.services.some(s=>['index','owner','api','auth'].includes(s.slug)))throw Error('Reserved service slug.');
 for(const t of model.testimonials)if(!t.consent)throw Error('Every testimonial requires permission to publish.');
 if(!model.sections.some(s=>s.enabled&&s.id==='hero')&&!model.sections.some(s=>s.enabled&&s.body.trim()))throw Error('Keep a visible hero or custom text section for the home page.');
 for(const s of model.sections)if(!['hero','services','experience','approach','testimonials','comments','cta'].includes(s.id)&&s.enabled&&!s.body)throw Error('Visible custom sections require body text.');
 if(JSON.stringify(model).length>80000)throw Error('Content is too large. Reduce the number or length of entries.');
 return model;
}
