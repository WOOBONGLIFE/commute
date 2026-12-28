import {parseDate,parseTime,matchShift} from './core.js';
let workerPromise;
export function cluster(indices,gap=3){const result=[];let group=[];for(const n of indices){if(group.length&&n-group.at(-1)>gap){result.push(Math.round(group.reduce((a,b)=>a+b,0)/group.length));group=[];}group.push(n);}if(group.length)result.push(Math.round(group.reduce((a,b)=>a+b,0)/group.length));return result;}
export function detectGrid(canvas){
  const scale=Math.min(1,1400/canvas.width),small=document.createElement('canvas');small.width=Math.round(canvas.width*scale);small.height=Math.round(canvas.height*scale);const ctx=small.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,small.width,small.height);ctx.drawImage(canvas,0,0,small.width,small.height);
  const {data}=ctx.getImageData(0,0,small.width,small.height),xs=[],ys=[];
  const dark=(x,y)=>{const i=(y*small.width+x)*4;return (data[i]+data[i+1]+data[i+2])/3<205;};
  // 반복된 글자 획의 합이 아닌, 실제로 이어지는 긴 선을 찾습니다.
  for(let x=0;x<small.width;x++){let run=0,longest=0,gap=0;for(let y=0;y<small.height;y++){if(dark(x,y)){run++;gap=0;longest=Math.max(longest,run);}else if(run&&gap<2){run++;gap++;}else{run=0;gap=0;}}if(longest>small.height*.3)xs.push(x);}
  for(let y=0;y<small.height;y++){let run=0,longest=0,gap=0;for(let x=0;x<small.width;x++){if(dark(x,y)){run++;gap=0;longest=Math.max(longest,run);}else if(run&&gap<2){run++;gap++;}else{run=0;gap=0;}}if(longest>small.width*.6)ys.push(y);}
  return {xs:cluster(xs).map(x=>Math.round(x/scale)),ys:cluster(ys).map(y=>Math.round(y/scale))};
}
export function cut(canvas,box,zoom=2){
  const target=document.createElement('canvas');const width=Math.max(1,box.right-box.left),height=Math.max(1,box.bottom-box.top);
  target.width=Math.round(width*zoom)+24;target.height=Math.round(height*zoom)+24;const ctx=target.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,target.width,target.height);ctx.drawImage(canvas,box.left,box.top,width,height,12,12,width*zoom,height*zoom);return target;
}
export function cellBox(grid,r,c){const left=grid.xs[c],right=grid.xs[c+1],top=grid.ys[r],bottom=grid.ys[r+1];if([left,right,top,bottom].some(x=>!Number.isFinite(x)))throw Error('선택한 행·열이 표 범위 밖입니다.');const inset=Math.max(3,Math.min(right-left,bottom-top)*.06);return {left:left+inset,right:right-inset,top:top+inset,bottom:bottom-inset};}
async function getWorker(){
  if(!window.Tesseract)throw Error('문자 인식 파일을 불러오지 못했습니다. vendor 폴더를 함께 복사해 주세요.');
  if(!workerPromise){const base=new URL('./vendor/tesseract/',import.meta.url);workerPromise=window.Tesseract.createWorker(['kor','eng'],1,{workerPath:new URL('worker.min.js',base).href,corePath:new URL('core/',base).href,langPath:new URL('lang/',base).href,workerBlobURL:false}).catch(e=>{workerPromise=null;throw e;});}return workerPromise;
}
export async function stopReader(){const promise=workerPromise;workerPromise=null;if(promise){try{await(await promise).terminate();}catch{}}}
async function readCellsTesseract(canvas,grid,jobs,onProgress,signal,shifts=[],month="2026-12"){
  const worker=await getWorker(),result=[];let done=0;
  for(const job of jobs){
    if(signal.aborted)throw new DOMException('취소됨','AbortError');
    const raw={},images=[],alternatives={};
    for(const [field,pos] of Object.entries(job.cells)){
      if(signal.aborted)throw new DOMException('취소됨','AbortError');
      const crop=cut(canvas,cellBox(grid,pos.r,pos.c));
      const numeric=['date','start','end'].includes(field);
      await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:numeric?'0123456789:.-/':'',preserve_interword_spaces:'1'});
      const response=await worker.recognize(crop);
      raw[field]=response.data.text.trim();images.push({field,url:crop.toDataURL('image/png')});
      // Re-read questionable cells without silently changing the original OCR result.
      const valid=t=>field==='date'?!!parseDate(t,month):numeric?!!parseTime(t):field==='code'?!!matchShift(t,shifts):true;
      if(raw[field]&&!valid(raw[field])&&['date','start','end','code'].includes(field)){
        const retry=document.createElement('canvas');retry.width=crop.width;retry.height=crop.height;
        const ctx=retry.getContext('2d',{willReadFrequently:true});ctx.drawImage(crop,0,0);const img=ctx.getImageData(0,0,retry.width,retry.height);
        for(let i=0;i<img.data.length;i+=4){const gray=.299*img.data[i]+.587*img.data[i+1]+.114*img.data[i+2];const v=gray<155?0:255;img.data[i]=img.data[i+1]=img.data[i+2]=v;}ctx.putImageData(img,0,0);
        await worker.setParameters({tessedit_pageseg_mode:'8',tessedit_char_whitelist:numeric?'0123456789:.-/':'',preserve_interword_spaces:'1'});
        const second=(await worker.recognize(retry)).data.text.trim();
        if(second!==raw[field]&&valid(second))alternatives[field]=[second];
      }
    }
    if(job.date)raw.date=job.date;
    result.push({raw,images,alternatives});onProgress(++done,jobs.length);
  }
  return result;
}


