// Public, reviewed feed only. Stable identities survive headline corrections.
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,unlink,lstat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {displaySource,newsAnchor,selectNews} from '../js/news-model.js';
import {briefs} from './theme-current.mjs';
import {renderBriefing} from './theme-pages.mjs';

export const origin='https://usefulaiwerks.com';
export const fixedPages=['/','/news.html','/themes.html','/perspectives.html','/three-windows-ai-safety.html','/two-financing-paths.html','/the-view-from-inside-the-declaration.html','/closed-by-declaration.html'];
export const disclosure="Disclosure: this article includes editorial contributions produced with Anthropic's Claude models.";
export const sha=value=>createHash('sha256').update(value).digest('hex');
export const fingerprint=item=>sha(JSON.stringify([item.title,item.summary,item.whyItMatters||'',item.editorialNote||'']));
export const briefFingerprint=b=>sha(JSON.stringify(b));
export const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=escapeHTML;
const date=value=>new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
export function identity(item){
  if(!Number.isSafeInteger(item.digestItemId)||item.digestItemId<1||!dayPattern.test(item.digestDate)||new Date(item.digestDate+'T12:00:00Z').toISOString().slice(0,10)!==item.digestDate)throw Error('Invalid discovery identity');
  return item.digestDate+':'+item.digestItemId;
}
export function generatedPage(path){return /^news\/\d{4}-\d{2}-\d{2}(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?\.html$/.test(path)||/^themes\/[a-z0-9]+(?:-[a-z0-9]+)*\.html$/.test(path);}
export function generatedArtifact(path){return generatedPage(path)||['sitemap.xml','js/analytics-pages.js'].includes(path);}
function slug(title){return title.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,88).replace(/-$/,'')||'story';}
export function storyPaths(items,previous={}){
  const paths={...previous},current=new Set();
  for(const [id,path] of Object.entries(paths))if(!/^\d{4}-\d{2}-\d{2}:\d+$/.test(id)||!generatedPage(path)||!path.startsWith('news/'+id.slice(0,10)+'/'))throw Error('Invalid saved story path');
  for(const item of items){const id=identity(item);if(current.has(id))throw Error('Duplicate discovery identity');current.add(id);paths[id]??=`news/${item.digestDate}/${slug(item.title)}-${item.digestItemId}.html`;}
  if(new Set(Object.values(paths)).size!==Object.keys(paths).length)throw Error('Duplicate discovery path');
  return paths;
}
function sourceURL(raw){const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password)throw Error('Unsafe discovery source');return e(u.href);}
export function firstSentence(text){return [...new Intl.Segmenter('en',{granularity:'sentence'}).segment(String(text).trim())][0]?.segment.trim()||'';}
// Prefer complete clauses. A word-boundary ellipsis is the final fallback;
// never end inside a quotation, number, URL or abbreviation.
export function excerpt(raw,limit=155){
  const text=String(raw).replace(/\s+/g,' ').trim();if(text.length<=limit)return text;
  const balanced=s=>(s.match(/"/g)||[]).length%2===0&&(s.match(/“/g)||[]).length===(s.match(/”/g)||[]).length;
  const candidates=[...text.matchAll(/[;,](?=\s)|\s+/g)].map(m=>m.index).filter(n=>n<=limit-1&&n>0).reverse();
  const clauses=candidates.filter(n=>/[;,]/.test(text[n]));
  for(const n of [...clauses,...candidates]){const part=text.slice(0,n).trim().replace(/[;,]$/,'');if(balanced(part)&&!/(?:https?:\S*|\$?\d[\d.,]*|\b[A-Z]\.)$/.test(part))return part+'…';}
  // Extremely long first token/quotation: use no invented snippet.
  return '';
}
export function storyDescription(item,override){const approved=override?.seoDescription;if(typeof approved==='string'&&approved.length>0&&approved.length<=155)return approved;const first=firstSentence(item.summary);return first.length<=155?first:excerpt(first);}
function titleText(text){return text.length<=44?text+' | Useful AI Werks':text;}
function rootLinks(html){return html.replace(/(href|src)="(?![a-z]+:|\/|#)([^"?]+)([^"]*)"/gi,(_,attr,path,tail)=>`${attr}="/${path.replace(/^\.\//,'')}${tail}"`);}
const header='<a class="skip-link" href="#main">Skip to content</a><header class="site-header"><a class="brand" href="/">USEFUL AI <span>WERKS</span></a><nav aria-label="Main navigation"><a href="/news.html">AI Digest</a><a href="/themes.html">Developing stories</a><a href="/perspectives.html">Perspectives</a><a href="/#team">Team</a><a href="/#contact">Work with Chris</a></nav></header>';
const footer='<footer class="discovery-footer"><p>Useful AI Werks · Morrow AI Consulting LLC · Seattle, WA</p><p><a href="/feed.xml">Follow with RSS</a> · <a href="mailto:hello@usefulaiwerks.com">Contact Chris</a></p><p>We use Umami to count page visits, referring sites, and selected link and filter actions. <a href="?analytics=off" data-analytics-opt-out>Turn off analytics for this tab.</a></p></footer>';
function page({path,title,description,body,type='website',structured,theme=false,preview=false}){
  const canonical=origin+'/'+path;
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin">
<title>${e(title)}</title><meta name="description" content="${e(description)}"><link rel="canonical" href="${e(canonical)}">
<meta property="og:site_name" content="Useful AI Werks"><meta property="og:type" content="${type}"><meta property="og:url" content="${e(canonical)}"><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(description)}"><meta property="og:image" content="${origin}/images/discovery-share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Useful AI Werks — What’s changing. Why it matters."><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${e(title)}"><meta name="twitter:description" content="${e(description)}"><meta name="twitter:image" content="${origin}/images/discovery-share.png">
<link rel="alternate" type="application/rss+xml" title="Useful AI Werks — AI Digest" href="/feed.xml"><link rel="stylesheet" href="/css/news-first.css"><link rel="stylesheet" href="/css/discovery.css">${preview?'<meta name="robots" content="noindex,nofollow">':''}
<script type="application/ld+json">${JSON.stringify(structured).replace(/</g,'\\u003c')}</script></head><body class="news-first discovery-page${theme?' theme-page':''}">${header}<main id="main" tabindex="-1">${body}</main>${footer}<script defer src="/js/analytics-pages.js"></script><script defer src="/js/analytics.js?v=20261212"></script>${theme?'<script type="module" src="/js/brief-audio.js?v=20261010"></script>':''}</body></html>\n`;
}
function storyBody(item,path,paths,all,override){
  const note=item.editorialNote||'';
  const extraDisclosure=override?.disclosure===true&&!note.includes(disclosure)?`<p class="small-note">${e(disclosure)}</p>`:'';
  const themeLinks=(item.themes||[]).filter(t=>briefs.some(b=>b.id===t.id)).map(t=>`<a href="/themes/${e(t.id)}.html">${e(t.name)}</a>`).join(' · ');
  const siblings=all.filter(i=>i.digestDate===item.digestDate&&identity(i)!==identity(item));
  return `<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/news.html">AI Digest</a> / <a href="/news/${item.digestDate}.html">${date(item.digestDate)} edition</a></nav><article class="story-content blog-content" data-digest-item-id="${item.digestItemId}"><header><p class="kicker">${e(displaySource(item.source))} · Edition <time datetime="${item.digestDate}">${date(item.digestDate)}</time></p><h1>${e(item.title)}</h1></header><p class="news-summary">${e(item.summary)}</p>${item.whyItMatters?`<h2>Why it matters</h2><p class="news-why">${e(item.whyItMatters)}</p>`:''}${note?`<p class="small-note">${e(note)}</p>`:''}${extraDisclosure}${item.linkKind==='newsletter'?'<p>From newsletters. Subscription links below.</p>':`<p class="source-link"><a href="${sourceURL(item.url)}" target="_blank" rel="noopener noreferrer">Read the original reporting at ${e(displaySource(item.source))} ↗</a></p>`}${(item.newsletters||[]).map(n=>`<p>${e(n.name)} · <a href="${sourceURL(n.signupUrl)}" target="_blank" rel="noopener noreferrer">Subscribe ↗</a></p>`).join('')}${themeLinks?`<aside class="story-themes"><h2>Follow the bigger story</h2><p>${themeLinks}</p></aside>`:''}</article>${siblings.length?`<section class="more-stories"><h2>More from this edition</h2><ul>${siblings.map(i=>`<li><a href="/${paths[identity(i)]}">${e(i.title)}</a></li>`).join('')}</ul></section>`:''}<p><a href="/news.html#${e(newsAnchor(item))}">View this story in the full digest</a></p>`;
}
export function makeDiscovery(feed,{previous={},editorial={},audioManifest,preview=false,buildDate=new Date().toISOString().slice(0,10)}={}){
  if(feed.version!==1||!feed.items.length||feed.items.some(i=>i.reviewed!==true))throw Error('Discovery requires reviewed public feed');
  if(!dayPattern.test(buildDate))throw Error('Invalid build date');
  if(previous.version!==undefined&&previous.version!==1)throw Error('Unknown discovery manifest');
  if(editorial.version!==undefined&&editorial.version!==1)throw Error('Unknown discovery editorial version');
  for(const [path,value] of Object.entries(previous.files||{}))if(!generatedArtifact(path)||!value||!/^[a-f0-9]{64}$/.test(value.sha256)||(generatedPage(path)&&!dayPattern.test(value.lastmod)))throw Error('Invalid previous discovery artifact');
  const items=selectNews(feed.items),paths=storyPaths(items,previous.stories),artifacts={};
  const publisher={'@type':'Organization',name:'Useful AI Werks',url:origin};
  for(const item of items){
    const candidate=editorial.stories?.[identity(item)];
    const override=candidate?.fingerprint===fingerprint(item)?candidate:undefined;
    if(override?.seoDescription&&(override.seoDescription.length>155||typeof override.seoDescription!=='string'))throw Error('Invalid approved description');
    const path=paths[identity(item)],title=titleText(override?.seoTitle||item.title),description=storyDescription(item,override);
    artifacts[path]=page({path,title,description,body:storyBody(item,path,paths,items,override),type:'article',preview,structured:{'@context':'https://schema.org','@type':'NewsArticle',headline:item.title,description,url:origin+'/'+path,mainEntityOfPage:origin+'/'+path,publisher,isBasedOn:item.url,image:origin+'/images/discovery-share.png'}});
  }
  const editions=[...new Set(items.map(i=>i.digestDate))].sort().reverse();
  for(const [idx,day] of editions.entries()){
    const entries=items.filter(i=>i.digestDate===day),path=`news/${day}.html`;
    const lead=Object.prototype.hasOwnProperty.call(feed.editionLeads||{},day)?feed.editionLeads[day]:undefined;
    const leadIndex=Number.isSafeInteger(lead)&&lead>0?entries.findIndex(i=>i.digestItemId===lead):-1;
    if(leadIndex>0)entries.unshift(...entries.splice(leadIndex,1));
    const title=`AI news, ${date(day)}: ${excerpt(entries[0].title,68)}`;
    const description=entries.slice(0,3).map(i=>excerpt(i.title,49)).join('; ').slice(0,155);
    const coverage=feed.editionCoverage?.[day];
    const coverageNote=coverage?.healthy===false?`<p class="small-note edition-coverage"><strong>Partial edition:</strong> ${e(coverage.count)} stories from ${e(coverage.sourceCount)} source publishers. Target: ${e(coverage.targetMin)}–${e(coverage.targetMax)} stories from at least ${e(coverage.minSources)} publishers.</p>`:'';
    const body=`<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/news.html">AI Digest</a> / Editions</nav><header class="edition-intro"><p class="kicker">The reading list · ${entries.length} stories</p><h1>AI news<br><time datetime="${day}">${date(day)}</time></h1><p>Summaries, context and links to the original reporting.</p>${coverageNote}</header><ol class="edition-stories">${entries.map(i=>`<li><article><p class="kicker">${e(displaySource(i.source))}</p><h2><a href="/${paths[identity(i)]}">${e(i.title)}</a></h2><p>${e(i.summary)}</p><a href="/${paths[identity(i)]}">Read this story →</a></article></li>`).join('')}</ol><nav class="edition-navigation" aria-label="Other editions">${editions[idx+1]?`<a href="/news/${editions[idx+1]}.html">← ${date(editions[idx+1])}</a>`:''}${editions[idx-1]?`<a href="/news/${editions[idx-1]}.html">${date(editions[idx-1])} →</a>`:''}</nav>`;
    artifacts[path]=page({path,title,description,body,preview,structured:{'@context':'https://schema.org','@type':'CollectionPage',name:title,description,url:origin+'/'+path,mainEntity:{'@type':'ItemList',itemListElement:entries.map((i,n)=>({'@type':'ListItem',position:n+1,url:origin+'/'+paths[identity(i)],name:i.title}))}}});
  }
  for(const b of briefs){
    const candidate=editorial.themes?.[b.id],override=candidate?.fingerprint===briefFingerprint(b)?candidate:undefined;
    const path=`themes/${b.id}.html`,title=titleText(override?.seoTitle||b.title),description=override?.seoDescription||excerpt(b.summary);
    let body=rootLinks(renderBriefing(b,feed,{audioManifest})).replace(`<h2 id="${b.id}-title">`,`<h1 id="${b.id}-title">`).replace(e(b.title)+'</h2>',e(b.title)+'</h1>');
    body=`<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/themes.html">Developing stories</a> / ${e(b.label)}</nav>`+body;
    artifacts[path]=page({path,title,description,body,theme:true,type:'article',preview,structured:{'@context':'https://schema.org','@type':'Article',headline:b.title,description,url:origin+'/'+path,publisher,image:origin+'/images/discovery-share.png'}});
  }
  const pages=Object.keys(artifacts).sort(),records={};
  for(const path of pages){const hash=sha(artifacts[path]);records[path]={sha256:hash,lastmod:previous.files?.[path]?.sha256===hash?previous.files[path].lastmod:buildDate};}
  artifacts['sitemap.xml']=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${fixedPages.map(p=>`<url><loc>${origin}${p}</loc></url>`).join('\n')}\n${pages.map(p=>`<url><loc>${origin}/${p}</loc><lastmod>${records[p].lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  artifacts['js/analytics-pages.js']='/* Generated public paths only; query strings and fragments are never collected. */\nwindow.usefulAIPublicPages=Object.freeze('+JSON.stringify(pages.map(p=>'/'+p))+');\n';
  for(const path of ['sitemap.xml','js/analytics-pages.js'])records[path]={sha256:sha(artifacts[path])};
  const manifest={version:1,site:origin,stories:paths,counts:{stories:items.length,editions:editions.length,themes:briefs.length,sitemap:fixedPages.length+pages.length},files:records};
  return {artifacts,manifest,paths};
}
export async function writeDiscovery(root,result,previous={}){
  const base=root instanceof URL?fileURLToPath(root):root;
  const removed=Object.keys(previous.files||{}).filter(p=>!(p in result.artifacts));
  for(const p of [...Object.keys(result.artifacts),...removed])if(!generatedArtifact(p))throw Error('Unsafe generated artifact path');
  // Refuse symlinks on any generated output path; cleanup owns only the manifest.
  for(const p of [...Object.keys(result.artifacts),...removed,'data/discovery-manifest.json']){
    const parts=p.split('/');let current=base;
    for(const part of parts){current=join(current,part);try{if((await lstat(current)).isSymbolicLink())throw Error('Symlink in discovery output');}catch(err){if(err.code!=='ENOENT')throw err;}}
  }
  for(const [path,bytes] of Object.entries(result.artifacts)){await mkdir(join(base,dirname(path)),{recursive:true});await writeFile(join(base,path),bytes);}
  for(const path of removed)try{await unlink(join(base,path));}catch(err){if(err.code!=='ENOENT')throw err;}
  await mkdir(join(base,'data'),{recursive:true});await writeFile(join(base,'data/discovery-manifest.json'),JSON.stringify(result.manifest,null,2)+'\n');
}
export async function readOptionalJSON(root,path){try{return JSON.parse(await readFile(new URL(path,root),'utf8'));}catch(err){if(err.code==='ENOENT')return {};throw err;}}
