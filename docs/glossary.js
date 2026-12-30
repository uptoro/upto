// Study definitions are original editorial summaries, not quotations or replacements of the sutras.
// Each reference must match both the original and the app's own Korean interpretation.
const GLOSSARY = [
  ["공","空","사물과 경험에 독립적이고 변하지 않는 고정 실체가 없다는 뜻. 아무것도 존재하지 않는다는 말은 아니다.",[
    ["heart","五蘊皆空","오온이 모두 공함","ABC_IT_K0020_T_001"],
    ["heart","空中無色","따로 고정된 실체가 없다","ABC_IT_K0020_T_001"]]],
  ["오온","五蘊","몸과 마음의 경험을 물질(색), 느낌(수), 생각·인식(상), 의지 작용(행), 의식(식)의 다섯 갈래로 나눈 것.",[
    ["heart","五蘊皆空","오온이 모두 공함","ABC_IT_K0020_T_001"],
    ["heart","受想行識 亦復如是","느낌과 생각과 의지작용과 의식","ABC_IT_K0020_T_001"]]],
  ["무아","無我","오온 안에 영원하고 독립적인 자아가 없다는 가르침. 사람이 전혀 없다는 뜻과는 다르다.",[
    ["eight-great-realizations","五陰無我","오온에는 고정된 자아가 없다","T0779"]]],
  ["무상","無常","조건에 의해 생긴 것은 한 모습에 머물지 않고 끊임없이 변한다는 뜻.",[
    ["eight-great-realizations","世間無常","세상은 항상 변하며","T0779"]]],
  ["보시","布施","물질이나 도움을 아낌없이 베푸는 실천. 금강경의 이 구절은 베푸는 대상에 집착하지 않음을 강조한다.",[
    ["diamond-sutra","行於布施","베풀어야 한다","ABC_IT_K0013_T_001"]]],
  ["무주","無住","어떤 대상에도 마음을 고정하거나 집착하지 않는 태도. 이 구절에서는 보시를 하면서 집착을 내려놓는 뜻이다.",[
    ["diamond-sutra","應無所住","마음을 머무르게 하지 말고","ABC_IT_K0013_T_001"]]],
  ["자비","慈悲","중생을 아끼고 괴로움을 덜어 주려는 마음과 실천. 해치지 않으며 도움이 필요한 이에게 다가가는 태도이다.",[
    ["long-agama-parinirvana","身常行慈。不害眾生","몸으로 자비를 행하고 생명을 해치지 않는다","T0001"],
    ["srimala-sutra","大悲安慰哀愍衆生","큰 자비로 위로하고","ABC_IT_K0054_T_001"]]],
  ["무외시","無畏施","두려움과 위급한 어려움 속에 있는 이에게 안심과 보호를 베푸는 실천.",[
    ["pumenpin","能施無畏","두려움 없는 마음을 베푼다","T0262"]]],
  ["계율","戒律","해로운 행동을 삼가고 바르게 살아가도록 돕는 수행 규범. 이 구절에서는 선정과 지혜의 토대로 설명한다.",[
    ["buddha-final-instructions","戒是正順解脫之本","계율은 해탈로 바르게 나아가는 근본","ABC_IT_K0453_T_001"]]],
  ["선정","禪定","마음을 안정시키고 집중하는 수행과 그 상태. 계율과 지혜에 연결되는 수행이다.",[
    ["buddha-final-instructions","得生諸禪定","여러 선정과 괴로움을 없애는 지혜","ABC_IT_K0453_T_001"],
    ["long-agama-parinirvana","修戒獲定","계를 닦으면 선정이 자라고","T0001"]]],
  ["지혜","智慧","괴로움과 그 원인, 사물의 실상을 바르게 알아차리고 집착에서 벗어나도록 하는 이해.",[
    ["buddha-final-instructions","滅苦智慧","괴로움을 없애는 지혜","ABC_IT_K0453_T_001"],
    ["long-agama-parinirvana","修定獲智","선정을 닦으면 지혜가 자라며","T0001"]]],
  ["방편","方便","가르침을 받아들이는 이의 형편과 이해 수준에 맞게 돕는 방법. 유마경에서는 보살의 실천 능력으로 설명한다.",[
    ["vimalakirti-intro","方便力","중생의 형편에 맞추어 가르침을 펼치는 방편","ABC_IT_K0119_T_001"]]],
  ["사성제","四聖諦","괴로움(고), 그 발생 원인(집), 괴로움의 소멸(멸), 그 소멸에 이르는 수행의 길(도)이라는 네 가지 진리.",[
    ["sam-agama-four-truths","此苦聖諦","괴로움이라는 거룩한 진리","ABC_IT_K0650_T_001"],
    ["sam-agama-four-truths","此苦集聖諦","괴로움이 일어나는 원인이라는 거룩한 진리","ABC_IT_K0650_T_001"],
    ["sam-agama-four-truths","此苦滅聖諦","괴로움이 사라질 수 있다는 거룩한 진리","ABC_IT_K0650_T_001"],
    ["sam-agama-four-truths","此苦滅道跡聖諦","괴로움의 소멸에 이르는 길이라는 거룩한 진리","ABC_IT_K0650_T_001"]]]
];
function glossaryRows(books,query="",onlyBook="") {
  if(typeof TOPIC_SOURCES==="undefined") return [];
  const needle=query.normalize("NFC").trim().toLowerCase();
  return GLOSSARY.flatMap(([term,han,meaning,refs])=>{
    const evidence=refs.flatMap(([id,orig,ko,sourceTag])=>{
      if(id.startsWith("my-") || id==="sample-long") return [];
      const book=books.find(b=>b.id===id);
      if(!book || !Array.isArray(book.paragraphs)) return [];
      const source=(book.source||"").match(/https:\/\/[^\s·]+/gu)?.find(u=>TOPIC_SOURCES.has(u) && u.includes(sourceTag));
      if(!source) return [];
      const matches=book.paragraphs.flatMap((p,index)=>p.orig?.includes(orig)?[index]:[]);
      if(matches.length!==1 || !book.paragraphs[matches[0]].ko?.includes(ko)) return [];
      return [{book,index:matches[0],orig,ko,source}];
    });
    // Do not show an editorial definition if any of its reviewed references changed.
    if(evidence.length!==refs.length) return [];
    const visible=evidence.filter(r=>!onlyBook||r.book.id===onlyBook);
    const fields=[term,han,meaning,...visible.flatMap(r=>[r.book.title,r.orig,r.ko])];
    if(needle && !fields.some(s=>s.normalize("NFC").toLowerCase().includes(needle))) return [];
    return visible.length?[{term,han,meaning,evidence:visible}]:[];
  });
}
function showGlossary(book=null,query="") {
  const search=el("input",{type:"search",className:"panel-search",value:query,placeholder:"용어 · 한자 · 뜻 · 경전명 · 구절","aria-label":"불교 용어 검색"});
  const status=el("p",{className:"panel-hint",role:"status"});
  const list=el("div",{className:"glossary-results"});
  const scope=el("button",{type:"button",className:"panel-button",textContent:book?"전체 용어 보기":"현재 경전 용어 보기",hidden:!current});
  scope.onclick=()=>showGlossary(book?null:current,search.value);
  const box=el("div",{className:"glossary-panel"},[
    el("p",{className:"panel-hint",textContent:(book?book.title+" · ":"")+"앱에 수록된 한문과 풀이를 바탕으로 작성한 학습용 설명입니다."}),search,scope,status,list]);
  function render() {
    list.replaceChildren();
    const rows=glossaryRows(sutras,search.value,book?.id||"");
    status.textContent=rows.length?rows.length+"개 용어 · 구절을 눌러 원문과 풀이를 확인하세요.":"현재 확인할 수 있는 용어가 없습니다.";
    for(const {term,han,meaning,evidence} of rows) {
      const card=el("section",{className:"glossary-card"},[
        el("h3",{textContent:term+" ("+han+")"}),el("p",{textContent:meaning})]);
      const is379=evidence.some(r=>r.book.id==="sam-agama-four-truths");
      if(is379) {
        card.append(el("p",{className:"glossary-note",textContent:"잡아함경 제379경 대조본에서 집·멸·도는 한 문장에 이어집니다. 아래 한문은 앱에서 항목별로 나누어 풀어 쓴 문단의 일부입니다."}));
        card.append(el("a",{href:"https://www.dhammatalks.net/suttacentral/sc2016/sc/lzh/sa379.html",target:"_blank",rel:"noopener noreferrer",textContent:"제379경 한문 대조본 ↗"}));
      }
      for(const {book,index,orig,ko,source} of evidence) {
        const row=passageOutline(book)[index];
        const jump=el("button",{type:"button",className:"panel-button"},[
          el("strong",{textContent:book.title+" · "+row.number+"문단"}),
          el("small",{textContent:"수록 한문 · "+orig}),el("small",{textContent:"앱 풀이 · "+ko})]);
        jump.onclick=()=>{$("panel").close();openSutra(book.id,row,"불교 용어 사전");};
        const link=el("a",{href:source,target:"_blank",rel:"noopener noreferrer","aria-label":book.title+" 수록 출처 확인 (새 창)",textContent:(source.includes("/heje?")?"경전 해제":source.includes("cbetaonline.")?"CBETA 원문":"동국대 불교학술원 원문")+" ↗"});
        card.append(el("div",{className:"topic-result"},is379?[jump]:[jump,link]));
      }
      list.append(card);
    }
  }
  if(current) {
    const back=el("button",{className:"panel-button related-open",type:"button",textContent:"목차로 돌아가기"});
    back.onclick=showOutline;
    box.append(back);
  }
  search.oninput=render;
  render();openPanel("불교 용어 사전",box);
  $("panel").scrollTop=0;
}
