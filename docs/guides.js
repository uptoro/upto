// Editorial notes keyed to existing study topics and both sides of the cited passage.
const READING_GUIDES = [
  ["heart","五蘊皆空","오온이 모두 공함",
    "지금 느끼는 불안도 몸의 긴장, 떠오르는 생각, 여러 감각이 얽힌 경험입니다. 이 구절을 읽으며 그 경험을 변하지 않는 ‘나’로 붙잡고 있는지 살펴볼 수 있어요.",
    "불안한 순간에 몸의 느낌과 머릿속 생각을 나누어 보면 무엇이 보이나요?"],
  ["diamond-sutra","凡所有相","겉모습에만 매이지 않고",
    "눈에 보이는 모습만으로 그 존재를 다 안다고 여기기 쉽습니다. 한 번 본 표정만으로 상대의 마음을 단정하는 일도 떠올려 보세요.",
    "최근에 첫인상만으로 내린 판단이 달라진 적이 있나요?"],
  ["diamond-sutra","行於布施","보시를 행해야 한다",
    "도움을 준 뒤에 내가 한 일이나 상대의 반응에 마음이 묶일 수 있습니다. 이 대목은 베푸는 순간에 무엇을 붙잡고 있는지 돌아보게 합니다.",
    "감사의 말을 듣지 못했을 때 어떤 기대가 있었음을 알아차렸나요?"],
  ["eight-great-realizations","世間無常","세상은 항상 변하며",
    "익숙한 환경도 몸과 마음도 계속 달라집니다. 지금의 상태가 앞으로도 그대로일 거라는 생각을 잠시 내려놓고 실제 변화를 관찰해 보세요.",
    "아침과 비교해 지금 몸이나 마음에서 달라진 점은 무엇인가요?"],
  ["eight-great-realizations","多欲為苦","욕망이 지나치면",
    "하나를 얻고 곧바로 다음 것을 좇을 때 마음은 쉬기 어렵습니다. 더 가져야 한다는 조급함이 줄면 어떤 여유가 생기는지 살펴보세요.",
    "오늘 꼭 필요한 것과 더 갖고 싶은 것을 어떻게 구분할 수 있을까요?"],
  ["pumenpin","能施無畏","두려움 없는 마음",
    "관세음보살이 베푸는 무외시는 위급한 사람이 두려움을 덜도록 돕는 일입니다. 곁에서 이야기를 듣거나 함께 안전한 곳을 찾는 일에 비추어 볼 수 있어요.",
    "누군가 불안해할 때 그 사람이 안심하도록 내가 할 수 있는 일은 무엇인가요?"],
  ["long-agama-parinirvana","身常行慈","몸으로 자비를 행하고",
    "자비를 행동과 말, 마음의 세 방향에서 살펴봅니다. 겉으로 해치지 않았더라도 말에 가시가 있었는지, 속으로 상대가 잘못되길 바라지는 않았는지 돌아볼 수 있습니다.",
    "갈등이 생겼을 때 행동과 말, 마음 가운데 어느 쪽을 가장 먼저 살펴보고 싶나요?"],
  ["long-agama-parinirvana","修戒獲定","계·정·혜",
    "행동을 삼가는 계, 마음을 모으는 정, 바르게 이해하는 혜가 어떻게 이어지는지 보여 줍니다. 예를 들어 화가 날 때 말을 잠시 멈추면 마음을 가라앉히고 상황을 살필 틈이 생깁니다.",
    "말을 잠시 멈춘 덕분에 상황을 다르게 이해한 적이 있나요?"],
  ["srimala-sutra","不請之友","먼저 다가가는 벗",
    "도움을 청하기조차 어려운 사람이 있습니다. 이 구절의 벗은 먼저 다가가 상대의 어려움을 살피고 위로합니다.",
    "상대에게 부담을 주지 않으면서 먼저 건넬 수 있는 한마디는 무엇인가요?"],
  ["medicine-buddha-vow","發十二大願","열두 가지 큰 서원",
    "약사여래가 보살의 길을 닦으며 세운 서원은 다른 이들의 필요와 이익을 향합니다. 내가 바라는 일이 누구에게 어떤 도움으로 이어질지 생각해 보세요.",
    "내가 세운 목표 하나를 다른 사람에게도 도움이 되도록 바꾼다면 어떻게 표현할까요?"],
  ["medicine-buddha-vow","先以上妙飲食","먼저 좋은 음식으로",
    "열한째 서원에는 돕는 순서가 드러납니다. 굶주린 이가 먼저 배를 채우게 하고, 그 뒤에 가르침을 통해 평안에 이르도록 돕습니다.",
    "조언을 건네기 전에 상대에게 당장 필요한 것이 무엇인지 어떻게 알아볼까요?"],
  ["avatamsaka-juelin","亦不離大種","바탕이 되는 요소",
    "물감 속에 완성된 그림이 들어 있지는 않지만 물감과 바탕을 떠나 그 그림을 볼 수도 없습니다. 이 비유로 형상과 그것을 이루는 조건의 관계를 생각해 보세요.",
    "지금 눈앞의 물건이 이 모습으로 있기까지 어떤 조건들이 모였을까요?"],
  ["contemplation-amitabha","一心繫念","한마음으로 생각을 모아",
    "정토 경전의 이 대목은 부처님을 자세히 관찰하는 수행을 다룹니다. 마음을 한곳에 모으는 일과 무엇을 바라보는지가 함께 제시됩니다.",
    "이 문장에서 마음을 모으는 방법과 관찰의 대상을 나타내는 말은 각각 무엇인가요?"],
  ["buddha-final-instructions","依因此戒","이 계율에 의지하면",
    "이 대목은 계율을 지키는 생활이 마음을 모으고 괴로움을 덜어 줄 지혜를 기르는 바탕이 된다고 설명합니다.",
    "평소 어떤 행동을 삼갔을 때 마음이 한결 차분해졌나요?"],
  ["vimalakirti-intro","方便力","중생의 형편에 맞추어",
    "여러 실천과 함께 방편의 힘이 나옵니다. 같은 가르침도 듣는 사람의 사정과 이해에 따라 예를 바꾸거나 다른 말로 설명할 수 있습니다.",
    "같은 이야기를 어린이와 어른에게 전할 때 어떤 예를 각각 들겠어요?"],
  ["samantabhadra-vows","應修十種廣大行願","남의 공덕을 함께 기뻐하기",
    "보현보살의 열 가지 행원에는 다른 사람이 지은 공덕을 함께 기뻐하는 일도 있습니다. 좋은 일을 한 사람을 보며 내 성과와 비교하는 마음이 드는지 살펴보세요.",
    "오늘 누군가의 선행을 함께 기뻐한다면 어떤 말로 전하고 싶나요?"]
];

