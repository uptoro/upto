// First paragraph (1-based), label, optional opening text. Sources are recorded
// in the matching book. These are ranges in the app, not claims of completeness.
const SUTRA_PARTS = {
  "diamond-sutra":[[1,"기존 발췌 · 주요 구절"],[6,"탁발과 공양","爾時，世尊食時"],[7,"수보리의 질문","時，長老須菩提"],[10,"보살의 서원과 네 가지 상","佛告須菩提"],[11,"머물지 않는 보시","須菩提！菩薩應"],[13,"여래의 모습","「須菩提！於意云何？可以"],[14,"믿음과 뗏목의 비유","須菩提白佛言"],[18,"깨달음과 설법","「須菩提！於意云何？如來得"],[19,"보시와 경을 전하는 복덕","「須菩提！於意云何？若人"],[21,"네 가지 수행의 결실","「須菩提！於意云何？須陀洹"],[26,"연등불과 불국토","佛告須菩提：「於意"],[28,"청정한 마음과 수미산","「是故須菩提"],[39,"항하의 모래와 사구게","「須菩提！如恒河"],[41,"경전을 공경하는 뜻","「復次，須菩提！隨說"],[42,"금강반야바라밀의 이름","爾時，須菩提白佛言"],[46,"수보리의 눈물과 실상","爾時，須菩提聞說是經"],[47,"인욕과 무주심","佛告須菩提：「如是"],[50,"수지·독송의 공덕","「須菩提！若有善男子、善女人，初日分"],[53,"업과 공덕","「復次，須菩提！善男子"],[62,"보리심과 중생의 제도","爾時，須菩提白佛言：「世"],[64,"연등불의 수기","「須菩提！於意云何？如來"],[68,"보살과 불국토의 장엄","「須菩提！菩薩亦如是，若"],[70,"다섯 눈과 중생의 마음","「須菩提！於意云何？如來"]],
  "dhammapada-pair":[[1,"제9품 쌍요품 · 게송 1–2"],[3,"제9품 쌍요품 · 게송 3–4","隨亂意行"],[5,"제9품 쌍요품 · 게송 5–6","慍於怨者"],[9,"제9품 쌍요품 · 게송 7–8","行見身淨"],[11,"제9품 쌍요품 · 게송 9–10","不吐毒態"],[13,"제9품 쌍요품 · 게송 11–12","以真為偽"],[15,"제9품 쌍요품 · 게송 13–14","蓋屋不密"],[17,"제9품 쌍요품 · 게송 15–16","鄙夫染人"],[19,"제9품 쌍요품 · 게송 17–18","造憂後憂"],[21,"제9품 쌍요품 · 게송 19–20","今悔後悔"],[23,"제9품 쌍요품 · 게송 21–22","巧言多求"]],
  "lotus-sutra":[[1,"법화경 · 제2품 방편품"]],
  "pumenpin":[[1,"법화경 · 제25품 관세음보살보문품"]],
  "avatamsaka-juelin":[[1,"80권본 · 야마궁중게찬품"]],
  "samantabhadra-vows":[[1,"40권본 · 제40권 보현행원품"]],
  "vimalakirti-intro":[[1,"제1품 불국품"]],
  "mahayana-mahaparinirvana":[[1,"제1권 수명품"]],
  "sam-agama-four-truths":[[1,"제379경 · 구판 재구성"]],
  "sam-agama-379":[[1,"제379경 · 설법의 자리"],[2,"첫 관찰 · 네 진리","爾時，世尊告五比丘"],[4,"둘째 관찰 · 수행 과제","「復次，苦聖諦"],[8,"셋째 관찰 · 수행의 완성","「復次，比丘"],[12,"삼전십이행과 깨달음","「諸比丘"],[13,"교진여의 깨달음","爾時，世尊說"],[17,"법륜을 굴린 소식","尊者阿若"]],
  "sam-agama-anatta":[[1,"잡아함경 · 제2권 제34경"]],
  "ksitigarbha-vow":[[1,"제1품 도리천궁신통품"],[13,"제2품 분신집회품","爾時，百千萬億"]],
  "medicine-buddha-vow":[[17,"본문 · 열두 서원 이후","曼殊室利"]],
  "eight-great-realizations":[[10,"본문 · 여덟 깨달음 이후","如此八事"]],
  "shurangama-ananda-mind":[[1,"제1권 칠처징심"]],
  "brahmajala-bodhisattva-precepts":[[1,"권하 · 보살심지계품"]],
  "long-agama-parinirvana":[[1,"제2권 유행경"]],
  "madhyama-agama-poisoned-arrow":[[1,"제60권 제221경 전유경"]],
  "lankavatara-sutra":[[1,"제1권"]],
  "platform-sutra":[[1,"제1품 행유품"],[8,"제2품 반야품","次日，韋使君請益"]],
  "golden-light-sutra":[[1,"제1권 서품"],[8,"제1권 여래수량품","爾時，王舍大城有一"],[17,"제10권 사신품","我於過去行菩薩道"]]
};
const SUTRA_SERIES=[
  ["lotus-sutra","pumenpin"],["sam-agama-anatta","sam-agama-379","sam-agama-four-truths"]
];
function bookSections(book) {
  const parts=[], starts=new Map();
  const personal=book.id.startsWith("my-");
  const entries=Object.hasOwn(SUTRA_PARTS,book.id)?SUTRA_PARTS[book.id]:[];
  for(const [n,label,prefix] of entries) {
    if(!book.paragraphs[n-1]?.orig?.startsWith(prefix||"")) return [];
    starts.set(n,label);
  }
  let kind;
  book.paragraphs.forEach((p,i)=>{
    const n=i+1;
    const next=p.orig?"본문":!personal&&/^\[[^\]]+\]/u.test(p.ko)?"학습 해설":"문단";
    const heading=p.orig?.match(/^第([一二三四五六七八九十]+)(大?願|覺悟|覺知)[：，]/u);
    const num=heading && ["","一","二","三","四","五","六","七","八","九","十","十一","十二"].indexOf(heading[1]);
    const named=num>0 && ("제"+num+(heading[2].endsWith("願")?"원":"각")+" · "+heading[0].slice(0,-1));
    const endOfSeries=i>0 && /^第[一二三四五六七八九十]+(?:大?願|覺悟|覺知)[：，]/u.test(book.paragraphs[i-1].orig||"") && !heading;
    const title=starts.get(n) || named || (personal && p.ko.match(/^제\s*\d+\s*[품권장](?:\s+[^\n]{1,36})?(?=\n|$)/u)?.[0]);
    if(title || endOfSeries || kind!==next || (next==="문단" && n-parts.at(-1).start>=10)) {
      parts.push({start:n,label:title||next,end:n});
    }
    parts.at(-1).end=n;
    kind=next;
  });
  return parts;
}
function sectionPicker(book,books,box,list,rows,index,move) {
  const parts=bookSections(book);
  if(!parts.length) return;
  if(parts.length===1 && ["본문","문단"].includes(parts[0].label)) return;
  const picker=el("select",{"aria-label":"품·권 및 문단 선택"});
  const jump=el("button",{type:"button",textContent:"첫 문단 읽기"});
  picker.append(el("option",{value:"",textContent:"전체 · "+rows.length+"문단"}));
  for(const part of parts) {
    const range=part.start===part.end?part.start:part.start+"–"+part.end;
    picker.append(el("option",{value:String(part.start),textContent:part.label+" · "+range+"문단"}));
    if(index+1>=part.start && index+1<=part.end) picker.value=String(part.start);
  }
  const controls=el("div",{className:"section-controls"},[picker,jump]);
  box.append(controls);
  const lines=[...list.children];
  for(const part of parts) {
    const line=lines[part.start-1];
    const label=line.querySelector("small");
    if(label) label.textContent=part.label+" · "+label.textContent;
  }
  const apply=()=>{
    const part=parts.find(p=>p.start===Number(picker.value));
    lines.forEach((line,i)=>line.hidden=!!part && (i+1<part.start || i+1>part.end));
    list.scrollTop=0;
    jump.onclick=()=>{
      const row=rows[(part?.start||1)-1];
      move(textView==="orig" ? row.orig??row.ko : row.ko);
    };
  };
  picker.onchange=apply;
  apply();
  const series=SUTRA_SERIES.find(group=>group.includes(book.id));
  for(const id of series||[]) {
    const other=books.find(b=>b.id===id);
    if(!other || id===book.id) continue;
    const part=bookSections(other)[0];
    if(!part) continue;
    const link=el("button",{type:"button",className:"panel-button section-link",textContent:"다른 수록편 · "+part.label+" ›"});
    link.onclick=()=>{$("panel").close();openSutra(id,passageOutline(other)[0],"다른 수록편");};
    box.append(link);
  }
}

