/* Real browser engine, simulated screen sizes. Never use a user's profile. */
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { webkit } = require('playwright');

const [oldArg, newArg] = process.argv.slice(2);
assert(oldArg && newArg, 'usage: node offline.cjs <baseline/docs> <candidate/docs>');
const oldRoot = path.resolve(oldArg), newRoot = path.resolve(newArg);
function release(root) {
  const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
  const sw = fs.readFileSync(path.join(root,'sw.js'),'utf8');
  const version = html.match(/id="app-version"[^>]*>(v\d+)</)?.[1];
  const cache = sw.match(/const CACHE = "sutra-(v\d+)"/)?.[1];
  assert(version && cache, 'release version missing');
  const books = JSON.parse(fs.readFileSync(path.join(root,'data/sutras.json'),'utf8'));
  return {root, version, cache, books, byId:new Map(books.map(b=>[b.id,b]))};
}
const previous = release(oldRoot), next = release(newRoot);
assert(Number(next.cache.slice(1)) >= Number(previous.cache.slice(1)), 'release cache must not go backwards');
assert(Number(next.version.slice(1)) >= Number(previous.version.slice(1)), 'release version must not go backwards');
const updated = next.cache !== previous.cache;
// Same-cache CI-only changes are allowed only when every app byte is identical.
function files(dir, root=dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?files(path.join(dir,x.name),root):[path.relative(root,path.join(dir,x.name))]).sort();
}
if (!updated) {
  assert.deepEqual(files(oldRoot),files(newRoot),'same cache with changed app files');
  for (const f of files(oldRoot)) assert(fs.readFileSync(path.join(oldRoot,f)).equals(fs.readFileSync(path.join(newRoot,f))),`same cache with changed ${f}`);
}
for (const b of previous.books) {
  const candidate = next.byId.get(b.id);
  assert(candidate,`lost book: ${b.id}`);
  assert.deepEqual(candidate.paragraphs.slice(0,b.paragraphs.length),b.paragraphs,`changed/lost old paragraphs: ${b.id}`);
}
// Prefer an actually extended existing book, then a stable long book for code-only changes.
const book = previous.books.find(b=>next.byId.get(b.id).paragraphs.length>b.paragraphs.length && b.paragraphs.length>=10)
  || previous.byId.get('diamond-sutra');
