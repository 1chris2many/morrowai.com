import {displaySource} from '../js/news-model.js';
// Generate only public artifacts from the reviewed public feed. No private sources.
import { readFile, writeFile } from 'node:fs/promises';
import { newsAnchor, selectNews } from '../js/news-model.js';
import { nav, footer } from './site-layout.mjs';
import {renderHome} from './news-first-home.mjs';
import {renderThemes,validateBriefs} from './theme-pages.mjs';
import {buildBriefAudio} from './build-brief-audio.mjs';
import {makeDiscovery,writeDiscovery,readOptionalJSON,identity} from './discovery-pages.mjs';

const root = new URL('../', import.meta.url);
const feed = JSON.parse(await readFile(new URL('news.json', root), 'utf8'));
if (feed.version !== 1 || !feed.items.length || feed.items.some(item => item.reviewed !== true)) throw Error('Only reviewed public items may be built');
const items = selectNews(feed.items);
if (new Set(items.map(newsAnchor)).size !== items.length) throw Error('Duplicate story anchors');
const e = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const previousDiscovery=await readOptionalJSON(root,'data/discovery-manifest.json');
const discoveryEditorial=await readOptionalJSON(root,'data/discovery-editorial.json');
validateBriefs(feed);
const audioManifest=await buildBriefAudio();
const discovery=makeDiscovery(feed,{previous:previousDiscovery,editorial:discoveryEditorial,audioManifest,preview:process.argv.includes('--preview')});
const storyURL=item=>'https://usefulaiwerks.com/'+discovery.paths[identity(item)];
const publicURL = item => 'https://usefulaiwerks.com/news.html#' + newsAnchor(item);
function safeURL(raw) {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) throw Error('Unsafe public URL');
    return e(url.href);
}
function credits(item) {
    return (item.newsletters || []).map(n => `<p class="reading-note news-newsletter">${e(n.name)} · <a href="${safeURL(n.signupUrl)}" target="_blank" rel="noopener noreferrer">Subscribe ↗</a></p>`).join('\n');
}
function card(item) {
    const analyticsId = Number.isSafeInteger(item.digestItemId) && item.digestItemId > 0 ? ` data-digest-item-id="${item.digestItemId}"` : '';
    return `<article class="news-card" id="${newsAnchor(item)}" data-date="${e(item.digestDate)}"${analyticsId}>
<p class="post-meta">${e(displaySource(item.source))} · Edition ${e(item.digestDate)}</p>
<h3>${item.linkKind === 'newsletter' ? e(item.title) : `<a href="${safeURL(item.url)}" target="_blank" rel="noopener noreferrer">${e(item.title)}</a>`}</h3>
${item.linkKind === 'newsletter' ? '<p class="newsletter-only">From newsletters · Subscription links below.</p>' : ''}
<p class="news-summary">${e(item.summary)}</p>
${item.whyItMatters ? `<p class="reading-note">Why it matters</p><p class="news-summary news-why">${e(item.whyItMatters)}</p>` : ''}
${item.editorialNote ? `<p class="small-note">${e(item.editorialNote)}</p>` : ''}
${(item.themes || []).map(t => `<p class="reading-note"><a href="news.html?theme=${encodeURIComponent(t.id)}">More: ${e(t.name)} →</a></p>`).join('')}
<p class="reading-note">${item.tags.map(e).join(' · ')}</p>
<p class="reading-note"><a href="${storyURL(item)}" data-story-permalink>Read this story →</a></p>
${credits(item)}</article>`;
}
const latest = items.map(i => i.digestDate).sort().at(-1);
const themes = [...new Map(items.flatMap(i => (i.themes || []).map(t => [t.id,t]))).values()];
const threadIndex = `<details class="digest-method"><summary id="threads-title">Story threads — ${themes.length} threads</summary><p class="small-note">Follow the stories as they develop.</p><ul>${themes.map(t => {const related=items.filter(i=>(i.themes||[]).some(x=>x.id===t.id));const dates=related.map(i=>i.digestDate).sort();return `<li><a href="news.html?theme=${encodeURIComponent(t.id)}">${e(t.name)}</a> · ${related.length} ${related.length===1?'story':'stories'} · ${dates[0]}–${dates.at(-1)}</li>`;}).join('')}</ul></details>`;
const snapshot = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Los_Angeles'}).format(new Date(feed.publishedAt));
if (!snapshot) throw Error('Snapshot publication date must be explicit');
const news = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI Digest — Useful AI Werks</title><meta name="description" content="AI news, summaries, context, and links to the original reporting.">
<link rel="canonical" href="https://usefulaiwerks.com/news.html"><meta property="og:url" content="https://usefulaiwerks.com/news.html"><meta property="og:title" content="AI Digest — Useful AI Werks"><meta property="og:type" content="website">
<link rel="alternate" type="application/rss+xml" title="Useful AI Werks — AI Digest" href="feed.xml">
<link rel="stylesheet" href="css/style.css?v=20260915"><link rel="stylesheet" href="css/news.css"><link rel="stylesheet" href="css/editorial.css?v=20260915">
</head><body class="editorial">${nav}
<main class="container news-main" id="main"><header class="digest-intro"><p class="eyebrow">The reading list</p><h1>AI Digest</h1><p>AI news worth following, with summaries, context, and links to the original reporting. Compiled by Raven.</p>
<div class="section-actions"><a class="text-link" href="feed.xml">Follow with RSS ↗</a><a class="text-link" href="perspectives.html">Browse perspectives →</a></div>
<p id="news-status" class="small-note" role="status">${e(feed.notice)}</p>
</header>
${threadIndex}
<div class="digest-tools"><noscript><p>All stories are available below. Enable JavaScript for topic/source filters and sorting.</p></noscript></div>
<nav class="edition-navigation" aria-label="Browse editions"><details><summary>Browse ${discovery.manifest.counts.editions} editions</summary><ul>${[...new Set(items.map(i=>i.digestDate))].map(d=>`<li><a href="news/${d}.html">${d}</a></li>`).join('')}</ul></details></nav>
<div id="news-items" class="news-grid">${items.map(card).join('\n')}</div></main>${footer}<p class="container small-note analytics-notice">We use Umami to count page visits, referring sites, and selected link and filter actions. <a href="?analytics=off" data-analytics-opt-out>Turn off analytics for this tab.</a></p><script defer src="js/analytics-pages.js"></script><script defer src="js/analytics.js?v=20261212"></script><script src="js/main.js?v=20260915"></script><script type="module" src="js/news.js?v=20261212"></script></body></html>\n`;

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Useful AI Werks — AI Digest</title><link>https://usefulaiwerks.com/news.html</link><description>Daily AI news, summaries, and links from Useful AI Werks.</description><language>en-us</language><atom:link href="https://usefulaiwerks.com/feed.xml" rel="self" type="application/rss+xml"/>
${items.map(item => {
    const body = `<p>In digest ${e(item.digestDate)} · ${e(displaySource(item.source))}</p><p>${e(item.summary)}</p>` + (item.whyItMatters ? `<p><strong>Why it matters</strong></p><p>${e(item.whyItMatters)}</p>` : '') + (item.editorialNote ? `<p>${e(item.editorialNote)}</p>` : '') + (item.linkKind === 'newsletter' ? '<p>From newsletters; subscription links below.</p>' : `<p><a href="${safeURL(item.url)}">Read the source article</a></p>`) + credits(item);
    return `<item><title>${e(item.title)}</title><link>${e(storyURL(item))}</link><guid isPermaLink="true">${e(publicURL(item))}</guid><description>${e(body)}</description>${item.tags.map(tag => `<category>${e(tag)}</category>`).join('')}</item>`;
}).join('\n')}</channel></rss>\n`;
const indexPath = new URL('index.html', root);
const index = await readFile(indexPath, 'utf8');
const marker = /<!-- DIGEST_PREVIEW_START -->[\s\S]*?<!-- DIGEST_PREVIEW_END -->/;
if (!marker.test(index)) throw Error('Homepage digest preview markers missing');
// Headlines only are navigation; full approved text remains visible on the digest.
const preview = `<!-- DIGEST_PREVIEW_START -->\n<p class="small-note">Latest edition: <time datetime="${latest}">${latest}</time></p><ol class="digest-preview">${items.slice(0, 3).map(item => `<li><a href="news.html#${newsAnchor(item)}">${e(item.title)}</a><p class="small-note">${e(displaySource(item.source))}${item.linkKind === 'newsletter' ? ' · Newsletter-sourced' : ''}</p></li>`).join('')}</ol>\n<!-- DIGEST_PREVIEW_END -->`;
const renderedHome=renderHome(index,feed,await readFile(new URL('perspectives.html',root),'utf8'),{preview:process.argv.includes('--preview')});
// Validate all briefing references before writing the new page/homepage.
validateBriefs(feed);
const renderedThemes=renderThemes(renderedHome,feed,{preview:process.argv.includes('--preview'),audioManifest});
await writeFile(new URL('news.html', root), news);
await writeFile(new URL('feed.xml', root), rss);
await writeFile(indexPath,renderedHome);
await writeFile(new URL('themes.html',root),renderedThemes);
await writeDiscovery(root,discovery,previousDiscovery);
console.log(`Built ${items.length} reviewed stories, RSS entries and homepage headlines; digest ${latest}, snapshot ${snapshot}.`);
