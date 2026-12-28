let enginePromise;
export async function getEngine(){
  if(!enginePromise){
    enginePromise=(async()=>{
      const base=new URL('./vendor/paddle/',import.meta.url);
      const {PaddleOCR}=await import(new URL('paddle.mjs',base).href);
      return PaddleOCR.create({
        textDetectionModelName:'PP-OCRv5_mobile_det',
        textDetectionModelAsset:{url:new URL('PP-OCRv5_mobile_det.tar',base).href},
        textRecognitionModelName:'korean_PP-OCRv5_mobile_rec',
        textRecognitionModelAsset:{url:new URL('korean_PP-OCRv5_mobile_rec.tar',base).href},
        ortOptions:{backend:'wasm',numThreads:1,wasmPaths:base.href},
        textRecognitionBatchSize:4
      });
    })().catch(e=>{enginePromise=null;throw e;});
  }
  return enginePromise;
}
export async function readDocument(canvas,signal,onProgress=()=>{}){
  const abort=()=>{if(signal?.aborted)throw new DOMException('취소됨','AbortError');};
  abort();onProgress('한글 인식 모델을 준비합니다…');
  const engine=await getEngine();abort();
  if(canvas.width>2200){const scale=2200/canvas.width,c=document.createElement('canvas');c.width=2200;c.height=Math.round(canvas.height*scale);c.getContext('2d').drawImage(canvas,0,0,c.width,c.height);const out=await readDocument(c,signal,onProgress);return out.map(t=>({...t,left:t.left/scale,right:t.right/scale,top:t.top/scale,bottom:t.bottom/scale}));}
  const width=canvas.width,height=canvas.height;
  // A large page is divided into overlapping strips to preserve small text.
  const stripHeight=Math.min(height,Math.round(width*.8)), overlap=Math.min(128,Math.round(stripHeight*.15));
  const step=Math.max(1,stripHeight-overlap), result=[];
  const starts=[];for(let y=0;;y+=step){starts.push(y);if(y+stripHeight>=height)break;}
  for(const [i,y] of starts.entries()){
    abort();onProgress(`문서 영역 ${i+1}/${starts.length} 인식 중…`,i/starts.length);
    const c=document.createElement('canvas');c.width=width;c.height=Math.min(stripHeight,height-y);
    c.getContext('2d').drawImage(canvas,0,y,width,c.height,0,0,width,c.height);
    const [output]=await engine.predict(c);
    for(const item of output.items){
      const xs=item.poly.map(p=>Array.isArray(p)?p[0]:p.x),ys=item.poly.map(p=>(Array.isArray(p)?p[1]:p.y)+y);
      const box={left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
      if(!item.text?.trim()||!Object.values(box).every(Number.isFinite))continue;
      const mid=(box.top+box.bottom)/2;
      if((i>0&&mid<y+overlap/2)||(i<starts.length-1&&mid>=y+c.height-overlap/2))continue;
      const candidate={text:item.text.trim(),score:item.score,...box};
      const duplicate=result.findIndex(a=>Math.abs((a.left+a.right-box.left-box.right)/2)<Math.max(12,(a.right-a.left)*.35)&&Math.abs((a.top+a.bottom-box.top-box.bottom)/2)<Math.max(10,(a.bottom-a.top)*.55));
      if(duplicate<0)result.push(candidate);else if(candidate.score>result[duplicate].score)result[duplicate]=candidate;
    }
    abort();
  }
  onProgress('문서 인식 완료',1);
  return result.sort((a,b)=>a.top-b.top||a.left-b.left);
}
