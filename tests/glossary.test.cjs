const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..','docs');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const data=JSON.parse(read('data/sutras.json'));
function fixture(books=data) {
  const ctx=vm.createContext({sutras:books,current:null});
  for(const file of ['topics.js','glossary.js']) vm.runInContext(read(file),ctx);
  return {ctx,run:source=>vm.runInContext(source,ctx)};
}
test('all glossary entries have a unique original marker, Korean evidence and reviewed source',()=>{
  const {run}=fixture();
  const rows=run('glossaryRows(sutras)');
  assert.equal(rows.length,13);
  assert.equal(rows.reduce((n,r)=>n+r.evidence.length,0),21);
  for(const row of rows) for(const ref of row.evidence) {
    const {book,index,orig,ko,source}=ref;
    assert.equal(book.paragraphs.filter(p=>p.orig?.includes(orig)).length,1);
    assert.ok(book.paragraphs[index].ko.includes(ko));
    assert.ok(book.source.includes(source));
    assert.match(source,/^https:\/\/(kabc\.dongguk\.edu|cbetaonline\.dila\.edu\.tw)\//);
  }
});
test('search accepts Korean, Han characters, meaning and NFC normalized text',()=>{
  const {ctx,run}=fixture();
  for(const [query,term] of [['오온','오온'],['五蘊','오온'],['고정 실체','공'],['무외시'.normalize('NFD'),'무외시']]) {
    ctx.query=query;
    assert.ok(run('glossaryRows(sutras,query)').some(r=>r.term===term));
  }
  assert.equal(run('glossaryRows(sutras,"없는 용어 xyz").length'),0);
});
test('changed or ambiguous evidence and changed sources fail closed',()=>{
  for(const mutate of [b=>b.paragraphs[0].ko='changed',b=>b.paragraphs.push(b.paragraphs[0]),b=>b.source='https://invalid.example/ABC_IT_K0020_T_001']) {
    const copy=structuredClone(data);mutate(copy.find(b=>b.id==='heart'));
    const {run}=fixture(copy);
    assert.equal(run('glossaryRows(sutras).some(r=>r.term==="오온")'),false);
    assert.equal(run('glossaryRows(sutras,"","heart").length'),0);
  }
});
test('current-book filtering retains only evidence from that book; personal texts excluded',()=>{
  const {run}=fixture([...data,{...data[0],id:'my-heart'}]);
  const rows=run('glossaryRows(sutras,"","long-agama-parinirvana")');
  assert.ok(rows.some(r=>r.term==='자비'));
  assert.ok(rows.every(r=>r.evidence.every(e=>e.book.id==='long-agama-parinirvana')));
  assert.equal(run('glossaryRows(sutras,"","my-heart").length'),0);
});
test('four truths require all four distinct source passages',()=>{
  const {run}=fixture();
  const row=run('glossaryRows(sutras,"四聖諦")[0]');
  assert.deepEqual(Array.from(row.evidence,e=>e.index),[3,4,5,6]);
  assert.ok(row.evidence.every(e=>e.book.id==="sam-agama-379"));
});
test('panel search, source links and user-triggered passage navigation use existing preview path',()=>{
  const {ctx,run}=fixture();
  ctx.el=(tag,props={},children=[])=>({tag,...props,children:[...children],value:props.value||'',append(...items){this.children.push(...items)},replaceChildren(){this.children=[]}});
  ctx.$=()=>({close(){ctx.closed=true}});
  ctx.passageOutline=b=>b.paragraphs.map((p,i)=>({number:i+1}));
  ctx.openPanel=(title,box)=>{ctx.title=title;ctx.box=box};
  ctx.openSutra=(id,row,origin)=>ctx.opened={id,number:row.number,origin};
  run('showGlossary()');
  assert.equal(ctx.title,'불교 용어 사전');
  const [,search,,status,list]=ctx.box.children;
  search.value='無畏施';search.oninput();
  assert.match(status.textContent,/1개 용어/);
  const [,,result]=list.children[0].children;
  const [jump,link]=result.children;
  assert.equal(link.rel,'noopener noreferrer');
  assert.equal(ctx.opened,undefined);
  jump.onclick();assert.equal(ctx.closed,true);
  assert.deepEqual(ctx.opened,{id:'pumenpin',number:6,origin:'불교 용어 사전'});
});
test('glossary asset is version-matched, precached and routed; UI integration guarded',()=>{
  const html=read('index.html'),sw=read('sw.js'),app=read('app.js');
  const version=html.match(/id="app-version"[^>]*>v(\d+)</)[1];
  assert.ok(html.includes("glossary.js?v="+version));
  assert.ok(sw.includes('"glossary.js?v='+version+'"'));
  assert.ok(sw.includes("sutra-v"+version));
  assert.ok(sw.includes("!html.includes('glossary.js?v=' + VERSION"));
  assert.match(sw,/\["daily\.js", "topics\.js", "app\.js", "glossary\.js",/);
  assert.match(app,/typeof showGlossary==="function"/);
  assert.match(app,/typeof glossaryRows==="function"/);
});
test('search matches the displayed book or anchor and respects the current scope',()=>{
  const {run}=fixture();
  assert.equal(run('glossaryRows(sutras,"반야심경").length'),2);
  assert.equal(run('glossaryRows(sutras,"五蘊皆空").length'),2);
  assert.equal(run('glossaryRows(sutras,"큰 자비로 위로하고","").length'),1);
  assert.equal(run('glossaryRows(sutras,"큰 자비로 위로하고","long-agama-parinirvana").length'),0);
});
test('SA379 uses four tasks from the complete text and links directly to the comparison text',()=>{
  const {ctx,run}=fixture();
  ctx.el=(tag,props={},children=[])=>({tag,...props,children:[...children],append(...items){this.children.push(...items)},replaceChildren(){this.children=[]}});
  ctx.$=()=>({});
  ctx.passageOutline=b=>b.paragraphs.map((p,i)=>({number:i+1}));
  ctx.openPanel=(_,box)=>ctx.box=box;
  run('showGlossary(null,"사성제")');
  const card=ctx.box.children[4].children[0];
  assert.match(card.children[2].textContent,/한 문장/);
  assert.equal(card.children[3].href,"https://cbetaonline.dila.edu.tw/zh/T0099_015#p0103c13");
  assert.equal(card.children.filter(c=>c.className==="topic-result").length,4);
});
