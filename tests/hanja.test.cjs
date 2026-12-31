const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const read=file=>fs.readFileSync(path.join(__dirname,"../docs",file),"utf8");
const books=JSON.parse(read("data/sutras.json"));
const ctx=vm.createContext({document:{
  createDocumentFragment:()=>({children:[],append(n){this.children.push(n)}}),
  createElement:()=>({dataset:{},append(n){this.firstChild=n}}),
  createTextNode:data=>({nodeType:3,data,length:data.length}),
  createRange:()=>({setStart(n,i){this.start=[n.data,i]},setEnd(n,i){this.end=[n.data,i]}})
}});
const run=code=>vm.runInContext(code,ctx);
run(read("hanja.js"));
run(read("app.js").split("let swipeStart = null;")[0]);
const sounds=run("hanjaSounds");
test("all catalog Han characters have one Hangul hint and punctuation has none",()=>{
  for(const b of books) for(const {orig} of b.paragraphs) if(orig) {
    const hints=sounds(orig);
    assert.equal(hints.length,[...orig].length);
    [...orig].forEach((c,i)=>assert.match(hints[i],/\p{Script=Han}/u.test(c)?/^[가-힣]$/:/^$/,b.id+c));
  }
});
test("Sutra terms override single character readings",()=>{
  for(const [s,k] of [["般若波羅蜜多","반야바라밀다"],["若見諸相","약견제상"],["菩提","보리"],["布施","보시"],["一切","일체"],["耆闍崛山","기사굴산"],["須菩提","수보리"],["阿耨多羅三藐三菩提","아뇩다라삼먁삼보리"]])
    assert.equal(sounds(s).join(""),k);
});
test("hints preserve source text and range endpoints across punctuation and surrogate pairs",()=>{
  const block=ctx.block={textContent:"觀，𠀀般若",replaceChildren(f){this.nodes=f.children}};
  run("setHanjaHints(block,true)");
  assert.equal(block.nodes.map(n=>(n.firstChild||n).data).join(""),block.textContent);
  assert.equal(run("blockLength(block)"),6);
  assert.equal(block.nodes[3].dataset.sound,"반");
  const r=run("textRange(block,4,6)");
  assert.deepEqual(r.start,["般",0]);assert.deepEqual(r.end,["若",1]);
  run("setHanjaHints(block,false)");
  assert.equal(run("readingNodes.has(block)"),false);
});
test("hint visibility is a boolean backup preference",()=>{
  assert.equal(run("settingChecks.showHanja(false)"),true);
  assert.equal(run('settingChecks.showHanja("false")'),false);
  assert.equal(run("showHanja"),true);
});
