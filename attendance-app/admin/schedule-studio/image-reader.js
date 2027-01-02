import {parseDate,parseTime,matchShift} from './core.js?v=58';
let workerPromise, workerInstance, scriptPromise;
let generation=0;
export function cluster(indices,gap=3){const result=[];let group=[];for(const n of indices){if(group.length&&n-group.at(-1)>gap){result.push(Math.round(group.reduce((a,b)=>a+b,0)/group.length));group=[];}group.push(n);}if(group.length)result.push(Math.round(group.reduce((a,b)=>a+b,0)/group.length));return result;}
export function detectGrid(canvas){
  const scale=Math.min(1,1400/canvas.width,1400/canvas.height),small=document.createElement('canvas');small.width=Math.round(canvas.width*scale);small.height=Math.round(canvas.height*scale);const ctx=small.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,small.width,small.height);ctx.drawImage(canvas,0,0,small.width,small.height);
  const {data}=ctx.getImageData(0,0,small.width,small.height),xs=[],ys=[];
  const dark=(x,y)=>{const i=(y*small.width+x)*4;return (data[i]+data[i+1]+data[i+2])/3<205;};
  // 반복된 글자 획의 합이 아닌, 실제로 이어지는 긴 선을 찾습니다.
  for(let x=0;x<small.width;x++){let run=0,longest=0,gap=0;for(let y=0;y<small.height;y++){if(dark(x,y)){run++;gap=0;longest=Math.max(longest,run);}else if(run&&gap<2){run++;gap++;}else{run=0;gap=0;}}if(longest>small.height*.3)xs.push(x);}
  for(let y=0;y<small.height;y++){let run=0,longest=0,gap=0;for(let x=0;x<small.width;x++){if(dark(x,y)){run++;gap=0;longest=Math.max(longest,run);}else if(run&&gap<2){run++;gap++;}else{run=0;gap=0;}}if(longest>small.width*.6)ys.push(y);}
  return {xs:cluster(xs).map(x=>Math.round(x/scale)),ys:cluster(ys).map(y=>Math.round(y/scale))};
}
export function cut(canvas,box,zoom=2){
  const target=document.createElement('canvas');const width=Math.max(1,box.right-box.left),height=Math.max(1,box.bottom-box.top);
  zoom=Math.min(zoom,780/width,300/height);target.width=Math.round(width*zoom)+24;target.height=Math.round(height*zoom)+24;const ctx=target.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,target.width,target.height);ctx.drawImage(canvas,box.left,box.top,width,height,12,12,width*zoom,height*zoom);return target;
}
export function cellBox(grid,r,c){const left=grid.xs[c],right=grid.xs[c+1],top=grid.ys[r],bottom=grid.ys[r+1];if([left,right,top,bottom].some(x=>!Number.isFinite(x)))throw Error('선택한 행·열이 표 범위 밖입니다.');const inset=Math.max(3,Math.min(right-left,bottom-top)*.06);return {left:left+inset,right:right-inset,top:top+inset,bottom:bottom-inset};}
function bounded(promise,signal,ms,label){
 return new Promise((resolve,reject)=>{
  let done=false;const finish=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);fn(value);};
  const abort=()=>finish(reject,new DOMException('취소됨','AbortError'));
  const timer=setTimeout(()=>finish(reject,Error(label+' 시간 초과. 작은 표 또는 CSV를 사용하세요.')),ms);
  if(signal?.aborted)abort(); else signal?.addEventListener('abort',abort,{once:true});
  Promise.resolve(promise).then(v=>finish(resolve,v),e=>finish(reject,e));
 });
}
function loadScript(){
 if(window.Tesseract)return Promise.resolve();
 if(!scriptPromise)scriptPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL('./vendor/tesseract/tesseract.min.js',import.meta.url).href;
  const timer=setTimeout(()=>{script.remove();reject(Error('OCR 라이브러리 로드 시간 초과'));},15000);
  script.onload=()=>{clearTimeout(timer);resolve();};script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('OCR vendor 파일을 확인하세요.'));};document.head.append(script);
 }).catch(e=>{scriptPromise=null;throw e;});
 return scriptPromise;
}
async function getWorker(signal){
 if(!workerPromise){
  const token=++generation;
  workerPromise=(async()=>{
    await loadScript();
    if(token!==generation)throw new DOMException('취소됨','AbortError');
    const base=new URL('./vendor/tesseract/',import.meta.url);
    const worker=await window.Tesseract.createWorker(['kor','eng'],1,{workerPath:new URL('worker.min.js',base).href,corePath:new URL('core/tesseract-core-lstm.wasm.js',base).href,langPath:new URL('lang/',base).href,workerBlobURL:false});
    if(token!==generation){await worker.terminate().catch(()=>{});throw new DOMException('취소됨','AbortError');}
    workerInstance=worker;return worker;
  })();
 }
 return bounded(workerPromise,signal,45000,'OCR 초기화');
}
export async function stopReader(){
 generation++; const worker=workerInstance;workerInstance=null;workerPromise=null;
 if(worker) await bounded(worker.terminate(),null,1500,'OCR 종료').catch(()=>{});
}
const yieldFrame=()=>new Promise(r=>setTimeout(r,0));
function guardTime(start){if(Date.now()-start>120000)throw Error('이미지 인식이 2분을 초과했습니다. 표를 나누거나 CSV를 사용하세요.');}
async function recognize(worker,crop,params,signal){
 await bounded(worker.setParameters(params),signal,10000,'OCR 설정');
 return bounded(worker.recognize(crop),signal,20000,'한 칸의 OCR');
}
export async function readCells(canvas,grid,jobs,onProgress,signal,shifts=[],month="2026-12"){
  const started=Date.now(),result=[];let done=0;
  try{const worker=await getWorker(signal);
  for(const job of jobs){
    if(signal.aborted)throw new DOMException('취소됨','AbortError');guardTime(started);
    const raw={},images=[],alternatives={};
    for(const [field,pos] of Object.entries(job.cells)){
      if(signal.aborted)throw new DOMException('취소됨','AbortError');guardTime(started);
      const crop=cut(canvas,cellBox(grid,pos.r,pos.c));
      const numeric=['date','start','end'].includes(field);
      const response=await recognize(worker,crop,{tessedit_pageseg_mode:'7',tessedit_char_whitelist:numeric?'0123456789:.-/':'',preserve_interword_spaces:'1'},signal);
      raw[field]=response.data.text.trim();images.push({field,url:crop.toDataURL('image/png')});
      // Re-read questionable cells without silently changing the original OCR result.
      const valid=t=>field==='date'?!!parseDate(t,month):numeric?!!parseTime(t):field==='code'?!!matchShift(t,shifts):true;
      if(raw[field]&&!valid(raw[field])&&['date','start','end','code'].includes(field)){
        const retry=document.createElement('canvas');retry.width=crop.width;retry.height=crop.height;
        const ctx=retry.getContext('2d',{willReadFrequently:true});ctx.drawImage(crop,0,0);const img=ctx.getImageData(0,0,retry.width,retry.height);
        for(let i=0;i<img.data.length;i+=4){const gray=.299*img.data[i]+.587*img.data[i+1]+.114*img.data[i+2];const v=gray<155?0:255;img.data[i]=img.data[i+1]=img.data[i+2]=v;}ctx.putImageData(img,0,0);
        const second=(await recognize(worker,retry,{tessedit_pageseg_mode:'8',tessedit_char_whitelist:numeric?'0123456789:.-/':'',preserve_interword_spaces:'1'},signal)).data.text.trim();retry.width=0;retry.height=0;
        if(second!==raw[field]&&valid(second))alternatives[field]=[second];
      }
      crop.width=0;crop.height=0;await yieldFrame();
    }
    if(job.date)raw.date=job.date;
    result.push({raw,images,alternatives});onProgress(++done,jobs.length);
  }
  return result;
  }finally{await stopReader();}
}

// 표준 이미지: 정확한 격자만 허용. 한 번에 하나의 기존 Tesseract worker만 사용.
export async function readStandardImage(canvas,grid,signal,progress){
  if(grid.xs.length!==11||grid.ys.length<3||grid.ys.length>14)throw Error('10열, 데이터 1~12행의 표준 양식을 사용하세요.');
  const started=Date.now(), rows=[];
  try{const worker=await getWorker(signal);
    for(let r=1;r<grid.ys.length-1;r++){
      const row=[];
      for(let c=0;c<10;c++){
        if(signal.aborted)throw new DOMException('취소됨','AbortError');guardTime(started);
        const box=cellBox(grid,r,c), crop=cut(canvas,box,1.5);
        const result=await recognize(worker,crop,{tessedit_pageseg_mode:c===7?'10':'7',tessedit_char_whitelist:c===1?'0123456789':c===5||c===6?'0123456789:':c===7?'YNyn':'',preserve_interword_spaces:'1'},signal);row.push(result.data.text.trim());
        crop.width=0;crop.height=0;
        progress((r-1)*10+c+1,(grid.ys.length-2)*10);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(row.some(Boolean))rows.push(row);
    }
    return rows;
  }finally{await stopReader();}
}
