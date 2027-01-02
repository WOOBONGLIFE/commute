import {HEADERS,parseText,fromTokens,validate,toShift} from './document-parser.js?v=58';
import {readExcel} from './document-files.js?v=58';
import {detectGrid,readStandardImage} from './image-reader.js?v=58';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountDocumentPanel(bridge){
  const host=document.querySelector('.schedule-studio .workspace');if(!host||document.getElementById('complexDocPanel'))return;
  const panel=document.createElement('section');panel.id='complexDocPanel';panel.className='card';
  panel.innerHTML=`<style>
#complexDocPanel{margin-bottom:16px;color:#182c3c} #complexDocPanel h2{margin:0 0 8px;font-size:19px}
#complexDocPanel p{font-size:13px;line-height:1.5;color:#51677c} #complexDocPanel .std-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
#complexDocPanel input,#complexDocPanel textarea{border:1px solid #cbd5e1;border-radius:6px;padding:7px;background:#fff;color:#182c3c;box-sizing:border-box}
#complexDocPanel button{border:1px solid #cbd5e1;border-radius:7px;background:#fff;padding:8px 12px;color:#253d55;cursor:pointer}
#complexDocPanel button.primary{background:#28558a;color:white;border-color:#28558a}
#complexDocPanel button:disabled{opacity:.45;cursor:not-allowed} #complexDocPanel [hidden]{display:none!important}
#complexDocPanel .std-scroll{overflow:auto;max-height:470px;border:1px solid #dbe3ea;border-radius:8px}
#complexDocPanel table{border-collapse:collapse;width:100%;min-width:1360px;font-size:12px}
#complexDocPanel th{position:sticky;top:0;background:#eef3f7} #complexDocPanel td,#complexDocPanel th{padding:7px;border-bottom:1px solid #dce5ec;vertical-align:top}
#complexDocPanel td input:not([type=checkbox]){width:100%;min-width:64px} #complexDocPanel td:nth-child(10) input,#complexDocPanel td:nth-child(11) input{min-width:160px}
#complexDocPanel .std-err{color:#a04a27;font-size:12px} #complexDocPanel canvas{display:block;max-width:100%;max-height:340px;object-fit:contain;border:1px solid #ddd}
</style>
<h2>표준 근무표 가져오기</h2>
<p>복잡한 표는 10열 표준 양식으로 변환하세요. 엑셀·CSV는 문자 인식 없이 직접 읽으므로 우선 권장합니다. 이미지 OCR은 보조 수단입니다.</p>
<div class="std-tools"><input type="file" id="stdFile" accept=".xlsx,.csv,.tsv,.png,.jpg,.jpeg,.webp"><button id="stdRead" class="primary">파일 읽기</button><button id="stdCancel" hidden>취소</button><button id="stdTemplate">빈 CSV 양식 받기</button></div>
<details><summary>표 복사해서 붙여넣기</summary><textarea id="stdPaste" rows="5" style="width:100%;margin-top:8px" placeholder="표준 양식의 제목 행 포함 CSV 또는 탭 구분 표"></textarea><button id="stdPasteBtn">붙여넣은 표 읽기</button></details>
<div id="stdImageBox" hidden><p>파란 격자가 원본의 10개 열과 모든 행을 정확히 구분하는지 확인하세요. 한 번에 12행까지.</p><canvas id="stdImage"></canvas><label><input type="checkbox" id="stdGridConfirm"> 열 제목과 행·열 경계가 표준 양식과 일치합니다.</label><button id="stdOCR" disabled>이미지 OCR 실행</button></div>
<progress id="stdProgress" max="100" value="0" hidden style="width:100%"></progress><p id="stdStatus" role="status">파일을 선택하거나 표를 붙여넣으세요.</p>
<div id="stdResult" hidden><p>오류가 없는 행을 원본과 대조하고 적용할 행을 체크하세요. 휴게시간·인원·근무일은 참고용입니다. 실제 근무 날짜와 교대 순서는 다음 단계에서 직접 설정합니다.</p>
<div class="std-scroll"><table><thead><tr><th>확인·적용</th>${HEADERS.map(h=>'<th>'+h+'</th>').join('')}<th>검증</th></tr></thead><tbody id="stdRows"></tbody></table></div>
<div class="std-tools"><button id="stdAdd" class="primary" disabled>선택 유형 추가</button><button id="stdExport">검토 결과 CSV</button><span id="stdCount"></span></div><div id="stdRuleTools" hidden class="std-tools"><button id="stdWeekly">고정 요일 설정</button><button id="stdCycle">교대 순서 설정</button><span class="hint">교대 순서는 표의 선택 행 순서로 준비되며, 다음 화면에서 비번을 포함해 직접 조정합니다.</span></div></div>`;
  host.before(panel);const $=id=>panel.querySelector('#'+id);
  let rows=[],selected=new Set(),running=false,controller=null,canvas=null,grid=null,prepared=null;
  function invalidate(){prepared=null;$('stdRuleTools').hidden=true;}
  function status(t){$('stdStatus').textContent=t;}
  const save=(name,content)=>{const blob=new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const csv=r=>r.map(v=>'"'+String(v).replace(/^[\s]*[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"').join(',');
  function counts(){$('stdCount').textContent=rows.length+'행 / '+selected.size+'행 확인';$('stdAdd').disabled=running||!selected.size;}
  function render(){ $('stdResult').hidden=!rows.length;$('stdRows').innerHTML=rows.map((r,i)=>`<tr data-row="${i}"><td><input aria-label="원본 확인 ${i+1}행" type="checkbox" data-check ${selected.has(i)?'checked':''} ${validate(r).length?'disabled':''}></td>${r.map((v,j)=>`<td><input aria-label="${HEADERS[j]}" data-col="${j}" value="${escape(v)}"></td>`).join('')}<td class="std-err">${escape(validate(r).join(' / ')||'원본 확인 필요')}</td></tr>`).join('');counts();}
  function reset(){invalidate();rows=[];selected.clear();render();$('stdImageBox').hidden=true;$('stdGridConfirm').checked=false;$('stdOCR').disabled=true;canvas=null;grid=null;}
  function receive(r){invalidate();rows=r;selected.clear();render();status(rows.length?rows.length+'개 행을 읽었습니다. 원본 확인 후 적용하세요.':'데이터 행이 없습니다.');}
  async function run(task){
    if(running||bridge.isBusy())return status('다른 작업이 진행 중입니다.');
    running=true;controller=new AbortController();$('stdCancel').hidden=false;$('stdProgress').hidden=false;$('stdProgress').value=0;for(const id of ['stdFile','stdRead','stdPasteBtn','stdOCR','stdAdd','stdExport','stdGridConfirm'])$(id).disabled=true;
    bridge.setBusy?.(true);
    try{await task(controller.signal);}catch(e){status(e.name==='AbortError'?'취소했습니다.':'실패: '+e.message);}finally{
      bridge.setBusy?.(false);running=false;controller=null;$('stdCancel').hidden=true;$('stdProgress').hidden=true;for(const id of ['stdFile','stdRead','stdPasteBtn','stdExport','stdGridConfirm'])$(id).disabled=false;$('stdOCR').disabled=!grid||!$('stdGridConfirm').checked;counts();
    }
  }
  $('stdCancel').onclick=()=>{controller?.abort();status('취소하는 중입니다.');};
  $('stdTemplate').onclick=()=>save('우봉라이프_빈_표준양식.csv',csv(HEADERS));
  $('stdPasteBtn').onclick=()=>run(async()=>{reset();receive(parseText($('stdPaste').value));});
  $('stdRead').onclick=()=>run(async signal=>{
    reset();const f=$('stdFile').files[0];if(!f)throw Error('파일을 선택하세요.');if(f.size>5*1024*1024)throw Error('5MB 이하 파일로 나누어 주세요.');
    const ext=f.name.split('.').pop().toLowerCase();
    if(ext==='csv'||ext==='tsv'){const t=await f.text();if(signal.aborted)throw new DOMException('취소됨','AbortError');receive(parseText(t));return;}
    if(ext==='xlsx'){const report=await readExcel(f,signal,status);if(signal.aborted)throw new DOMException('취소됨','AbortError');receive(fromTokens(report.tokens));return;}
    if(!['png','jpeg','jpg','webp'].includes(ext))throw Error('지원하지 않는 파일 형식입니다.');
    const bitmap=await createImageBitmap(f);try{if(bitmap.width*bitmap.height>12000000)throw Error('이미지를 1200만 픽셀 이하로 줄여주세요.');const s=Math.min(1,2000/bitmap.width,1200/bitmap.height);canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*s);canvas.height=Math.round(bitmap.height*s);const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);}finally{bitmap.close();}
    if(signal.aborted)throw new DOMException('취소됨','AbortError');
    const found=detectGrid(canvas);if(found.xs.length!==11||found.ys.length<3||found.ys.length>14){canvas=null;throw Error('10열 및 1~12개 데이터 행이 있는 표준 이미지가 아닙니다. 표 영역만 잘라 저장하거나 CSV를 사용하세요.');}
    grid=found;const out=$('stdImage');out.width=canvas.width;out.height=canvas.height;const ctx=out.getContext('2d');ctx.drawImage(canvas,0,0);ctx.strokeStyle='#2563eb';ctx.lineWidth=2;ctx.beginPath();for(const x of grid.xs){ctx.moveTo(x,grid.ys[0]);ctx.lineTo(x,grid.ys.at(-1));}for(const y of grid.ys){ctx.moveTo(grid.xs[0],y);ctx.lineTo(grid.xs.at(-1),y);}ctx.stroke();$('stdImageBox').hidden=false;status('표 경계를 확인하고 OCR을 실행하세요.');
  });
  $('stdGridConfirm').onchange=()=>{$('stdOCR').disabled=!grid||!$('stdGridConfirm').checked||running;};
  $('stdOCR').onclick=()=>run(async signal=>{invalidate();rows=[];selected.clear();render();status('이미지를 한 칸씩 읽는 중입니다.');const r=await readStandardImage(canvas,grid,signal,(n,total)=>{$('stdProgress').value=n/total*100;status(n+' / '+total+'칸 읽는 중');});receive(r);});
  $('stdRows').onchange=e=>{if(running)return;invalidate();const tr=e.target.closest('tr');if(!tr)return;let i=+tr.dataset.row;const r=rows[i];if(e.target.hasAttribute('data-check')){if(e.target.checked&&!validate(r).length)selected.add(i);else selected.delete(i);}else if(e.target.hasAttribute('data-col')){r[+e.target.dataset.col]=e.target.value.trim();selected.delete(i);tr.querySelector('[data-check]').checked=false;tr.querySelector('[data-check]').disabled=!!validate(r).length;tr.querySelector('.std-err').textContent=validate(r).join(' / ')||'원본 확인 필요';}counts();};
  $('stdAdd').onclick=()=>{try{if(running||bridge.isBusy())throw Error('다른 작업이 진행 중입니다.');const picked=[...selected].sort((a,b)=>a-b).map(i=>rows[i]);if(picked.some(r=>validate(r).length))throw Error('시간을 다시 확인하세요.');if(!picked.length)return;const result=bridge.addShifts(picked.map(toShift));if(result){prepared={ids:result.ids,employee:bridge.employeeKey?.()};$('stdRuleTools').hidden=false;status(result.message);}}catch(e){status(e.message);}};
  function prep(mode){try{if(!prepared||prepared.employee!==bridge.employeeKey?.())throw Error('현재 직원의 근무 유형을 다시 추가하세요.');bridge.prepareRule(prepared.ids,mode);status('반복 규칙을 준비했습니다. 근무 유형·요일·교대 순서를 확인하세요.');}catch(e){status(e.message);}}
  $('stdWeekly').onclick=()=>prep('weekly');$('stdCycle').onclick=()=>prep('cycle');
  $('stdExport').onclick=()=>save('검토한_근무표.csv',[HEADERS,...rows].map(csv).join('\r\n'));
}