// Oldest first. Version 0 denotes the pre-V98 baseline, without a guessed date.
// seal.py appends new ranges when publishing. Do not move prior boundaries.
// [book ID, release, first paragraph, last paragraph] (one-based, inclusive)
const CATALOG_ADDITIONS = [
  ["heart", 0, 1, 10],
  ["sample-long", 0, 1, 8],
  ["seven-buddhas", 0, 1, 1],
  ["dhammapada-pair", 0, 1, 2],
  ["diamond-sutra", 0, 1, 5],
  ["lotus-sutra", 0, 1, 4],
  ["avatamsaka-juelin", 0, 1, 15],
  ["sam-agama-four-truths", 0, 1, 7],
  ["vimalakirti-intro", 0, 1, 14],
  ["amitabha-sutra", 0, 1, 6],
  ["mahayana-mahaparinirvana", 0, 1, 12],
  ["sam-agama-anatta", 0, 1, 16],
  ["ksitigarbha-vow", 0, 1, 17],
  ["larger-sukhavativyuha", 0, 1, 19],
  ["srimala-sutra", 0, 1, 24],
  ["contemplation-amitabha", 0, 1, 22],
  ["perfect-enlightenment-sutra", 0, 1, 18],
  ["medicine-buddha-vow", 0, 1, 31],
  ["buddha-final-instructions", 0, 1, 24],
  ["forty-two-chapters", 0, 1, 30],
  ["shurangama-ananda-mind", 0, 1, 15],
  ["brahmajala-bodhisattva-precepts", 0, 1, 14],
  ["parents-grace", 0, 1, 21],
  ["pumenpin", 0, 1, 15],
  ["long-agama-parinirvana", 0, 1, 27],
  ["samantabhadra-vows", 0, 1, 19],
  ["eight-great-realizations", 0, 1, 24],
  ["platform-sutra", 0, 1, 32],
  ["madhyama-agama-poisoned-arrow", 0, 1, 16],
  ["lankavatara-sutra", 0, 1, 23],
  ["tathagatagarbha-sutra", 0, 1, 18],
  ["golden-light-sutra", 0, 1, 29],
  ["dhammapada-pair", 98, 3, 8],
  ["sam-agama-379", 99, 1, 25],
  ["diamond-sutra", 102, 6, 38],
  ["diamond-sutra", 104, 39, 61],
  ["dhammapada-pair", 107, 9, 31],
  ["diamond-sutra", 111, 62, 76]
];