// New local Korean OCR attempts the whole image first. Existing cell OCR remains the
// fallback and all candidates still require the original app's explicit review.
export async function readCells(canvas,grid,jobs,onProgress,signal,shifts=[],month="2026-12"){
  const valid=(field,v)=>field==='date'?!!parseDate(v,month):['start','end'].includes(field)?!!parseTime(v):field==='code'?!!matchShift(v,shifts):true;
  let words;
  try{
    const {readDocument}=await import('./paddle-reader.js?v=20261228-1');
    words=await readDocument(canvas,signal,()=>{});
  }catch(error){
    if(signal.aborted)throw error;
    console.warn('Local PaddleOCR unavailable; using existing OCR',error.message);
    return readCellsTesseract(canvas,grid,jobs,onProgress,signal,shifts,month);
  }
  const result=[],retries=[];
  for(const [i,job] of jobs.entries()){
    if(signal.aborted)throw new DOMException('취소됨','AbortError');
    const raw={},images=[],alternatives={},missing={};
    for(const [field,pos] of Object.entries(job.cells)){
      const left=grid.xs[pos.c],right=grid.xs[pos.c+1],top=grid.ys[pos.r],bottom=grid.ys[pos.r+1];
      const tokens=words.filter(t=>{const x=(t.left+t.right)/2,y=(t.top+t.bottom)/2;return x>=left&&x<right&&y>=top&&y<bottom;}).sort((a,b)=>a.left-b.left);
      raw[field]=tokens.map(t=>t.text).join(' ').trim();
      images.push({field,url:cut(canvas,cellBox(grid,pos.r,pos.c),1.4).toDataURL('image/png')});
      if((!raw[field]&&field!=='next')||(raw[field]&&!valid(field,raw[field]))||tokens.some(t=>t.score<.78))missing[field]=pos;
    }
    if(job.date)raw.date=job.date;
    result.push({raw,images,alternatives});
    if(Object.keys(missing).length)retries.push({i,job:{cells:missing}});
    onProgress(i+1,jobs.length);
  }
  // Bound the slower fallback so a large sheet never triggers hundreds of OCR calls.
  if(retries.reduce((n,x)=>n+Object.keys(x.job.cells).length,0)<=40&&retries.length){
    try{
      const fallback=await readCellsTesseract(canvas,grid,retries.map(x=>x.job),()=>{},signal,shifts,month);
      for(const [idx,item] of fallback.entries()){
        const target=result[retries[idx].i];
        for(const [field,val] of Object.entries(item.raw)){
          if(!val||val===target.raw[field])continue;
          const old=target.raw[field];
          if(!old){target.raw[field]=val;}else{
            // Disagreement retained as alternative, never silently choose one engine.
            target.alternatives[field]=[...new Set([val,...(item.alternatives[field]||[])])];
          }
        }
      }
    }catch(error){if(signal.aborted)throw error;console.warn('Fallback OCR failed',error.message);}
  }
  return result;
}
