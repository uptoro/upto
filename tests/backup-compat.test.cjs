const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../docs');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const catalog=JSON.parse(fs.readFileSync(path.join(root,'data/sutras.json'),'utf8'));
function env(){
  const raw=new Map();
  const localStorage={getItem:k=>raw.get(k)??null,setItem:(k,v)=>raw.set(k,v),removeItem:k=>raw.delete(k),key:i=>[...raw.keys()][i],get length(){return raw.size}};
  const data=JSON.parse(JSON.stringify(catalog));
  const ctx=vm.createContext({console,localStorage,document:{getElementById:()=>({textContent:'v94'})},data,URL,setTimeout,clearTimeout});
  vm.runInContext(app.slice(0,app.indexOf('let swipeStart = null;')),ctx);
  const run=s=>vm.runInContext(s,ctx);
  run('sutras=data.slice()');
  return {ctx,run,raw};
}
function fixture(){
  const {run}=env();
  run(`store.set('myFolders',[{id:'folder-1',name:'공부'}]);
    store.set('mySutras',[{id:'my-1',title:'내 글',folderId:'folder-1',paragraphs:[{ko:'개인 자료'}]}]);
    store.set('favorites',['heart','my-1']);store.set('recentSutras',['heart']);store.set('last','heart');store.set('theme','dark');
    store.set('readingPosition:heart',{id:'heart',mode:'page',offset:10,progress:.4,anchor:{block:0,offset:1}});
    store.set('scroll:my-1',20);store.set('audioPosition:heart',{index:0,mode:'ko',field:'ko',offset:0,length:data[0].paragraphs[0].ko.length,count:data[0].paragraphs.length});
    store.set('bookmarks:heart',[{id:'m',snippet:'구절',date:1,anchor:{block:0,offset:1},reviewedDay:20000}]);
    store.set('highlights:heart',[{anchor:inkAnchors(data[0])[0],color:'yellow'}]);
    store.set('memos:heart',[{anchor:inkAnchors(data[0])[0],text:'개인 메모',updated:1}]);
    store.set(PLAN_KEY,[{book:'heart',start:20000,days:7,size:data[0].paragraphs.length,done:[1]}]);
    store.set(HISTORY_KEY,[{book:'heart',day:20000,progress:40}]);store.set('foreign-secret','keep local');`);
  return JSON.parse(run('JSON.stringify(fullBackup())'));
}
test('v2 adds version provenance without copying catalog text and preserves all data categories',()=>{
  const f=fixture();assert.equal(f.version,2);assert.equal(f.appVersion,'v94');assert.equal(Object.keys(f.catalogBasis).length,catalog.length+1);
  assert.ok(!JSON.stringify(f.catalogBasis).includes(catalog[0].paragraphs[0].ko));assert.ok(!JSON.stringify(f).includes('foreign-secret'));
  const {ctx,run,raw}=env();ctx.file=f;run('const p=restorePlan(file)');assert.equal(raw.size,0);run('applyBackup(p)');
  for(const k of ['myFolders','mySutras','favorites','recentSutras','last','theme','readingPosition:heart','scroll:my-1','audioPosition:heart','bookmarks:heart','highlights:heart','memos:heart','readingPlans','readingHistory'])assert.ok(raw.has(k),k);
  assert.equal(run('restorePlan(file).changes.length'),0);assert.equal(run('restorePlan(file).counts.skipped'),0);
  assert.match(run('backupFileInfo(file)'),/v2.*v94/);
});
test('same length changed text cannot receive old reading, study, audio, or plan records',()=>{
  const {ctx,run,raw}=env();ctx.file=fixture();run('data[0].paragraphs[0].ko="X"+data[0].paragraphs[0].ko.slice(1)');
  run('const p=restorePlan(file);applyBackup(p)');assert.equal(run('p.counts.unmatched'),3);
  for(const k of ['readingPosition:heart','audioPosition:heart','bookmarks:heart','highlights:heart','memos:heart','readingPlans','readingHistory'])assert.ok(!raw.has(k),k);
  assert.ok(raw.has('mySutras'));assert.ok(raw.has('favorites'));
});
test('changed source and missing provenance are excluded while old v2 remains compatible',()=>{
  const {ctx,run}=env();ctx.file=fixture();run('data[0].source+=" 변경"');assert.equal(run('restorePlan(file).counts.unmatched'),3);
  run('delete file.catalogBasis.heart');assert.equal(run('restorePlan(file).counts.unmatched'),3);
  run('delete file.catalogBasis');assert.equal(run('restorePlan(file).counts.unmatched'),0);assert.equal(run('restorePlan(file).counts.positions'),2);
});
test('stale unsaved audio or local storage aborts the preview without overwriting',()=>{
  const {ctx,run,raw}=env();ctx.file=fixture();run('const p=restorePlan(file);unsavedAudio.set("audioPosition:heart",{offset:1})');assert.throws(()=>run('applyBackup(p)'),/이어듣기/);assert.equal(raw.size,0);
  run('unsavedAudio.clear();const q=restorePlan(file);store.set("theme","sepia")');assert.throws(()=>run('applyBackup(q)'),/서재/);assert.equal(raw.size,1);
});
test('malformed provenance rejected and v1 compatibility retained',()=>{
  const {ctx,run,raw}=env();ctx.file=fixture();assert.throws(()=>run('restorePlan({...file,catalogBasis:{heart:0}})'));assert.equal(raw.size,0);
  run('applyBackup(restorePlan({...file,version:1}))');assert.deepEqual([...raw.keys()],['myFolders','mySutras']);
});
test('changed catalog after preview aborts even for legacy files before any writes',()=>{
  for(const legacy of [false,true]){
    const {ctx,run,raw}=env();ctx.file=fixture();
    if(legacy) delete ctx.file.catalogBasis;
    run('const p=restorePlan(file); data[0].paragraphs[0].orig+="!"');
    assert.throws(()=>run("applyBackup(p)"),/경전 내용/);
    assert.equal(raw.size,0);
  }
});
test('preview groups exclusions by title and reason without exposing memo contents',()=>{
  const {ctx,run,raw}=env();ctx.file=fixture();
  run('data[0].source+=" 변경";const p=restorePlan(file)');
  assert.equal(run('p.issues.size'),1);
  assert.match(run('[...p.issues][0]'),/반야심경.*출처/);
  assert.equal(raw.size,0);
  run('data[0].source=data[0].source.slice(0,-3);applyBackup(restorePlan(file));file.books.find(b=>b.id==="heart").memos[0].text="private text"');
  const summary=run('[...restorePlan(file).issues].join()');
  assert.match(summary,/기기 메모 유지/);
  assert.doesNotMatch(summary,/private text|개인 메모/);
});
test('equivalent personal paragraphs with reordered fields keep their saved positions',()=>{
  const a=env(),b=env();
  a.run('store.set("mySutras",[{id:"my-x",title:"내 글",paragraphs:[{orig:"文",ko:"글"}]}]);store.set("scroll:my-x",55)');
  b.ctx.file=JSON.parse(a.run('JSON.stringify(fullBackup())'));
  b.run('store.set("mySutras",[{id:"my-x",title:"내 제목",paragraphs:[{ko:"글",orig:"文"}]}]);applyBackup(restorePlan(file))');
  assert.equal(b.raw.get("scroll:my-x"),"55");
  assert.equal(b.run('store.get("mySutras")[0].title'),"내 제목");
});

