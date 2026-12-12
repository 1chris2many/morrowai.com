import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const root=new URL('../',import.meta.url),manifest=JSON.parse(await readFile(new URL('data/discovery-manifest.json',root)));
const allowed=new Set([...Object.keys(manifest.files),'index.html','news.html','themes.html','perspectives.html','news.json','feed.xml','images/discovery-share.png','css/news-first.css','css/discovery.css','js/analytics.js','js/brief-audio.js']);
const audio=JSON.parse(await readFile(new URL('audio/briefs/manifest.json',root)));for(const a of Object.values(audio.briefs))allowed.add(a.src);
let server,browser,base;
before(async()=>{server=createServer(async(req,res)=>{const file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';if(!allowed.has(file))return res.writeHead(404).end();try{res.setHeader('Content-Type',({html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',png:'image/png',m4a:'audio/mp4'})[file.split('.').pop()]||'application/octet-stream');res.end(await readFile(new URL(file,root)));}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}`;browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});await mkdir(new URL('test-results',root),{recursive:true});});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
for(const width of [320,390,1440])test(`discovery pages render, navigate and keep complete content at ${width}px`,async()=>{
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[],failed=[];
  await ctx.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
  p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)failed.push(r.url());});
  const samples=[Object.values(manifest.stories)[0],'news/2026-12-12.html','themes/chip-switching.html','themes/ai-regulation.html'];
  try{for(const [n,file] of samples.entries()){
    assert.equal((await p.goto(base+'/'+file)).status(),200);assert.equal(await p.locator('h1').count(),1);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file+' overflow');
    assert.ok((await p.locator('main').innerText()).length>500);assert.equal(await p.locator('a a').count(),0);
    const meta=await p.locator('meta[property="og:image"]').getAttribute('content');assert.equal(meta,'https://usefulaiwerks.com/images/discovery-share.png');
    for(const href of await p.locator('a[href^="/"],link[rel="stylesheet"],script[src]').evaluateAll(nodes=>nodes.map(n=>n.href||n.src))){assert.equal((await ctx.request.get(href.split('#')[0])).status(),200,href);}
    if(file.startsWith('themes/')){assert.equal(await p.locator('audio').count(),1);assert.match(await p.locator('audio').getAttribute('src'),/^\/audio\/briefs\//);await p.locator('.audio-transcript summary').click();assert.ok((await p.locator('.audio-transcript').innerText()).length>500);}
    if(width===390||width===1440)await p.screenshot({path:new URL(`test-results/discovery-${n}-${width}.png`,root).pathname});
  }assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);}finally{await ctx.close();}
});
test('story HTML remains readable and linked without JavaScript',async()=>{const c=await browser.newContext({javaScriptEnabled:false}),p=await c.newPage();try{await p.goto(base+'/'+Object.values(manifest.stories)[0]);assert.equal(await p.locator('h1').count(),1);assert.ok((await p.locator('.news-summary').textContent()).length>60);await p.locator('.breadcrumbs a').last().click();assert.match(p.url(),/\/news\/\d{4}-\d{2}-\d{2}\.html$/);}finally{await c.close();}});
