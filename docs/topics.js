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
function topicRows(books, topic) {
  const entries=STUDY_TOPICS.find(([name])=>name===topic)?.[1]||[];
  return entries.flatMap(([id,marker,sourceTag,reason])=>{
    if(id.startsWith("my-") || id==="sample-long") return [];
    const book=books.find(b=>b.id===id);
    if(!book || !Array.isArray(book.paragraphs)) return [];
    const source=(book.source||"").match(/https:\/\/[^\s·]+/gu)?.find(u=>u.includes(sourceTag));
    if(!source) return [];
    const matches=book.paragraphs.flatMap((p,i)=>p.orig?.includes(marker)&&p.ko?.trim()?[i]:[]);
    if(matches.length!==1) return [];
    return [{book,index:matches[0],reason,source}];
  });
}
function showTopics() {
  const select=el("select",{"aria-label":"경전 주제"});
  const status=el("p",{className:"panel-hint",role:"status"});
  const list=el("div",{className:"topic-results"});
  for(const [name] of STUDY_TOPICS) select.append(el("option",{value:name,textContent:name}));
  const box=el("div",{className:"review topic-panel"},[
    el("p",{className:"panel-hint",textContent:"수록 원문과 출처에 근거한 학습용 태그입니다. 경전 전체의 분류가 아니며, 연기는 관련 조건과 원인도 함께 살핍니다."}),select,status,list]);
  function render() {
    list.replaceChildren();
    const rows=topicRows(sutras,select.value);
    status.textContent=rows.length?rows.length+"개 구절 · 원문과 풀이를 함께 확인하세요.":"현재 확인할 수 있는 구절이 없습니다.";
    for(const {book,index,reason,source} of rows) {
      const row=passageOutline(book)[index];
      const jump=el("button",{className:"panel-button",type:"button"},[
        el("strong",{textContent:book.title+" · "+row.number+"문단"}),
        el("small",{textContent:reason+" · "+row.preview})]);
      jump.onclick=()=>{$("panel").close();openSutra(book.id,row,"주제 탐색");};
      const link=el("a",{href:source,target:"_blank",rel:"noopener noreferrer",textContent:"수록 출처 확인 (새 창)"});
      list.append(el("div",{className:"topic-result"},[jump,link]));
    }
  }
  select.onchange=render;
  render();openPanel("주제 탐색",box);
}
