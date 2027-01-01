const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"../docs",name),"utf8");
const data=JSON.parse(read("data/sutras.json"));
const ctx=vm.createContext({data});
const run=s=>vm.runInContext(s,ctx);
const app=read("app.js");
run(read("topics.js")+"\n"+read("guides.js")+"\n"+app.slice(app.indexOf("function passageOutline("),app.indexOf("function outlineIndex(")));
test("all study notes have distinct bilingual evidence, sources and questions",()=>{
  const rows=run("data.flatMap(bookGuides)");
  assert.equal(rows.length,16);
  assert.equal(new Set(rows.map(r=>r.book.id)).size,12);
  const seen=new Set();
  for(const r of rows){
    ctx.r=r;
    const guide=run("guideFor(r.book,r.index)");
    assert.ok(r.source && guide[3] && guide[4].endsWith("?"));
    assert.notEqual(guide[3],r.book.paragraphs[r.index].ko);
    seen.add(guide);
  }
  assert.equal(seen.size,run("READING_GUIDES.length"));
  assert.equal(JSON.stringify(data),JSON.stringify(JSON.parse(read("data/sutras.json"))));
});
test("guides follow reordered paragraphs and omit unverified, ambiguous and personal content",()=>{
  const check=b=>{ctx.b=b;return run("bookGuides(b)")};
  const heart=data.find(b=>b.id==="heart");
  assert.equal(check({...heart,paragraphs:heart.paragraphs.slice().reverse()})[0].index,heart.paragraphs.length-1);
  for(const b of [{...heart,id:"my-heart"},{...heart,source:""},{...heart,paragraphs:[heart.paragraphs[0],heart.paragraphs[0]]},
    {...heart,paragraphs:[{...heart.paragraphs[0],ko:"수정"}]},data.find(b=>b.id==="sam-agama-four-truths")])assert.equal(check(b).length,0);
});
test("study panel separates commentary and comparison and opens the right paragraph",()=>{
  ctx.el=(tag,props={},children=[])=>({tag,...props,children,append(child){children.push(child)}});
  ctx.openPanel=(_,box)=>ctx.box=box;
  ctx.$=()=>({close(){}});
  ctx.showOutline=()=>{};
  ctx.openSutra=(id,row)=>ctx.opened=[id,row.number];
  run('const diamond=data.find(b=>b.id==="diamond-sutra"); showGuides(diamond,bookGuides(diamond))');
  const [,guide,compare,jump,link]=ctx.box.children[2].children;
  assert.ok(guide.open && !compare.open);
  assert.equal(compare.children[2].textContent,run("diamond.paragraphs[3].orig"));
  assert.equal(compare.children[4].textContent,run("diamond.paragraphs[3].ko"));
  assert.equal(link.rel,"noopener noreferrer");
  jump.onclick();assert.deepEqual(ctx.opened,["diamond-sutra",4]);
});
test("study notes have a matching shell version and offline route",()=>{
  const html=read("index.html"),sw=read("sw.js"),v=html.match(/>v(\d+)</)[1];
  assert.ok(html.includes("guides.js?v="+v) && sw.includes('"guides.js?v='+v+'"'));
  assert.ok(sw.includes("FILES.includes(key)") && sw.includes("!html.includes('guides.js?v="));
});
