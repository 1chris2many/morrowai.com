import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,mkdtemp,writeFile,rm,mkdir,access,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeDiscovery,writeDiscovery,storyPaths,identity,sha,escapeHTML,excerpt,storyDescription,firstSentence} from '../scripts/discovery-pages.mjs';
import {newsAnchor} from '../js/news-model.js';
import {briefs} from '../scripts/theme-current.mjs';
const root=new URL('../',import.meta.url);
const json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
const feed=await json('news.json'),editorial=await json('data/discovery-editorial.json'),previous=await json('data/discovery-manifest.json'),audioManifest=await json('audio/briefs/manifest.json');
const build=(f=feed,options={})=>makeDiscovery(f,{editorial,previous,audioManifest,buildDate:'2026-12-12',...options});
const current=build();

test('every reviewed story, edition and briefing has an indexable canonical public page',async()=>{
  assert.equal(current.manifest.counts.stories,feed.items.length);
  assert.equal(current.manifest.counts.editions,new Set(feed.items.map(i=>i.digestDate)).size);
  assert.equal(current.manifest.counts.themes,briefs.length);
  for(const [path,hash] of Object.entries(previous.files))assert.equal(sha(await readFile(new URL(path,root))),hash.sha256,path);
  for(const i of feed.items){
    const path=current.paths[identity(i)],html=current.artifacts[path];
    for(const value of [i.title,i.summary,i.whyItMatters,i.editorialNote].filter(Boolean))assert.ok(html.includes(escapeHTML(value)),`${path} preserves copy`);
    assert.match(html,new RegExp('<link rel="canonical" href="https://usefulaiwerks.com/'+path+'">'));
    assert.ok(html.includes(`href="${escapeHTML(i.url)}"`));
    assert.doesNotMatch(html,/noindex|datePublished|article:published_time/);
    assert.equal((html.match(/<h1[ >]/g)||[]).length,1);
    const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(data.headline,i.title);assert.equal(data.isBasedOn,i.url);
    const description=html.match(/<meta name="description" content="([^"]*)"/)[1];assert.ok(description.length>0);
  }
  assert.equal((current.artifacts['sitemap.xml'].match(/<loc>/g)||[]).length,current.manifest.counts.sitemap);
  for(const loc of current.artifacts['sitemap.xml'].matchAll(/<loc>(.*?)<\/loc>/g))assert.doesNotMatch(loc[1],/#|\?/);
});
test('headlines can change without changing URLs; removed stories disappear without removing the identity registry',()=>{
  const changed=structuredClone(feed),first=changed.items[0],id=identity(first),old=current.paths[id];
  first.title+=' — corrected';first.summary='A revised approved summary.';
  const next=build(changed,{previous:current.manifest,buildDate:'2026-12-13'});
  assert.equal(next.paths[id],old);assert.ok(next.artifacts[old].includes('A revised approved summary.'));
  assert.equal(next.manifest.files[old].lastmod,'2026-12-13');
  const removed=structuredClone(feed);removed.items=removed.items.filter(i=>identity(i)!==id);
  const after=build(removed,{previous:next.manifest});assert.equal(after.paths[id],old);assert.equal(after.artifacts[old],undefined);
  assert.equal(storyPaths(changed.items,after.paths)[id],old);
});
test('unchanged rebuild does not advance lastmod; previews apply noindex to every generated page',()=>{
  const unchanged=build(feed,{previous:current.manifest,buildDate:'2026-12-14'});
  assert.deepEqual(unchanged.artifacts,current.artifacts);assert.deepEqual(unchanged.manifest,current.manifest);
  const preview=build(feed,{preview:true});
  for(const [p,h] of Object.entries(preview.artifacts))if(p.endsWith('.html'))assert.match(h,/noindex,nofollow/);
});
test('RSS links point to story pages while every historical GUID stays the original anchor',async()=>{
  const rss=await readFile(new URL('feed.xml',root),'utf8');
  for(const i of feed.items){assert.ok(rss.includes(`<link>https://usefulaiwerks.com/${current.paths[identity(i)]}</link>`));assert.ok(rss.includes(`<guid isPermaLink="true">https://usefulaiwerks.com/news.html#${newsAnchor(i)}</guid>`));}
});
test('an explicit edition lead controls metadata, visible order and structured order without changing other pages',()=>{
  const day=feed.items[0].digestDate,entries=feed.items.filter(i=>i.digestDate===day).sort((a,b)=>a.title.localeCompare(b.title));
  const lead=entries.at(-1),path=`news/${day}.html`,input=structuredClone(feed);
  input.editionLeads={...feed.editionLeads,[day]:lead.digestItemId};
  // Hold the build date fixed so this test isolates the lead, not a sitemap timestamp.
  const chosen=build(input,{previous:current.manifest,buildDate:current.manifest.files[path].lastmod}),html=chosen.artifacts[path];
  const label=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
  assert.ok(html.includes(`<title>AI news, ${label}: ${escapeHTML(excerpt(lead.title,68))}</title>`));
  assert.ok(html.includes(`<meta name="description" content="${escapeHTML(excerpt(lead.title,49))};`));
  const firstHeading=html.match(/<ol class="edition-stories">.*?<h2>(.*?)<\/h2>/s)[1];
  assert.ok(firstHeading.includes(escapeHTML(lead.title)));
  const structured=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(structured.mainEntity.itemListElement[0].name,lead.title);
  for(const [p,bytes] of Object.entries(current.artifacts))if(p!==path)assert.equal(chosen.artifacts[p],bytes,p);
  assert.deepEqual(input.items,feed.items);
  const withoutLead={...feed.editionLeads};
  delete withoutLead[day];
  const fallback=build({...feed,editionLeads:withoutLead});
  for(const invalid of [null,'1302',-1,999999999,{}]){
    const invalidFeed={...feed,editionLeads:{...withoutLead,[day]:invalid}};
    assert.deepEqual(build(invalidFeed).artifacts,fallback.artifacts);
  }
  assert.deepEqual(build({...feed,editionLeads:{...feed.editionLeads,'2099-01-01':lead.digestItemId}}).artifacts,current.artifacts);
});
test('metadata cannot inject markup; titles and summaries remain text',()=>{
  const f=structuredClone(feed),i=f.items[0];i.title='A title </script><script>alert("x")</script>';i.summary='Approved <img src=x onerror=alert(1)> summary.';
  const b=build(f),html=b.artifacts[b.paths[identity(i)]];
  assert.ok(html.includes('&lt;img'));assert.ok(html.includes('\\u003c/script>'));assert.doesNotMatch(html,/<img src=x|<script>alert/);
  assert.throws(()=>storyPaths([{...i,digestDate:'2026-99-32'}]),/Invalid|time/);
  assert.throws(()=>storyPaths([i],{[identity(i)]:'../../index.html'}),/Invalid saved/);
  assert.throws(()=>storyPaths([i,i]),/Duplicate/);
});
test('descriptions use a complete sentence or approved copy, and fallback avoids cutting numbers and quotes',()=>{
  assert.equal(firstSentence('Revenue was $3.5 billion. Another sentence.'),'Revenue was $3.5 billion.');
  assert.equal(storyDescription({summary:'Short first sentence. Second.'},{seoDescription:'Override.'}),'Override.');
  assert.equal(storyDescription({summary:'Short first sentence. Second.'},undefined),'Short first sentence.');
  assert.equal(storyDescription({summary:'Long '.repeat(60)},{seoDescription:'Reviewed description.'}),'Reviewed description.');
  const raw='A company said “'+('a long quoted statement '.repeat(15))+'” and reported $3.5 billion.';
  const short=excerpt(raw);assert.ok(short.length<=155);assert.equal((short.match(/“/g)||[]).length,(short.match(/”/g)||[]).length);
  assert.doesNotMatch(excerpt('A report said the total was $3,500,000,000 and '+('continued '.repeat(20)),40),/\d…$/);
});
test('cleanup owns only generated paths and refuses symlinks before writing',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'discovery-cleanup-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'news'),{recursive:true});await writeFile(join(dir,'news/2020-01-01.html'),'old');await writeFile(join(dir,'keep.txt'),'keep');
  await writeDiscovery(dir,{artifacts:{},manifest:{version:1}},{files:{'news/2020-01-01.html':{}}});
  await assert.rejects(access(join(dir,'news/2020-01-01.html')));assert.equal(await readFile(join(dir,'keep.txt'),'utf8'),'keep');
  await assert.rejects(writeDiscovery(dir,{artifacts:{},manifest:{}},{files:{'keep.txt':{}}}),/Unsafe/);
  await symlink(join(dir,'keep.txt'),join(dir,'news/2020-01-02.html'));
  await assert.rejects(writeDiscovery(dir,{artifacts:{'news/2020-01-02.html':'new'},manifest:{}},{}),/Symlink/);
});
