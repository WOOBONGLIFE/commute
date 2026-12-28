import {readDocument} from './paddle-reader.js';
const safeFile=file=>{if(!file||file.size>20*1024*1024)throw Error('20MB 이하 파일을 선택하세요.');};
const check=signal=>{if(signal?.aborted)throw new DOMException('취소됨','AbortError');};
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
export async function readImageFile(file,signal,progress){
  safeFile(file);const bitmap=await createImageBitmap(file);
  if(bitmap.width*bitmap.height>24000000){bitmap.close();throw Error('2400만 픽셀 이하 이미지로 줄여주세요.');}
  const scale=Math.min(1,2200/bitmap.width),c=canvas(Math.round(bitmap.width*scale),Math.round(bitmap.height*scale));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
  return {tokens:await readDocument(c,signal,progress),preview:c,info:'이미지 · 로컬 한글 OCR'};
}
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
  const archive=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{declared+=f.originalSize;if(++entries>3000||declared>60*1024*1024)throw Error('압축 해제 크기가 너무 큽니다.');return /^(xl\/workbook.xml|xl\/_rels\/workbook.xml.rels|xl\/sharedStrings.xml|xl\/styles.xml|xl\/worksheets\/[^/]+\.xml)$/.test(f.name);}});
  const get=name=>archive[name]?xml(str(archive[name])):null,wb=get('xl/workbook.xml'),rels=get('xl/_rels/workbook.xml.rels');
  if(!wb||!rels)throw Error('올바른 XLSX 파일이 아닙니다. XLS 파일은 XLSX로 저장하세요.');
  const date1904=['1','true'].includes(getTag(wb,'workbookPr')[0]?.getAttribute('date1904'));
  const strings=get('xl/sharedStrings.xml'),shared=strings?getTag(strings,'si').map(si=>getTag(si,'t').map(t=>t.textContent).join('')):[];
  const styleDoc=get('xl/styles.xml'),custom=new Map(),styles=[];
  if(styleDoc){for(const f of getTag(styleDoc,'numFmt'))custom.set(+f.getAttribute('numFmtId'),f.getAttribute('formatCode'));for(const f of getTag(getTag(styleDoc,'cellXfs')[0]||styleDoc,'xf')){const id=+f.getAttribute('numFmtId');styles.push({id,code:custom.get(id)});}}
  const relation=new Map(getTag(rels,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
  const sheets=getTag(wb,'sheet');if(sheets.length>20)throw Error('시트 20개 이하로 줄여주세요.');
  let offset=0,formulas=0,cells=0;const tokens=[],sheetNames=[];
  for(const sheet of sheets){
    check(signal);if(sheet.getAttribute('state')==='hidden'||sheet.getAttribute('state')==='veryHidden')continue;
    const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
    const target=relation.get(id);if(!target)continue;
    const name=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');
    const doc=get(name);if(!doc)continue;sheetNames.push(sheet.getAttribute('name'));
    const merge=new Map(getTag(doc,'mergeCell').map(m=>{const [a,b]=m.getAttribute('ref').split(':');return [a,{row:cellRow(b),col:cellCol(b)}];}));
    let maxRow=0;
    for(const c of getTag(doc,'c')){
      if(++cells>30000)throw Error('셀 30,000개 이하로 줄여주세요.');
      const ref=c.getAttribute('r')||'',r=cellRow(ref),col=cellCol(ref);if(r<0||col<0||r>5000||col>200)continue;
      maxRow=Math.max(maxRow,r);const t=c.getAttribute('t'),raw=getTag(c,'v')[0]?.textContent??'';if(getTag(c,'f').length)formulas++;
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
export async function readPDF(file,signal,progress){
  safeFile(file);progress('PDF 문서 구조 확인 중…');
  const base=new URL('./vendor/pdf/',import.meta.url);
  const pdfjs=await import(new URL('pdf.min.mjs',base).href);
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',base).href;
  const doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:new URL('cmaps/',base).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',base).href,wasmUrl:new URL('wasm/',base).href,isEvalSupported:false,enableXfa:false}).promise;
  try{
    if(doc.numPages>10)throw Error('PDF는 한 번에 10페이지 이하로 선택하세요.');
    let offset=0,ocrPages=0,textPages=0;const tokens=[];
    for(let i=1;i<=doc.numPages;i++){
      check(signal);progress(`PDF ${i}/${doc.numPages}페이지 분석 중…`,(i-1)/doc.numPages);
      const page=await doc.getPage(i),view=page.getViewport({scale:1}),content=await page.getTextContent();
      const text=content.items.filter(t=>t.str?.trim()&&t.transform&&t.width>0);
      // Use original text layer when it is meaningful; scans or garbled text use OCR.
      const combined=text.map(t=>t.str).join(' '),valid=text.length>=5&&/[가-힣a-zA-Z0-9]/.test(combined)&&!/[�]/.test(combined);
      if(valid){
        textPages++;
        for(const t of text){const [x,y]=view.convertToViewportPoint(t.transform[4],t.transform[5]);const h=Math.max(4,Math.abs(t.height||t.transform[3]||10)),w=Math.max(1,t.width);tokens.push({text:t.str,score:1,left:x,right:x+w,top:offset+y-h,bottom:offset+y});}
        offset+=view.height+80;
      }else{
        ocrPages++;const v=page.getViewport({scale:Math.min(3,1600/view.width)}),c=canvas(Math.ceil(v.width),Math.ceil(v.height));
        await page.render({canvasContext:c.getContext('2d'),canvas:c,viewport:v}).promise;
        const a=await readDocument(c,signal,(msg,f)=>progress(`PDF ${i}/${doc.numPages} · ${msg}`,((i-1)+(f||0))/doc.numPages));
        for(const t of a)tokens.push({...t,top:t.top+offset,bottom:t.bottom+offset});
        offset+=c.height+80;
      }
      page.cleanup();
    }
    return {tokens,info:`PDF · 텍스트 ${textPages}쪽 / OCR ${ocrPages}쪽`};
  }finally{await doc.destroy();}
}
export function pastedTokens(text){
  // Pasted TSV from spreadsheets; no executable interpretation.
  const raw=String(text||'').trim();if(!raw)throw Error('표를 붙여넣으세요.');
  const rows=raw.split(/\r?\n/);if(rows.length>500)throw Error('500행 이하로 나눠 붙여넣으세요.');
  return rows.flatMap((line,r)=>line.split('\t').map((v,c)=>({text:v.trim(),score:1,left:c*180+15,right:c*180+165,top:r*40+10,bottom:r*40+30})).filter(t=>t.text));
}
