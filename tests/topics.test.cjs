const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'../docs');
const data=JSON.parse(fs.readFileSync(path.join(root,'data/sutras.json'),'utf8'));
const js=fs.readFileSync(path.join(root,'topics.js'),'utf8');
const ctx=vm.createContext({data});
vm.runInContext(js,ctx);
const run=code=>vm.runInContext(code,ctx);
test('all editorial topics have unique cited original passages',()=>{
  assert.equal(run('STUDY_TOPICS.length'),5);
  assert.equal(run('STUDY_TOPICS.reduce((n,[name,entries])=>{const rows=topicRows(data,name);if(rows.length!==entries.length)throw Error(name);return n+rows.length},0)'),17);
  assert.equal(run('STUDY_TOPICS.every(([name])=>topicRows(data,name).every(r=>r.book.source.includes(r.source)&&r.book.paragraphs[r.index].orig))'),true);
});
test('unknown topic and missing catalog yield no rows',()=>{
  assert.equal(run('topicRows(data,"unknown").length'),0);
  assert.equal(run('topicRows([],"공").length'),0);
});
test('changed source and ambiguous original anchor are not linked',()=>{
  assert.equal(run('topicRows(data.map(b=>b.id==="heart"?{...b,source:""}:b),"공").length'),2);
  assert.equal(run('topicRows(data.map(b=>b.id==="heart"?{...b,paragraphs:[...b.paragraphs,b.paragraphs[0]]}:b),"공").length'),2);
});
test('private items cannot be matched and source catalog is not mutated',()=>{
  assert.equal(run('topicRows(data.map(b=>({...b,id:"my-"+b.id})),"공").length'),0);
  const before=JSON.stringify(data);run('for(const [name] of STUDY_TOPICS)topicRows(data,name)');assert.equal(JSON.stringify(data),before);
});
test('topic asset has a matching version and service worker offline route',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert.match(html,/topics\.js\?v=89/);assert.match(sw,/"topics\.js\?v=89"/);assert.match(sw,/"daily\.js", "topics\.js", "app\.js"/);
});
