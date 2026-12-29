const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'../docs');
const data=JSON.parse(fs.readFileSync(path.join(root,'data/sutras.json'),'utf8'));
const js=fs.readFileSync(path.join(root,'topics.js'),'utf8');
const ctx=vm.createContext({data});vm.runInContext(js,ctx);
const run=code=>vm.runInContext(code,ctx);
test('related groups link distinct books with matching reviewed topic and source',()=>{
  const groups=run('data.flatMap(b=>relatedRows(data,b.id).map(g=>({id:b.id,...g})))');
  assert.equal(new Set(groups.map(g=>g.id)).size,13);
  for(const g of groups){
    assert.ok(g.from.length&&g.links.length);
    assert.ok(g.from.every(r=>r.book.id===g.id));
    assert.ok(g.links.every(r=>r.book.id!==g.id));
    for(const r of [...g.from,...g.links]){
      assert.ok(r.book.paragraphs[r.index].orig&&r.book.source.includes(r.source)&&r.reason);
      assert.ok(run('Object.hasOwn(RELATED_CONTEXTS,'+JSON.stringify(r.book.id)+')'));
      assert.ok(run('topicRows(data,'+JSON.stringify(g.topic)+').some(r=>r.book.id==='+JSON.stringify(r.book.id)+'&&r.index==='+r.index+')'));
    }
  }
});
test('different textual traditions are identified, including distinct Huayan editions',()=>{
  assert.match(run('RELATED_CONTEXTS["sam-agama-four-truths"]'),/아함/);
  assert.match(run('RELATED_CONTEXTS.heart'),/대승/);
  assert.match(run('RELATED_CONTEXTS["contemplation-amitabha"]'),/정토/);
  assert.match(run('RELATED_CONTEXTS["avatamsaka-juelin"]'),/80권본/);
  assert.match(run('RELATED_CONTEXTS["samantabhadra-vows"]'),/40권본/);
});
test('unknown, personal, stale source and ambiguous anchors do not create links',()=>{
  assert.equal(run('relatedRows(data,"my-heart").length'),0);
  assert.equal(run('relatedRows(data,"sample-long").length'),0);
  assert.equal(run('relatedRows(data,"missing").length'),0);
  assert.equal(run('relatedRows(data.filter(b=>b.id!=="heart"),"heart").length'),0);
  assert.equal(run('relatedRows(data.map(b=>b.id==="heart"?{...b,source:""}:b),"heart").length'),0);
  assert.equal(run('relatedRows(data.map(b=>b.id==="heart"?{...b,paragraphs:[...b.paragraphs,b.paragraphs[0]]}:b),"heart").length'),0);
  assert.equal(run('relatedRows(data.map(b=>b.id==="diamond-sutra"?{...b,source:"https://example.org/ABC_IT_K0013_T_001"}:b),"heart")[0].links.some(r=>r.book.id==="diamond-sutra")'),false);
});
test('related lookup leaves original catalog unchanged',()=>{
  const before=JSON.stringify(data);run('for(const b of data)relatedRows(data,b.id)');assert.equal(JSON.stringify(data),before);
});
test('related panel opens reviewed passage and displays explicit source and context',()=>{
  const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
  let panel,opened,closed=false,back=false;
  const ui=vm.createContext({sutras:data,el:(tag,props={},children=[])=>({tag,...props,children,append(child){children.push(child);}}),openPanel:(_,box)=>panel=box,$:()=>({close(){closed=true;}}),openSutra:(id,row,origin)=>{opened=[id,row.number,origin];},showOutline:()=>{back=true;}});
  vm.runInContext(js+'\n'+app.slice(app.indexOf('function passageOutline('),app.indexOf('function outlineIndex('))+'\nshowRelated(sutras.find(b=>b.id==="heart"))',ui);
  const group=panel.children.find(x=>x.tag==='section');
  assert.match(group.children[0].textContent,/공통 주제/);
  const rows=run('relatedRows(data,"heart")[0]');
  group.children.filter(x=>x.className==='topic-result').forEach(({children:[jump,link]},i)=>{
    const r=[...rows.from,...rows.links][i];closed=false;jump.onclick();assert.ok(closed);
    assert.deepEqual(opened,[r.book.id,r.index+1,'관련 경전']);
    assert.equal(link.href,r.source);assert.equal(link.rel,'noopener noreferrer');
    assert.ok(jump.children[1].textContent);
  });
  panel.children.at(-1).onclick();assert.ok(back);
  assert.match(app,/related\.onclick=\(\)=>showRelated\(book\)/);
});
test('outline counts distinct related books and omits empty recommendations',()=>{
  for(const b of data){
    const groups=run('relatedRows(data,'+JSON.stringify(b.id)+')');
    const ids=new Set(groups.flatMap(group=>group.links.map(r=>r.book.id)));
    assert.equal(run('relatedBookCount(data,'+JSON.stringify(b.id)+')'),ids.size);
    assert.ok(!ids.has(b.id));
  }
  assert.equal(run('relatedBookCount(data,"heart")'),2);
  assert.equal(run('relatedBookCount(data,"my-heart")'),0);
  assert.equal(run('relatedBookCount(data.filter(b=>b.id==="heart"),"heart")'),0);
});
test('every related passage links back to its starting passage under the same topic',()=>{
  let count=0;
  for(const book of data){
    for(const g of run('relatedRows(data,'+JSON.stringify(book.id)+')')){
      for(const target of g.links){
        const reverse=run('relatedRows(data,'+JSON.stringify(target.book.id)+')').find(x=>x.topic===g.topic);
        assert.ok(reverse.from.some(r=>r.index===target.index));
        assert.ok(reverse.links.some(r=>r.book.id===book.id && r.index===g.from[0].index));
        count++;
      }
    }
  }
  assert.equal(count,42);
});
