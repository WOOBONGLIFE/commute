const safeFile=file=>{if(!file||file.size>5*1024*1024)throw Error('5MB 이하 파일을 선택하세요.');};
const check=signal=>{if(signal?.aborted)throw new DOMException('취소됨','AbortError');};
const getTag=(root,local)=>Array.from(root.getElementsByTagNameNS('*',local));
function xml(s){const doc=new DOMParser().parseFromString(s,'application/xml');if(doc.querySelector('parsererror'))throw Error('엑셀 내부 XML을 읽지 못했습니다.');return doc;}
function cellCol(a){let n=0;for(const c of a.match(/^[A-Z]+/i)?.[0].toUpperCase()||'')n=n*26+c.charCodeAt(0)-64;return n-1;}
const cellRow=a=>Number(a.match(/\d+$/)?.[0])-1;
const str=x=>new TextDecoder().decode(x);
function excelTime(v){const min=Math.round((v%1+1)%1*1440)%1440;return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');}
function formatNumber(v,style,styles,date1904){
  if(!Number.isFinite(+v)||v==='')return v;
  const fmt=styles[style]||{},code=(fmt.code||'').toLowerCase().replace(/"[^"]*"/g,''),id=fmt.id;
  const date=(id>=14&&id<=17)||id===22||/[yd]/.test(code);
  const time=(id>=18&&id<=21)||[45,46,47].includes(id)||/[hs]/.test(code);
  if(date&&+v>=1){
    const d=new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:30)+Math.floor(+v)*86400000);
    if(!Number.isNaN(+d))return d.toISOString().slice(0,10)+(time?' '+excelTime(+v):'');
  }
  if(time)return excelTime(+v);return v;
}
export async function readExcel(file,signal,progress){
  safeFile(file);progress('엑셀 셀·병합 구조를 읽고 있습니다…');check(signal);
  const {unzipSync}=await import('./vendor/fflate.mjs');let declared=0,entries=0;
  const archive=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{declared+=f.originalSize;if(++entries>1000||declared>5*1024*1024)throw Error('압축 해제 크기가 너무 큽니다.');return /^(xl\/workbook.xml|xl\/_rels\/workbook.xml.rels|xl\/sharedStrings.xml|xl\/styles.xml|xl\/worksheets\/[^/]+\.xml)$/.test(f.name);}});
  const get=name=>archive[name]?xml(str(archive[name])):null,wb=get('xl/workbook.xml'),rels=get('xl/_rels/workbook.xml.rels');
  if(!wb||!rels)throw Error('올바른 XLSX 파일이 아닙니다. XLS 파일은 XLSX로 저장하세요.');
  const date1904=['1','true'].includes(getTag(wb,'workbookPr')[0]?.getAttribute('date1904'));
  const strings=get('xl/sharedStrings.xml'),shared=strings?getTag(strings,'si').map(si=>getTag(si,'t').map(t=>t.textContent).join('')):[];
  const styleDoc=get('xl/styles.xml'),custom=new Map(),styles=[];
  if(styleDoc){for(const f of getTag(styleDoc,'numFmt'))custom.set(+f.getAttribute('numFmtId'),f.getAttribute('formatCode'));for(const f of getTag(getTag(styleDoc,'cellXfs')[0]||styleDoc,'xf')){const id=+f.getAttribute('numFmtId');styles.push({id,code:custom.get(id)});}}
  const relation=new Map(getTag(rels,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
  const sheets=getTag(wb,'sheet');if(sheets.filter(s=>!['hidden','veryHidden'].includes(s.getAttribute('state'))).length!==1)throw Error('표준 양식은 보이는 시트 1개만 사용하세요.');
  let offset=0,formulas=0,cells=0;const tokens=[],sheetNames=[];
  for(const sheet of sheets){
    check(signal);if(sheet.getAttribute('state')==='hidden'||sheet.getAttribute('state')==='veryHidden')continue;
    const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
    const target=relation.get(id);if(!target)continue;
    const name=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');
    const doc=get(name);if(!doc)continue;sheetNames.push(sheet.getAttribute('name'));
    if(getTag(doc,'mergeCell').length)throw Error('표준 엑셀에는 병합 셀을 사용하지 마세요.');
    const merge=new Map(getTag(doc,'mergeCell').map(m=>{const [a,b]=m.getAttribute('ref').split(':');return [a,{row:cellRow(b),col:cellCol(b)}];}));
    let maxRow=0;
    for(const c of getTag(doc,'c')){
      if(++cells>4000)throw Error('표준 엑셀은 4,000셀 이하로 나누어 주세요.');
      if(cells%100===0){await new Promise(r=>setTimeout(r,0));check(signal);}
      const ref=c.getAttribute('r')||'',r=cellRow(ref),col=cellCol(ref);if(r<0||col<0||r>5000||col>200)continue;
      maxRow=Math.max(maxRow,r);const t=c.getAttribute('t'),raw=getTag(c,'v')[0]?.textContent??'';if(getTag(c,'f').length)throw Error('수식은 값으로 붙여넣은 후 가져오세요.');
      let value=t==='s'?shared[+raw]??'':t==='inlineStr'?getTag(c,'t').map(x=>x.textContent).join(''):t==='b'?raw:formatNumber(raw,+c.getAttribute('s'),styles,date1904);
      if(!String(value).trim())continue;
      const m=merge.get(ref),endR=m?.row??r,endC=m?.col??col;if(endR>5000||endC>200)throw Error('병합 영역이 너무 큽니다.');
      const x=(col+endC+1)*90,y=offset+(r+endR+1)*20;
      maxRow=Math.max(maxRow,endR);tokens.push({text:String(value),score:1,left:x-70,right:x+70,top:y-10,bottom:y+10});
    }
    offset+=(maxRow+4)*40;
  }
  return {tokens,info:`엑셀 · ${sheetNames.length}개 시트 · 셀 원본 및 병합 구조 사용`,extraWarnings:formulas?[`수식 ${formulas}개는 마지막 저장된 결과만 읽었습니다. 계산 및 외부 링크 실행 없음.`]:[]};
}
