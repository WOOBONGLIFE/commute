// Geometry-based document parser. Never generates employees, dates or cycle anchors.
const norm=s=>String(s??'').normalize('NFKC').replace(/\s/g,'').trim();
const cy=t=>(t.top+t.bottom)/2,cx=t=>(t.left+t.right)/2;
const dist=(a,b)=>Math.abs(a-b);
const median=arr=>{const a=[...arr].sort((a,b)=>a-b);return a[Math.floor(a.length/2)]||18;};
const nearest=(arr,y)=>arr.reduce((best,t)=>!best||dist(cy(t),y)<dist(cy(best),y)?t:best,null);
const aliases={
  group:/^(구분|부서|직종|직군구분|분류|소속)$/,
  role:/^(직군|직책|직급|직무|직종명|직군명|업무명|담당업무)$/,
  count:/^(인원|정원|인원수|인력|배정인원)$/,
  mode:/^(근무형태|근무방식|근무구분|근무유형|형태|교대형태)$/,
  time:/^(근무시간|근무시간대|출퇴근시간|근무시각|운영시간)$/,
  start:/^(출근|출근시간|시작|시작시간)$/,
  end:/^(퇴근|퇴근시간|종료|종료시간)$/,
  rest:/^(휴게시간|휴게|휴식시간|휴식|휴게시간대)$/,
  date:/^(날짜|근무일|일자|일정일|근무날짜)$/,
  employee:/^(직원|성명|이름|직원명|근무자)$/,
  code:/^(근무|근무기호|일정|근무구분|구분)$/,
};
const label=t=>Object.entries(aliases).filter(([k,re])=>re.test(norm(t.text))).map(([k])=>k);
function lineGroups(tokens,tol){
  const rows=[];
  for(const t of [...tokens].sort((a,b)=>cy(a)-cy(b))){
    let row=rows.at(-1);
    if(!row||dist(row.y,cy(t))>tol)rows.push(row={y:cy(t),tokens:[]});
    row.tokens.push(t);row.y=row.tokens.reduce((n,x)=>n+cy(x),0)/row.tokens.length;
  }
  return rows.map(r=>({...r,tokens:r.tokens.sort((a,b)=>cx(a)-cx(b))}));
}
function headings(tokens,tol){
  const result=[];
  for(const line of lineGroups(tokens,tol)){
    const fields={};
    for(const t of line.tokens)for(const k of label(t))if(!fields[k])fields[k]=t;
    const kind=fields.date&&(fields.start&&fields.end||fields.time||fields.code)?'daily':
      fields.role&&(fields.time||fields.start&&fields.end)?'work':
      fields.role&&fields.count?'count':null;
    if(kind)result.push({kind,fields,y:line.y,tokens:line.tokens});
  }
  return result;
}
const sectionTitle=t=>/^\s*(?:\d+[.、)\-]|[ⅠⅡⅢⅣⅤ][.、)]?)/.test(t.text)&&/(현황|근무형태|운영|확인사항|일정표|근무표|인원|변경|비고)/.test(t.text);
function tableBounds(h,next,tokens,height){
  const after=tokens.filter(t=>cy(t)>h.y+height&&(!next||cy(t)<next.y));
  // Numbered section titles and notes prevent explanatory paragraphs being read as rows.
  const end=after.find(t=>sectionTitle(t)||/^(원본확인필요|운영변경및확인사항|비고및특이사항)$/.test(norm(t.text)));
  return end?Math.min(cy(end),next?.y??Infinity):next?.y??Infinity;
}
function colMapper(h){
  const keys=h.kind==='count'?['group','role','count']:h.kind==='work'?['group','role','mode','time','start','end','rest']:['date','employee','code','time','start','end','rest'];
  const used=new Set(),arr=[];
  // "구분" is daily code only if no distinct "근무" column; don't map a token twice.
  for(const key of keys){const t=h.fields[key];if(t&&!used.has(t)){arr.push({key,x:cx(t)});used.add(t);}}
  arr.sort((a,b)=>a.x-b.x);
  return t=>arr.reduce((a,b)=>dist(b.x,cx(t))<dist(a.x,cx(t))?b:a,arr[0])?.key;
}
const strictTime=s=>{const m=norm(s).match(/^(\d{1,2})[:.](\d{2})$/);if(!m||+m[1]>23||+m[2]>59)return '';return m[1].padStart(2,'0')+':'+m[2];};
const minutes=t=>{const [a,b]=t.split(':').map(Number);return a*60+b;};
export function timeRange(s){
  const a=norm(s), m=a.match(/(\d{1,2}[:.]\d{2})(?:~|～|∼|〜|－|–|—|-|부터)(?:익일|다음날|익일오전)?(\d{1,2}[:.]\d{2})/);
  if(!m)return null;
  const start=strictTime(m[1]),end=strictTime(m[2]);if(!start||!end)return null;
  const explicit=/익일|다음날/.test(m[0]),nextDay=explicit||minutes(end)<minutes(start);
  if(start===end&&!explicit)return {start,end,nextDay:false,ambiguous:true};
  return {start,end,nextDay,ambiguous:false};
}
const parseCount=t=>{const m=norm(t?.text).match(/^(\d{1,5})명?$/);return m?+m[1]:null;};
const groupText=t=>norm(t?.text).replace(/[·•:：-]?\d+명?$/,'');
export function parseRest(raw,range){
  const warnings=[];
  if(!raw)return {minutes:null,intervals:[],warnings:['휴게시간 미인식 또는 미기재']};
  if(/\*|확인|불명/.test(raw))warnings.push('휴게시간 원본 확인 필요');
  const duration=norm(raw).match(/^(?:총)?(?:(\d+)시간)?(?:(\d+)분)?$/);
  if(duration&&(duration[1]||duration[2])){const total=+(duration[1]||0)*60+ +(duration[2]||0);const work=range?minutes(range.end)-minutes(range.start)+(range.nextDay?1440:0):null;if(work!==null&&total>work)warnings.push('휴게시간이 근무시간보다 깁니다.');return {minutes:total,intervals:[],warnings};}
  const intervals=[];let total=0,valid=true;
  for(const m of norm(raw).matchAll(/(\d{1,2}[:.]\d{2})(?:~|～|∼|〜|－|–|—|-)(?:익일|다음날)?(\d{1,2}[:.]\d{2})/g)){
    const a=strictTime(m[1]),b=strictTime(m[2]);if(!a||!b){valid=false;continue;}
    const d=(minutes(b)-minutes(a)+1440)%1440;total+=d;intervals.push({start:a,end:b});
    if(range){const start=minutes(range.start),end=minutes(range.end)+(range.nextDay?1440:0);let x=minutes(a);if(x<start&&range.nextDay)x+=1440;const y=x+d;if(x<start||y>end||d===0)warnings.push('휴게 구간이 근무시간 밖이거나 불명확합니다.');}
  }
  if(!intervals.length||!valid){warnings.push('휴게시간 형식 확인 필요');return {minutes:null,intervals,warnings};}
  if(range&&total>minutes(range.end)-minutes(range.start)+(range.nextDay?1440:0))warnings.push('휴게 합계가 근무시간을 초과합니다.');
  return {minutes:total,intervals,warnings:[...new Set(warnings)]};
}
function asRange(text,start,end){if(text)return timeRange(text);if(start&&end)return timeRange(start+'~'+end);return null;}
export function parseDocument(tokens){
  const ts=tokens.filter(t=>t.text&&[t.left,t.right,t.top,t.bottom].every(Number.isFinite)).sort((a,b)=>cy(a)-cy(b)||cx(a)-cx(b));
  const hgt=median(ts.map(t=>t.bottom-t.top)),tol=Math.max(6,hgt*.55),heads=headings(ts,tol);
  const counts=[],rows=[],daily=[],notes=[],warnings=[],tables=[],used=new Set();let total=null;
  const sections=heads.map((h,i)=>({h,end:tableBounds(h,heads[i+1],ts,hgt*.35)}));
  for(const {h,end} of sections){
    const map=colMapper(h);const part=ts.filter(t=>cy(t)>h.y+tol&&cy(t)<end);const cols={};
    for(const t of part){const k=map(t);(cols[k]??=[]).push(t);used.add(t);}
    h.tokens.forEach(t=>used.add(t));tables.push({type:h.kind,top:h.y,bottom:Number.isFinite(end)?end:null,columns:Object.keys(h.fields)});
    if(h.kind==='count'){
      const groups=(cols.group||[]).filter(t=>!/^총계|합계$/.test(norm(t.text)));
      for(const p of cols.count||[]){
        const number=parseCount(p);if(number===null)continue;
        const role=nearest(cols.role||[],cy(p)),group=nearest(cols.group||[],cy(p));
        if(group&&/^(총계|합계|계)$/.test(norm(group.text))&&dist(cy(group),cy(p))<tol){total=number;continue;}
        if(!role||dist(cy(role),cy(p))>hgt*1.15){warnings.push('인원 수와 직군이 연결되지 않은 항목: '+p.text);continue;}
        const g=nearest(groups,cy(p));counts.push({role:role.text,group:groupText(g),count:number,score:Math.min(p.score??1,role.score??1)});
      }
    }else if(h.kind==='work'){
      // Range-bearing rows are the anchors; merged role cells may be centered across several rows.
      const roleTokens=(cols.role||[]).filter(t=>!/^총계|합계$/.test(norm(t.text)));
      const anchors=[];
      if(cols.time)for(const t of cols.time)if(timeRange(t.text)||/(휴무|비번)/.test(t.text))anchors.push({t,time:t.text});
      if(!anchors.length&&cols.start&&cols.end)for(const t of cols.start){const e=nearest(cols.end,cy(t));if(e&&dist(cy(e),cy(t))<hgt*1.5)anchors.push({t,time:t.text+'~'+e.text});}
      if(!anchors.length){warnings.push('근무시간 행을 읽지 못했습니다. 원본과 수동 입력을 비교하세요.');continue;}
      const breakMap=new Map(anchors.map(a=>[a,[]]));
      for(const b of cols.rest||[]){const a=anchors.reduce((best,x)=>!best||dist(cy(x.t),cy(b))<dist(cy(best.t),cy(b))?x:best,null);if(a)breakMap.get(a).push(b);}
      for(const a of anchors){
        const t=a.t,y=cy(t),role=nearest(roleTokens,y);
        const modes=(cols.mode||[]).filter(x=>/주\s*\d+일|교대|격일|일근|주간|야간|비번|휴무|당직/.test(x.text));
        const roleModes=modes.filter(x=>nearest(roleTokens,cy(x))===role);
        const modeText=roleModes.map(x=>x.text).join(' ')||nearest(modes,y)?.text||'';
        if(!role){warnings.push('직군을 연결하지 못한 근무시간: '+a.time);continue;}
        const countCandidates=counts.filter(c=>norm(c.role)===norm(role.text));
        const count=countCandidates.length===1?countCandidates[0]:null;
        const group=nearest((cols.group||[]).filter(x=>!/^\d+명$/.test(norm(x.text))),y);
        const range=timeRange(a.time);
        const rest=(breakMap.get(a)||[]).sort((x,z)=>cy(x)-cy(z)).map(x=>x.text).join(' / ');
        const restInfo=parseRest(rest,range);
        const issues=[...restInfo.warnings];
        if(!range)issues.push('출퇴근 시간 없음 또는 휴무: 별도 규칙 설정 필요');
        if(range?.ambiguous)issues.push('같은 출퇴근 시각: 24시간 또는 0시간인지 확인 필요');
        if(!modeText)issues.push('근무형태 미확인');
        if((t.score??1)<.82||(role.score??1)<.82)issues.push('OCR 신뢰도가 낮아 원본 확인 필요');
        if(countCandidates.length>1)issues.push('동일 이름의 직군이 여러 곳에 있어 인원 연결 확인 필요');
        const variant=/야간/.test(a.time)?'야간':/주간/.test(a.time)?'주간':/휴무|비번/.test(a.time)?'휴무':'';
        const name=role.text+(variant?' '+variant:'');
        rows.push({name,role:role.text,group:count?.group||groupText(group),count:count?.count??null,mode:modeText,cycle:/교대|격일|주간.*야간.*비번/.test(modeText),variant,start:range?.start||'',end:range?.end||'',nextDay:!!range?.nextDay,rest,restMinutes:restInfo.minutes,breakIntervals:restInfo.intervals,raw:a.time,issues,score:Math.min(t.score??1,role.score??1),selected:false,reviewed:false,source:{left:Math.min(role.left,t.left),top:t.top,right:Math.max(t.right,...(breakMap.get(a)||[]).map(x=>x.right)),bottom:t.bottom}});
      }
    }else{
      for(const d of cols.date||[]){
        if(!/^\d{1,4}[-./년월]?\d{0,2}[-./월]?\d{0,2}일?$/.test(norm(d.text)))continue;
        const near=k=>{const t=nearest(cols[k]||[],cy(d));return t&&dist(cy(t),cy(d))<hgt*1.15?t.text:'';};
        const time=near('time'),start=near('start'),end=near('end'),r=asRange(time,start,end);
        daily.push({date:d.text,employee:near('employee'),code:near('code')||time, start:r?.start||start,end:r?.end||end,next:r?.nextDay?'익일':'',reviewed:false});
      }
    }
  }
  if(!heads.length)warnings.push('알려진 표 제목을 찾지 못했습니다. 전체 인식 텍스트를 확인하거나 기존 칸 지정 기능을 이용하세요.');
  const sum=counts.reduce((a,b)=>a+b.count,0);
  if(total!==null&&total!==sum)warnings.push(`기재 총인원 ${total}명과 직군별 합계 ${sum}명이 다릅니다.`);
  for(const t of ts)if(!used.has(t)&&!sectionTitle(t))notes.push(t.text);
  // Notes are preserved, never treated as schedule records or automatic corrections.
  for(const note of notes.filter(t=>/확인\s*필요|불명|불일치|단축|원본|수기\s*메모|조정/.test(t)))warnings.push('문서 메모: '+note);
  if(rows.some(r=>r.cycle))warnings.push('교대근무는 순서·비번·개인별 시작일이 확인되기 전에는 날짜별 일정을 만들지 않습니다.');
  return {counts,rows,daily,notes,warnings:[...new Set(warnings)],tables,headcount:counts.length?sum:null,statedTotal:total};
}
export function docCSV(report){
  const q=v=>{let s=String(v??'');if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  return '\ufeff'+[['구분','직군','인원(중복 금지)','근무형태','근무명','출근','퇴근','익일','휴게 원문','휴게 분','원본 확인','주의'],...report.rows.map(r=>[r.group,r.role,r.count,r.mode,r.name,r.start,r.end,r.nextDay?'익일':'',r.rest,r.restMinutes,r.reviewed?'확인':'미확인',r.issues.join(' / ')])].map(r=>r.map(q).join(',')).join('\r\n');
}