test('V98 and V99 baselines recognize append-only editions across the catalog and retains plan boundaries',()=>{
  const {run}=env();
  run(`for(const book of data){
    if(!Object.hasOwn(BASE_EDITIONS,book.id)) continue;
    const old=prefixEdition(book,BASE_EDITIONS[book.id]);
    if(!old) throw Error("V98 text or source changed: "+book.id);
    const size=old.paragraphs.length;
    const longer={...book,source:book.source+"\\nnew reference",paragraphs:[...book.paragraphs,{ko:"test"}]};
    if(!editionFits(longer,size) || !backupPrefix(longer,backupBasis(book))) throw Error(book.id);
    if(editionFits({...longer,source:"different"},size)) throw Error("changed source");
  }`);
});
test('V98 backup restores history, checkmarks, original anchors and audio after two additions',()=>{
  const {run,ctx,raw}=env();ctx.file=fixture();
  run(`
    const book=data[0],count=book.paragraphs.length,end=blockCount(book);
    const row=file.books.find(b=>b.id===book.id);
    row.position.layout="same-viewport";
    row.bookmarks.push({id:"s",date:2,snippet:"source",anchor:{block:end,offset:1}});
    book.paragraphs.push({ko:"test"},{ko:"test2",orig:"example"});
    book.source+="\\nsource two";
    const preview=restorePlan(file);
  `);
  assert.equal(raw.size,0);
  assert.equal(run("preview.prefixes.size"),1);
  run("applyBackup(preview)");
  assert.equal(run("readReadingHistory().find(r=>r.book==='heart').progress"),run("file.history.find(r=>r.book==='heart').progress"));
  assert.equal(run("readPlans()[0].done.join()"),"1");
  assert.ok(run("readPlans()[0].size===count && planRange(readPlans()[0],7).last===count"));
  assert.equal(run("audioPoint(book).index"),0);
  assert.equal(run("bookmarks('heart').find(m=>m.id==='s').anchor.block===end+3"),true);
  assert.equal(run("store.get('readingPosition:heart').layout"),"");
  assert.equal(run("store.get('readingPosition:heart').anchor.offset"),1);
  assert.equal(run("memoList(book)[0].text"),"개인 메모");
  assert.equal(run("inkMap(book).size"),1);
  assert.equal(run("restorePlan(file).changes.length"),0);
});
test('old source positions remap repeatedly without changing storage or treating new text as a source',()=>{
  const {run,raw}=env();
  run(`const b=prefixEdition(data[0],V98_EDITIONS.heart);sutras=[b];const end=blockCount(b),k="readingPosition:heart";
    store.set(k,{id:b.id,anchor:{block:end,offset:3},layout:"same"});
    b.paragraphs.push({ko:"addition"});`);
  const old=raw.get("readingPosition:heart");
  assert.equal(run("store.get(k).anchor.block===end+1"),true);
  assert.equal(raw.get("readingPosition:heart"),old);
  run(`store.set(k,store.get(k));store.set("bookmarks:heart",[{anchor:{block:end,offset:0},...editionFields(b)}]);
    b.paragraphs.push({ko:"second",orig:"text"});`);
  assert.ok(run("store.get(k).anchor.block===end+3 && bookmarks(b.id)[0].anchor.block===end"));
});
test('changed, reordered, or shortened original material is excluded even when new text is appended',()=>{
  for(const edit of ['b.paragraphs.reverse()','b.paragraphs.shift()','b.paragraphs[0].orig+="!"','b.paragraphs[0].ko+="!"','b.source+=" changed"']){
    const {ctx,run}=env();ctx.file=fixture();
    run('const b=data[0];'+edit+';b.paragraphs.push({ko:"a"},{ko:"b"});const preview=restorePlan(file)');
    assert.equal(run('preview.counts.unmatched'),3,edit);
    assert.equal(run('preview.prefixes.size'),0);
  }
});
test('a post-V98 plan and finished audio keep the verified edition across multiple additions',()=>{
  const {run}=env();
  run(`const b={...data[0],id:"future",source:"test",paragraphs:[{ko:"one"},{ko:"two"}]};
    sutras=[b];createPlan(b,7);const plan=readPlans()[0];
    const saved={...editionFields(b),count:2,index:2,field:"ko",mode:"ko",offset:0,length:0};
    b.paragraphs.push({ko:"three"},{ko:"four"});b.source+="\\nmore";`);
  assert.ok(run('editionFits(b,plan.size,plan.edition) && audioPoint(b,saved).index===2'));
  run('b.paragraphs[0].ko="new"');
  assert.ok(run('!editionFits(b,plan.size,plan.edition) && audioPoint(b,saved)===null'));
});