function guideFor(book,index) {
  const p=book.paragraphs[index];
  return READING_GUIDES.find(([id,orig,ko])=>id===book.id && p?.orig?.includes(orig) && p.ko?.includes(ko));
}
function guideDetails(guide,open=false) {
  return el("details",{className:"easy-guide",open},[
    el("summary",{textContent:"쉬운 해설과 질문"}),
    el("p",{textContent:guide[3]}),
    el("p",{className:"guide-question",textContent:"생각해 보기 · "+guide[4]})
  ]);
}
function bookGuides(book) {
  if(typeof topicRows!=="function" || !READING_GUIDES.some(([id])=>id===book.id)) return [];
  return STUDY_TOPICS.flatMap(([topic])=>topicRows([book],topic))
    .filter(r=>guideFor(book,r.index)).sort((a,b)=>a.index-b.index);
}
function showGuides(book,rows) {
  const box=el("div",{className:"guide-list"},[
    el("p",{className:"panel-hint",textContent:book.title+" · 수록 구절을 이해하기 위한 학습용 해설입니다."})]);
  const outline=passageOutline(book);
  for(const {index,reason,source} of rows) {
    const row=outline[index],p=book.paragraphs[index];
    const jump=el("button",{type:"button",className:"panel-button",textContent:row.number+"문단 읽기 ›"});
    jump.onclick=()=>{$("panel").close();openSutra(book.id,row,"쉬운 해설");};
    box.append(el("section",{className:"glossary-card"},[
      el("h3",{textContent:row.number+"문단 · "+reason}),
      guideDetails(guideFor(book,index),true),
      el("details",{className:"easy-guide"},[
        el("summary",{textContent:"수록 한문과 기존 풀이 비교"}),
        el("strong",{textContent:"수록 한문"}),el("p",{textContent:p.orig}),
        el("strong",{textContent:"앱 풀이"}),el("p",{textContent:p.ko})]),
      jump,el("a",{href:source,target:"_blank",rel:"noopener noreferrer",textContent:"수록 출처 확인 ↗"})
    ]));
  }
  const back=el("button",{type:"button",className:"panel-button related-open",textContent:"목차로 돌아가기"});
  back.onclick=showOutline;
  box.append(back);
  openPanel("쉬운 해설과 질문",box);
  $("panel").scrollTop=0;
}
