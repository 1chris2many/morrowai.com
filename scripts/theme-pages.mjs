import {briefs} from './theme-current.mjs';
import {sourceHistory} from './theme-source-history.mjs';
import {asOf,lifecycle,day,distinct} from './theme-lifecycle.mjs';
import {readFileSync} from 'node:fs';
import {narration,audioEntry,durationLabel} from './brief-audio.mjs';
const e=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=value=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
const developmentDate=d=>(d.dateKind==='source-review'?'Source checked ':'')+date(d.date);
function external(raw){const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password)throw Error('Unsafe briefing source');return e(u.href);}
export function related(feed,id,history=sourceHistory){
  const brief=briefs.find(b=>b.id===id);
  const developments=[...(brief?.developments||[]),...(history[id]?.developments||[])];
  // This archived briefing is about false AI contributors and labelling, not every policy story.
  const scopedIds=id==='ai-regulation'?new Set(developments.map(d=>d.id)):null;
  return distinct(feed.items.filter(i=>i.reviewed===true&&(
    (i.themes?.some(t=>t.id===id)&&(!scopedIds||scopedIds.has(i.digestItemId)))||
    developments.some(d=>d.id===i.digestItemId&&d.url===i.url&&typeof d.relation==='string'&&d.relation.length>=30)
  )).sort((a,b)=>b.digestDate.localeCompare(a.digestDate)||a.title.localeCompare(b.title)));
}
export function validateSourceHistory(feed,history=sourceHistory){
  for(const [id,b] of Object.entries(history)){
    if(!/^[-a-z0-9]+$/.test(id)||!briefs.some(b=>b.id===id))throw Error('Invalid source history identity');
    day(b.reviewedAt);
    const ids=new Set();
    for(const d of b.developments){
      if(!Number.isSafeInteger(d.id)||d.id<1||ids.has(d.id))throw Error('Invalid or duplicate history source');ids.add(d.id);
      if(!['title','text','source'].every(k=>typeof d[k]==='string'&&d[k].length))throw Error('Incomplete history source');
      external(d.url);external(d.feedUrl);
      if(d.primaryUrl!==undefined)external(d.primaryUrl);
      day(d.date);if(d.date>b.reviewedAt)throw Error('History review predates evidence');
      if(d.dateKind!==undefined&&d.dateKind!=='source-review')throw Error('Invalid history date kind');
      if(!feed.items.some(i=>i.digestItemId===d.id&&i.reviewed===true&&i.url===d.feedUrl&&(
        i.themes?.some(t=>t.id===id)||typeof d.relation==='string'&&d.relation.length>=30&&i.url===d.url
      )))throw Error(`History source ${d.id} missing, unreviewed or unrelated`);
    }
  }
}
function earlierCoverage(b,history){
  const earlier=(history[b.id]?.developments||[]).filter(d=>!b.developments.some(current=>current.id===d.id));
  if(!earlier.length)return '';
  return `<details class="brief-related brief-source-history"><summary>${earlier.length} earlier developments and sources</summary><p class="meta">Earlier coverage, retained with its original dates and sources.</p><ol class="brief-timeline">${[...earlier].sort((x,y)=>x.date.localeCompare(y.date)).map(d=>`<li id="${b.id}-source-${d.id}"><time datetime="${d.date}">${developmentDate(d)}</time><h4>${e(d.title)}</h4><p>${e(d.text)}</p><a href="${external(d.url)}" target="_blank" rel="noopener noreferrer">${e(d.source)} <span aria-hidden="true">↗</span><span class="brief-sr-only"> (opens in a new tab)</span></a>${d.primaryUrl?` · <a href="${external(d.primaryUrl)}" target="_blank" rel="noopener noreferrer">Primary source<span class="brief-sr-only"> (opens in a new tab)</span></a>`:''}</li>`).join('')}</ol></details>`;
}
export function supportingSources(b,feed){
 const sources=b.relatedSources||[];
 if(!sources.length)return '';
 const seen=new Set();
 const links=sources.map(s=>{
  const url=external(s.url);
  if(seen.has(s.url))throw Error('Duplicate supporting source');seen.add(s.url);
  const card=feed.items.find(i=>i.reviewed===true&&i.url===s.url&&(s.id===undefined||i.digestItemId===s.id));
  if(s.id!==undefined&&!card)throw Error('Supporting source ID or URL is not an exact reviewed feed match');
  const label=s.label||card?.title;
  if(typeof label!=='string'||!label.trim())throw Error('Supporting source needs a reader-facing label');
  return '<li><a href="'+url+'" target="_blank" rel="noopener noreferrer">'+e(label)+'<span class="brief-sr-only"> (opens in a new tab)</span></a></li>';
 });
 return '<aside class="brief-supporting-sources" aria-label="Supporting sources"><h3>Supporting sources</h3><ul>'+links.join('')+'</ul></aside>';
}
export function validateBriefs(feed,content=briefs){
  const ids=new Set();
  for(const b of content){
    if(ids.has(b.id)||!/^[-a-z0-9]+$/.test(b.id))throw Error('Invalid briefing identity');ids.add(b.id);
    day(b.reviewedAt);lifecycle(b,asOf(feed));supportingSources(b,feed);
    if(!b.author||b.developments.length<2||b.visual.length!==3)throw Error('Incomplete briefing');
    if(typeof b.timelineIntro!=='string'||b.timelineIntro.length<60)throw Error('Missing timeline context');
    if(b.metric&&(!b.metric.value||!b.metric.label||!b.metric.context||!b.developments.some(d=>d.id===b.metric.sourceId)))throw Error('Metric needs a briefing source and context');
    for(const d of b.developments){
      external(d.url);
      if(d.primaryUrl!==undefined)external(d.primaryUrl);
      day(d.date);if(d.date>b.reviewedAt)throw Error('Briefing review predates evidence');
      if(d.dateKind!==undefined&&d.dateKind!=='source-review')throw Error('Invalid development date kind');
      if(!feed.items.some(i=>i.digestItemId===d.id&&i.reviewed===true&&(i.themes?.some(t=>t.id===b.id)||typeof d.relation==='string'&&d.relation.length>=30&&i.url===d.url)))throw Error(`Briefing source ${d.id} missing, unreviewed or unrelated`);
    }
  }
  for(const b of content)if(lifecycle(b,asOf(feed)).status!=='archived'&&b.developments.some(d=>typeof d.why!=='string'||d.why.length<30))throw Error(`Briefing ${b.id} needs a reader-facing why on every development; see scripts/BRIEFINGS.md`);
}
function visual(b){return `<figure class="brief-map"><figcaption>${e(b.visualTitle)}</figcaption><ul>${b.visual.map(([title,detail],i)=>`<li><span class="map-number" aria-hidden="true">0${i+1}</span><strong>${e(title)}</strong><span>${e(detail)}</span></li>`).join('')}</ul></figure>`;}
function metric(b){if(!b.metric)return '';const m=b.metric,d=b.developments.find(d=>d.id===m.sourceId);return `<aside class="brief-metric" aria-label="A number in context"><strong>${e(m.value)}</strong><h3>${e(m.label)}</h3><p>${e(m.context)}</p><a href="#${b.id}-source-${d.id}">${e(d.source)} · ${date(d.date)} →</a></aside>`;}
function readAudio(){try{return JSON.parse(readFileSync(new URL('../audio/briefs/manifest.json',import.meta.url),'utf8'));}catch{return {};}}
function listen(b,manifest){const a=audioEntry(b,manifest);if(!a)return '<p class="meta">Narration is being updated. The complete briefing is below.</p>';return `<div class="brief-listen" data-brief-audio="${b.id}" data-audio-hash="${a.hash}" data-duration="${a.duration}"><div class="listen-heading"><strong id="${b.id}-listen">Listen to this brief</strong><span>${durationLabel(a.duration)} · Synthetic voice</span></div><audio controls preload="none" src="${a.src}" aria-labelledby="${b.id}-listen">Your browser does not support audio playback.</audio><div class="audio-options" data-audio-options hidden><label>Speed <select aria-label="Playback speed for ${e(b.label)}">${[.75,1,1.25,1.5,2].map(r=>`<option value="${r}"${r===1?' selected':''}>${r}×</option>`).join('')}</select></label><button type="button" data-resume hidden>Resume</button><button type="button" data-restart>Start over</button></div><p class="audio-status" role="status" aria-live="polite"></p><details class="audio-transcript"><summary>Read the narration transcript</summary>${narration(b).split('\n\n').map(p=>`<p>${e(p)}</p>`).join('')}</details><p class="audio-privacy">Playback position is saved on this browser when storage is available.</p></div>`;}
export function briefingCards(feed){
  return `<section id="developing" aria-labelledby="developing-heading"><div class="section-heading"><div><p class="kicker">Developing stories</p><h2 id="developing-heading">The bigger picture.</h2></div><a href="themes.html">Explore the briefings →</a></div><div class="brief-grid">${briefs.filter(b=>lifecycle(b,asOf(feed)).status==="active"&&related(feed,b.id).length>=2).map((b,i)=>`<article class="brief-card tone-${b.accent}" data-theme="${b.id}"><div class="brief-card-top"><p class="kicker">${e(b.label)}</p><span class="brief-index" aria-hidden="true">0${i+1}</span></div><h3><a href="themes.html#${b.id}">${e(b.title)}</a></h3><p>${e(b.teaser)}</p>${visual(b)}<p class="meta">Reviewed ${date(b.reviewedAt)} · ${related(feed,b.id).length} related stories</p><a class="brief-link" href="themes.html#${b.id}">Read the briefing <span aria-hidden="true">↗</span></a></article>`).join('')}</div></section>`;
}
export function renderThemes(home,feed,{preview=false,audioManifest=readAudio(),history=sourceHistory}={}){
  validateBriefs(feed);
  validateSourceHistory(feed,history);
  let head=home.slice(0,home.indexOf('</head>'))
    .replace(/<title>.*?<\/title>/,'<title>Developing stories — Useful AI Werks</title>')
    .replace(/<meta name="description"[^>]*>/,'<meta name="description" content="Briefings on the forces shaping AI: what is changing, why it matters, and what comes next.">')
    .replace(/<link rel="canonical"[^>]*>/,'<link rel="canonical" href="https://usefulaiwerks.com/themes.html">')
    .replace(/<meta property="og:url"[^>]*>/,'<meta property="og:url" content="https://usefulaiwerks.com/themes.html">')
    .replace(/<meta property="og:title"[^>]*>/,'<meta property="og:title" content="Developing stories — Useful AI Werks">')
    .replace(/<meta property="og:description"[^>]*>/,'<meta property="og:description" content="Briefings on the forces shaping AI: what is changing, why it matters, and what comes next.">')
    .replace(/\n?<meta name="robots" content="noindex,nofollow"(?: data-preview-robots)?\s*>/g,'');
  if(preview)head+='\n<meta name="robots" content="noindex,nofollow" data-preview-robots>';
  const ordered=[...briefs].sort((a,b)=>(lifecycle(a,asOf(feed)).status==="active"?0:1)-(lifecycle(b,asOf(feed)).status==="active"?0:1));
  const articles=ordered.map(b=>renderBriefing(b,feed,{audioManifest,history})).join('\n');
  const footer=home.slice(home.indexOf('</main>')+7).replace('</body>','<script type="module" src="js/brief-audio.js?v=20261010"></script></body>');
  return `${head}</head><body class="news-first theme-page"><a class="skip-link" href="#main">Skip to content</a><header class="site-header"><a class="brand" href="./">USEFUL AI <span>WERKS</span></a><nav aria-label="Main navigation"><a href="news.html">AI Digest</a><a href="themes.html" aria-current="page">Developing stories</a><a href="perspectives.html">Perspectives</a><a href="./#team">Team</a><a href="./#contact">Work with Chris</a></nav></header><main id="main" tabindex="-1"><header class="intro"><p class="kicker">The bigger picture</p><h1>Follow the story.<br>Understand the change.</h1><p>Each story explains what is happening, why it matters and how the latest news fits in.</p><nav class="brief-jump" aria-label="Choose a briefing">${ordered.map(b=>`<a href="#${b.id}">${e(b.label)}${lifecycle(b,asOf(feed)).status==="active"?"":" (archive / watching)"} ↓</a>`).join('')}</nav></header>${articles}</main>${footer}`;
}

