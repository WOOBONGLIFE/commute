export const HEADERS=['직군','인원','근무명','근무형태','근무일','출근','퇴근','익일','휴게시간','확인사항'];
const trim=x=>String(x??'').trim();
export function parseText(text){
  text=String(text).replace(/^\uFEFF/,'');
  if(text.length>250000)throw Error('표가 너무 큽니다.');
  const sep=text.split(/\r?\n/)[0].includes('\t')?'\t':',';
  const rows=[];let row=[],cell='',quote=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){cell+='"';i++;}else if(quote||cell==='')quote=!quote;else throw Error('CSV 따옴표 오류');}else if(!quote&&c===sep){row.push(cell);cell='';}else if(!quote&&(c==='\r'||c==='\n')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;}
  if(quote)throw Error('CSV 따옴표가 닫히지 않았습니다.');if(cell||row.length){row.push(cell);rows.push(row);}return fromMatrix(rows);
}
export function fromMatrix(rows){
  const at=rows.findIndex(r=>HEADERS.every((h,i)=>trim(r[i])===h)&&r.slice(10).every(x=>!trim(x)));
  if(at<0)throw Error('표준 양식의 10개 열 제목과 순서를 확인하세요.');
  const data=rows.slice(at+1).filter(r=>r.some(x=>trim(x)));
  if(data.length>200)throw Error('한 번에 200행 이하로 나누어 주세요.');
  if(data.some(r=>r.slice(10).some(x=>trim(x))))throw Error('표준 양식 밖의 데이터가 있습니다.');
  return data.map(r=>HEADERS.map((_,i)=>trim(r[i])));
}
export function fromTokens(tokens){
  // XLSX token coordinates come from the original row and column, not OCR.
  const rows=new Map();
  for(const t of tokens){let y=(t.top+t.bottom)/2;let x=(t.left+t.right)/2;let row=rows.get(y)||[];row.push({x,text:t.text});rows.set(y,row);}
  const ordered=[...rows.entries()].sort((a,b)=>a[0]-b[0]);
  const header=ordered.findIndex(([,r])=>HEADERS.every((h,i)=>r.slice().sort((a,b)=>a.x-b.x)[i]?.text===h)&&r.length===10);
  if(header<0)throw Error('표준 엑셀의 열 제목을 찾지 못했습니다.');
  const coords=ordered[header][1].sort((a,b)=>a.x-b.x).map(t=>t.x);
  const data=[];
  for(const [,r] of ordered.slice(header+1)){
    if(r.some(t=>!coords.includes(t.x)))throw Error('표준 열 밖의 입력값이 있습니다.');
    data.push(coords.map(x=>r.find(t=>t.x===x)?.text||''));
  }
  return fromMatrix([HEADERS,...data]);
}
const time=t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const mins=t=>+t.slice(0,2)*60+ +t.slice(3);
export function validate(row){
  const [role,count,name,mode,days,start,end,next,rest,note]=row.map(trim),errors=[];
  if(!role||role==='확인 필요')errors.push('직군 확인');
  if(!name||name==='확인 필요'||name.length>50)errors.push('근무명 확인');
  if(['휴무','비번','OFF'].includes(name.toUpperCase())){if(!['','-','—'].includes(start)||!['','-','—'].includes(end)||!['','N','-','—'].includes(next))errors.push('휴무에는 근무시간을 넣지 마세요.');return errors;}
  if(!['고정','교대','격일','24시간','기타'].includes(mode))errors.push('근무형태 확인');
  if(count&&!/^\d+$/.test(count)&&count!=='확인 필요')errors.push('인원 숫자 확인');
  if(!time(start)||!time(end)||!['Y','N'].includes(next))errors.push('출근·퇴근·익일 확인');
  else {const d=mins(end)+(next==='Y'?1440:0)-mins(start);if(d<=0||d>1440)errors.push('근무구간은 0시간 초과, 24시간 이하');if(mode==='24시간'&&d!==1440)errors.push('24시간 유형과 시간 불일치');}
  return errors;
}
export const toShift=r=>({role:trim(r[0]),name:trim(r[2]),kind:['휴무','비번','OFF'].includes(trim(r[2]).toUpperCase())?'off':'work',start:trim(r[5]),end:trim(r[6]),nextDay:trim(r[7])==='Y'});