assert(book && book.paragraphs.length>=10,'long existing book needed for resume test');
const newBook = next.byId.get(book.id);
const engine = webkit;
const screens = [ ['iPhone-390',390,844,3], ['iPhone-430',430,932,3], ['iPad-820',820,1180,2], ['iPad-1024',1024,1366,2] ];
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};
function startServer() {
  let active = previous.root;
  let requests = 0;
  const server = http.createServer((req,res)=>{
    requests++;
    const url = new URL(req.url,'http://127.0.0.1');
    if (!url.pathname.startsWith('/upto/')) return res.writeHead(404).end();
    const rel = decodeURIComponent(url.pathname.slice('/upto/'.length)) || 'index.html';
    const file = path.resolve(active,rel);
    if (!file.startsWith(active+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(fs.readFileSync(file));
  });
  server.listen(0,'127.0.0.1');
  return {server, switch:()=>{active=next.root}, cut:async()=>{server.closeAllConnections();await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}, count:()=>requests};
}
async function waitText(p, selector, text, timeout=45000) {
  await p.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.trim()===t,[selector,text],{timeout});
}
async function workerStatus(p, rel) {
  await waitText(p,'#app-version',rel.version);
  await waitText(p,'#release-status','오프라인 저장 완료');
  // The UI and the actual controlling worker's STATUS response are both required.
  await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:20000});
  const status = await p.evaluate(async()=>{
    const controller=navigator.serviceWorker.controller;
    if(!controller) throw Error('No controlling worker');
    return await new Promise((resolve,reject)=>{
      const ch=new MessageChannel(); const timer=setTimeout(()=>reject(Error('SW STATUS timeout')),8000);
      ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(e.data);};
      controller.postMessage('STATUS',[ch.port2]);
    });
  });
  assert.deepEqual(status,{ready:true,version:rel.cache});
  // Compare exact full catalogue served by the active worker (including appended text).
  const actual=await p.evaluate(async()=>{const r=await fetch('data/sutras.json',{cache:'no-store'});if(!r.ok) throw Error('catalog '+r.status);return r.json();});
  assert.deepEqual(actual,rel.books,'cached catalogue differs from intended release');
}
const snapshot = p=>p.evaluate(()=>Object.fromEntries(Object.entries(localStorage).map(([k,v])=>[k,JSON.parse(v)])));
async function home(p) {await p.locator('#back').click();await p.locator('#library-results').waitFor();}
async function openBook(p,id) {
  // Stable data key used by the actual library UI. No replacement of app functions.
  const key=JSON.stringify([id,null,null,null]);
  const button=p.locator('#library-results button.item').and(p.locator(`[data-library-key=${JSON.stringify(key)}]`));
  await button.first().click(); await p.locator('article.text').waitFor();
  assert.equal(new URL(p.url()).hash,'#'+id);
}
function preserved(before,after,mode) {
  for (const key of Object.keys(before)) {
    assert(Object.hasOwn(after,key),`storage key lost: ${key}`);
    if(key==='readingHistory') {
      for(const entry of before[key]) assert(after[key].some(r=>r.book===entry.book&&r.day===entry.day&&r.progress>=entry.progress),'history lost/regressed');
    } else if(key===`readingPosition:${book.id}`) {
      assert.equal(after[key].mode,mode);assert.deepEqual(after[key].anchor,before[key].anchor,'reading anchor changed');
    } else if (key===`scroll:${book.id}`) {
      assert(Number.isFinite(after[key])&&after[key]>0,'legacy scroll offset lost');
    } else assert.deepEqual(after[key],before[key],`storage altered: ${key}`);
  }
}
async function assertLibrary(p) {
  const folder=p.locator('details.library-group').filter({has:p.locator('summary .group-name',{hasText:'CI 폴더'})});
  await folder.waitFor();
  await folder.getByRole('button',{name:/CI 개인 경전/}).first().waitFor();
  assert.equal(await p.getByRole('button',{name:book.title+' 즐겨찾기',exact:true}).getAttribute('aria-pressed'),'true');
  const size=await p.evaluate(()=>({theme:document.documentElement.dataset.theme,fs:document.documentElement.style.getPropertyValue('--fs')}));
  assert.deepEqual(size,{theme:'dark',fs:'24px'});
}
async function verifyResume(p,before,mode) {
  await openBook(p,book.id);
  await waitText(p,'#title',newBook.title);
  assert.equal(await p.locator('article.text > .text-pair, article.text > .text-single').count(),newBook.paragraphs.length);
  const expected=before[`readingPosition:${book.id}`];
  await p.waitForFunction(({mode,anchor,id})=>{
    const pos=JSON.parse(localStorage.getItem('readingPosition:'+id)||'null');
    if(!pos || pos.mode!==mode || pos.anchor.block!==anchor.block || pos.anchor.offset!==anchor.offset) return false;
    const block=document.querySelectorAll('article.text p')[anchor.block];
    if(!block) return false;
    // Original-text characters can be wrapped in reading-hint spans.
    const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
    let node, remaining=Math.min(anchor.offset,Math.max(0,block.textContent.length-1));
    while((node=walker.nextNode()) && remaining>=node.length) remaining-=node.length;
    if(!node || !node.length) return false;
    const r=document.createRange();r.setStart(node,remaining);r.setEnd(node,remaining+1);
    const rect=r.getBoundingClientRect();
    const app=document.querySelector('#app').getBoundingClientRect();
    const dock=document.querySelector('#reader-dock').getBoundingClientRect();
    const bar=document.querySelector('#font-tools').getBoundingClientRect();
    return rect.right>Math.max(0,app.left)-2 && rect.left<Math.min(innerWidth,app.right)+2 && rect.bottom>bar.bottom-8 && rect.top<dock.top+8;
  },{mode,anchor:expected.anchor,id:book.id},{timeout:15000});
  assert.equal(await p.locator('#app').evaluate(e=>e.classList.contains('page-mode')),mode==='page');
  const after=await snapshot(p);preserved(before,after,mode);
  await p.locator('#bookmark-list').click();await p.locator('#panel[open]').waitFor();
  assert((await p.locator('#panel-body').innerText()).includes(before[`bookmarks:${book.id}`][0].snippet.slice(0,12)),'saved bookmark not visible');
  await p.locator('#panel-close').click();
  // Same native session history traversal as browser Back / mouse button 4.
  const readerURL=p.url();
  await p.goBack({timeout:10000});
  await p.locator('#library-results').waitFor({timeout:10000});
  assert.equal(p.url(),readerURL.split('#')[0]);
  await p.goForward({timeout:10000});
  await p.locator('article.text').waitFor({timeout:10000});
  assert.equal(p.url(),readerURL);
  await waitText(p,'#title',newBook.title);
  await home(p);
  preserved(before,await snapshot(p),mode);
}
async function run(screen,mode) {
  const [name,width,height,dpr]=screen;
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sutra-ci-'));
  const host=startServer();await once(host.server,'listening');
  const url=`http://127.0.0.1:${host.server.address().port}/upto/`;
  let context;const pageErrors=[];
  const open=async()=>{
    context=await engine.launchPersistentContext(profile,{headless:true,viewport:{width,height},screen:{width,height},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,serviceWorkers:'allow',reducedMotion:'reduce',locale:'ko-KR',timezoneId:'Asia/Seoul'});
    context.setDefaultTimeout(15000);
    const p=context.pages()[0]||await context.newPage();p.on('pageerror',e=>pageErrors.push(String(e)));return p;
  };
  const close=async()=>{if(context){await context.close();context=null;}};
  try {
    let p=await open();await p.goto(url);await p.locator('#library-results').waitFor();await workerStatus(p,previous);
    // Seed only test-owned personal data and settings; the old app reads them after reload.
    await p.evaluate(({mode,id})=>{
      const values={myFolders:[{id:'folder-ci',name:'CI 폴더'}],mySutras:[{id:'my-ci',title:'CI 개인 경전',group:'내 경전',folderId:'folder-ci',subtitle:'2개 문단',source:'CI fixture',paragraphs:[{ko:'개인 경전 보존 검사입니다.'},{ko:'두 번째 문단입니다.'}]}],favorites:[id,'my-ci'],theme:'dark',fs:24,showHanja:true,readingMode:mode,readingHistory:[{book:id,day:20000,progress:30}]};
      for(const [k,v] of Object.entries(values))localStorage.setItem(k,JSON.stringify(v));
    },{mode,id:book.id});
    await p.reload();await p.locator('#library-results').waitFor();await assertLibrary(p);
    await openBook(p,'my-ci'); await home(p);
    await openBook(p,book.id);
    await p.evaluate(()=>{
      const anchor=inkAnchors(current)[0];
      saveInk(current,anchor,'yellow');
      saveMemo(current,anchor,undefined,'CI 메모 보존 검사');
      createPlan(current,7);
    });
    // Move via actual range-control event, then add a bookmark through the UI.
    await p.locator('#reader-progress').evaluate(el=>{el.value='420';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});
    await p.locator('#bookmark-add').click();await home(p);
    const before=await snapshot(p); const saved=before[`readingPosition:${book.id}`];
    assert(saved?.anchor?.block>0 && saved.offset>0,'baseline did not save nonzero reading position');
    assert.equal(saved.mode,mode);assert.equal(before[`bookmarks:${book.id}`]?.length,1);assert(before.readingHistory.length>=2);
    host.switch();
    if(updated){
      await p.locator('#release-status').click();
      await waitText(p,'#release-status','업데이트 준비 완료 · 적용',60000);
      assert.equal(await p.locator('#app-version').textContent(),previous.version,'old shell replaced before user applies');
      await p.locator('#release-status').click();
    }
    await workerStatus(p,next);await p.locator('#library-results').waitFor();preserved(before,await snapshot(p),mode);await assertLibrary(p);
    console.log(`${name}/${mode}: online upgrade and data preservation OK`);
    await verifyResume(p,before,mode);
    console.log(`${name}/${mode}: online resume and bookmark OK`);
    await close();
    // Two independent browser-process restarts with the same profile. No fresh seeds,
    // no storageState restoration, no live HTTP responses, no mocked SW.
    // Stop the actual origin listener: all requests to the app fail at TCP level.
    // Playwright WebKit's setOffline(true) before a cold navigation can itself
    // reject SW-backed navigation (observed with Linux WPE 26.5). Do not spoof
    // navigator.onLine or accept a successful network response.
    await host.cut();assert.equal(host.server.listening,false,'origin is still online');
    await assert.rejects(fetch(url,{signal:AbortSignal.timeout(3000)}),'origin still responds after shutdown');
    const cutoff=host.count();
    for(let i=1;i<=2;i++){
      p=await open();await p.goto(url,{waitUntil:'domcontentloaded'});await p.locator('#library-results').waitFor();
      await workerStatus(p,next);await assertLibrary(p);preserved(before,await snapshot(p),mode);
      assert.equal(host.server.listening,false,'origin restarted unexpectedly');
      await verifyResume(p,before,mode);
      await openBook(p,'my-ci');assert.equal(await p.locator('article.text p').first().textContent(),'개인 경전 보존 검사입니다.');await home(p);
      // The user intentionally read a second book. Restore the original reading selection
      // through the UI so the next restart can compare the original history/recent keys.
      await openBook(p,book.id);await home(p);
      await close(); console.log(`${name}/${mode}: origin-offline process restart ${i}/2`);
      assert.equal(host.count(),cutoff,'network reached disabled origin');
    }
    assert.deepEqual(pageErrors,[],'uncaught page errors');
  } catch(error) {
    console.error(`${name}/${mode} FAILURE: ${error.message}`);throw error;
  } finally {await close();host.server.closeAllConnections();if(host.server.listening)await new Promise(resolve=>host.server.close(resolve));fs.rmSync(profile,{recursive:true,force:true});}
}
console.log(`Playwright WebKit simulated mobile: ${previous.version}/${previous.cache} -> ${next.version}/${next.cache}`);
for(const screen of screens) for(const mode of ['scroll','page']) test(`${screen[0]} ${mode}`,{timeout:180000},()=>run(screen,mode));
