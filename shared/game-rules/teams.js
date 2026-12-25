export const TEAMS=[
  {id:'staff',label:'실장실',color:'#ffb547',row:0,match:[/실장/]},
  {id:'research',label:'리서치팀',color:'#62d2ff',row:0,match:[/\[리서치\]|리서치|조사/]},
  {id:'plan',label:'기획·지표팀',color:'#c792ea',row:0,match:[/기획|지표/]},
  {id:'dev',label:'개발팀',color:'#b06bff',row:0,match:[/개발팀|시그렌|배포/i]},
  {id:'qa',label:'검증팀(QA)',color:'#3ddc97',row:0,match:[/검증팀|QA|review/i]},
  {id:'cs',label:'문의팀',color:'#5b8cff',row:1,match:[/문의/]},
  {id:'safety',label:'안전팀',color:'#ff7a59',row:1,match:[/신고|안전/]},
  {id:'review',label:'리뷰팀',color:'#ffd166',row:1,match:[/리뷰팀/]},
  {id:'pay',label:'살림팀',color:'#4fd1a5',row:1,match:[/살림/]},
  {id:'sigren',label:'시그렌 제작팀',color:'#e0892b',row:1,match:[/시그렌 제작팀|sigren-(pm|dev|ux|art)\b/]},
  {id:'misc',label:'공용석',color:'#6b7a90',row:1,match:[]},
];

export const ROLE_TEAM={pm:'dev',dev:'dev',qa:'qa'};
const FIRST=['review','safety'];
export const DEPT_TAGS={시그렌:'sigren',Staff:'staff',리서치:'research',기획:'plan',개발:'dev',검증:'qa',문의:'cs',안전:'safety',리뷰:'review',살림:'pay'};
const TAG_RE=/^(?:\[루틴(?:\/주간)?\]\s*)?\[(시그렌|Staff|리서치|기획|개발|검증|문의|안전|리뷰|살림)\]/;

export function teamOf(s){
  if(s.role&&ROLE_TEAM[s.role])return ROLE_TEAM[s.role];
  const tag=TAG_RE.exec(String(s.name||''));
  if(tag)return DEPT_TAGS[tag[1]];
  const text=s.provider==='orca'?(s.workspace||''):`${s.name||''} ${s.workspace||''}`;
  if(/sigren-(pm|dev|ux|art)\b/.test(text))return 'sigren';
  for(const id of FIRST){
    const team=TEAMS.find(item=>item.id===id);
    if(team.match.some(re=>re.test(text)))return id;
  }
  for(const team of TEAMS){
    if(team.match.some(re=>re.test(text)))return team.id;
  }
  return s.provider==='orca'?'dev':'misc';
}

export const RESIDENT_JOBS=['팀장','실장','PM','서기','루틴','주간','담당','기획자','분석'];
export const jobOf=s=>{
  const match=/^\[[^\]]+\]\s*\[([^\]]+)\]/.exec(String(s?.name??s??''));
  return match?match[1]:'';
};
export const isResident=s=>!!s.head||!!s.role||RESIDENT_JOBS.includes(jobOf(s))||/^\[(루틴|자동화)/.test(String(s.name||''));