test('restore, export and restore again keep the same source, plan, memo and daily history',()=>{
  const first=env(),second=env();
  first.ctx.file=fixture();
  first.run(`
    const b=data[0],oldSize=b.paragraphs.length;
    file.books.find(r=>r.id===b.id).bookmarks.push({id:"source",date:3,snippet:"source",anchor:{block:blockCount(b),offset:3}});
    b.paragraphs.push({ko:"first addition"});b.source+='\\nA';
    applyBackup(restorePlan(file));
  `);
  second.ctx.file=JSON.parse(first.run("JSON.stringify(fullBackup())"));
  second.run(`
    const b=data[0];b.paragraphs.push({ko:"first addition"},{ko:"second addition",orig:"example"});
    b.source+='\\nA\\nB';const preview=restorePlan(file);applyBackup(preview);
  `);
  assert.ok(second.run("bookmarks(b.id).find(m=>m.id==='source').anchor.block===blockCount(b)"));
  assert.equal(second.run('readPlans()[0].size'),first.run('oldSize'));
  assert.ok(second.run('readPlans()[0].done.includes(1) && readReadingHistory()[0].progress===40'));
  assert.equal(second.run('memoList(b)[0].text'),'개인 메모');
  assert.equal(second.run('audioPoint(b).index'),0);
  assert.equal(second.run('restorePlan(file).changes.length'),0);
});
test('preserve device choices and cancel an append-only merge if the catalog changes during preview',()=>{
  const {run,ctx,raw}=env();ctx.file=fixture();
  run(`data[0].paragraphs.push({ko:"addition"});store.set("readingPosition:heart",{id:"heart",anchor:{block:1,offset:5},...editionFields(data[0])});
    const p=restorePlan(file)`);
  assert.equal(run('p.counts.positions'),1);
  const before=[...raw];
  run('data[0].paragraphs.push({ko:"next"})');
  assert.throws(()=>run('applyBackup(p)'),/경전 내용/);
  assert.deepEqual([...raw],before);
});

