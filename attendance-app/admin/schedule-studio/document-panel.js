import {parseDocument,docCSV,parseRest} from './document-parser.js';
import {readImageFile,readExcel,readPDF,pastedTokens} from './document-files.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validTime=t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t||'');
const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const rowOK=r=>!!r.name?.trim()&&validTime(r.start)&&validTime(r.end)&&(mins(r.end)+(r.nextDay?1440:0)-mins(r.start)>0)&&(mins(r.end)+(r.nextDay?1440:0)-mins(r.start)<=1440);
export function mountDocumentPanel(bridge){
  const host=document.querySelector('.schedule-studio .workspace');if(!host||document.getElementById('complexDocPanel'))return;
  const panel=document.createElement('section');panel.id='complexDocPanel';panel.className='card';
  const css=document.createElement('style');css.textContent=`
#complexDocPanel{margin:0 0 18px;background:#fff;color:#182c3c}
#complexDocPanel *{box-sizing:border-box}
#complexDocPanel .doc-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
#complexDocPanel h2{font-size:18px;margin:0 0 5px} #complexDocPanel h3{font-size:15px;margin:15px 0 8px}
#complexDocPanel p{font-size:13px;line-height:1.55;margin:7px 0;color:#526679}
#complexDocPanel .doc-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0}
#complexDocPanel .doc-upload{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:14px;border:1px dashed #8da9c5;border-radius:10px;background:#f5f9fd}
#complexDocPanel input[type=file]{max-width:100%;width:300px}
#complexDocPanel button{cursor:pointer;border:1px solid #c6d3de;border-radius:7px;padding:8px 12px;background:white;color:#233c53;font-weight:600}
#complexDocPanel button.primary{background:#28558a;color:#fff;border-color:#28558a}
#complexDocPanel button:disabled{cursor:not-allowed;opacity:.5}
#complexDocPanel .doc-metrics{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}
#complexDocPanel .doc-metrics>div{flex:1;min-width:110px;background:#f0f5fa;border:1px solid #e2eaf2;border-radius:8px;padding:10px}
#complexDocPanel .doc-metrics strong{font-size:23px;display:block;margin:2px 0;color:#244b74}
#complexDocPanel .doc-scroll{overflow:auto;max-height:560px;border:1px solid #dbe4ed;border-radius:9px}
#complexDocPanel table{border-collapse:collapse;width:100%;font-size:13px;min-width:760px}
#complexDocPanel th{position:sticky;top:0;background:#edf3f8;color:#29465f;text-align:left;z-index:1}
#complexDocPanel td,#complexDocPanel th{padding:8px;border-bottom:1px solid #e2e9ef;vertical-align:top}
#complexDocPanel input[type=text],#complexDocPanel input[type=time],#complexDocPanel textarea{border:1px solid #c8d4df;border-radius:6px;padding:7px;color:#172d3d;background:#fff;min-width:0;max-width:100%}
#complexDocPanel input[type=text]{width:136px} #complexDocPanel input[type=time]{width:104px}
#complexDocPanel .doc-warning{background:#fff7eb;border:1px solid #e9caa4;border-radius:8px;padding:10px;margin:10px 0;max-height:200px;overflow:auto;color:#865218}
#complexDocPanel .doc-warning li{font-size:13px;line-height:1.6;margin:3px 0}
#complexDocPanel .doc-row-error{color:#9a451d;max-width:210px;font-size:12px}
#complexDocPanel details{margin:10px 0} #complexDocPanel details summary{cursor:pointer;color:#2e587f;font-weight:600;padding:4px 0}
#complexDocPanel pre{white-space:pre-wrap;overflow:auto;max-height:300px;font-size:12px;color:#314b61}
#complexDocPanel .doc-preview{max-width:100%;max-height:420px;object-fit:contain;border:1px solid #e2e8ee;background:white;display:block}
#complexDocPanel .doc-progress{width:100%;accent-color:#315d8d}
#complexDocPanel [hidden]{display:none!important}
`;document.head.append(css);
  panel.innerHTML=`
<div class="doc-head"><div><h2>복합 근무 문서 분석</h2><p>직군별 인원, 병합 셀, 주간·야간, 휴게시간을 분석합니다. 개인 계정이나 API 키가 필요하지 않습니다.</p></div><button id="docToggle" type="button" aria-expanded="true">접기</button></div>
<div id="docBody"><div class="doc-upload"><label>원본 파일 <input id="docFile" type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.xlsx"></label><button id="docAnalyze" class="primary" type="button">자동 분석</button><button id="docCancel" type="button" hidden>취소</button></div>
<p>JPG · PNG · WEBP · PDF · XLSX / 최대 20MB. 첫 분석은 모델 로딩으로 다소 오래 걸릴 수 있습니다. 원본 파일은 외부 AI 서버에 전송하지 않습니다.</p>
<details><summary>엑셀 표 복사·붙여넣기</summary><textarea id="docPaste" rows="5" style="width:100%" placeholder="셀을 복사한 뒤 이곳에 붙여넣으세요."></textarea><button id="docPasteRead">붙여넣은 표 분석</button></details>
<progress id="docProgress" class="doc-progress" max="100" value="0" hidden></progress><p id="docStatus" role="status">문서를 선택하세요.</p>
<div id="docResults" hidden><div id="docMetrics" class="doc-metrics"></div><div id="docWarnings" class="doc-warning" hidden></div>
<details id="docOriginalBox" hidden><summary>분석 원본 이미지 열기</summary><img class="doc-preview" id="docOriginal" alt="분석 원본"></details>
<details id="docCounts"><summary>직군별 인원 확인</summary><div id="docCountTable" class="doc-scroll"></div></details>
<div id="docWorkSection" hidden><h3>직군별 근무시간</h3><p>원본을 검토한 행만 선택하세요. 근무 유형 추가는 현재 선택 직원의 일정 초안만 변경합니다. 인원, 휴게시간, 실제 교대 날짜는 자동 배정하지 않습니다.</p>
<div class="doc-scroll"><table><thead><tr><th>적용</th><th>직군/인원</th><th>근무명</th><th>출근 · 퇴근</th><th>익일</th><th>휴게시간 원문</th><th>원본 확인 및 주의</th></tr></thead><tbody id="docRows"></tbody></table></div>
<div class="doc-tools"><button id="docAddShifts" class="primary" disabled>확인된 근무 유형 추가</button><span id="docSelected"></span></div></div>
<div id="docDailySection" hidden><h3>날짜별 일정 후보</h3><p>현재 직원과 일치하는 행만 기존 후보 확인 화면으로 보냅니다. 직원명 없는 파일은 관리자가 대상 직원을 확인해야 합니다.</p><div id="docDailyTable" class="doc-scroll"></div><div class="doc-tools"><button id="docDailyApply" class="primary">현재 직원 일정 후보로 보내기</button></div></div>
<div class="doc-tools"><button id="docCSV">근무 규칙 CSV</button><button id="docJSON">분석 결과 JSON</button></div><details><summary>문서 메모 · 전체 인식 텍스트</summary><pre id="docRaw"></pre></details></div></div>`;
  host.before(panel);
  const $=id=>panel.querySelector('#'+id);
  let report=null,tokens=[],controller=null,running=false;
  const dload=(name,text,type)=>{const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const status=(msg,f)=>{$('docStatus').textContent=msg;if(Number.isFinite(f))$('docProgress').value=Math.max(0,Math.min(100,f*100));};
  function selections(){const rows=report?.rows||[];const n=rows.filter(r=>r.selected&&r.reviewed&&rowOK(r)).length;$('docSelected').textContent=n+'개 확인·선택';$('docAddShifts').disabled=running||!n;}
  function render(){
    $('docResults').hidden=false;
    $('docMetrics').innerHTML=[['표 구역',report.tables.length+'개'],['직군별 인원',report.headcount===null?'미인식':report.headcount+'명'],['근무시간',report.rows.length+'행'],['날짜 일정',report.daily.length+'행']].map(([label,v])=>`<div>${label}<strong>${esc(v)}</strong></div>`).join('');
    $('docWarnings').hidden=!report.warnings.length;$('docWarnings').innerHTML='<strong>확인사항</strong><ul>'+report.warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul>';
    $('docCounts').hidden=!report.counts.length;$('docCountTable').innerHTML='<table style="min-width:360px"><thead><tr><th>구분</th><th>직군</th><th>인원</th></tr></thead><tbody>'+report.counts.map(r=>`<tr><td>${esc(r.group)}</td><td>${esc(r.role)}</td><td>${r.count}</td></tr>`).join('')+'</tbody></table>';
    $('docWorkSection').hidden=!report.rows.length;
    $('docRows').innerHTML=report.rows.map((r,i)=>`<tr data-doc-row="${i}">
<td><input type="checkbox" data-field="selected" aria-label="${i+1}행 적용" ${r.selected?'checked':''}></td>
<td><strong>${esc(r.role)}</strong><br>${esc(r.group)} · ${r.count??'?'}명<br><small>${esc(r.mode)}</small></td>
<td><input type="text" data-field="name" aria-label="근무명" maxlength="50" value="${esc(r.name)}"></td>
<td><input type="time" data-field="start" aria-label="출근시간" value="${esc(r.start)}"><input type="time" data-field="end" aria-label="퇴근시간" value="${esc(r.end)}"></td>
<td><input type="checkbox" data-field="nextDay" ${r.nextDay?'checked':''} aria-label="익일 퇴근"></td>
<td><input type="text" data-field="rest" maxlength="150" aria-label="휴게시간 원문" value="${esc(r.rest)}"><small style="display:block">${r.restMinutes===null?'시간 확인':r.restMinutes+'분'}</small></td>
<td><label><input type="checkbox" data-field="reviewed" ${r.reviewed?'checked':''} ${rowOK(r)?'':'disabled'}> 원본 확인</label><div class="doc-row-error">${esc(r.issues.join(' / '))}</div><small>${esc(r.raw)}</small></td></tr>`).join('');
    $('docDailySection').hidden=!report.daily.length;
    $('docDailyTable').innerHTML='<table style="min-width:500px"><thead><tr><th>날짜</th><th>직원</th><th>근무</th><th>출근</th><th>퇴근</th></tr></thead><tbody>'+report.daily.map(r=>`<tr><td>${esc(r.date)}</td><td>${esc(r.employee||'미기재')}</td><td>${esc(r.code)}</td><td>${esc(r.start)}</td><td>${esc(r.end)} ${esc(r.next)}</td></tr>`).join('')+'</tbody></table>';
    $('docRaw').textContent=[...report.notes,'— 전체 인식 —',...tokens.map(t=>t.text)].join('\n');selections();
  }
  function setRunning(value){running=value;for(const id of ['docFile','docAnalyze','docPasteRead','docCSV','docJSON','docDailyApply'])$(id).disabled=value;$('docCancel').hidden=!value;$('docProgress').hidden=!value;selections();}
  async function run(reader){
    if(running||bridge.isBusy?.())return status('다른 분석이 끝난 후 다시 시도하세요.');
    report=null;tokens=[];$('docResults').hidden=true;$('docOriginalBox').hidden=true;$('docOriginal').removeAttribute('src');controller=new AbortController();setRunning(true);$('docProgress').value=0;
    try{const input=await reader(controller.signal,status);if(controller.signal.aborted)throw new DOMException('취소됨','AbortError');tokens=input.tokens;report=parseDocument(tokens);report.warnings.unshift(...(input.extraWarnings||[]));if(input.preview){$('docOriginal').src=input.preview.toDataURL('image/jpeg',.82);$('docOriginalBox').hidden=false;}render();status(input.info+' · '+tokens.length+'개 문자 영역 · 원본 확인 후 적용',1);}
    catch(e){status(e.name==='AbortError'?'분석을 취소했습니다.':'분석 실패: '+e.message);console.error(e);}
    finally{controller=null;setRunning(false);}
  }
  $('docToggle').onclick=()=>{const hidden=$('docBody').hidden=!$('docBody').hidden;$('docToggle').textContent=hidden?'펼치기':'접기';$('docToggle').setAttribute('aria-expanded',String(!hidden));};
  $('docAnalyze').onclick=()=>{const f=$('docFile').files[0];if(!f)return status('파일을 먼저 선택하세요.');const ext=f.name.split('.').at(-1).toLowerCase();run((s,p)=>ext==='pdf'?readPDF(f,s,p):ext==='xlsx'?readExcel(f,s,p):['png','jpg','jpeg','webp'].includes(ext)?readImageFile(f,s,p):Promise.reject(Error('지원되는 파일 형식을 선택하세요.')));};
  $('docPasteRead').onclick=()=>run(async()=>({tokens:pastedTokens($('docPaste').value),info:'붙여넣은 표 · 셀 직접 읽기'}));
  $('docCancel').onclick=()=>{controller?.abort();status('현재 처리 구역 완료 후 취소합니다.');};
  $('docRows').onchange=e=>{const row=e.target.closest('[data-doc-row]'),field=e.target.dataset.field;if(!row||!field||running)return;const r=report.rows[+row.dataset.docRow];r[field]=e.target.type==='checkbox'?e.target.checked:e.target.value;
    if(!['selected','reviewed'].includes(field)){r.reviewed=false;r.selected=false;if(['rest','start','end','nextDay'].includes(field)){const info=parseRest(r.rest,rowOK(r)?{start:r.start,end:r.end,nextDay:r.nextDay}:null);r.restMinutes=info.minutes;r.breakIntervals=info.intervals;r.issues=[...new Set([...r.issues.filter(x=>!x.startsWith('휴게')), ...info.warnings])];}}
    if(field==='reviewed'&&!r.reviewed)r.selected=false;
    if(field==='selected'&&!r.reviewed){r.selected=false;status('먼저 원본 확인을 체크하세요.');}
    render();
  };
  $('docAddShifts').onclick=()=>{try{if(running||bridge.isBusy?.())throw Error('다른 작업이 실행 중입니다.');const rows=report.rows.filter(r=>r.selected&&r.reviewed&&rowOK(r));if(!rows.length)return;const message=bridge.addShifts(rows);if(message)status(message); }catch(e){status(e.message);}};
  $('docCSV').onclick=()=>report&&dload('근무문서_분석.csv',docCSV(report),'text/csv;charset=utf-8');
  $('docJSON').onclick=()=>report&&dload('근무문서_분석.json',JSON.stringify(report,null,2),'application/json');
  $('docDailyApply').onclick=()=>{try{if(running||bridge.isBusy?.())throw Error('다른 작업이 실행 중입니다.');const name=bridge.employeeName();const named=report.daily.filter(r=>r.employee);const rows=named.length?report.daily.filter(r=>r.employee.replace(/\s/g,'')===name.replace(/\s/g,'')):report.daily;if(!rows.length)throw Error('현재 직원과 정확히 일치하는 행이 없습니다. 직원 선택을 확인하세요.');if(!confirm(`${name} 직원의 ${rows.length}개 후보를 입력할까요? 기존 후보는 대체되며 저장은 되지 않습니다.`))return;bridge.addDaily(rows);status('기존 후보 확인 화면으로 보냈습니다. 날짜 및 원본 확인 후 적용하세요.');}catch(e){status(e.message);}};
}
