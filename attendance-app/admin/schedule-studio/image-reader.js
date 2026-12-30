import {parseDate,parseTime,matchShift} from './core.js';
let workerPromise;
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
  target.width=Math.round(width*zoom)+24;target.height=Math.round(height*zoom)+24;const ctx=target.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,target.width,target.height);ctx.drawImage(canvas,box.left,box.top,width,height,12,12,width*zoom,height*zoom);return target;
}
export function cellBox(grid,r,c){const left=grid.xs[c],right=grid.xs[c+1],top=grid.ys[r],bottom=grid.ys[r+1];if([left,right,top,bottom].some(x=>!Number.isFinite(x)))throw Error('선택한 행·열이 표 범위 밖입니다.');const inset=Math.max(3,Math.min(right-left,bottom-top)*.06);return {left:left+inset,right:right-inset,top:top+inset,bottom:bottom-inset};}
async function getWorker(){
  if(!window.Tesseract)throw Error('문자 인식 파일을 불러오지 못했습니다. vendor 폴더를 함께 복사해 주세요.');
  if(!workerPromise){const base=new URL('./vendor/tesseract/',import.meta.url);workerPromise=window.Tesseract.createWorker(['kor','eng'],1,{workerPath:new URL('worker.min.js',base).href,corePath:new URL('core/',base).href,langPath:new URL('lang/',base).href,workerBlobURL:false}).catch(e=>{workerPromise=null;throw e;});}return workerPromise;
}
export async function stopReader(){const promise=workerPromise;workerPromise=null;if(promise){try{await(await promise).terminate();}catch{}}}
export async function readCells(canvas,grid,jobs,onProgress,signal,shifts=[],month="2026-12"){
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

// 표준 이미지: 정확한 격자만 허용. 한 번에 하나의 기존 Tesseract worker만 사용.
export async function readStandardImage(canvas,grid,signal,progress){
  if(grid.xs.length!==11||grid.ys.length<3||grid.ys.length>14)throw Error('10열, 데이터 1~12행의 표준 양식을 사용하세요.');
  const worker=await getWorker(), rows=[];
  try{
    for(let r=1;r<grid.ys.length-1;r++){
      const row=[];
      for(let c=0;c<10;c++){
        if(signal.aborted)throw new DOMException('취소됨','AbortError');
        const box=cellBox(grid,r,c), crop=cut(canvas,box,1.5);
        await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:c===1?'0123456789':c===5||c===6?'0123456789:':c===7?'YNyn':'',preserve_interword_spaces:'1'});
        const result=await worker.recognize(crop);row.push(result.data.text.trim());
        crop.width=0;crop.height=0;
        progress((r-1)*10+c+1,(grid.ys.length-2)*10);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(row.some(Boolean))rows.push(row);
    }
    return rows;
  }finally{await stopReader();}
}
