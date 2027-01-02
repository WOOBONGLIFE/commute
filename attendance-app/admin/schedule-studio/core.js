export const DEFAULT_SHIFTS = [
  {id:'day',name:'주간',aliases:['주','주간','D'],start:'09:00',end:'18:00',nextDay:false},
  {id:'evening',name:'오후',aliases:['오후','E'],start:'13:00',end:'21:00',nextDay:false},
  {id:'night',name:'야간',aliases:['야','야간','N'],start:'22:00',end:'06:00',nextDay:true},
  {id:'off',name:'휴무',aliases:['휴','휴무','비번','OFF','O'],kind:'off'}
];
export const clone = value => structuredClone(value);
export function dayNumber(key){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw Error('날짜 형식을 확인해 주세요.');
  const n=Date.parse(key+'T00:00:00Z');
  if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==key) throw Error('존재하지 않는 날짜입니다.');
  return n/86400000;
}
export function plusDays(key,n){return new Date((dayNumber(key)+n)*86400000).toISOString().slice(0,10);}
export function monthDays(month){
  if(!/^\d{4}-\d{2}$/.test(month)) throw Error('조회 월을 선택해 주세요.');
  dayNumber(month+'-01');
  const dates=[]; let d=month+'-01'; while(d.slice(0,7)===month){dates.push(d);d=plusDays(d,1);}return dates;
}
export function timeMinutes(t){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t||''))throw Error('시간은 00:00~23:59 형식이어야 합니다.');return Number(t.slice(0,2))*60+Number(t.slice(3));}
export function parseTime(s){
  const text=String(s||'').normalize('NFKC').trim().replace(/\s/g,'');
  const m=text.match(/^(\d{1,2})[:.](\d{2})$/)||text.match(/^(\d{2})(\d{2})$/);
  if(!m)return null;
  const t=m[1].padStart(2,'0')+':'+m[2];try{timeMinutes(t);return t;}catch{return null;}
}
export function parseDate(s,month){
  let t=String(s||'').normalize('NFKC').trim().replace(/\s/g,'');
  let m=t.match(/^(\d{4})[-./년](\d{1,2})[-./월](\d{1,2})일?$/);
  if(!m){const d=t.match(/^(\d{1,2})일?$/);if(d)m=[null,month.slice(0,4),month.slice(5),d[1]];}
  if(!m)return null;const key=`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
  try{dayNumber(key);return key;}catch{return null;}
}
const norm=s=>String(s||'').normalize('NFKC').replace(/\s/g,'').toUpperCase();
export function matchShift(s,shifts){const list=shifts.filter(x=>[x.name,...(x.aliases||[])].some(a=>norm(a)&&norm(a)===norm(s)));return list.length===1?list[0]:null;}
export function fromShift(shift,date,place){return shift.kind==='off'?{date,kind:'off',label:'휴무',place:'',start:'',end:'',nextDay:false}:{date,kind:'work',label:shift.name,place,start:shift.start,end:shift.end,nextDay:!!shift.nextDay};}
export function validateDay(row){
  const errors=[];try{dayNumber(row.date);}catch(e){errors.push(e.message);}
  if(!['work','off'].includes(row.kind)){errors.push('근무 또는 휴무를 선택해 주세요.');return errors;}
  if(row.kind==='off')return errors;
  if(!String(row.place||'').trim())errors.push('근무지를 선택해 주세요.');
  if(!String(row.label||'').trim())errors.push('근무명을 입력해 주세요.');
  try{const duration=timeMinutes(row.end)+(row.nextDay?1440:0)-timeMinutes(row.start);if(duration<=0||duration>1440)errors.push('퇴근·익일 설정을 확인해 주세요. 근무 구간은 24시간 이내여야 합니다.');}catch(e){errors.push(e.message);}
  return errors;
}
export function candidate(raw,month,shifts,place){
  const date=parseDate(raw.date,month),shift=matchShift(raw.code,shifts);
  const start=parseTime(raw.start),end=parseTime(raw.end);
  const hasTimes=!!(String(raw.start||'').trim()||String(raw.end||'').trim());
  const marker=String(raw.next||'').trim();
  const next= /^(?:Y|YES|1|익일|다음날|NEXT|\+1)$/i.test(marker);
  const explicitNo=/^(?:N|NO|0|당일)$/i.test(marker);
  let row={date:date||'',kind:'unknown',place,label:String(raw.code||'').trim(),start:start||'',end:end||'',nextDay:next};const notes=[];
  if(shift) row=fromShift(shift,date||'',place);
  if(hasTimes){
    if(shift?.kind==='off'){row.kind='unknown';notes.push('휴무와 시간이 함께 읽혔습니다.');}
    else if(start&&end){
      row={...row,kind:'work',label:shift?.name||String(raw.code||'근무').trim()||'근무',start,end,nextDay:next||(!explicitNo&&!!shift?.nextDay&&shift.start===start&&shift.end===end)};
      if(shift&&(start!==shift.start||end!==shift.end||row.nextDay!==!!shift.nextDay))notes.push('등록된 근무시간과 다릅니다. 이미지의 시간을 확인하세요.');
      if(end<=start&&!row.nextDay)notes.push('익일 퇴근 여부를 확인하세요.');
    }else{row.kind='unknown';row.start=start||'';row.end=end||'';notes.push('시간을 온전히 읽지 못했습니다. 직접 수정하거나 등록 근무를 선택하세요.');}
  }
  if(!date)notes.push('날짜 확인이 필요합니다.');
  else if(!date.startsWith(month+'-'))notes.push('현재 조회 월 밖의 날짜입니다.');
  if(!shift&&!hasTimes)notes.push(raw.code?`미등록 기호: ${raw.code}`:'빈칸입니다. 휴무로 간주하지 않습니다.');
  return {...row,raw,notes,selected:true,reviewed:false};
}
// 후보는 제안만 합니다. 날짜나 근무를 자동 확정하지 않습니다.
export function suggestedDate(items,index,month){
  const left=index>0?parseDate(items[index-1].raw.date,month):null;
  const right=index+1<items.length?parseDate(items[index+1].raw.date,month):null;
  if(left&&right&&plusDays(left,2)===right){const d=plusDays(left,1);return d.startsWith(month+'-')?d:null;}
  return null;
}
export function suggestedShifts(raw,shifts){
  const code=norm(raw.code);if(!code||matchShift(code,shifts))return [];
  const distance=(a,b)=>{const m=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)m[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return m[a.length][b.length];};
  if(code.length<2)return [];
  return shifts.filter(s=>[s.name,...(s.aliases||[])].some(a=>norm(a).length>=2&&distance(code,norm(a))===1)).map(s=>({id:s.id,name:s.name}));
}
export function parseDelimited(text){
  const delim=text.includes('\t')?'\t':',';const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&ch===delim){row.push(cell);cell='';}else if(!quoted&&(ch==='\n'||ch==='\r')){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=ch;}
  if(quoted)throw Error('따옴표가 닫히지 않은 표입니다.');row.push(cell);if(row.some(x=>x.trim()))rows.push(row);return rows;
}
export function ruleDay(rule,date,shifts){
  if(!rule||date<rule.from||(rule.to&&date>rule.to))return null;
  let id;if(rule.mode==='weekly'){const weekday=new Date(date+'T00:00:00Z').getUTCDay();id=rule.weekdays.includes(weekday)?rule.shift:(rule.other==='off'?'off':null);}
  else{const offset=dayNumber(date)-dayNumber(rule.anchor);if(offset<0||!rule.sequence?.length)return null;id=rule.sequence[offset%rule.sequence.length];}
  const shift=shifts.find(x=>x.id===id);return shift?fromShift(shift,date,rule.place):null;
}
export function effectiveDay(profile,date){return Object.hasOwn(profile.days,date)?profile.days[date]:ruleDay(profile.rule,date,profile.shifts);}
export function overlapErrors(rows){
  const intervals=rows.filter(x=>x?.kind==='work'&&!validateDay(x).length).map(x=>({date:x.date,start:dayNumber(x.date)*1440+timeMinutes(x.start),end:dayNumber(x.date)*1440+timeMinutes(x.end)+(x.nextDay?1440:0)})).sort((a,b)=>a.start-b.start);
  const errors=[];let furthest=null;for(const item of intervals){if(furthest&&item.start<furthest.end)errors.push(`${furthest.date}과 ${item.date}의 근무시간이 겹칩니다.`);if(!furthest||item.end>furthest.end)furthest=item;}return errors;
}
export function validateRule(rule,shifts){
  if(!rule)return [];
  const errors=[];try{
    dayNumber(rule.from);if(rule.to&&dayNumber(rule.to)<dayNumber(rule.from))throw Error('종료일은 시작일 이후여야 합니다.');
    if(rule.mode==='cycle'){if(!rule.sequence?.length)throw Error('반복 순서를 추가하세요.');if(rule.sequence.length>62)throw Error('반복 순서는 62일 이내로 설정하세요.');if(dayNumber(rule.anchor)>dayNumber(rule.from))throw Error('반복 기준일은 적용 시작일보다 늦을 수 없습니다.');}
    else if(rule.mode==='weekly'){if(!rule.weekdays?.length)throw Error('요일을 선택하세요.');}else throw Error('지원하지 않는 규칙입니다.');
    const ids=rule.mode==='cycle'?rule.sequence:[rule.shift,...(rule.other==='off'?['off']:[])];if(ids.some(id=>!shifts.find(s=>s.id===id)))throw Error('규칙에 없는 근무가 사용되었습니다.');
    const count=rule.mode==='cycle'?rule.sequence.length*2:14, days=[];for(let i=0;i<count;i++){const r=ruleDay(rule,plusDays(rule.from,i),shifts);if(r){errors.push(...validateDay(r));days.push(r);}}errors.push(...overlapErrors(days));
  }catch(e){errors.push(e.message);}return [...new Set(errors)];
}
export function profileErrors(profile,month){
  const errors=validateRule(profile.rule,profile.shifts);
  const dates=new Set([plusDays(month+'-01',-1),...monthDays(month),plusDays(monthDays(month).at(-1),1)]);
  // 다른 달의 개별 수정도 저장 전에 검사합니다.
  for(const date of Object.keys(profile.days)){try{dates.add(date);dates.add(plusDays(date,-1));dates.add(plusDays(date,1));}catch(e){errors.push(`${date}: ${e.message}`);}}
  const rows=[...dates].map(d=>effectiveDay(profile,d)).filter(Boolean);
  for(const row of rows)errors.push(...validateDay(row).map(x=>`${row.date}: ${x}`));errors.push(...overlapErrors(rows));return [...new Set(errors)];
}
export function csvExport(profile,month){
  const quote=v=>{let text=String(v??'');if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
  const rows=[['날짜','근무','출근','퇴근','익일','근무지','메모']];for(const date of monthDays(month)){const r=effectiveDay(profile,date);rows.push([date,r?.label||'개별 일정 없음',r?.start||'',r?.end||'',r?.nextDay?'익일':'',r?.place||'',r?.memo||'']);}return '\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n');
}
