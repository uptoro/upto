// Editorial study tags for cited passages only; not a classification of whole sutras.
const STUDY_TOPICS = [
  ["공",[
    ["heart","五蘊皆空","ABC_IT_K0020_T_001","오온의 공성"],
    ["diamond-sutra","凡所有相。皆是虛妄","ABC_IT_K0013_T_001","고정된 모습에 대한 집착 내려놓기"],
    ["eight-great-realizations","四大苦空，五陰無我","T0779","무상과 공, 무아의 관찰"]
  ]],
  ["자비",[
    ["pumenpin","能施無畏","T0262","두려움을 덜어 주는 무외시"],
    ["long-agama-parinirvana","身常行慈。不害眾生","T0001","몸·말·마음으로 해치지 않기"],
    ["srimala-sutra","大悲安慰哀愍衆生","ABC_IT_K0054_T_001","먼저 다가가는 돌봄"],
    ["medicine-buddha-vow","我當先以上妙飲食","ABC_IT_K0177_T_001","굶주린 이에게 먼저 음식을 베풂"]
  ]],
  ["연기·조건",[
    ["avatamsaka-juelin","亦不離大種 而有色可得","ABC_IT_K0080_T_001","형상이 여러 조건에 의지함"],
    ["sam-agama-four-truths","此苦集聖諦","ABC_IT_K0650_T_001","괴로움의 발생 원인 관찰 (사성제)"],
    ["eight-great-realizations","從貪欲起","T0779","탐욕과 괴로움의 관계"]
  ]],
  ["명상·선정",[
    ["contemplation-amitabha","一心繫念，諦觀彼佛","T0365","정토 전통의 관불 수행"],
    ["buddha-final-instructions","得生諸禪定及滅苦智慧","ABC_IT_K0453_T_001","계율과 선정, 지혜의 연결"],
    ["long-agama-parinirvana","修戒獲定","T0001","계·정·혜의 수행"]
  ]],
  ["보살행",[
    ["vimalakirti-intro","布施、持戒、忍辱、精進、禪定、智慧","ABC_IT_K0119_T_001","여섯 바라밀과 방편"],
    ["samantabhadra-vows","應修十種廣大行願","T10n0293_040","보현보살의 열 가지 행원"],
    ["medicine-buddha-vow","發十二大願","ABC_IT_K0177_T_001","약사여래의 열두 서원"],
    ["diamond-sutra","應無所住。行於布施","ABC_IT_K0013_T_001","집착 없는 보시"]
  ]]
];
// Only open the reviewed catalog addresses, never arbitrary links from imported text.
const TOPIC_SOURCES = new Set([
  "https://kabc.dongguk.edu/m/content/heje?cate=&dataId=ABC_IT_K0020_T_001&itemId=ABC_IT&upPath=",
  "https://kabc.dongguk.edu/m/content/view?dataId=ABC_IT_K0013_T_001&rt=R",
  "https://cbetaonline.dila.edu.tw/zh/T0779",
  "https://cbetaonline.dila.edu.tw/zh/T0262",
  "https://cbetaonline.dila.edu.tw/zh/T0001",
  "https://kabc.dongguk.edu/m/content/heje?cate=&dataId=ABC_IT_K0054_T_001&itemId=ABC_IT&upPath=",
  "https://kabc.dongguk.edu/m/content/view?dataId=ABC_IT_K0177_T_001",
  "https://kabc.dongguk.edu/m/content/view?dataId=ABC_IT_K0080_T_001&rt=R",
  "https://kabc.dongguk.edu/m/content/view?dataId=ABC_IT_K0650_T_001&rt=R",
  "https://cbetaonline.dila.edu.tw/zh/T0365",
  "https://kabc.dongguk.edu/content/view?dataId=ABC_IT_K0453_T_001",
  "https://kabc.dongguk.edu/m/content/view?dataId=ABC_IT_K0119_T_001",
  "https://cbetaonline.dila.edu.tw/zh/T10n0293_040"
]);
function topicRows(books, topic) {
  const entries=STUDY_TOPICS.find(([name])=>name===topic)?.[1]||[];
  return entries.flatMap(([id,marker,sourceTag,reason])=>{
    if(id.startsWith("my-") || id==="sample-long") return [];
    const book=books.find(b=>b.id===id);
    if(!book || !Array.isArray(book.paragraphs)) return [];
    const source=(book.source||"").match(/https:\/\/[^\s·]+/gu)?.find(u=>TOPIC_SOURCES.has(u) && u.includes(sourceTag));
    if(!source) return [];
    const matches=book.paragraphs.flatMap((p,i)=>p.orig?.includes(marker)?[i]:[]);
    if(matches.length!==1 || !book.paragraphs[matches[0]].ko?.trim()) return [];
    return [{book,index:matches[0],reason,source}];
  });
}
function showTopics() {
  const select=el("select",{"aria-label":"경전 주제"});
  const status=el("p",{className:"panel-hint",role:"status"});
  const list=el("div",{className:"topic-results"});
  for(const [name] of STUDY_TOPICS) select.append(el("option",{value:name,textContent:name}));
  const box=el("div",{className:"review topic-panel"},[
    el("p",{className:"panel-hint",textContent:"주제를 고르면 관련 구절로 바로 이동할 수 있어요."}),select,status,list]);
  function render() {
    list.replaceChildren();
    const rows=topicRows(sutras,select.value);
    status.textContent=rows.length?rows.length+"개 구절 · "+(select.value==="연기·조건"?"원인과 조건을 살펴보는 관련 구절도 포함합니다.":"구절을 누르면 본문이 열립니다."):"현재 확인할 수 있는 구절이 없습니다.";
    for(const {book,index,reason,source} of rows) {
      const row=passageOutline(book)[index];
      const jump=el("button",{className:"panel-button",type:"button"},[
        el("strong",{textContent:book.title+" · "+row.number+"문단"}),
        el("span",{textContent:reason}),
        el("small",{textContent:row.preview})]);
      jump.onclick=()=>{$("panel").close();openSutra(book.id,row,"주제 탐색");};
      const link=el("a",{href:source,target:"_blank",rel:"noopener noreferrer","aria-label":book.title+" 수록 출처 확인 (새 창)",textContent:(source.includes("/heje?")?"경전 해제":source.includes("cbetaonline.")?"CBETA":"동국대 불교학술원")+" ↗"});
      list.append(el("div",{className:"topic-result"},[jump,link]));
    }
  }
  select.onchange=render;
  render();openPanel("주제 탐색",box);
}