test('Diamond Sutra keeps the original five extracts, source bookmark and plan after expansion',()=>{
  const {run}=env();
  run(`const book=data.find(b=>b.id==="diamond-sutra"),id=book.id;
    const prior=prefixEdition(book,V98_EDITIONS[id]);
    sutras=[prior];
    const k="readingPosition:"+id;
    store.set(k,{id,mode:"page",layout:"old",offset:500,progress:.4,anchor:{block:3,offset:2},...editionFields(prior)});
    store.set("bookmarks:"+id,[{id:"s",anchor:{block:blockCount(prior),offset:3},date:1,snippet:"출처",...editionFields(prior)}]);
    createPlan(prior,7);
    const file=JSON.stringify(fullBackup());
    sutras=data;`);
  const restore=env();
  restore.ctx.file=JSON.parse(run('file'));
  restore.run('const b=data.find(x=>x.id==="diamond-sutra");applyBackup(restorePlan(file))');
  assert.ok(restore.run('b.paragraphs.length>=38 && readPlans()[0].size===5'));
  assert.equal(restore.run('bookmarks(b.id)[0].anchor.block===blockCount(b)'),true);
  assert.equal(restore.run('store.get("readingPosition:"+b.id).anchor.block'),3);
  assert.equal(restore.run('restorePlan(file).changes.length'),0);
});