export function renderBriefing(b,feed,{audioManifest=readAudio(),history=sourceHistory}={}){
    const items=related(feed,b.id,history),latest=items[0].digestDate;
    return `<section class="briefing tone-${b.accent}" id="${b.id}" aria-labelledby="${b.id}-title"><header class="brief-heading"><p class="kicker">${e(b.label)} · ${e(lifecycle(b,asOf(feed)).reason)}</p><h2 id="${b.id}-title">${e(b.title)}</h2><p class="brief-deck">${e(b.summary)}</p><p class="meta">Analysis by ${e(b.author)} · Reviewed <time datetime="${b.reviewedAt}">${date(b.reviewedAt)}</time></p>${b.disclosure?`<p class="meta brief-disclosure">${e(b.disclosure)}</p>`:""}${listen(b,audioManifest)}<p class="meta"><a href="themes/${b.id}.html">Link to this briefing →</a></p></header>${visual(b)}<div class="brief-columns"><div><h3>Why it matters</h3><p>${e(b.meaning)}</p>${metric(b)}${supportingSources(b,feed)}<aside class="watch-next"><h3>What to watch</h3><p>${e(b.watch)}</p></aside></div><div><h3>How the story developed</h3><p class="timeline-intro">${e(b.timelineIntro)}</p><ol class="brief-timeline">${[...b.developments].sort((x,y)=>x.date.localeCompare(y.date)).map(d=>`<li id="${b.id}-source-${d.id}"><time datetime="${d.date}">${developmentDate(d)}</time><h4>${e(d.title)}</h4><p>${e(d.text)}</p>${d.why?`<p class="brief-why"><strong>Why it’s here:</strong> ${e(d.why)}</p>`:''}<a href="${external(d.url)}" target="_blank" rel="noopener noreferrer">${e(d.source)} <span aria-hidden="true">↗</span><span class="brief-sr-only"> (opens in a new tab)</span></a>${d.primaryUrl?` · <a href="${external(d.primaryUrl)}" target="_blank" rel="noopener noreferrer">Primary source<span class="brief-sr-only"> (opens in a new tab)</span></a>`:""}</li>`).join('')}</ol></div></div>${earlierCoverage(b,history)}<details class="brief-related"><summary>${items.length} related stories · Latest coverage ${date(latest)}</summary>${latest>b.reviewedAt?'<p class="meta">New coverage since this briefing was reviewed.</p>':''}<ol>${items.map(i=>`<li><time datetime="${i.digestDate}">Edition ${date(i.digestDate)}</time> · <a href="news.html#${e(i.anchor)}">${e(i.title)}</a></li>`).join('')}</ol>${items.every(i=>i.themes?.some(t=>t.id===b.id))?`<a href="news.html?theme=${b.id}">Open filtered news archive →</a>`:'<a href="news.html">Browse the news archive →</a>'}</details></section>`;

}
