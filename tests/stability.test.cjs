/*
 * No third-party dependencies. Run from the repository root:
 *   node --test tests/stability.test.cjs
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const appSource = fs.readFileSync(path.join(root, "docs/app.js"), "utf8");
const swSource = fs.readFileSync(path.join(root, "docs/sw.js"), "utf8");
const html = fs.readFileSync(path.join(root, "docs/index.html"), "utf8");
const data = JSON.parse(fs.readFileSync(path.join(root, "docs/data/sutras.json"), "utf8"));
function appContext(fetchImpl) {
  const store = new Map();
  const el = { clientWidth:400, scrollWidth:1280, scrollLeft:0, clientLeft:0 };
  const ctx = vm.createContext({
    console, fetch:fetchImpl, localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},
    document:{getElementById:()=>el}, setTimeout,clearTimeout, URL,
  });
  // Execute actual app helpers before browser-specific event registration.
  const boundary=appSource.indexOf("let swipeStart = null;");
  assert.ok(boundary>0,"update test boot boundary if app entry point changes");
  vm.runInContext(appSource.slice(0,boundary),ctx);
  ctx.data=data;
  return {ctx,el,store,run:code=>vm.runInContext(code,ctx)};
}
test("last partial page under half width remains a distinct page and progress 100%",()=>{
  const {run,el}=appContext();
  assert.equal(run("pageMax()"),880);
  assert.equal(run("pageCount()"),4);
  assert.equal(run("pageOffset(880)"),880);
  assert.equal(run("pageIndex(880)"),3);
  assert.equal(run("pageStep(800,1)"),880);
  assert.equal(run("pageStep(880,-1)"),800);
  assert.equal(run("pageStep(880,1)"),880);
  assert.equal(run("pageStep(0,-1)"),0);
  el.scrollLeft=880;
  assert.equal(run('store.set("readingMode","page");progressValue()'),1);
});
test("exact-page and short-text boundaries do not create unreachable pages",()=>{
  const {run,el}=appContext();
  el.scrollWidth=1200;
  assert.equal(run("pageCount()"),3);
  assert.equal(run("pageStep(800,-1)"),400);
  assert.equal(run("pageIndex(800)"),2);
  el.scrollWidth=400;
  assert.equal(run("pageCount()"),1);
  assert.equal(run("pageStep(0,1)"),0);
  el.scrollWidth=399;
  assert.equal(run("pageMax()"),0);
});
test("partial final page anchor uses its intended column, not overlapped previous column",()=>{
  const {run,ctx,el}=appContext();
  el.scrollLeft=880;
  el.getBoundingClientRect=()=>({left:0});
  const block=x=>({firstChild:{nodeType:3,length:5},getClientRects:()=>[{right:x}],
    rect:{right:x}});
  const prev=block(280),final=block(400);
  ctx.getComputedStyle=()=>({paddingLeft:"22"});
  ctx.positionBlocks=()=>[prev,final]; // helper binding replaced below
  ctx.prev=prev;ctx.final=final;
  run('positionBlocks=()=>[prev,final];characterRect=(b)=>b.rect;');
  const anchor=run('readAnchor("page",880)');
  assert.equal(anchor.block,1);
  assert.equal(anchor.offset,0);
});
test("all current built-in sutras validate; empty, duplicate and corrupt data rejected",()=>{
  const {run,ctx}=appContext();
  assert.equal(run("validateBuiltinSutras(data).length"),data.length);
  assert.throws(()=>run("validateBuiltinSutras([])"),/경전 목록/);
  assert.throws(()=>run("validateBuiltinSutras([data[0],data[0]])"),/검증/);
  assert.throws(()=>run('validateBuiltinSutras([{...data[0],id:"my-bad"}])'),/검증/);
  assert.throws(()=>run("validateBuiltinSutras([{...data[0],paragraphs:[{}]}])"),/검증/);
});
test("cached data is labeled offline and invalid remote data is rejected",async()=>{
  const {run,ctx}=appContext(async()=>new Response(JSON.stringify(data),{headers:{"X-Sutra-Offline":"1"}}));
  const result=await run("loadBuiltinSutras()");
  assert.equal(result.offline,true);
  assert.equal(result.list.length,data.length);
  ctx.fetch=async()=>new Response("[]");
  await assert.rejects(run("loadBuiltinSutras()"));
  ctx.fetch=async()=>new Response("oops",{status:503});
  await assert.rejects(run("loadBuiltinSutras()"));
});
test("pending position flush keeps the current scripture ID and logical anchor",()=>{
  const {run,el}=appContext();
  el.scrollLeft=880;
  run('store.set("readingMode","page");current={id:"one"};layoutKey=()=>"layout-A";readAnchor=()=>({block:4,offset:8});');
  run('updateProgress=()=>{};readAnchor=()=>({block:4,offset:8});onReadingScroll("page");flushPosition();');
  const pos=run('store.get(POSITION_PREFIX+"one",null)');
  assert.equal(pos.offset,880);assert.equal(pos.anchor.block,4);assert.equal(pos.progress,1);
  // Never replace a valid earlier logical anchor with a reflowed pixel coordinate.
  el.scrollLeft=0;
  run('layoutKey=()=>"layout-B";flushPosition();current={id:"two"};readingPosition=null;');
  assert.equal(run('store.get(POSITION_PREFIX+"one",null).offset'),880);
  assert.equal(run('store.get(POSITION_PREFIX+"two",null)'),null);
});
test("invalid network refresh preserves existing built-in and personal entries",async()=>{
  const {ctx,run}=appContext(async()=>new Response("[]"));
  ctx.location={pathname:"/upto/",search:""};
  ctx.history={replaceState:()=>{}};
  const messages=[];ctx.messages=messages;
  run('sutras=data.concat([{id:"my-existing",title:"개인 경전"}]);showList=()=>{};toast=m=>messages.push(m);');
  await run("refreshList()");
  assert.equal(run("sutras.length"),data.length+1);
  assert.equal(run('sutras.at(-1).id'),"my-existing");
  assert.match(messages.at(-1),/유지/);
});
function swHarness(source=swSource) {
  const scope="https://example.test/upto/", maps=new Map(), handlers={}, network=new Map();
  const key=r=>typeof r==="string"?new URL(r,scope).href:r.url;
  let offline=false;
  const fetchImpl=async req=>{
    if(offline) throw Error("offline");
    const u=key(req);
    if(!network.has(u)) return new Response("missing",{status:404});
    return network.get(u).clone();
  };
  const caches={
    open:async name=>{
      if(!maps.has(name))maps.set(name,new Map());
      const map=maps.get(name);
      return {
        match:async req=>map.get(key(req))?.clone(),
        put:async(req,response)=>{map.set(key(req),response.clone());},
        addAll:async requests=>{
          const batch=[];
          for(const req of requests){const res=await fetchImpl(req);if(!res.ok)throw Error("precache failed");batch.push([key(req),res]);}
          for(const [k,v] of batch)map.set(k,v);
        }
      };
    },
    keys:async()=>[...maps.keys()],
    delete:async name=>maps.delete(name),
  };
  const ctx=vm.createContext({crypto:require("node:crypto").webcrypto,btoa,self:{clients:{claim:async()=>{}},registration:{scope},addEventListener:(type,handler)=>handlers[type]=handler},
    caches,fetch:fetchImpl,Response,Request,Headers,URL,console,setTimeout,clearTimeout});
  vm.runInContext(source,ctx);
  const cacheName=vm.runInContext("CACHE",ctx);
  const files=vm.runInContext("FILES",ctx);
  for (const file of files) {
    const name=file==="./"?"index.html":file.split("?")[0];
    network.set(key(file),new Response(fs.readFileSync(path.join(root,"docs",name))));
  }
  // Simulate a browser falling through when the worker does not intercept.
  const lifecycle=async type=>{
    let promise;handlers[type]({waitUntil:p=>promise=p});await promise;
  };
  const request=async (url,options={})=>{
    const req={url:key(url),method:"GET",mode:"cors",...options};
    let promise;handlers.fetch({request:req,respondWith:p=>promise=p});
    return promise?await promise:req.url.startsWith(scope)?fetchImpl(req):undefined;
  };
  const status=async()=>{
    let pending,answer;
    handlers.message({data:"STATUS",ports:[{postMessage:r=>answer=r}],waitUntil:p=>pending=p});
    await pending;return answer;
  };
  return {status,scope,maps,network,caches,cacheName,files,lifecycle,request,key,setOffline:value=>offline=value};
}
test("release install validates version and all known scripture data",async()=>{
  const h=swHarness();await h.lifecycle("install");
  assert.equal(h.maps.get(h.cacheName).size,h.files.length);
  const other=swHarness();
  other.network.set(other.key("index.html"),new Response(html.replace(/v=\d+/g,"v=1")));
  await assert.rejects(other.lifecycle("install"),/version mismatch/);
  assert.equal(other.maps.has(other.cacheName),false);
});
test("activation retains one prior release and deletes only obsolete numeric caches",async()=>{
  const h=swHarness();await h.lifecycle("install");
  for(const k of ["sutra-v1","sutra-v2","other-app","sutra-v-not-ours"]) await h.caches.open(k);
  await h.lifecycle("activate");
  assert.equal(h.maps.has("sutra-v1"),false);
  assert.ok(h.maps.has("sutra-v2"));
  assert.equal(h.maps.has("other-app"),true);
  assert.equal(h.maps.has("sutra-v-not-ours"),true);
  assert.equal(h.maps.has(h.cacheName),true);
});
// Since V106 the catalog belongs to the sealed release. Only a full install
// may introduce new bytes, even when an isolated JSON response looks valid.
function candidate(list) {
  const json=JSON.stringify(list);
  const digest=require("node:crypto").createHash("sha256").update(json).digest("base64");
  const h=swHarness(swSource.replace(/"data\/sutras.json": "[^"]+"/, '"data/sutras.json": "'+digest+'"'));
  h.network.set(h.key("data/sutras.json"),new Response(json));
  return h;
}
test("refresh keeps the sealed catalog through newer, invalid and offline responses",async()=>{
  const h=swHarness();await h.lifecycle("install");
  for(const [i,list] of [[1,[...data,{...data[0],id:"new-book"}]],[2,[]],[3,null]]){
    const url="data/sutras.json?refresh="+i;
    h.network.set(h.key(url),Response.json(list));
    if(!list) h.setOffline(true);
    assert.deepEqual(await (await h.request(url)).json(),data);
  }
});
test("offline navigation keeps coherent shell and never substitutes stale different-version asset",async()=>{
  const h=swHarness();await h.lifecycle("install");
  h.network.set(h.key("?v=999"),new Response("new online shell"));
  assert.equal(await (await h.request("?v=999",{mode:"navigate"})).text(),html);
  h.setOffline(true);
  assert.equal(await (await h.request("?v=999",{mode:"navigate"})).text(),html);
  const versionAsset=h.files.find(x=>x.startsWith("app.js?"));
  assert.equal(await (await h.request(versionAsset)).text(),appSource);
  await assert.rejects(h.request("app.js?v=999"),/offline/);
  assert.equal(await h.request("https://example.test/another-app/app.js"),undefined);
});

test("data-only cache bump can keep the same versioned app shell",async()=>{
  const h=swHarness(swSource.replace(/const CACHE = "sutra-v\d+";/,'const CACHE = "sutra-v9999";'));
  await h.lifecycle("install");
  assert.equal(h.cacheName,"sutra-v9999");
  assert.equal(h.maps.get(h.cacheName).size,h.files.length);
});

test("blocked Cache Storage does not prevent online reading or asset loading",async()=>{
  const h=swHarness();
  h.caches.open=async()=>{throw Error("storage blocked")};
  assert.equal((await (await h.request("data/sutras.json")).json()).length,data.length);
  assert.equal(await (await h.request("app.js")).text(),appSource);
  h.setOffline(true);
  assert.equal((await h.request("data/sutras.json")).status,503);
  assert.equal((await h.request("./",{mode:"navigate"})).status,503);
});
test("late network data cannot race a pinned catalog or roll it back",async()=>{
  const h=swHarness();await h.lifecycle("install");
  let reads=0;
  for(const k of ["old","new"]) h.network.set(h.key("data/sutras.json?"+k),{clone(){reads++;return Response.json([])}});
  const both=await Promise.all(["old","new"].map(k=>h.request("data/sutras.json?"+k)));
  assert.equal(reads,0);
  for(const r of both) assert.deepEqual(await r.json(),data);
});
test("activation leaves newer pending releases intact",async()=>{
  const h=swHarness();await h.lifecycle("install");
  const future="sutra-v"+(Number(h.cacheName.slice(7))+1);
  await h.caches.open(future);await h.lifecycle("activate");
  assert.ok(h.maps.has(future));
});
test("quota failure still serves verified bytes without storing a partial response",async()=>{
  const h=swHarness();await h.lifecycle("install");
  const cache=await h.caches.open(h.cacheName);
  h.maps.get(h.cacheName).delete(h.key("data/sutras.json"));
  cache.put=async()=>{throw Error("quota")};h.caches.open=async()=>cache;
  assert.deepEqual(await (await h.request("data/sutras.json")).json(),data);
  h.network.set(h.key("data/sutras.json"),Response.json([...data,{...data[0],id:"new-online"}]));
  assert.equal((await h.request("data/sutras.json")).status,503);
  assert.equal(await cache.match("data/sutras.json"),undefined);
});
test("a valid but incomplete catalog cannot replace cached scripture IDs",async()=>{
  const h=swHarness();await h.lifecycle("install");
  h.network.set(h.key("data/sutras.json"),Response.json(data.slice(1)));
  const result=await h.request("data/sutras.json");
  assert.deepEqual(await result.clone().json(),data);
  assert.equal((await result.json()).length,data.length);
  h.setOffline(true);
  assert.equal((await (await h.request("data/sutras.json")).json()).length,data.length);
});
test("a partial refresh without a worker preserves current library and personal entries",async()=>{
  const {ctx,run}=appContext(async()=>Response.json(data.slice(1)));
  ctx.location={pathname:"/upto/",search:""};ctx.history={replaceState:()=>{}};
  ctx.messages=[];
  run('sutras=data.concat([{id:"my-local"}]);showList=()=>{};toast=m=>messages.push(m)');
  await run("refreshList()");
  assert.equal(run("sutras.length"),data.length+1);
  assert.equal(run("sutras.at(-1).id"),"my-local");
  assert.match(ctx.messages.at(-1),/누락/);
});
test("incomplete install rolls back only the candidate release",async()=>{
  const h=swHarness();
  const old=await h.caches.open("sutra-v1");
  await old.put("data/sutras.json",Response.json(data));
  h.network.set(h.key("data/sutras.json"),Response.json(data.slice(1)));
  await assert.rejects(h.lifecycle("install"),/Incomplete scripture/);
  assert.equal(h.maps.has(h.cacheName),false);
  assert.equal((await (await old.match("data/sutras.json")).json()).length,data.length);
});
test("resume skips missing titles and counts unique available IDs including personal texts",()=>{
  const {run}=appContext();
  const state=run('homeState([data[0],{id:"my-one"}],["gone","my-one","my-one",data[0].id],["missing",data[0].id,data[0].id])');
  assert.equal(state.last.id,"my-one");
  assert.equal(state.recent,2);
  assert.equal(state.favorites,1);
  assert.equal(run('homeState(data,[],[]).last'),undefined);
});
test("bulk folding preserves unrelated keys and supports mixed state",()=>{
  const {run}=appContext();
  assert.deepEqual([...run('bulkCollapse(["old","a"],["a","folder"],true)')],["old","a","folder"]);
  assert.deepEqual([...run('bulkCollapse(["old","a"],["a","folder"],false)')],["old"]);
});
test("resume opens stored ID and hides during search or tab filtering",()=>{
  const {run,ctx}=appContext();
  const nodes={};
  ctx.document.getElementById=id=>nodes[id]??={replaceChildren(){this.button=null},append(b){this.button=b}};
  ctx.document.createElement=()=>({children:[],setAttribute(){},append(v){this.children.push(v)}});
  run('sutras=data;store.set(POSITION_PREFIX+data[0].id,{progress:0.43});openSutra=id=>messages.push(id);updateHome("",[data[0].id],[])');
  ctx.messages=[];
  const slot=nodes["home-resume"];
  assert.equal(slot.button.children[2].textContent,"43%");
  slot.button.onclick();
  assert.equal(ctx.messages[0],data[0].id);
  run('updateHome("검색",[data[0].id],[])');
  assert.equal(slot.button,null);
  run('libraryTab="favorites";updateHome("",[data[0].id],[data[0].id])');
  assert.equal(slot.button,null);
  assert.equal(nodes["count-favorites"].textContent,"1");
});
function searchFixture(){
  const harness=appContext();
  harness.ctx.books=[{id:"one",title:"마음",subtitle:"연습",source:"마음 출처",paragraphs:[
    {ko:"첫 문단"},{ko:"마음과 마음",orig:"心心"},{ko:"🌱마음 [.*]"}]},
    {id:"my-two",title:"기록",paragraphs:[{ko:"마음"}]}];
  return harness.run;
}
test("scope filters and library totals include personal texts",()=>{
  const run=searchFixture();
  assert.equal(run('findPassages(books,"마음","all").count'),6);
  assert.equal(run('findPassages(books,"마음","ko").books'),2);
  assert.equal(run('findPassages(books,"마음","title").count'),1);
  assert.equal(run('findPassages(books,"心","ko").count'),0);
  assert.equal(run('findPassages(books,"연습","title").count'),1);
});
test("exact offsets survive missing originals and repeated matches",()=>{
  const run=searchFixture();
  assert.equal(run('findPassages(books,"마음","ko").hits[1].offset'),4);
  assert.equal(run('findPassages(books,"心","orig").hits[1].block'),2);
  assert.equal(run('findPassages(books,"心","orig").hits[1].offset'),1);
  assert.equal(run('findPassages(books,"마음","ko").hits[2].offset'),2);
  assert.equal(run('findPassages(books,"출처","all").hits[0].block'),4);
});
test("literal symbols, blank queries and reader scope",()=>{
  const run=searchFixture();
  assert.equal(run('findPassages(books,"[.*]","all").count'),1);
  assert.equal(run('findPassages(books," ","all").count'),0);
  assert.equal(run('findPassages(books,"연습","all",true).count'),0);
  assert.equal(run('findPassages(books,"마음","all",true).count'),5);
});
test("more results can reach beyond 100 with accurate totals",()=>{
  const run=searchFixture();
  run('books[0].paragraphs=[{ko:"심".repeat(125)}]');
  assert.equal(run('findPassages(books,"심","ko").hits.length'),40);
  assert.equal(run('findPassages(books,"심","ko").count'),125);
  assert.equal(run('findPassages(books,"심","ko",true,160).hits[124].offset'),124);
});
test("outline targets agree with every rendered Korean and original block",()=>{
  const {run}=appContext();
  data.forEach((s,i)=>{
    const rows=run("passageOutline(data["+i+"])");
    let n=0;
    assert.equal(rows.length,s.paragraphs.length);
    s.paragraphs.forEach((p,j)=>{
      assert.equal(rows[j].number,j+1);
      assert.equal(rows[j].ko,n++);
      assert.equal(rows[j].orig,p.orig?n++:null);
      assert.ok(rows[j].preview);
    });
  });
});
test("outline follows explicit volume and chapter markers without inferring chapter boundaries",()=>{
  const {run}=appContext();
  assert.match(run('passageOutline(data.find(s=>s.id==="shurangama-ananda-mind"))[0].title'),/卷第一$/);
  assert.equal(run('passageOutline(data.find(s=>s.id==="ksitigarbha-vow"))[12].title'),"제2품");
  assert.equal(run('passageOutline({subtitle:"제3품",paragraphs:[{ko:"내용"}]})[0].title'),undefined);
  assert.equal(run('passageOutline({paragraphs:[{ko:"[읽기 범위] 오늘"}]})[0].preview'),"오늘");
});
test("personal outline anchors handle missing originals, source and repeated text",()=>{
  const {run}=appContext();
  run('const rows=passageOutline({paragraphs:[{ko:"가"},{ko:"가",orig:"加"},{ko:"가"}]})');
  assert.deepEqual([...run('[0,1,2,3,4].map(b=>outlineIndex(rows,b))')],[0,1,1,2,2]);
  assert.equal(run('rows[0].orig'),null);
  assert.equal(run('rows[1].orig'),2);
  assert.equal(run('rows[2].ko'),3);
});

test("focus reserve measures the real exit control and keeps safe top",()=>{
  const {run,ctx}=appContext();
  let active=true, hidden=false, top=300, height=400;
  const props={};
  const nodes={
    "focus-exit":{get hidden(){return hidden},getBoundingClientRect:()=>({top})},
    "bar":{offsetHeight:0},"font-tools":{offsetHeight:0},"reader-dock":{offsetHeight:0},
    "app":{offsetTop:0,style:{setProperty:(k,v)=>props[k]=v,removeProperty:k=>delete props[k]}}
  };
  ctx.document.body={classList:{contains:()=>active}};
  ctx.document.documentElement={style:{setProperty:(k,v)=>props[k]=v}};
  ctx.document.getElementById=id=>nodes[id];
  ctx.window={get innerHeight(){return height}};
  ctx.getComputedStyle=()=>({paddingTop:"24px"});
  assert.equal(run("focusReserve()"),108);
  assert.equal(run("readerTop()"),24);
  run('store.set("readingMode","page");updatePageHeight()');
  assert.equal(props["--reader-height"],"292px");
  height=360;top=280;run("updatePageHeight()");
  assert.equal(props["--reader-height"],"272px");
  hidden=true;assert.equal(run("focusReserve()"),0);
  hidden=false;active=false;assert.equal(run("focusReserve()"),0);
});
test("focus entry and exit restore the same anchor and return keyboard focus without scroll",()=>{
  const {run,ctx}=appContext();
  const calls=[], nodes={};
  ctx.calls=calls;
  ctx.document.body={classList:{toggle:(k,v)=>calls.push([k,v])}};
  ctx.document.getElementById=id=>nodes[id]??={hidden:true,setAttribute:(k,v)=>calls.push([id,k,v]),focus:options=>calls.push([id,options.preventScroll])};
  run('current={id:"one"};readingPosition={anchor:{block:4,offset:8}};flushPosition=()=>{};updateChrome=()=>{};restorePosition=p=>calls.push([p.anchor.block,p.anchor.offset]);setFocus(true);setFocus(false)');
  assert.equal(nodes["focus-exit"].hidden,true);
  assert.deepEqual(calls.filter(x=>x[0]===4).map(pair=>[...pair]),[[4,8],[4,8]]);
  assert.deepEqual(calls.filter(x=>x[1]===true && x.length===2 && x[0].startsWith?.("focus-")), [["focus-mode",true],["focus-exit",true],["focus-toggle",true]]);
});
test("reader respects reduced motion and progress includes accessible page text",()=>{
  const {run,ctx,el}=appContext();
  ctx.window={matchMedia:()=>({matches:true})};
  assert.equal(run("readerScrollBehavior()"),"auto");
  ctx.window.matchMedia=()=>({matches:false});
  assert.equal(run("readerScrollBehavior()"),"smooth");
  const props={},nodes={"app":el,"reader-progress":{setAttribute:(k,v)=>props[k]=v},"progress-label":{},"page-prev":{},"page-next":{}};
  ctx.document.getElementById=id=>nodes[id];
  el.scrollLeft=880;
  run('current={id:"one"};store.set("readingMode","page");updateProgress()');
  assert.equal(props["aria-valuetext"],"4 / 4페이지");
  assert.equal(nodes["page-next"].disabled,true);
});

function audioContext() {
  const {ctx,run,el,store}=appContext();
  const spoken=[], hints=[];
  const voice={lang:"ko-KR",localService:true};
  const engine={getVoices:()=>[{lang:"ko",localService:false},voice],
    speak:part=>spoken.push(part),cancel:()=>spoken.at(-1)?.onerror()};
  ctx.window={speechSynthesis:engine,SpeechSynthesisUtterance:class {constructor(text){this.text=text}}};
  Object.assign(el,{querySelectorAll:()=>[],firstElementChild:{},lastChild:{},setAttribute(k,v){this[k]=v}});
  ctx.hint=msg=>hints.push(msg);
  run('speechHint=toast=hint;flushPosition=()=>{};current={paragraphs:[{ko:"첫 문단"},{ko:"둘째 풀이",orig:"原文"},{ko:"다음"}]};readingPosition={anchor:{block:2}}');
  return {ctx,run,el,spoken,hints,engine,voice,store};
}
test("manual listening maps original block to Korean only and leaves reading state intact",()=>{
  const {run,spoken,voice,el,store}=audioContext();
  assert.equal(spoken.length,0);
  run("listenParagraph()");
  assert.equal(spoken[0].voice,voice);
  assert.equal(spoken[0].text,"둘째 풀이");
  assert.equal(el.lastChild.textContent,"정지");
  spoken[0].onend();
  assert.equal(el.lastChild.textContent,"듣기");
  assert.equal(spoken.length,1);
  assert.equal(store.size,0);
  assert.equal(run("readingPosition.anchor.block"),2);
});
test("unsupported, unloaded, remote and non-Korean voices never receive text",()=>{
  const {ctx,engine,run,hints,spoken}=audioContext();
  for(const voices of [[],[{lang:"ko-KR",localService:false},{lang:"en",localService:true}]]){
    engine.getVoices=()=>voices;
    run("listenParagraph()");
  }
  delete ctx.window.speechSynthesis;
  run("listenParagraph()");
  assert.equal(hints.length,3);
  assert.equal(spoken.length,0);
});
test("long paragraph finishes once, without advancing to next paragraph",()=>{
  const {run,spoken}=audioContext();
  run('current.paragraphs[1].ko="가".repeat(139)+"🌿"+"나".repeat(160);listenParagraph()');
  for(let i=0;i<3;i++) spoken[i].onend();
  assert.equal(spoken.length,3);
  assert.equal(spoken.map(x=>x.text).join(""),run("current.paragraphs[1].ko"));
  assert.ok(spoken.every(x=>x.text.length<=140&&x.text.isWellFormed()));
  assert.equal(run("narration"),null);
});
test("stop, stale callbacks and engine errors cannot restart speech",()=>{
  const {run,spoken,hints,engine}=audioContext();
  run("listenParagraph();listenParagraph();listenParagraph()");
  spoken[0].onend();spoken[0].onerror();
  assert.equal(run("narration.part")===spoken[1],true);
  spoken[1].onerror();
  assert.equal(run("narration"),null);
  engine.speak=()=>{throw Error("disabled")};
  run("listenParagraph()");
  assert.equal(hints.length,2);
  assert.equal(run("narration"),null);
});

function bilingualContext() {
  const env=audioContext();
  const chinese={lang:"zh-TW",name:"Local Chinese",localService:true};
  env.engine.getVoices=()=>[{lang:"zh-CN",localService:false},env.voice,chinese];
  return {...env,chinese};
}
test("original uses a local Chinese voice without requiring a Korean voice",()=>{
  const {run,engine,chinese,spoken}=bilingualContext();
  engine.getVoices=()=>[chinese];
  run('listenParagraph("orig")');
  assert.equal(spoken[0].voice,chinese);
  assert.equal(spoken[0].text,"原文");
  spoken[0].onend();
  assert.equal(spoken.length,1);
});
test("both finishes all original chunks before switching to Korean exactly once",()=>{
  const {run,spoken,chinese,voice}=bilingualContext();
  run('current.paragraphs[1].orig="文".repeat(160);listenParagraph("both")');
  assert.equal(spoken.length,1);
  spoken[0].onend();spoken[0].onend();
  assert.equal(spoken.length,2);
  spoken[1].onend();
  assert.deepEqual(spoken.map(x=>x.voice),[chinese,chinese,voice]);
  assert.equal(spoken[2].text,"둘째 풀이");
  spoken[2].onend();
  assert.equal(run("narration"),null);
  assert.equal(run("readingPosition.anchor.block"),2);
});
test("missing original or remote-only Chinese blocks both without partial playback",()=>{
  const {run,engine,spoken,hints,voice}=bilingualContext();
  run('listenParagraph("both",0);listenParagraph("orig",0)');
  engine.getVoices=()=>[voice,{lang:"zh_CN",localService:false}];
  run('listenParagraph("both");listenParagraph("orig")');
  assert.equal(spoken.length,0);
  assert.match(hints[0],/원문/);
  assert.match(hints[2],/중국어/);
  assert.equal(hints.length,4);
});
test("stopping during Chinese prevents queued Korean and stale events",()=>{
  const {run,spoken}=bilingualContext();
  run('listenParagraph("both");chooseSpeech()');
  spoken[0].onend();
  assert.equal(spoken.length,1);
  assert.equal(run("narration"),null);
});
test("chooser refreshes installed voices, needs explicit click and releases listener",()=>{
  const {run,ctx,engine,spoken,voice,chinese,el}=bilingualContext();
  let changed,closed,box;
  ctx.document.createElement=()=>({append(...kids){this.lastChild=kids.at(-1);this.children=(this.children||[]).concat(kids)},replaceChildren(...kids){this.children=kids},setAttribute(){}});
  ctx.show=(_,content)=>box=content;
  engine.addEventListener=(_,fn)=>changed=fn;
  engine.removeEventListener=(_,fn)=>{assert.equal(fn,changed);changed=null};
  el.addEventListener=(_,fn)=>closed=fn;
  el.close=()=>closed();
  engine.getVoices=()=>[];
  run("openPanel=show;chooseSpeech()");
  const [autoplay,follow]=box.children;
  const [ko,orig,both]=box.children.filter(c=>c.className==="panel-button");
  assert.equal(autoplay.children[0].checked,false);
  assert.equal(follow.children[0].checked,false);
  assert.ok(ko.disabled&&orig.disabled&&both.disabled);
  engine.getVoices=()=>[voice,chinese];
  changed();
  assert.ok(!ko.disabled&&!orig.disabled&&!both.disabled);
  assert.match(orig.lastChild.textContent,/Local Chinese/);
  assert.equal(spoken.length,0);
  autoplay.children[0].checked=true;
  both.onclick();
  assert.equal(run("narration.continuous"),true);
  assert.equal(changed,null);
  assert.equal(spoken[0].voice,chinese);
  run("stopNarration()");
});

function transportContext() {
  const env=bilingualContext();
  const nodes={listen:env.el,"audio-follow":{setAttribute(k,v){this[k]=v}}};
  env.ctx.document.getElementById=id=>nodes[id]??={};
  env.engine.pause=()=>env.engine.paused=true;
  env.engine.resume=()=>env.engine.paused=false;
  env.run('restorePosition=p=>readingPosition=p');
  return {...env,nodes};
}
test("pause clears timeout and resume continues the same utterance before idle reset",()=>{
  const {run,engine,spoken,nodes}=transportContext();
  run("listenParagraph();toggleNarration()");
  assert.equal(engine.paused,true);
  assert.equal(nodes["audio-toggle"].textContent,"▶ 계속");
  assert.equal(nodes["reading-track"].hidden,true);
  run("toggleNarration()");
  assert.equal(engine.paused,false);
  assert.equal(spoken.length,1);
  spoken[0].onend();
  assert.equal(nodes["audio-track"].hidden,true);
  assert.equal(nodes["reading-track"].hidden,false);
  assert.equal(run("narration"),null);
});
test("a late Chinese end during pause defers Korean until resume",()=>{
  const {run,spoken,voice}=transportContext();
  run('listenParagraph("both");toggleNarration()');
  spoken[0].onend();
  assert.equal(spoken.length,1);
  run("toggleNarration()");
  assert.equal(spoken[1].voice,voice);
  spoken[1].onend();
  assert.equal(run("narration"),null);
});
test("unsupported pause retries only the interrupted chunk and ignores stale callbacks",()=>{
  const {run,spoken,engine,hints}=transportContext();
  delete engine.pause;
  run('current.paragraphs[1].ko="가".repeat(140)+"나".repeat(140)+"끝";listenParagraph()');
  spoken[0].onend();
  run("toggleNarration()");
  spoken[1].onend();
  assert.equal(spoken.length,2);
  assert.match(hints[0],/구간/);
  run("toggleNarration()");
  assert.equal(spoken[2].text,"나".repeat(140));
  spoken[2].onend();
  assert.equal(spoken[3].text,"끝");
  spoken[3].onend();
});
test("manual previous and next honor boundaries and invalidate interrupted playback",()=>{
  const {run,nodes,spoken,engine}=transportContext();
  run("listenParagraph();toggleNarration();moveNarration(-1);moveNarration(-1)");
  assert.equal(engine.paused,false);
  assert.equal(nodes["audio-prev"].disabled,true);
  assert.equal(spoken[1].text,"첫 문단");
  run("moveNarration(1);moveNarration(1);moveNarration(1)");
  spoken[0].onend();spoken[2].onerror();
  assert.equal(spoken.length,4);
  assert.equal(spoken[3].text,"다음");
  assert.equal(run("readingPosition.anchor.block"),3);
  assert.equal(nodes["audio-next"].disabled,true);
  spoken[3].onend();
  assert.equal(run("narration"),null);
});
test("missing original preserves current audio and moving keeps both languages",()=>{
  const {run,spoken,hints,chinese,voice}=transportContext();
  run('listenParagraph("both");moveNarration(1)');
  assert.match(hints[0],/원문/);
  assert.equal(spoken.length,1);
  run('current.paragraphs[2].orig="文";moveNarration(1)');
  assert.equal(spoken[1].voice,chinese);
  assert.equal(run("readingPosition.anchor.block"),4);
  spoken[1].onend();
  assert.equal(spoken[2].voice,voice);
  spoken[2].onend();
});
test("stop during pause clears the engine before another play and ignores old end",()=>{
  const {run,engine,spoken}=transportContext();
  run('listenParagraph("both");toggleNarration();stopNarration();listenParagraph()');
  spoken[0].onend();
  assert.equal(engine.paused,false);
  assert.equal(spoken.length,2);
  spoken[1].onend();
  assert.equal(run("narration"),null);
});

test("saved local voices and speed apply to every bilingual chunk after reload",()=>{
  const {run,ctx,engine,spoken,voice,chinese,store}=bilingualContext();
  ctx.k={lang:"ko-KR",name:"K2",voiceURI:"k2",localService:true};
  ctx.z={lang:"zh-CN",name:"Z2",voiceURI:"z2",localService:true};
  engine.getVoices=()=>[voice,ctx.k,chinese,ctx.z];
  store.set("favorites",'["heart"]');
  run('saveSpeechSetting("ko",voiceKey(k));saveSpeechSetting("orig",voiceKey(z));saveSpeechSetting("rate",1.25)');
  assert.equal(store.get("favorites"),'["heart"]');
  assert.equal(store.size,2);
  run('Object.assign(speechSettings,{ko:"",orig:"",rate:1});Object.assign(speechSettings,readSpeechSettings());current.paragraphs[1].orig="文".repeat(180);listenParagraph("both")');
  spoken[0].onend();spoken[1].onend();spoken[2].onend();
  assert.deepEqual(spoken.map(p=>p.voice),[ctx.z,ctx.z,ctx.k]);
  assert.deepEqual(spoken.map(p=>p.rate),[1.25,1.25,1.25]);
});
test("missing preferred voice falls back locally, keeps preference and recovers on return",()=>{
  const {run,ctx,engine,voice,spoken}=audioContext();
  ctx.preferred={name:"Other",lang:"ko-KR",localService:false};
  engine.getVoices=()=>[ctx.preferred,voice];
  run('saveSpeechSetting("ko",voiceKey(preferred));listenParagraph()');
  assert.equal(spoken[0].voice,voice);
  spoken[0].onend();
  ctx.preferred.localService=true;
  run("listenParagraph()");
  assert.equal(spoken[1].voice,ctx.preferred);
  spoken[1].onend();
});
test("malformed and out of range saved values use safe defaults",()=>{
  const {run,store}=audioContext();
  for (const value of ['{','null','{"rate":99,"ko":true,"orig":2}','{"rate":"1.5"}']) {
    store.set("sutraSpeechSettings",value);
    assert.deepEqual({...run("readSpeechSettings()")},{rate:1,ko:"",orig:""});
  }
});
test("blocked storage still allows a slower session and an extended watchdog",()=>{
  const {run,ctx,spoken}=audioContext();
  ctx.localStorage.setItem=()=>{throw Error("full")};
  assert.equal(run('saveSpeechSetting("rate",0.6)'),false);
  run("listenParagraph()");
  assert.equal(spoken[0].rate,0.6);
  assert.equal(run("narration.timeout"),150000);
  spoken[0].onend();
});
test("settings panel lists matching local voices only and does not autoplay on changes",()=>{
  const {run,ctx,engine,el,voice,chinese,spoken,store}=bilingualContext();
  let box;
  ctx.document.createElement=()=>({append(...kids){this.lastChild=kids.at(-1);this.children=(this.children||[]).concat(kids)},
    replaceChildren(...kids){this.children=kids},setAttribute(){}});
  ctx.show=(_,content)=>box=content;
  el.addEventListener=()=>{};
  engine.getVoices=()=>[voice,chinese,{lang:"ko",localService:false},{lang:"en",localService:true}];
  run("openPanel=show;chooseSpeech()");
  const [rate,ko,zh]=box.children.find(row=>row.className==="speech-settings").children.map(row=>row.lastChild);
  assert.equal(ko.children.length,2);
  assert.equal(zh.children.length,2);
  rate.value="1.5";rate.onchange();
  ko.value=ko.children[1].value;ko.onchange();
  zh.value=zh.children[1].value;zh.onchange();
  assert.deepEqual(JSON.parse(store.get("sutraSpeechSettings")),{rate:1.5,ko:ko.value,orig:zh.value});
  assert.equal(spoken.length,0);
});

function continuousContext() {
  const env=transportContext();
  const {ctx,run,nodes}=env;
  const panels=[];
  ctx.document.createElement=()=>({append(...items){this.children=(this.children||[]).concat(items)},setAttribute(){}});
  ctx.recordPanel=(title,content)=>panels.push({title,content});
  ctx.browseCount=0;
  nodes.panel={close(){}};
  run('openPanel=recordPanel;showList=()=>browseCount++;current.title="연습"');
  return {...env,panels};
}
test("continuous Korean follows the entire library in order and stops at each book",()=>{
  const {run,ctx,spoken,panels,store}=continuousContext();
  let count=0;
  for (const book of data) {
    ctx.book=book;
    run('current=book;listenParagraph("ko",0,true)');
    for (const [index,p] of book.paragraphs.entries()) {
      let result="";
      while (run("narration?.index")===index) {
        assert.equal(spoken.length,count+1);
        const part=spoken[count++];
        result+=part.text;
        part.onend();
        part.onend();
        assert.ok(count<20000);
      }
      assert.equal(result.replace(/\s/g,""),p.ko.replace(/\s/g,""));
    }
    assert.equal(run("narration"),null);
    assert.equal(spoken.length,count);
    assert.equal(panels.at(-1).title,"연속 재생 완료");
  }
  assert.equal(panels.length,data.length);
  assert.equal(ctx.browseCount,0);
  panels.at(-1).content.children[2].onclick();
  assert.equal(ctx.browseCount,1);
  assert.equal(spoken.length,count);
  assert.equal(store.size,data.length);
  for (const book of data) {
    const point=JSON.parse(store.get("audioPosition:"+book.id));
    assert.equal(point.index,book.paragraphs.length);
  }
});
test("continuous both completes both languages at the selected rate before moving",()=>{
  const {run,spoken,voice,chinese,panels}=continuousContext();
  run('current.paragraphs[2].orig="末";speechSettings.rate=1.25;listenParagraph("both",1,true)');
  for (let i=0;i<4;i++) {
    assert.equal(spoken.length,i+1);
    assert.equal(spoken[i].rate,1.25);
    assert.equal(spoken[i].voice,i%2?voice:chinese);
    spoken[i].onend();
  }
  assert.deepEqual(spoken.map(p=>p.text),["原文","둘째 풀이","末","다음"]);
  assert.equal(panels.length,1);
});
test("continuous stops before missing text or lost local voice without changing modes",()=>{
  for(const mode of ["orig","both","ko"]) {
    const {run,spoken,hints,engine}=continuousContext();
    run('listenParagraph("'+mode+'",1,true)');
    if(mode==="ko") engine.getVoices=()=>[{lang:"ko",localService:false}];
    spoken[0].onend();
    if(mode==="both") spoken[1].onend();
    assert.equal(run("narration"),null);
    assert.equal(spoken.length,mode==="both"?2:1);
    assert.match(hints[0],/3문단/);
  }
});
test("continuous pause at paragraph boundary waits for resume and stop invalidates late ends",()=>{
  const {run,spoken,nodes}=continuousContext();
  run('listenParagraph("ko",0,true);toggleNarration()');
  spoken[0].onend();
  assert.equal(spoken.length,1);
  run("toggleNarration()");
  assert.equal(spoken[1].text,"둘째 풀이");
  assert.equal(nodes["audio-number"].textContent,"2 / 3");
  assert.match(nodes["audio-follow"]["aria-label"],/연속 재생/);
  run("stopNarration()");
  spoken[1].onend();
  assert.equal(spoken.length,2);
  assert.equal(nodes["audio-track"].hidden,true);
});
test("manual navigation preserves opt-in but subsequent independent play is single paragraph",()=>{
  const {run,spoken}=continuousContext();
  run('listenParagraph("ko",0,true);moveNarration(1)');
  spoken[0].onend();
  spoken[1].onend();
  assert.equal(spoken[2].text,"다음");
  spoken[2].onend();
  run('listenParagraph("ko",0)');
  spoken[3].onend();
  assert.equal(spoken.length,4);
  assert.equal(run("narration"),null);
});
test("no automatic advance on speech error, document hide or book change",()=>{
  for (const event of ["error","hidden","change"]) {
    const {run,ctx,spoken,panels}=continuousContext();
    run('listenParagraph("ko",0,true)');
    if (event==="hidden") ctx.document.visibilityState="hidden";
    if (event==="change") run("current=data[0]");
    if (event==="error") spoken[0].onerror();
    spoken[0].onend();
    assert.equal(spoken.length,1);
    assert.equal(run("narration"),null);
    assert.equal(panels.length,0);
  }
});

function syncContext() {
  const env=transportContext();
  const {ctx,nodes,run}=env;
  const marked=new Set(), moves=[];
  const blocks=Array.from({length:5},(_,i)=>({
    classList:{add:()=>marked.add(i),remove:()=>marked.delete(i)}
  }));
  nodes.app={querySelectorAll:()=>blocks,getBoundingClientRect:()=>({left:0,right:375})};
  nodes["reader-dock"]={getBoundingClientRect:()=>({top:620})};
  ctx.rect={top:180,bottom:204,left:20,right:40};
  ctx.moves=moves;
  run('readerTop=()=>110;characterRect=()=>rect;restorePosition=p=>moves.push([p.anchor.block,p.anchor.offset])');
  return {...env,marked,moves};
}
test("start events mark original then explanation without changing text or moving by default",()=>{
  const {run,ctx,spoken,marked,moves}=syncContext();
  ctx.rect.top=20;
  const before=run("JSON.stringify(current)");
  run('listenParagraph("both",1)');
  assert.equal(marked.size,0);
  spoken[0].onstart();
  assert.deepEqual([...marked],[2]);
  spoken[0].onend();
  spoken[1].onstart();
  spoken[0].onstart();
  assert.deepEqual([...marked],[1]);
  run("toggleNarration()");
  assert.deepEqual([...marked],[1]);
  run("toggleNarration()");
  spoken[1].onend();
  assert.equal(marked.size,0);
  assert.equal(moves.length,0);
  assert.equal(run("JSON.stringify(current)"),before);
});
test("scroll follow moves only outside the reading area and can be disabled mid-session",()=>{
  const {run,ctx,spoken,nodes,moves,marked}=syncContext();
  run('listenParagraph("ko",0,true,true)');
  spoken[0].onstart();
  assert.equal(moves.length,0);
  ctx.rect.bottom=650;
  spoken[0].onend();spoken[1].onstart();
  assert.deepEqual([...moves[0]],[1,0]);
  run("toggleFollow()");
  assert.equal(nodes["audio-follow"]["aria-pressed"],"false");
  spoken[1].onend();spoken[2].onstart();
  assert.deepEqual([...marked],[3]);
  assert.equal(moves.length,1);
  run("toggleFollow()");
  assert.deepEqual([...moves[1]],[3,0]);
  run("stopNarration()");
  spoken[2].onstart();
  assert.equal(marked.size,0);
});
test("paged follow targets actual chunk offsets with leading whitespace and no word timing",()=>{
  const {run,ctx,spoken,store,moves,marked}=syncContext();
  store.set("readingMode",'"page"');
  ctx.rect.left=-300;
  run('current.paragraphs[1].ko="  "+"가".repeat(140)+"  끝 ";listenParagraph("ko",1,false,true)');
  spoken[0].onstart();
  assert.deepEqual([...moves[0]],[1,2]);
  ctx.rect.left=390;ctx.rect.right=410;
  spoken[0].onend();spoken[1].onstart();
  assert.deepEqual([...moves[1]],[1,144]);
  assert.deepEqual([...marked],[1]);
  spoken[1].onerror();
  assert.equal(marked.size,0);
});
test("manual navigation retains follow and stale starts do not reactivate old blocks",()=>{
  const {run,spoken,marked,nodes}=syncContext();
  run('listenParagraph("ko",0,true,true)');
  spoken[0].onstart();
  run("moveNarration(1)");
  spoken[1].onstart();spoken[0].onstart();spoken[0].onend();
  assert.deepEqual([...marked],[1]);
  assert.equal(nodes["audio-follow"]["aria-pressed"],"true");
  assert.equal(nodes["audio-number"].textContent,"2 / 3");
  run("stopNarration()");
  assert.equal(marked.size,0);
});

function resumeContext() {
  const env=syncContext();
  const {run,ctx,nodes}=env;
  run('current.id="one";current.paragraphs[1].ko="  "+"가".repeat(140)+"  나머지 풀이"');
  ctx.document.createElement=()=>({
    append(...items){this.children=(this.children||[]).concat(items);this.lastChild=items.at(-1)},
    replaceChildren(...items){this.children=items},setAttribute(){}
  });
  nodes.panel={close(){},addEventListener(){}};
  ctx.present=(_,box)=>env.box=box;
  run("openPanel=present");
  env.chooser=()=>{
    run("chooseSpeech()");
    return env.box.children.find(c=>c.className?.includes("audio-resume"));
  };
  return env;
}
test("fresh session resumes a stopped chunk only on tap, retaining visual progress and bookmarks",()=>{
  const a=resumeContext();
  a.store.set("readingPosition:one",JSON.stringify({anchor:{block:0,offset:8}}));
  a.store.set("bookmarks:one","[]");
  a.run('listenParagraph("ko",1,true)');
  a.spoken[0].onstart();a.spoken[0].onend();a.spoken[1].onstart();
  a.run("stopNarration()");
  a.spoken[1].onend();
  const b=resumeContext();
  for(const [key,value] of a.store) b.store.set(key,value);
  b.run("readingPosition={anchor:{block:0,offset:8}}");
  const resume=b.chooser();
  assert.equal(b.spoken.length,0);
  assert.equal(resume.disabled,false);
  assert.match(resume.children[0],/2문단/);
  resume.onclick();
  assert.equal(b.spoken[0].text,"나머지 풀이");
  b.spoken[0].onstart();
  assert.equal(b.run("narration.anchor.offset"),144);
  assert.equal(b.run("narration.continuous"),false);
  assert.equal(b.run("readingPosition.anchor.block"),0);
  assert.equal(b.moves.length,0);
  assert.equal(b.store.get("readingPosition:one"),a.store.get("readingPosition:one"));
  assert.equal(b.store.get("bookmarks:one"),"[]");
  assert.doesNotMatch(b.store.get("audioPosition:one"),/풀이|가/);
  b.spoken[0].onend();
  assert.equal(b.run("audioPoint(current).index"),2);
});
test("resuming bilingual explanation skips completed original, then restores both on next paragraph",()=>{
  const a=resumeContext();
  a.run('current.paragraphs[2].orig="末";listenParagraph("both",1)');
  a.spoken[0].onend();
  a.run("stopNarration()");
  const button=a.chooser();
  a.box.children[0].children[0].checked=true;
  button.onclick();
  assert.equal(a.spoken[2].voice,a.voice);
  a.spoken[2].onend();a.spoken[3].onend();
  assert.equal(a.spoken[4].voice,a.chinese);
  assert.equal(a.spoken[4].text,"末");
  a.run("stopNarration()");
});
test("audio records are isolated, completed or invalid positions cannot replay automatically",()=>{
  const a=resumeContext();
  a.run('listenParagraph("ko",2)');
  a.spoken[0].onend();
  assert.equal(a.run('audioPoint(current).done'),true);
  assert.equal(a.chooser(),undefined);
  a.run('current.id="two"');
  assert.equal(a.run("audioPoint(current)"),null);
  for (const bad of ["{", "null", '{"index":-1,"count":3,"field":"ko","mode":"ko","offset":0}', '{"index":0,"count":3,"length":4,"field":"ko","mode":"ko","offset":900}']) {
    a.store.set("audioPosition:two",bad);
    assert.equal(a.chooser(),undefined);
  }
  assert.equal(a.spoken.length,1);
});
test("storage failure keeps session checkpoint and missing local voice disables resume",()=>{
  const a=resumeContext();
  a.ctx.localStorage.setItem=()=>{throw Error("quota")};
  a.run('listenParagraph("ko",1)');
  a.spoken[0].onstart();a.spoken[0].onend();
  a.run("stopNarration()");
  assert.equal(a.hints.length,1);
  assert.equal(a.run("audioPoint(current).offset"),144);
  a.engine.getVoices=()=>[{lang:"ko",localService:false}];
  assert.equal(a.chooser().disabled,true);
  assert.equal(a.spoken.length,2);
});

function backupEnv() {
  const env=appContext(), {ctx,store,run}=env;
  ctx.localStorage.removeItem=k=>store.delete(k);
  ctx.localStorage.key=i=>[...store.keys()][i];
  Object.defineProperty(ctx.localStorage,"length",{get:()=>store.size});
  run("sutras=data.slice()");
  return env;
}
function backupFixture() {
  const a=backupEnv();
  a.run(`
    store.set("myFolders",[{id:"folder-1",name:"공부"}]);
    store.set("mySutras",[{id:"my-1",title:"내 글",folderId:"folder-1",paragraphs:[{ko:"개인 자료"}]}]);
    store.set("favorites",["heart","my-1"]);
    store.set("last","heart");store.set("recentSutras",["heart","my-1"]);
    store.set("theme","dark");store.set("fs",23);store.set("readingMode","page");
    store.set("readerStyle",STYLE_DEFAULTS);store.set("librarySort","recent");store.set("collapsedGroups",["내 경전"]);
    store.set(SPEECH_KEY,{rate:1.25,ko:"",orig:""});
    store.set("readingPosition:heart",{id:"heart",mode:"page",offset:375,progress:0.4,anchor:{block:0,offset:2},layout:"old"});
    store.set("scroll:heart",200);store.set("scroll:my-1",77);
    store.set("audioPosition:my-1",{index:0,mode:"ko",field:"ko",offset:1,length:5,count:1});
    store.set("bookmarks:my-1",[{id:"m",snippet:"자료",date:1,anchor:{block:0,offset:3}}]);
    store.set("foreign-secret","private");
  `);
  return JSON.parse(a.run("JSON.stringify(fullBackup())"));
}
test("full backup round trip restores both position formats, favorites, settings and personal audio",()=>{
  const {ctx,run,store}=backupEnv();
  ctx.file=backupFixture();
  assert.ok(!JSON.stringify(ctx.file).includes("foreign-secret"));
  assert.ok(!JSON.stringify(ctx.file).includes(ctx.data[0].paragraphs[0].ko));
  run("const plan=restorePlan(file)");
  assert.equal(store.size,0);
  run("applyBackup(plan)");
  assert.deepEqual(JSON.parse(store.get("favorites")),["heart","my-1"]);
  assert.equal(JSON.parse(store.get("readingPosition:heart")).anchor.offset,2);
  assert.equal(store.get("scroll:my-1"),"77");
  assert.equal(store.get("scroll:heart"),"200");
  assert.equal(run('audioPoint(plan.personal[0]).offset'),1);
  assert.equal(run('readSpeechSettings().rate'),1.25);
  assert.equal(run('bookmarks("my-1").length'),1);
  assert.equal(run('readingMode()'),"page");
  assert.equal(run('restorePlan(file).changes.length'),0);
  assert.equal(run('restorePlan(file).counts.skipped'),0);
  run('file.books.find(b=>b.id==="heart").position.offset=780');
  assert.equal(run('restorePlan(file).counts.skipped'),1);
});
test("V1 restores only private folders and books, ignoring injected state",()=>{
  const {ctx,run,store}=backupEnv();
  ctx.file={...backupFixture(),version:1};
  run("applyBackup(restorePlan(file))");
  assert.deepEqual([...store.keys()],["myFolders","mySutras"]);
});
test("existing favorites merge, local positions win, conflicting personal text never receives marks",()=>{
  const {ctx,run,store}=backupEnv();
  ctx.file=backupFixture();
  run('store.set("favorites",["local"]);store.set("scroll:heart",91);store.set("theme","sepia");store.set("mySutras",[{id:"my-1",paragraphs:[{ko:"다른 글"}]}]);applyBackup(restorePlan(file))');
  assert.deepEqual(JSON.parse(store.get("favorites")),["local","heart"]);
  assert.equal(store.get("scroll:heart"),"91");
  assert.equal(store.has("readingPosition:heart"),false);
  assert.equal(store.has("bookmarks:my-1"),false);
  assert.equal(store.get("theme"),'"sepia"');
});
test("unsupported backups, malformed settings and stale previews cannot overwrite local changes",()=>{
  const {ctx,run,store}=backupEnv();
  ctx.file=backupFixture();
  assert.throws(()=>run("restorePlan({...file,version:99})"));
  assert.throws(()=>run("restorePlan({...file,settings:{fs:-1}})"));
  assert.equal(store.size,0);
  run('const plan=restorePlan(file);store.set("favorites",["new"])');
  assert.throws(()=>run("applyBackup(plan)"));
  assert.equal(store.size,1);
});
test("quota error rolls back only keys written by this restore",()=>{
  const {ctx,run,store}=backupEnv();
  ctx.file=backupFixture();
  store.set("favorites",'["old"]');store.set("unrelated","keep");
  const old=ctx.localStorage.setItem;
  ctx.localStorage.setItem=(k,v)=>{if(k==="theme") throw Error("full");old(k,v)};
  assert.throws(()=>run("applyBackup(restorePlan(file))"));
  assert.deepEqual([...store],[["favorites",'["old"]'],["unrelated","keep"]]);
});

function viewContext(book) {
  const env=appContext(), {ctx,run}=env;
  const blocks=[], notice={}, select={}, article={dataset:{},querySelectorAll:()=>blocks,querySelector:()=>notice};
  for(const p of book.paragraphs) {
    const parentElement={};
    for(const field of p.orig ? ["ko","orig"] : ["ko"]) {
      blocks.push({parentElement,textContent:p[field],classList:{contains:name=>name==="orig"&&field==="orig"}});
    }
  }
  const app={querySelector:()=>article,querySelectorAll:()=>blocks};
  ctx.document.getElementById=id=>id==="app"?app:select;
  ctx.book=book;
  run('current=book;flushPosition=()=>{};restorePosition=p=>readingPosition=p;toast=()=>{}');
  return {...env,blocks,notice,select};
}
test("all built-ins retain canonical block order, content and anchor pairs across views",()=>{
  for(const book of data) {
    const {run,blocks,select,notice}=viewContext(book);
    const original=blocks.map(b=>b.textContent);
    run('applyTextView("orig")');
    const originals=book.paragraphs.filter(p=>p.orig);
    assert.equal(select.disabled,!originals.length);
    assert.equal(blocks.filter(b=>!b.hidden).length,originals.length||book.paragraphs.length);
    assert.equal(!notice.hidden,!!originals.length&&originals.length!==book.paragraphs.length);
    const rows=run("passageOutline(current)");
    for (const r of rows) if(r.orig!==null)
      assert.equal(run('visibleAnchor({block:'+r.ko+',offset:1}).block'),r.orig);
    run('applyTextView("ko")');
    assert.equal(blocks.filter(b=>!b.hidden).length,book.paragraphs.length);
    for(const r of rows) if(r.orig!==null)
      assert.equal(run('visibleAnchor({block:'+r.orig+',offset:1}).block'),r.ko);
    run('applyTextView("both")');
    assert.deepEqual(blocks.map(b=>b.textContent),original);
    assert.ok(blocks.every(b=>!b.hidden));
  }
});
test("switching and revealing a hidden bookmark keep the saved preference and character offset",()=>{
  const {run,blocks,store}=viewContext(data[0]);
  run('readingPosition={anchor:{block:2,offset:5}};changeTextView("orig")');
  assert.equal(blocks[2].hidden,true);
  assert.equal(run("visibleAnchor(readingPosition.anchor).block"),3);
  assert.equal(run("readingPosition.anchor.offset"),5);
  run('revealBlock(2)');
  assert.equal(blocks[2].hidden,false);
  assert.equal(store.get("textView"),'"orig"');
  assert.equal(run('visibleAnchor(readingPosition.anchor).offset'),5);
});
test("personal books without originals stay readable and do not reset the global preference",()=>{
  const {run,store,select,blocks}=viewContext({paragraphs:[{ko:"개인 글"}]});
  run('store.set("textView","orig");applyTextView("orig")');
  assert.equal(select.value,"ko");
  assert.equal(select.disabled,true);
  assert.equal(blocks[0].hidden,false);
  assert.equal(store.get("textView"),'"orig"');
});
test("full backup round trips view choice and rejects unknown values",()=>{
  const a=backupEnv(),b=backupEnv();
  b.ctx.file=a.run('store.set("textView","ko");fullBackup()');
  b.run('applyBackup(restorePlan(file))');
  assert.equal(b.store.get("textView"),'"ko"');
  assert.throws(()=>b.run('file.settings.textView="invalid";restorePlan(file)'));
});

test("presets preserve personal typography, reading mode, view and anchor across switches",()=>{
  const {run,store}=appContext();
  run('store.set("fs",25);store.set("theme","white");store.set("readerStyle",{...STYLE_DEFAULTS,leading:2});store.set("readingMode","page");store.set("textView","orig")');
  const before=[...store];
  run('current={id:"one"};readingPosition={anchor:{block:3,offset:9}};flushPosition=()=>{};applySettings=()=>{};restorePosition=p=>readingPosition=p');
  for(const [id,size,theme] of [["paper",21,"sepia"],["night",21,"dark"],["large",28,"light"],["study",22,"white"]]){
    assert.equal(run('selectPreset("'+id+'")'),true);
    assert.equal(run("readingAppearance().fs"),size);
    assert.equal(run("readingAppearance().theme"),theme);
    assert.equal(run("readingPosition.anchor.offset"),9);
  }
  run('selectPreset("personal")');
  for(const [key,value] of before) assert.equal(store.get(key),value);
  assert.equal(run('readingAppearance().style.leading'),2);
  assert.equal(run('readingAppearance().fs'),25);
});
test("adjustments and reset are isolated per preset, including toolbar changes",()=>{
  const {run}=appContext();
  run('applySettings=()=>{};selectPreset("paper");changeLayoutSetting("fs",30);changeLayoutSetting("theme","dark");changeLayoutSetting("margin",16);selectPreset("night")');
  assert.equal(run("readingAppearance().fs"),21);
  run('selectPreset("paper")');
  assert.equal(run("readingAppearance().style.margin"),16);
  assert.equal(run("readingAppearance().theme"),"dark");
  assert.equal(run("readingAppearance().fs"),30);
  run('selectPreset("paper",true)');
  assert.equal(run("readingAppearance().fs"),21);
  assert.equal(run("readingAppearance().theme"),"sepia");
  assert.equal(run('selectPreset("unknown")'),false);
});
test("preset backup restores on fresh devices and respects existing personal settings",()=>{
  const a=backupEnv(), b=backupEnv(), c=backupEnv();
  b.ctx.file=c.ctx.file=a.run('applySettings=()=>{};selectPreset("study");saveAppearance("fs",27);fullBackup()');
  b.run('applyBackup(restorePlan(file))');
  assert.equal(b.run("readingAppearance().fs"),27);
  c.run('store.set("fs",24);applyBackup(restorePlan(file))');
  assert.equal(c.run("readingAppearance().fs"),24);
  assert.throws(()=>b.run('file.settings.readingPresets.custom.study.fs=100;restorePlan(file)'));
});
test("all themes provide at least 4.5:1 contrast for body and secondary text on background and card",()=>{
  const css=fs.readFileSync(path.join(root,"docs/style.css"),"utf8");
  function luminance(hex){
    const rgb=hex.match(/../g).map(v=>parseInt(v,16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
    return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
  }
  for(const selector of [":root",'[data-theme="dark"]','[data-theme="sepia"]','[data-theme="white"]']){
    const rule=css.split(selector)[1].split("}")[0];
    const l=k=>luminance(rule.match(new RegExp("--"+k+":#([a-f0-9]{6})"))[1]);
    for(const fg of ["fg","muted","accent"]) for(const bg of ["bg","card"]) {
      const a=l(fg),b=l(bg);
      assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,selector+fg+bg);
    }
  }
});

test("public paragraph links round-trip all built-ins independent of list order and view",()=>{
  const {run}=appContext();
  assert.ok(run(`data.every(s=>s.paragraphs.every((p,i)=>{
    const url=passageURL(s,i+1);
    if (url!=="https://uptoro.github.io/upto/#passage/"+s.id+"/"+(i+1)) return false;
    const link=resolvePassage(new URL(url).hash.slice(1),[...data].reverse());
    return link.id===s.id && link.row.number===i+1 && link.row.ko===passageOutline(s)[i].ko;
  }))`));
});
test("private, malformed, stale and out-of-bounds links cannot open any paragraph",()=>{
  const {run}=appContext();
  assert.equal(run('const personal={id:"my-secret",paragraphs:[{ko:"private"}]};passageURL(personal,1)'),null);
  for(const suffix of ["my-secret/1","heart/0","heart/-1","heart/1.5","heart/1/x","heart/99999999999999999","heart/11","unknown/1","%/3"]) {
    assert.equal(run('resolvePassage('+JSON.stringify("passage/"+suffix)+',[...data,personal])'),null);
  }
});
test("preview keeps last book and saved anchor until actual navigation",()=>{
  const {run,store}=appContext();
  run(`store.set("last","sample-long");store.set(POSITION_PREFIX+"heart",{offset:77});
    previewAnchor={block:4,offset:0};writePosition({id:"heart",anchor:previewAnchor,offset:23})`);
  assert.equal(run('store.get(POSITION_PREFIX+"heart").offset'),77);
  assert.equal(JSON.parse(store.get("last")),"sample-long");
  run('current=data[0];writePosition({id:"heart",anchor:{block:5,offset:0},offset:55})');
  assert.equal(run('store.get(POSITION_PREFIX+"heart").offset'),77);
  run('beginReadingFromPreview();writePosition({id:"heart",anchor:{block:5,offset:0},offset:55})');
  assert.equal(run('store.get(POSITION_PREFIX+"heart").offset'),55);
  assert.equal(JSON.parse(store.get("last")),"heart");
});
test("share panel requires user action, supports manual copy and never sends text",async()=>{
  const {ctx,run}=appContext();
  let box,sent,selected=false;
  ctx.navigator={share:async payload=>{sent=payload}};
  ctx.openPanel=(_,content)=>{box=content};
  ctx.document.createElement=()=>({children:[],append(...items){this.children.push(...items)},setAttribute(){},focus(){},select(){selected=true}});
  run("current=data[0];showPassageShare(passageOutline(current)[2])");
  assert.equal(sent,undefined);
  const button=label=>box.children.find(c=>c.textContent===label);
  await button("링크 복사").onclick();
  assert.ok(selected);
  await button("기기에서 공유").onclick();
  assert.equal(sent.url,"https://uptoro.github.io/upto/#passage/heart/3");
  assert.deepEqual(Object.keys(sent).sort(),["title","url"]);
});

test("ink anchors survive insertion, distinguish repeats and exclude edited paragraphs",()=>{
  const {run}=appContext();
  assert.ok(run(`data.every(s=>new Set(inkAnchors(s)).size===s.paragraphs.length)`));
  run('const a={ko:"가"},b={ko:"나",orig:"文"},keys=inkAnchors({paragraphs:[a,b,a]})');
  assert.ok(run('keys[0]!==keys[2] && keys[1]===inkAnchors({paragraphs:[b]})[0]'));
  assert.notEqual(run('keys[1]'),run('inkAnchors({paragraphs:[{...b,orig:"字"}]})[0]'));
});
test("highlighter changes only paint on both blocks, switches colors, erases and resumes navigation",()=>{
  const {ctx,run,store,blocks}=viewContext(data[0]);
  for(const block of blocks) block.dataset={};
  const original=blocks.map(b=>b.textContent);
  ctx.document.createElement=()=>({children:[],dataset:{},append(...items){this.children.push(...items)},setAttribute(){}});
  run(`const ui=inkTools(current), main={firstChild:{textContent:"2문단"},dataset:{}};
    let moved=false;ui.bind(passageOutline(current)[1],main,()=>moved=true);
    ui.bar.children[1].onclick();main.onclick()`);
  assert.equal(blocks[2].dataset.ink,"yellow");
  assert.equal(blocks[3].dataset.ink,"yellow");
  assert.equal(blocks[0].dataset.ink,undefined);
  run('ui.bar.children[2].onclick();main.onclick()');
  assert.equal(run('inkMap(current).get(inkAnchors(current)[1])'),"mint");
  assert.equal(JSON.parse(store.get("highlights:heart")).length,1);
  run('ui.bar.children[4].onclick();main.onclick()');
  assert.equal(blocks[2].dataset.ink,undefined);
  assert.equal(blocks[3].dataset.ink,undefined);
  assert.equal(run('moved'),false);
  assert.equal(run('ui.bar.children[0].onclick();main.onclick();moved'),true);
  assert.deepEqual(blocks.map(b=>b.textContent),original);
});
test("highlight-only backup merges safely, rejects invalid colors and keeps local conflicts",()=>{
  const a=backupEnv(),b=backupEnv();
  a.run('saveInk(data[0],inkAnchors(data[0])[0],"pink")');
  b.ctx.file=JSON.parse(a.run("JSON.stringify(fullBackup())"));
  assert.equal(b.run("const plan=restorePlan(file);plan.counts.highlights"),1);
  b.run("applyBackup(plan)");
  assert.equal(b.run("restorePlan(file).changes.length"),0);
  b.run('saveInk(data[0],inkAnchors(data[0])[0],"mint")');
  assert.equal(b.run('restorePlan(file).counts.skipped'),1);
  assert.equal(b.run('inkMap(data[0]).get(inkAnchors(data[0])[0])'),"mint");
  assert.throws(()=>b.run('file.books[0].highlights[0].color="bad";restorePlan(file)'));
});
test("personal highlights stay separate and failed writes leave earlier colors intact",()=>{
  const {ctx,run}=backupEnv();
  run('const book={...data[0],id:"my-1"},key=inkAnchors(book)[0];saveInk(book,key,"mint")');
  assert.equal(run("inkMap(data[0]).size"),0);
  ctx.localStorage.setItem=()=>{throw Error("quota")};
  assert.throws(()=>run('saveInk(book,key,"pink")'));
  assert.equal(run("inkMap(book).get(key)"),"mint");
});

function markedLibrary(){
  const env=backupEnv();
  env.run(`
    const first={id:"shared",date:2,anchor:{block:2,offset:1},snippet:"둘째 구절"};
    const other={...first,date:3,name:"공부",color:"pink",snippet:"개인 구절"};
    const mine={...data[0],title:"개인 경전",id:"my-book"};
    sutras.push(mine);
    store.set("mySutras",[mine]);
    store.set("bookmarks:heart",[first,{id:"early",date:1,anchor:{block:0,offset:0},snippet:"첫 구절"}]);
    store.set("bookmarks:my-book",[other]);
  `);
  return env;
}
test("legacy and personal bookmarks filter by book, title, snippet, name or color without writes",()=>{
  const {run,store}=markedLibrary(),before=[...store];
  assert.equal(run('bookmarkEntries(sutras).length'),3);
  assert.equal(run('bookmarkEntries(sutras,"heart").length'),2);
  for(const query of ["분홍","공부","개인 경전","개인 구절"])
    assert.equal(run('bookmarkEntries(sutras,"","'+query+'")[0].book.id'),"my-book");
  assert.equal(run('bookmarkEntries(sutras,"","반야심경").length'),2);
  assert.deepEqual([...store],before);
});
test("bookmark ordering and navigation use the selected book and exact anchor",()=>{
  const {run}=markedLibrary();
  assert.equal(run('bookmarkEntries(sutras)[0].mark.date'),3);
  assert.equal(run('bookmarkEntries(sutras,"","","oldest")[0].mark.date'),1);
  assert.equal(run('bookmarkEntries(sutras,"heart","","position")[0].mark.id'),"early");
  assert.equal(run('bookmarkEntries(sutras,"","","name")[0].mark.name'),"공부");
  run('let target;openSutra=id=>current=sutras.find(s=>s.id===id);globalThis.jumpToAnchor=a=>target=a;openBookmark(bookmarkEntries(sutras)[0])');
  assert.equal(run('current.id'),"my-book");
  assert.equal(run('target.block===2 && target.offset===1'),true);
});
test("bookmark edit is scoped, retains old fields and refuses stale writes",()=>{
  const {run,store}=markedLibrary(),personal=store.get("bookmarks:my-book");
  run('updateBookmark(data[0],first,{name:"  복습  ",color:"mint"})');
  assert.equal(run('bookmarks("heart")[0].name'),"복습");
  assert.equal(run('bookmarks("heart")[0].anchor.offset'),1);
  assert.throws(()=>run('updateBookmark(data[0],first,null)'));
  run('updateBookmark(data[0],bookmarks("heart")[0],null)');
  assert.equal(run('bookmarks("heart")[0].id'),"early");
  assert.equal(store.get("bookmarks:my-book"),personal);
});
test("bookmark metadata round trips in v2 and local edits win conflicts",()=>{
  const a=markedLibrary(),b=backupEnv();
  a.run('updateBookmark(data[0],first,{name:"복습",color:"mint"})');
  b.ctx.file=JSON.parse(a.run("JSON.stringify(fullBackup())"));
  b.run("applyBackup(restorePlan(file))");
  assert.equal(b.run('bookmarks("heart")[0].name'),"복습");
  assert.equal(b.run('bookmarks("heart")[0].color'),"mint");
  b.run('updateBookmark(data[0],bookmarks("heart")[0],{name:"기기",color:"yellow"});applyBackup(restorePlan(file))');
  assert.equal(b.run('bookmarks("heart")[0].name'),"기기");
  assert.throws(()=>b.run('file.books.find(s=>s.id==="heart").bookmarks[0].color="bad";restorePlan(file)'));
});

test("notes edit per paragraph without touching text, progress or shared links",()=>{
  const {run,store}=backupEnv();
  const before=run('const book=data[0],key=inkAnchors(book)[1];JSON.stringify(book)');
  store.set("readingPosition:heart",'{"offset":17}');
  run('saveMemo(book,key,undefined,"초안");saveMemo(book,key,memoList(book)[0],"내 생각\\n두 줄")');
  assert.equal(run("memoList(book).length"),1);
  assert.equal(run('searchMemos(sutras,"두 줄")[0].row.number'),2);
  assert.equal(run('searchMemos(sutras,"초안").length'),0);
  assert.equal(run('searchMemos(sutras,book.paragraphs[1].orig)[0].book.id'),"heart");
  assert.equal(run('JSON.stringify(book)'),before);
  assert.equal(run('passageURL(book,2)'),"https://uptoro.github.io/upto/#passage/heart/2");
  assert.equal(store.get("readingPosition:heart"),'{"offset":17}');
});
test("private notes remain scoped through insertion and detached notes are still readable",()=>{
  const {run}=backupEnv();
  run('const b={id:"my-test",title:"개인",paragraphs:[{ko:"구절"}]},k=inkAnchors(b)[0];saveMemo(b,k,undefined,"나의 기록");b.paragraphs.unshift({ko:"추가"})');
  assert.equal(run('searchMemos([b],"개인")[0].row.number'),2);
  assert.equal(run('memoList(data[0]).length'),0);
  assert.equal(run('b.paragraphs.pop();searchMemos([b],"기록")[0].row'),undefined);
});
test("stale, blank, oversize or quota-blocked edits keep earlier memo",()=>{
  const {ctx,run}=backupEnv();
  run('const b=data[0],k=inkAnchors(b)[0];saveMemo(b,k,undefined,"기존");const previous=memoList(b)[0]');
  assert.throws(()=>run('saveMemo(b,k,undefined,"변경")'));
  assert.throws(()=>run('saveMemo(b,k,previous,"   ")'));
  assert.throws(()=>run('saveMemo(b,k,previous,"가".repeat(5001))'));
  ctx.localStorage.setItem=()=>{throw Error("quota")};
  assert.throws(()=>run('saveMemo(b,k,previous,"다른 글")'));
  assert.equal(run('memoList(b)[0].text'),"기존");
});
test("v2 memo-only backup preserves local conflicts and accepts older files",()=>{
  const a=backupEnv(),b=backupEnv();
  a.run('saveMemo(data[0],inkAnchors(data[0])[2],undefined,"백업 글")');
  b.ctx.file=JSON.parse(a.run('JSON.stringify(fullBackup())'));
  assert.equal(b.run('const p=restorePlan(file);p.counts.memos'),1);
  b.run('applyBackup(p)');
  assert.equal(b.run('restorePlan(file).changes.length'),0);
  b.run('saveMemo(data[0],inkAnchors(data[0])[2],memoList(data[0])[0],"새 글")');
  assert.equal(b.run('restorePlan(file).counts.skipped'),1);
  assert.equal(b.run('memoList(data[0])[0].text'),"새 글");
  assert.throws(()=>b.run('file.books[0].memos[0].text=5;restorePlan(file)'));
  assert.equal(b.run('delete file.books[0].memos;restorePlan(file).counts.memos'),0);
});
test("memo editor warns on discard and renders plain user input",()=>{
  const {run,ctx}=backupEnv();
  ctx.document.createElement=()=>({children:[],append(...items){this.children.push(...items)},setAttribute(){},focus(){}});
  ctx.openPanel=(_,box)=>ctx.box=box;
  ctx.confirm=()=>false;
  run('editMemo(data[0],passageOutline(data[0])[0],inkAnchors(data[0])[0],()=>{})');
  const input=ctx.box.children[2].children[1];
  input.value="<b>내 글</b>";
  assert.equal(run('leaveMemo()'),false);
  ctx.box.children[5].children[1].onclick();
  assert.equal(run('memoList(data[0])[0].text'),input.value);
  assert.equal(run('leaveMemo()'),true);
});

function studyFixture(){
  const env=markedLibrary();
  env.run(`const anchors=inkAnchors(data[0]);
    saveInk(data[0],anchors[1],"yellow");
    saveMemo(data[0],anchors[1],undefined,"공부 기록\\n두 줄");
    saveMemo(mine,inkAnchors(mine)[0],undefined,"개인 비공개");`);
  return env;
}
test("study notebook combines annotations without writes or lost offsets",()=>{
  const {run,store}=studyFixture(),before=[...store];
  assert.equal(run("const entries=studyEntries(sutras);entries.length"),6);
  assert.equal(run('entries.filter(e=>e.book.id==="heart"&&e.row.number===2).length'),3);
  assert.equal(run('entries.find(e=>e.mark?.id==="shared").mark.anchor.offset'),1);
  assert.deepEqual([...store],before);
});
test("study TXT only includes matching entries and separates primary text and personal writing",()=>{
  const {run}=studyFixture();
  const text=run('studyText(filterStudy(studyEntries(sutras),"heart","메모","두 줄"))');
  assert.ok(text.startsWith("\uFEFF나의 학습노트 · 1건"));
  assert.ok(text.includes("[개인 메모] 공부 기록\n두 줄"));
  assert.ok(text.includes("[원문] "+data[0].paragraphs[1].orig));
  assert.ok(text.includes("[한글 풀이] "+data[0].paragraphs[1].ko));
  assert.doesNotMatch(text,/비공개|책갈피|형광펜/);
});
test("study filters match highlighted originals, names and colors, never exporting other notes",()=>{
  const {run}=studyFixture();
  assert.equal(run('const entries=studyEntries(sutras);filterStudy(entries,"","형광펜",data[0].paragraphs[1].orig).length'),1);
  assert.equal(run('filterStudy(entries,"","책갈피","분홍").length'),1);
  const text=run('studyText(filterStudy(entries,"my-book","책갈피","공부"))');
  assert.match(text,/책갈피 이름\] 공부/);
  assert.doesNotMatch(text,/비공개|공부 기록/);
});
test("detached notes retain their text without an incorrect scripture target",()=>{
  const {run}=studyFixture();
  run('mine.paragraphs=[]');
  assert.equal(run('const result=filterStudy(studyEntries([mine]),"","메모","");result[0].row'),undefined);
  assert.match(run('studyText(result)'),/연결된 문단 없음[\s\S]*비공개/);
});
test("notebook panel exports every filtered page only on request and handles empty searches",()=>{
  const {ctx,run}=studyFixture();
  ctx.document.createElement=()=>({children:[],dataset:{},value:"",append(...items){this.children.push(...items)},
    replaceChildren(){this.children=[]},setAttribute(){}});
  ctx.openPanel=(_,element)=>ctx.box=element;
  ctx.downloadText=(name,text)=>ctx.file={name,text};
  run(`store.set("bookmarks:heart",Array.from({length:31},(_,i)=>({...first,id:String(i),anchor:{block:2,offset:i},name:"항목"+i})));showStudy()`);
  const [search,controls,summary,,list,more]=ctx.box.children;
  const save=summary.children[1];
  controls.children[0].value="heart";
  controls.children[1].value="책갈피";
  controls.children[1].onchange();
  assert.equal(list.children.length,30);
  assert.equal(ctx.file,undefined);
  save.onclick();
  assert.match(ctx.file.name,/31건.txt$/);
  assert.match(ctx.file.text,/항목30/);
  assert.doesNotMatch(ctx.file.text,/비공개|공부 기록/);
  more.onclick();
  assert.equal(list.children.length,31);
  assert.equal(more.hidden,true);
  search.value="없는 단어";
  search.oninput();
  assert.equal(save.disabled,true);
});

function dailyFixture(){
  const env=appContext();
  vm.runInContext(fs.readFileSync(path.join(root,"docs/daily.js"),"utf8"),env.ctx);
  return env;
}
test("daily passage cycles through distinct unchanged pairs with sources",()=>{
  const {run}=dailyFixture(), pairs=new Set();
  for(let i=0;i<run("DAILY_PASSAGES.length");i++) {
    const {book,p,row}=run("dailyPassage(data,"+i+")");
    assert.equal(p,book.paragraphs[row.number-1]);
    assert.ok(book.source.includes("https://") && p.ko && p.orig);
    pairs.add(book.id+"/"+row.number);
  }
  assert.equal(pairs.size,run("DAILY_PASSAGES.length"));
});
test("Korean date changes at midnight, independent of list and personal books",()=>{
  const {run,store}=dailyFixture();
  assert.equal(run('koreaDay(Date.parse("2026-12-30T15:00:00Z"))-koreaDay(Date.parse("2026-12-30T14:59:59Z"))'),1);
  assert.ok(run('dailyPassage(data,31).p===dailyPassage([{...data[0],id:"my-test"},...data.slice().reverse()],31).p'));
  assert.equal(run('dailyPassage([{...data[0],id:"my-test"}],0)'),null);
  assert.equal(run('dailyPassage([{...data[0],paragraphs:[{ko:"modified",orig:"字"}]}],0)'),null);
  assert.equal(store.size,0);
});
test("daily passage source is available offline with its matched shell",async()=>{
  const h=swHarness();
  await h.lifecycle("install");h.setOffline(true);
  const path=html.match(/src="(daily\.js\?v=\d+)"/)[1];
  assert.equal(await (await h.request(path)).text(),fs.readFileSync(root+"/docs/daily.js","utf8"));
});
test("collapsed daily card preference survives backup and respects existing values",()=>{
  const a=backupEnv(),b=backupEnv();
  a.run('store.set("dailyExpanded",false)');
  b.ctx.file=JSON.parse(a.run('JSON.stringify(fullBackup())'));
  b.run('applyBackup(restorePlan(file))');
  assert.equal(b.run('store.get("dailyExpanded")'),false);
  b.run('store.set("dailyExpanded",true);applyBackup(restorePlan(file))');
  assert.equal(b.run('store.get("dailyExpanded")'),true);
});

test("reading targets cover all scriptures for 7, 14 and 30 days with explicit short-book review",()=>{
  const {run}=appContext();
  assert.ok(run(`data.every(book=>[7,14,30].every(days=>{
    const size=book.paragraphs.length;
    let last=0;
    for(let d=1;d<=days;d++){
      const r=planRange({size,days},d);
      if(r.review!==(d>size) || r.first<1 || r.last>size || r.last<r.first) return false;
      if(!r.review) {if(r.first!==last+1)return false;last=r.last;}
    }
    return last===size;
  }))`));
});
test("plans are manual, reject future completions and keep other reading state",()=>{
  const {run,store}=backupEnv();
  store.set("readingPosition:heart",'{"offset":42}');
  run('createPlan(data[0],7);const p=readPlans()[0]');
  assert.equal(run("p.done.length"),0);
  assert.throws(()=>run("createPlan(data[0],14)"));
  assert.throws(()=>run("setPlanDay(p,2,true)"));
  run("setPlanDay(p,1,true);setPlanDay(p,1,true)");
  assert.equal(run("readPlans()[0].done.length"),1);
  run("setPlanDay(p,1,false)");
  assert.equal(run("readPlans()[0].done.length"),0);
  assert.equal(store.get("readingPosition:heart"),'{"offset":42}');
});
test("reading plan v2 restore unions checked days and accepts legacy files",()=>{
  const a=backupEnv(),b=backupEnv();
  a.run('store.set(PLAN_KEY,[{book:"heart",start:koreaDay()-2,size:data[0].paragraphs.length,days:14,done:[1]}])');
  b.ctx.file=JSON.parse(a.run("JSON.stringify(fullBackup())"));
  b.run('applyBackup(restorePlan(file));setPlanDay(readPlans()[0],2,true);file.plans[0].done=[3];applyBackup(restorePlan(file))');
  assert.equal(b.run('readPlans()[0].done.join()'),"1,2,3");
  assert.equal(b.run('restorePlan(file).changes.length'),0);
  assert.throws(()=>b.run("file.plans[0].days=3;restorePlan(file)"));
  assert.equal(b.run("delete file.plans;restorePlan(file).counts.plans"),0);
});
test("private plan backup keeps matching personal book and failed check does not change progress",()=>{
  const a=backupEnv(),b=backupEnv();
  a.ctx.file=backupFixture();
  a.run("applyBackup(restorePlan(file));createPlan(file.personal[0],30)");
  b.ctx.file=JSON.parse(a.run("JSON.stringify(fullBackup())"));
  b.run('applyBackup(restorePlan(file))');
  assert.equal(b.run("readPlans()[0].book"),"my-1");
  b.ctx.localStorage.setItem=()=>{throw Error("quota")};
  assert.throws(()=>b.run("setPlanDay(readPlans()[0],1,true)"));
  assert.equal(b.run("readPlans()[0].done.length"),0);
});

test("daily reading history retains maximum position without recording time or changing progress",()=>{
  const {run,store}=backupEnv();
  run('recordReading({id:"heart",progress:0.2},20000);recordReading({id:"heart",progress:0.1},20000);recordReading({id:"heart",progress:0.8},20000);recordReading({id:"heart",progress:0.3},20001);recordReading({id:"sample-long",progress:1},20001)');
  assert.deepEqual(JSON.parse(store.get("readingHistory")),[{book:"heart",day:20000,progress:80},{book:"heart",day:20001,progress:30}]);
  assert.equal(store.size,1);
  assert.equal(run('historyRows(readReadingHistory(),sutras)[0].day'),20001);
});
test("reading history backup merges day maxima, accepts legacy and rejects invalid records",()=>{
  const a=backupEnv(),b=backupEnv();
  a.run('recordReading({id:"heart",progress:0.8},20000)');
  b.ctx.file=JSON.parse(a.run("JSON.stringify(fullBackup())"));
  b.run('recordReading({id:"heart",progress:0.4},20000);applyBackup(restorePlan(file))');
  assert.equal(b.run("readReadingHistory()[0].progress"),80);
  assert.equal(b.run("restorePlan(file).changes.length"),0);
  b.run('file.history[0].progress=101');
  assert.throws(()=>b.run("restorePlan(file)"));
  assert.equal(b.run("delete file.history;restorePlan(file).counts.history"),0);
});
test("reading history storage failure or corrupt data preserves earlier records",()=>{
  const {run,store,ctx}=backupEnv();
  run('recordReading({id:"heart",progress:0.4},20000)');
  ctx.localStorage.setItem=()=>{throw Error("quota")};
  run('recordReading({id:"heart",progress:0.9},20000)');
  assert.equal(run("readReadingHistory()[0].progress"),40);
  store.set("readingHistory","[]x");
  run('recordReading({id:"heart",progress:1},20000)');
  assert.equal(store.get("readingHistory"),"[]x");
});
test("plan entry records today's visit without checking off a day or replacing resume",()=>{
  const {run,store}=backupEnv();
  store.set('readingPosition:heart','{"offset":17}');
  run('createPlan(data[0],7);openSutra=(id,row)=>{current=data[0];readingPosition={id,progress:0.21}};openPlanReading(data[0],readPlans()[0],1)');
  assert.equal(run('readReadingHistory()[0].progress'),21);
  assert.equal(run('readPlans()[0].done.length'),0);
  assert.equal(store.get('readingPosition:heart'),'{"offset":17}');
});
test("preview and passive position writes do not create history, active visits do",()=>{
  const {run,store}=backupEnv();
  run('const pos={id:"heart",mode:"scroll",progress:.5,anchor:{block:2,offset:0}};previewAnchor=pos.anchor;writePosition(pos,true)');
  assert.equal(store.size,0);
  run('previewAnchor=null;writePosition(pos)');
  assert.equal(store.has("readingHistory"),false);
  run('writePosition(pos,true)');
  assert.equal(run('readReadingHistory()[0].progress'),50);
});

test("review includes expired plans, skips future days and preserves missing plans",()=>{
  const {run}=backupEnv();
  run('createPlan(data[0],7);const p=readPlans()[0], old={...p,start:p.start-10,done:[2,7]}');
  run('const batch=reviewSchedule([p,old,{...p,book:"missing"},{...p,size:p.size+1},{...p,start:p.start+1}],sutras,p.start)');
  assert.equal(run('batch.pending.map(r=>r.d).join()'),"1,3,4,5,6,1");
  assert.equal(run('batch.completed.map(r=>r.d).join()'),"7,2");
  assert.equal(run("batch.unavailable"),2);
  assert.equal(run("readPlans()[0].done.length"),0);
});
test("review reflects plan completion and undo without moving resume",()=>{
  const {run,store}=backupEnv();
  store.set("readingPosition:heart",'{"offset":123}');
  run('createPlan(data[0],7);const schedule=()=>reviewSchedule(readPlans(),sutras);const r=schedule().pending[0];setPlanDay(r.p,r.d,true)');
  assert.equal(run("schedule().completed.length"),1);
  run("setPlanDay(r.p,r.d,false)");
  assert.equal(run("schedule().pending.length"),1);
  assert.equal(store.get("readingPosition:heart"),'{"offset":123}');
});
test("bookmark review is per book, manual and stale or prior-day checks fail safely",()=>{
  const {run,store}=markedLibrary();
  const original=store.get("bookmarks:heart");
  run('const lookup=()=>bookmarkEntries(sutras,"my-book")[0],row=lookup(),day=koreaDay();setBookmarkReview(row,day,true)');
  assert.equal(run('lookup().mark.reviewedDay'),run('day'));
  assert.throws(()=>run('setBookmarkReview(row,day,false)'));
  assert.throws(()=>run('setBookmarkReview(lookup(),day-1,false)'));
  assert.equal(run('lookup().mark.color'),"pink");
  run('setBookmarkReview(lookup(),day,false)');
  assert.equal(run('lookup().mark.reviewedDay'),undefined);
  assert.equal(store.get("bookmarks:heart"),original);
});
test("backup merges newer bookmark reviews without replacing local edits",()=>{
  const a=markedLibrary(),b=markedLibrary();
  a.run('setBookmarkReview({book:data[0],mark:first},koreaDay(),true)');
  b.ctx.file=JSON.parse(a.run("JSON.stringify(fullBackup())"));
  b.run('updateBookmark(data[0],first,{name:"기기",color:"mint"});const restore=restorePlan(file);applyBackup(restore)');
  assert.equal(b.run("restore.counts.reviews"),1);
  assert.equal(b.run('bookmarks("heart")[0].name'),"기기");
  b.run('const source=file.books.find(s=>s.id==="heart").bookmarks[0];source.reviewedDay--;applyBackup(restorePlan(file))');
  assert.equal(b.run('bookmarks("heart")[0].reviewedDay'),b.run("koreaDay()"));
  assert.throws(()=>b.run('source.reviewedDay="bad";restorePlan(file)'));
});

test("study questions preserve exact public text, sources and paragraph URLs",()=>{
  const {run,ctx}=appContext();
  let count=0;
  for(const book of data){
    ctx.book=book;
    book.paragraphs.forEach((p,i)=>{
      ctx.n=i+1;
      const value=run('studyPrompt(book,n,0)');
      if(!p.orig?.trim()||book.id==="sam-agama-four-truths"||book.id==="sample-long"||!book.source?.includes("https://")){
        assert.equal(value,"");return;
      }
      for(const part of [p.orig,p.ko,book.source,run("passageURL(book,n)")])assert.ok(value.includes(part));
      count++;
    });
  }
  assert.ok(count>=321);
});
test("private, missing-source, invalid paragraph and unknown question requests are excluded",()=>{
  const {run}=appContext();
  for(const expr of ['{...data[0],id:"my-private"}','{...data[0],source:""}','null'])
    assert.equal(run('studyPrompt('+expr+',1,0)'),"");
  for(const pair of ["0,0","1.5,0","1,-1","1,4","9999,1"])assert.equal(run('studyPrompt(data[0],'+pair+')'),"");
});
function promptFixture(){
  const env=appContext(()=>{throw Error("unexpected network request")});
  const {ctx,store,run}=env;
  store.set("memos:heart","private note");
  store.set("readingPosition:heart","saved progress");
  ctx.openPanel=(_,box)=>{env.box=box};
  ctx.document.createElement=tag=>({tag,value:"",children:[],setAttribute(){},focus(){},select(){},
    setSelectionRange(start,end){env.selection=[start,end]},
    append(...items){this.children.push(...items);if(tag==="select"&&!this.value)this.value=items[0].value}});
  env.copies=[];
  ctx.navigator={clipboard:{writeText:async v=>env.copies.push(v)}};
  run("showStudyPrompt(data[0],1)");
  const [,,pick,mode,preview,copy,status]=env.box.children;
  return Object.assign(env,{pick:pick.children[1],mode:mode.children[1],preview:preview.children[1],copy,status});
}
test("only an explicit click copies the visible study question and no personal state",async()=>{
  const {copies,pick,mode,preview,copy,status,store,run}=promptFixture();
  const before=[...store];
  pick.value="2";pick.onchange();
  const variants=new Set();
  for(let i=0;i<4;i++){
    mode.value=String(i);mode.onchange();
    assert.equal(preview.value,run('studyPrompt(data[0],2,'+i+')'));
    variants.add(preview.value);
  }
  assert.equal(variants.size,4);
  assert.deepEqual(copies,[]);
  await copy.onclick();
  assert.deepEqual(copies,[preview.value]);
  assert.doesNotMatch(copies[0],/private note|saved progress/);
  assert.match(status.textContent,/복사했습니다/);
  assert.deepEqual([...store],before);
});
test("clipboard denial selects the complete question and reports manual copy",async()=>{
  const f=promptFixture();
  f.ctx.navigator.clipboard.writeText=async()=>{throw Error("denied")};
  await f.copy.onclick();
  assert.deepEqual(f.selection,[0,f.preview.value.length]);
  assert.match(f.status.textContent,/직접 복사/);
  assert.equal(f.copy.disabled,false);
});

test("reader navigation tolerates blocked history writes and keeps version query",()=>{
  const {ctx,run}=appContext();
  const urls=[];
  ctx.location={pathname:"/upto/",search:"?v=95",hash:"#book"};
  ctx.history={replaceState:(_,__,url)=>{urls.push(url);throw new DOMException("blocked","SecurityError");}};
  ctx.console={warn:()=>{}};
  run('syncReaderAddress("book");syncReaderAddress("");syncReaderAddress("next")');
  assert.deepEqual(urls,["/upto/?v=95","/upto/?v=95#next"]);
  assert.match(appSource,/\$\("reader-back"\).onclick = showList/);
});
test("offline launch resolves all linked assets, icon and full searchable catalog",async()=>{
  const h=swHarness();
  await h.lifecycle("install");
  await h.lifecycle("activate");
  h.setOffline(true);
  const shell=await (await h.request("./?v="+h.cacheName.slice(7),{mode:"navigate"})).text();
  assert.equal(shell,html);
  const manifest=JSON.parse(fs.readFileSync(path.join(root,"docs/manifest.webmanifest"),"utf8"));
  const assets=[...shell.matchAll(/<(?:script|link) [^>]*?(?:href|src)="([^"]+)"/g)].map(m=>m[1]);
  for(const file of new Set([...assets,...manifest.icons.map(i=>i.src)])){
    assert.ok(fs.statSync(path.join(root,"docs",file.split("?")[0])).size);
    assert.equal((await h.request(file))?.status,200,file);
  }
  const response=await h.request("data/sutras.json?refresh=1");
  assert.equal(response.status,200);
  const {ctx,run}=appContext();
  ctx.catalog=await response.json();
  assert.deepEqual(ctx.catalog,data);
  for(const [query,scope] of [["부처","ko"],["佛","orig"]]){
    ctx.q=query;ctx.scope=scope;
    const result=run("findPassages(catalog,q,scope)");
    assert.ok(result.count>0);
    assert.equal(result.hits.length,Math.min(40,result.count));
  }
});

test("library returns to an expanded search hit by book, field and character after reordering",()=>{
  const {ctx,run,store}=appContext();
  const element=()=>({
    children:[],dataset:{},setAttribute(){},append(...kids){this.children.push(...kids)},
    get childElementCount(){return this.children.length},
    getBoundingClientRect(){return {top:230,height:60}},getClientRects(){return [1]},
    focus(opts){this.focused=opts||true}
  });
  ctx.document.createElement=element;
  ctx.box=element();
  ctx.books=["a","b"].map(id=>({id,title:"마음",paragraphs:[{ko:"마음".repeat(60)}]}));
  run('openSutra=id=>current=books.find(s=>s.id===id);jumpToAnchor=()=>{};renderMatches(box,books,"마음","ko")');
  assert.equal(ctx.box.children[1].children.length,40);
  ctx.box.children[2].onclick();
  ctx.box.children[1].children[74].onclick();
  assert.equal(run("libraryReturn.limit"),80);
  assert.equal(run("current.id"),"b");
  ctx.box=element();
  run('renderMatches(box,books.reverse(),"마음","ko",false,libraryReturn.limit)');
  const rows=ctx.box.children[1].children;
  assert.equal(rows.length,80);
  ctx.box.querySelectorAll=()=>rows;
  ctx.document.getElementById=()=>({getBoundingClientRect:()=>({bottom:60})});
  ctx.window={innerHeight:600,scrollY:300,scrollTo:(x,y)=>ctx.y=y};
  rows[14].getBoundingClientRect=()=>({top:730,height:80});
  run("restoreLibraryRow(box,libraryReturn)");
  assert.equal(rows[14].focused.preventScroll,true);
  assert.equal(ctx.y,800);
  assert.equal(store.size,0);
});
test("return row is kept clear of the toolbar after rotation and missing rows fall back to home",()=>{
  const {ctx,run}=appContext();
  ctx.window={innerHeight:320,scrollY:0,scrollTo:(x,y)=>ctx.y=y};
  ctx.document.getElementById=()=>({getBoundingClientRect:()=>({bottom:44})});
  const row={dataset:{libraryKey:"x"},getBoundingClientRect:()=>({top:800,height:64}),getClientRects:()=>[1],focus(){}};
  ctx.list={querySelectorAll:()=>[row]};
  run('restoreLibraryRow(list,{key:"x",top:690})');
  assert.equal(ctx.y,550);
  run('restoreLibraryRow(list,{key:"x",top:0})');
  assert.equal(ctx.y,750);
  run('restoreLibraryRow(list,{key:"missing",top:0})');
  assert.equal(ctx.y,0);
});
test("blocked storage still allows restart in both reading modes and does not fake favorite success",()=>{
  const {ctx,run}=appContext();
  ctx.localStorage.setItem=()=>{throw Error("quota")};
  ctx.messages=[];
  run('current=data[0];layoutKey=()=>"layout";toast=m=>messages.push(m);restorePosition=p=>globalThis.restart=p');
  for(const mode of ["scroll","page"]){
    ctx.mode=mode;
    run('readingMode=()=>mode;restartFromBeginning()');
    assert.equal(ctx.restart.mode,mode);
    assert.equal(ctx.restart.offset,0);
    assert.equal(ctx.restart.anchor.block,0);
  }
  run("toggleFavorite(current.id,{})");
  assert.equal(ctx.messages.length,3);
  assert.equal(run("favorites().length"),0);
});
test("favorite button updates in place without rebuilding the library or touching other keys",()=>{
  const {ctx,run,store,el}=appContext();
  ctx.btn={setAttribute:(k,v)=>ctx.pressed=v};
  run("sutras=data;toggleFavorite(data[0].id,btn)");
  assert.equal(ctx.pressed,"true");
  assert.equal(el.textContent,"1");
  run("toggleFavorite(data[0].id,btn)");
  assert.equal(ctx.pressed,"false");
  assert.equal(el.hidden,true);
  assert.deepEqual([...store.keys()],["favorites"]);
});

test("orientation changes discard edge and page gestures even before resize settles",()=>{
  for(const mode of ["page","scroll"]){
    const {ctx,run,el}=appContext();
    const events={};
    ctx.window={innerWidth:390,getSelection:()=>null};
    ctx.document.addEventListener=(name,fn)=>events[name]=fn;
    el.contains=()=>true;
    el.classList={contains:()=>mode==="page"};
    el.scrollTo=()=>{throw Error("unexpected page turn")};
    ctx.setTimeout=()=>0;
    run('let swipeStart=null;current=data[0];scheduleLayoutRestore=()=>{};showList=()=>{throw Error("unexpected exit")};stopNarration=()=>{}');
    run(appSource.slice(appSource.indexOf('document.addEventListener("touchstart"'),appSource.indexOf('document.addEventListener("keydown"')));
    const start=()=>events.touchstart({touches:[{clientX:10,clientY:30}]});
    const finish=()=>events.touchend({changedTouches:[{clientX:170,clientY:30}]});
    start();ctx.window.innerWidth=844;finish();
    start();run("rotationChanged()");finish();
    assert.equal(run("swipeStart"),null);
  }
});

test("portrait to landscape and back restores a text anchor across late safe-area reflow",()=>{
  for(const mode of ["page","scroll"]){
    const {run,ctx,el,store}=appContext();
    const frames=[];
    let late;
    ctx.requestAnimationFrame=fn=>frames.push(fn);
    ctx.setTimeout=fn=>{late=fn;return 1};
    ctx.window={innerWidth:390,innerHeight:844,scrollY:0,scrollTo(arg){this.scrollY=arg.top||0}};
    el.clientWidth=390;
    el.scrollWidth=5400;
    el.scrollTo=({left})=>{el.scrollLeft=left};
    el.getBoundingClientRect=()=>({left:0});
    ctx.document.documentElement={scrollHeight:9000};
    ctx.mode=mode;
    ctx.inset=0;
    run(`
      let swipeStart=null;
      current=data[0];store.set("readingMode",mode);
      layoutKey=()=>window.innerWidth+":"+inset;
      positionBlocks=()=>[{},{}];visibleAnchor=a=>a;
      readerTop=()=>60+inset;pagePadding=()=>inset;
      updatePageHeight=updateProgress=()=>{};
      characterRect=(block,index)=>({
        top:(window.innerWidth===390?1800:930)-window.scrollY,
        left:(window.innerWidth===390?4:2)*window.innerWidth+inset+index-$("app").scrollLeft
      });
      readAnchor=()=>({block:0,offset:0});
      readingPosition={id:current.id,mode,layout:layoutKey(),offset:0,anchor:{block:1,offset:7}};
      rotationChanged();
    `);
    frames.shift()();
    ctx.window.innerWidth=el.clientWidth=844;ctx.window.innerHeight=390;
    run("onReadingScroll(mode);scheduleLayoutRestore()");
    assert.equal(frames.length,1);
    frames.shift()();
    ctx.inset=24;late();frames.shift()();
    assert.equal(mode==="page"?el.scrollLeft:ctx.window.scrollY,mode==="page"?1688:846);
    ctx.window.innerWidth=el.clientWidth=390;ctx.window.innerHeight=844;ctx.inset=0;
    run("rotationChanged()");frames.shift()();
    assert.equal(mode==="page"?el.scrollLeft:ctx.window.scrollY,mode==="page"?1560:1740);
    const saved=JSON.parse(store.get("readingPosition:"+data[0].id));
    assert.deepEqual(saved.anchor,{block:1,offset:7});
  }
});

test("stalled HTML and catalog requests use installed files without a network error",{timeout:2000},async()=>{
  const h=swHarness();
  await h.lifecycle("install");await h.lifecycle("activate");
  const stalled={clone:()=>new Promise(()=>{})};
  h.network.set(h.key("?v=97"),stalled);
  h.network.set(h.key("data/sutras.json"),stalled);
  const shell=await h.request("?v=97",{mode:"navigate"});
  assert.equal(await shell.text(),html);
  const response=await h.request("data/sutras.json");
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),data);
});
test("a slow uncached first load still waits for valid online content",async()=>{
  const h=swHarness();
  h.network.set(h.key("./"),{clone:()=>new Promise(resolve=>setTimeout(()=>resolve(new Response(html)),25))});
  assert.equal(await (await h.request("./",{mode:"navigate"})).text(),html);
});
test("installed root shell covers an evicted index entry on an offline relaunch",async()=>{
  const h=swHarness();await h.lifecycle("install");
  h.maps.get(h.cacheName).delete(h.key("index.html"));h.setOffline(true);
  assert.equal(await (await h.request("index.html?v=97",{mode:"navigate"})).text(),html);
});

test("offline restart serves byte-identical release files from the installed worker",async()=>{
  const h=swHarness();
  const payload=new Map();
  for(const file of h.files){
    const name=file==="./"?"index.html":file.split("?")[0];
    const bytes=fs.readFileSync(path.join(root,"docs",name));
    payload.set(file,bytes);
    h.network.set(h.key(file),new Response(bytes));
  }
  await h.lifecycle("install");await h.lifecycle("activate");
  h.network.clear();h.setOffline(true);
  for(const [file,bytes] of payload){
    const navigation=file==="./" || file==="index.html";
    const response=await h.request(file+(navigation?"?v="+h.cacheName.slice(7):""),navigation?{mode:"navigate"}:{});
    assert.equal(response.status,200,file);
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(bytes),file);
  }
});

function sectionContext(){
  const env=appContext();
  env.run(fs.readFileSync(path.join(root,"docs/sections.js"),"utf8"));
  return env;
}
test("section ranges cover every paragraph without inventing chapters or mixing editions",()=>{
  const {run,ctx}=sectionContext();
  for(const b of data){
    ctx.b=b;
    const parts=run("bookSections(b)");
    assert.deepEqual(Array.from(parts).flatMap(p=>Array.from({length:p.end-p.start+1},(_,i)=>p.start+i)),b.paragraphs.map((_,i)=>i+1),b.id);
  }
  assert.deepEqual(Array.from(run('bookSections(data.find(b=>b.id==="golden-light-sutra")).map(p=>p.start)')),[1,8,17,18]);
  assert.equal(run('bookSections(data.find(b=>b.id==="ksitigarbha-vow"))[1].start'),13);
  assert.equal(run('bookSections({id:"my-a",paragraphs:[{ko:"제1품에서는 설명을 시작한다."},{ko:"한 줄"}]})[0].label'),"문단");
  assert.equal(run('bookSections({id:"my-a",paragraphs:[{ko:"서두"},{ko:"제2장\\n한 줄"}]})[1].start'),2);
});
test("section filter and original-text jump retain canonical paragraph numbers",()=>{
  const {run,ctx}=sectionContext();
  ctx.document.createElement=()=>({children:[],append(...nodes){this.children.push(...nodes)},setAttribute(){}});
  ctx.lines=Array.from({length:17},()=>({querySelector:()=>null}));
  run('const book=data.find(b=>b.id==="ksitigarbha-vow"),box=el("div");textView="orig";sectionPicker(book,data,box,{children:lines},passageOutline(book),0,n=>globalThis.target=n);const [pick,go]=box.children[0].children;pick.value="13";pick.onchange();go.onclick()');
  assert.equal(ctx.lines.filter(x=>!x.hidden).length,5);
  assert.equal(ctx.target,25);
  run('pick.value="";pick.onchange()');
  assert.ok(ctx.lines.every(x=>!x.hidden));
});
test("extended paired verses preserve old backups, plans, and source bookmarks",()=>{
  const {run}=appContext();
  run('sutras=data;const pair=data.find(b=>b.id==="dhammapada-pair")');
  assert.equal(run("extendedPair(pair)"),true);
  assert.equal(run("editionFits(pair,2)"),true);
  assert.equal(run('extendedPair({...pair,source:"changed"})'),false);
  assert.equal(run('normalizeStored("bookmarks:"+pair.id,[{anchor:{block:4,offset:3}}])[0].anchor.block'),run('pair.paragraphs.reduce((n,p)=>n+(p.orig?2:1),0)'));
  assert.equal(run('normalizeStored("bookmarks:"+pair.id,[{pairExtended:true,anchor:{block:4,offset:3}}])[0].anchor.block'),4);
  run('const file=fullBackup();file.catalogBasis[pair.id]=PAIR_V97;file.books=[{id:pair.id,bookmarks:[{id:"a",snippet:"출처",date:1,anchor:{block:4,offset:3}}]}]');
  assert.equal(run("restorePlan(file).counts.marks"),1);
});

test("same IDs with fewer paragraphs cannot roll back offline chapters",async()=>{
  const h=swHarness();await h.lifecycle("install");
  const stale=data.map(b=>b.id==="dhammapada-pair"?{...b,paragraphs:b.paragraphs.slice(0,2)}:b);
  h.network.set(h.key("data/sutras.json"),Response.json(stale));
  const res=await h.request("data/sutras.json");
  const next=candidate(stale);
  await (await next.caches.open("sutra-v100")).put("data/sutras.json",Response.json(data));
  await assert.rejects(next.lifecycle("install"),/Incomplete scripture/);
  assert.deepEqual(await res.json(),data);
});

test("SA379 archive accepts only the matching prior backup and retains its source bookmark",()=>{
  const {run}=appContext();
  run('sutras=data;const archive=data.find(b=>b.id==="sam-agama-four-truths"),file=fullBackup();file.catalogBasis[archive.id]=SA379_V98;file.books=[{id:archive.id,bookmarks:[{id:"a",snippet:"출처",date:1,anchor:{block:12,offset:3}}]}]');
  assert.equal(run("restorePlan(file).counts.marks"),1);
  assert.equal(run('file.catalogBasis[archive.id]+="x";restorePlan(file).counts.marks'),0);
});

for (const [label,edit] of [
  ["reordered text",b=>b.paragraphs.reverse()],
  ["changed original plus addition",b=>{b.paragraphs[0].orig+="!";b.paragraphs.push({ko:"new"});}],
  ["changed translation",b=>b.paragraphs[0].ko+="!"],
  ["replaced source",b=>b.source="other"],
  ["invalid source type",b=>b.source={}],
  ["empty addition",b=>b.paragraphs.push({ko:" "})],
  ["changed group",b=>b.group="other"]
]) test("protect active and offline catalog from "+label,async()=>{
  const incoming=structuredClone(data);
  edit(incoming[0]);
  const h=swHarness();await h.lifecycle("install");
  h.network.set(h.key("data/sutras.json"),Response.json(incoming));
  const response=await h.request("data/sutras.json");
  assert.deepEqual(await response.clone().json(),data);
  h.setOffline(true);
  assert.deepEqual(await (await h.request("data/sutras.json")).json(),data);
  const next=candidate(incoming);
  const previous=await next.caches.open("sutra-v100");
  await previous.put("data/sutras.json",Response.json(data));
  await assert.rejects(next.lifecycle("install"),/Incomplete scripture|Invalid scripture/);
  assert.ok(!next.maps.has(next.cacheName));
  const {run,store}=appContext(async()=>Response.json(incoming));
  store.set("mySutras",'[{"id":"my-local"}]');
  store.set("bookmarks:heart",'[{"anchor":{"block":2,"offset":1}}]');
  const before=[...store];
  run('sutras=data.concat(store.get("mySutras"));showList=()=>{};toast=()=>{}');
  await run("refreshList()");
  assert.equal(run("sutras[0]===data[0] && sutras.at(-1).id==='my-local'"),true);
  assert.deepEqual([...store],before);
});
test("append and extend source, reorder book list and add a new book offline",async()=>{
  const incoming=structuredClone(data);
  incoming[0].paragraphs.push({ko:"new"});incoming[0].source+="\nreference";
  incoming.push({...incoming[1],id:"new-book"});incoming.reverse();
  const h=candidate(incoming);
  const old=await h.caches.open("sutra-v100");
  await old.put("data/sutras.json",Response.json(data));
  await h.lifecycle("install");await h.lifecycle("activate");h.setOffline(true);
  assert.deepEqual(await (await h.request("data/sutras.json")).json(),incoming);
  const {run}=appContext(async()=>Response.json(incoming));
  run('sutras=data;showList=()=>{};toast=()=>{}');
  await run("refreshList()");
  assert.equal(run("sutras[0].id"),"new-book");
});
test("a mismatched update leaves the working V100 cache installed",async()=>{
  const h=swHarness(),old=await h.caches.open("sutra-v100");
  await old.put("data/sutras.json",Response.json(data));
  const corrupt=structuredClone(data);
  corrupt[0].paragraphs.reverse();
  h.network.set(h.key("data/sutras.json"),Response.json(corrupt));
  await assert.rejects(h.lifecycle("install"),/Incomplete scripture/);
  assert.equal(h.maps.has(h.cacheName),false);
  assert.deepEqual(await (await old.match("data/sutras.json")).json(),data);
});

test("STATUS reports blocked storage and recovery without claiming an incomplete release",async()=>{
  const h=swHarness();
  await h.lifecycle("install");
  assert.equal((await h.status()).ready,true);
  const file=h.files.find(k=>k.startsWith("daily.js?"));
  h.maps.get(h.cacheName).delete(h.key(file));
  assert.equal((await h.status()).ready,false);
  assert.equal((await h.request(file)).status,200);
  assert.equal((await h.status()).ready,true);
  h.caches.open=async()=>{throw Error("storage unavailable")};
  assert.equal((await h.status()).ready,false);
});
test("a mixed release with a changed script fails integrity and keeps the old cache",async()=>{
  const h=swHarness();
  const old=await h.caches.open("sutra-v100");
  await old.put("data/sutras.json",Response.json(data));
  const file=h.files.find(k=>k.startsWith("hanja.js?"));
  h.network.set(h.key(file),new Response("wrong release"));
  await assert.rejects(h.lifecycle("install"),/Release files mismatch/);
  assert.equal(h.maps.has(h.cacheName),false);
  assert.deepEqual(await (await old.match("data/sutras.json")).json(),data);
});
test("an interrupted release download leaves only the working cache",async()=>{
  const h=swHarness();
  await h.caches.open("sutra-v100");
  h.network.delete(h.key("manifest.webmanifest"));
  await assert.rejects(h.lifecycle("install"),/precache failed/);
  assert.deepEqual(await h.caches.keys(),["sutra-v100"]);
});

test("release ledger covers every built-in without gaps and uses the newest range only",()=>{
  const {run}=sectionContext();
  const ends=new Map();
  for(const [id,version,start,end] of run("CATALOG_ADDITIONS")){
    assert.equal(start,(ends.get(id)||0)+1,id);
    assert.ok(end>=start && version>=0);
    ends.set(id,end);
  }
  assert.equal(ends.size,data.length);
  for(const b of data) assert.equal(ends.get(b.id),b.paragraphs.length,b.id);
  const list=run("orderByAdditions(data.slice(),latestAdditions(data,CATALOG_ADDITIONS.filter(r=>r[1]<=107)))");
  if(run("CATALOG_ADDITIONS.at(-1)[1]")===107)
    assert.deepEqual(list.slice(0,3).map(b=>b.id),["dhammapada-pair","diamond-sutra","sam-agama-379"]);
  assert.equal(new Set(list.map(b=>b.id)).size,data.length);
});
test("latest sort beats reading order, keeps favorites filtered, and title still resumes",()=>{
  const {ctx,run,store}=sectionContext();
  const make=()=>({children:[],style:{},dataset:{},setAttribute(k,v){this[k]=v},
    append(...xs){this.children.push(...xs)},replaceChildren(){this.children=[]},
    get firstChild(){return this.children[0]},getBoundingClientRect(){return {top:216}}});
  ctx.document.createElement=make;ctx.box=make();
  run(`sutras=data;updateHome=()=>{};librarySort="new";
    store.set("favorites",["diamond-sutra","dhammapada-pair"]);
    store.set("recentSutras",["diamond-sutra","dhammapada-pair"]);
    store.set("readingPosition:dhammapada-pair",{progress:.3});
    openSutra=(id,row)=>globalThis.target=[id,row?.number];`);
  const before=[...store];
  for(const tab of ["recent","favorites","all"]){
    ctx.tab=tab;
    run('libraryTab=tab;renderLibrary(box)');
    const rows=ctx.box.children[1].children;
    if(tab!=="all")assert.equal(rows.length,2);
    const sorted=run("orderByAdditions(sutras.slice(),latestAdditions(sutras,CATALOG_ADDITIONS))");
    const ids=sorted.filter(b=>tab==="all"||["dhammapada-pair","diamond-sutra"].includes(b.id)).map(b=>b.id);
    assert.deepEqual(rows.map(r=>JSON.parse(r.children[0].dataset.libraryKey)[0]),ids);
    for(const id of ["dhammapada-pair","diamond-sutra"]){
      const [title,jump]=rows[ids.indexOf(id)].children;
      const n=run("latestAdditions(data,CATALOG_ADDITIONS)").get(id).number;
      jump.onclick();assert.deepEqual([...ctx.target],[id,n]);
      assert.equal(run("libraryReturn.key"),jump.dataset.libraryKey);
      title.onclick();assert.deepEqual([...ctx.target],[id,undefined]);
    }
  }
  assert.deepEqual([...store],before);
});
test("offline iPhone and iPad viewport simulations resolve V107 and V104 source anchors",async()=>{
  const h=swHarness();await h.lifecycle("install");await h.lifecycle("activate");h.setOffline(true);
  const file=h.files.find(s=>s.startsWith("sections.js?"));
  const source=await (await h.request(file)).text();
  const catalog=await (await h.request("data/sutras.json")).json();
  for(const width of [390,844,820,1180]){
    const {run,ctx,el}=appContext();
    vm.runInContext(source,ctx);
    ctx.window={innerWidth:width,innerHeight:width>800?390:844,scrollY:0,
      scrollTo(arg){this.scrollY=arg.top||0}};
    el.clientWidth=width;el.scrollWidth=width*100;
    el.scrollTo=({left})=>{el.scrollLeft=left};
    el.getBoundingClientRect=()=>({left:0});
    ctx.document.documentElement={scrollHeight:90000};
    run(`layoutKey=()=>String(window.innerWidth);pagePadding=()=>12;readerTop=()=>64;
      updatePageHeight=updateProgress=()=>{};readAnchor=()=>({block:0,offset:0});
      positionBlocks=()=>Array.from({length:140},(_,index)=>({index}));
      characterRect=b=>({left:b.index*window.innerWidth+12-$("app").scrollLeft,
        top:b.index*180-window.scrollY});`);
    ctx.catalog=catalog.map(b=>({...b,paragraphs:b.paragraphs.slice(0,b.id==="diamond-sutra"?61:b.id==="dhammapada-pair"?31:undefined)}));
    run("const news=latestAdditions(catalog,CATALOG_ADDITIONS.filter(r=>r[1]<=107))");
    for(const [id,n,prefix] of [["dhammapada-pair",9,"行見身淨"],["diamond-sutra",39,"「須菩提！如恒河"]]){
      ctx.id=id;
      assert.equal(run("news.get(id).number"),n);
      const book=ctx.catalog.find(b=>b.id===id);
      assert.ok(book.paragraphs[n-1].orig.startsWith(prefix));
      ctx.row=run("passageOutline(catalog.find(b=>b.id===id))[news.get(id).number-1]");
      assert.equal(ctx.row.ko,book.paragraphs.slice(0,n-1).reduce((a,p)=>a+(p.orig?2:1),0));
      assert.equal(ctx.row.orig,ctx.row.ko+1);
      for(const mode of ["page","scroll"]) for(const block of [ctx.row.ko,ctx.row.orig]){
        ctx.mode=mode;ctx.block=block;
        run(`current=catalog.find(b=>b.id===id);
          store.set("readingMode",mode);store.set("readingPosition:"+id,{offset:27});
          previewAnchor={block,offset:0};restorePosition({id,mode:"anchor",anchor:previewAnchor});
          flushPosition();`);
        assert.equal(mode==="page"?el.scrollLeft:ctx.window.scrollY,mode==="page"?block*width:block*180-64);
        assert.equal(run('store.get("readingPosition:"+id).offset'),27);
      }
    }
  }
});
test("invalid or stale additions cannot target another paragraph, and leading notes are skipped",()=>{
  const {run}=appContext();
  run('const books=[{id:"book",paragraphs:[{ko:"a"},{ko:"note"},{ko:"b",orig:"乙"}]}]');
  assert.equal(run('latestAdditions(books,[["book",1,0,3],["book",2,2,4],["book",3,2,2],["my-test",4,1,3]]).size'),0);
  assert.equal(run('latestAdditions(books,[["book",4,2,3]]).get("book").number'),3);
});

test("delayed layout scroll and leaving a new verse cannot commit a preview without input",()=>{
  for(const mode of ["scroll","page"]){
    const {ctx,run,store}=appContext();
    ctx.mode=mode;
    run(`current=data[0];store.set("readingMode",mode);store.set("last","diamond-sutra");
      store.set("readingPosition:heart",{offset:17,progress:.6});
      previewAnchor={block:2,offset:0};readingPosition={id:"heart",anchor:previewAnchor,offset:22,layout:"same"};
      layoutKey=()=>"same";currentOffset=()=>32;updateProgress=()=>{};
      capturePosition=()=>({id:"heart",mode,anchor:{block:3,offset:4},offset:32,layout:"same",progress:.21});
      onReadingScroll(mode);flushPosition();`);
    assert.equal(run('store.get("readingPosition:heart").progress'),.6);
    assert.equal(run('store.get("last")'),"diamond-sutra");
    assert.equal(store.has("scroll:heart"),false);
    run('currentOffset=()=>65;noteReadingInput();onReadingScroll(mode);flushPosition()');
    assert.equal(run('store.get("readingPosition:heart").progress'),.21);
    assert.equal(run('store.get("last")'),"heart");
  }
});

test("browser history returns to library, supports forward previews and keeps the release URL",()=>{
  const {ctx,run}=appContext();
  const stack=["/upto/?v=112"], states=[null];
  ctx.location={pathname:"/upto/",search:"?v=112",hash:""};
  ctx.history={length:1,state:null,pushState(state,_,url){
    stack.push(url);states.push(state);this.state=state;this.length++;
    ctx.location.hash=new URL(url,"https://example.org").hash;
  }};
  run('sutras=data;current=data[0];syncReaderAddress(current.id,{number:2});syncReaderAddress(current.id)');
  assert.deepEqual(stack,["/upto/?v=112","/upto/?v=112#"+data[0].id]);
  ctx.location.hash="";ctx.history.state=null;
  run('showList=()=>{current=null};followReaderHistory()');
  assert.equal(run("current"),null);
  ctx.location.hash="#"+data[0].id;ctx.history.state=states[1];
  run('let forward;openSutra=(id,row)=>{forward=row;syncReaderAddress(id,row)};followReaderHistory()');
  assert.equal(run('forward.number'),2);assert.equal(stack.length,2);
});
test("canceling browser back with an unsaved memo keeps the book and editor open",()=>{
  const {ctx,run,el}=appContext();
  el.open=true;
  ctx.location={pathname:"/upto/",search:"",hash:""};
  ctx.history={length:2,state:null,pushState(state,_,url){ctx.location.hash=url.slice(url.indexOf("#"));}};
  ctx.confirm=()=>false;
  run('sutras=data;current=data[0];memoDirty=()=>true;followReaderHistory()');
  assert.equal(ctx.location.hash,"#"+data[0].id);
  assert.equal(run("current.id"),data[0].id);assert(el.open);
});
