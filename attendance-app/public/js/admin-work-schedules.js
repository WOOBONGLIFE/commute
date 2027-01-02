import supabase from "./supabase.js";

import {
  requireAdmin,
} from "./adminAuth.js";


/* Shared assignment and secondary editor; same server profile on both pages. */
import {effectiveDay,dayNumber,plusDays,monthDays,fromShift,validateDay,overlapErrors} from '../../admin/schedule-studio/core.js?v=58';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const t=v=>String(v||'').slice(0,5);
const msg=e=>({
  PILOT_NOT_ENABLED:'이 직원은 아직 운영 교대 일정으로 전환되지 않았습니다. 먼저 신규 배정 확인을 진행하세요.',
  PILOT_INTEGRATION_REQUIRED:'운영 출퇴근 판정 연결이 설치되지 않았습니다. 기존 시간대를 해제하지 않았습니다. 운영 SQL을 먼저 확인해 주세요.',
  WORKPLACE_PERIOD_REQUIRED:'선택한 근무지의 기존 배정 기간이 새 일정과 맞지 않습니다. 직원 상세에서 기간을 조정한 후 다시 시도하세요.',
  WORKPLACE_ASSIGNMENT_REQUIRED:'해당 근무일의 근무지가 배정되어 있지 않습니다. 근무지부터 배정해 주세요.',
  CONTIGUOUS_DATES_REQUIRED:'전체 전환은 빠진 날짜가 없는 기간으로 지정해 주세요.',
  ONE_WORKPLACE_REQUIRED:'한 번에 하나의 근무지로 전환해 주세요.',
  FULL_SWITCH_PAST_ONLY:'과거 날짜만으로는 기존 근무 시간대를 전환할 수 없습니다.',
  SCHEDULE_STUDIO_CONFLICT:'다른 변경이 발생했습니다. 다시 미리보기로 확인하세요.',
  SCHEDULE_OVERLAP:'익일 퇴근 및 다음 날짜의 근무가 겹칩니다.'
})[e.message?.split(':')[0]]||e.message||String(e);
async function checked(q){const {data,error}=await q;if(error)throw Error(error.message);return data;}
const rpc=(name,args)=>checked(supabase.rpc(name,args));
async function refs(){
 const [employees,places]=await Promise.all([
  checked(supabase.from('users').select('id,name').eq('status','active').eq('role','employee').order('name')),
  checked(supabase.from('workplaces').select('id,name').eq('is_active',true).order('name'))
 ]);
 return {employees,places:places.map(p=>({...p,id:String(p.id)}))};
}
const dates=(from,to)=>{const n=dayNumber(to)-dayNumber(from)+1;if(n<1||n>366)throw Error('적용 기간은 1~366일로 선택해 주세요.');return Array.from({length:n},(_,i)=>plusDays(from,i));};
function clean(row,date,place){
 if(row.kind==='off')return {date,kind:'off',label:'휴무',place:'',start:'',end:'',nextDay:false,memo:row.memo||''};
 const r={date,kind:'work',label:row.label,place:String(place||row.place),start:row.start,end:row.end,nextDay:!!row.nextDay,memo:row.memo||''};
 const errs=validateDay(r);if(errs.length)throw Error(date+': '+errs.join(' / '));return r;
}
function setFromProfile(profile,from,to,place){
 const rows={};for(const d of dates(from,to)){const row=effectiveDay(profile,d);if(!row)throw Error(d+' 일정이 미설정입니다. 전체 전환 전에 근무 또는 휴무를 지정하거나 적용 기간을 줄여 주세요.');rows[d]=clean(row,d,place);}
 return rows;
}
function cycleDays(sequence,from,to,place){
 if(!sequence.length)throw Error('근무 순서를 1개 이상 추가하세요.');
 const rows={};dates(from,to).forEach((d,i)=>{rows[d]=clean(fromShift(sequence[i%sequence.length],d,place),d,place);});return rows;
}
function makeDialog(title){
 const dialog=document.createElement('dialog');dialog.className='sm-dialog';
 dialog.innerHTML='<div class="sm-head"><h2>'+esc(title)+'</h2><button type="button" data-close aria-label="닫기">×</button></div><div class="sm-body"></div><p class="sm-status" role="status"></p>';
 document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.addEventListener('cancel',e=>{if(dialog.dataset.busy==='true')e.preventDefault();});dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return dialog;
}
function namedOptions(items,selected){return items.map(x=>'<option value="'+esc(x.id)+'" '+(String(x.id)===String(selected)?'selected':'')+'>'+esc(x.name)+'</option>').join('');}
function line(row,places){if(!row)return '미설정';return row.kind==='off'?'휴무':esc(row.label)+' · '+esc(places.find(p=>p.id===String(row.place))?.name||row.place)+' · '+esc(row.start)+'–'+(row.nextDay?'익일 ':'')+esc(row.end);}
function setBusy(dialog,busy){dialog.dataset.busy=String(busy);dialog.querySelectorAll('button,input,select').forEach(el=>{el.disabled=busy||el.dataset.locked==='true';});}
function errorsOf(rows){const errors=overlapErrors(Object.values(rows));if(errors.length)throw Error(errors.join(' / '));}
async function confirmApply(dialog,ids,rows,places,full,onDone){
 if(ids.length*Object.keys(rows).length>5000)throw Error('한 번에 5,000 직원-일 이하로 나누어 배정하세요.');errorsOf(rows);setBusy(dialog,true);const status=dialog.querySelector('.sm-status');status.textContent='기존 배정 확인 중…';
 let preview;
 try{preview=await rpc('admin_schedule_studio_assignment_preview',{p_employee_ids:ids,p_days:rows});}
 catch(e){status.textContent=msg(e);setBusy(dialog,false);return;}
 setBusy(dialog,false);
 if(!dialog.open)return;
 const content=dialog.querySelector('.sm-body');
 const draft=document.createDocumentFragment();while(content.firstChild)draft.append(content.firstChild);
 const selectedDates=Object.keys(rows).sort();
 content.innerHTML='<h3>배정 변경 확인</h3><p class="sm-note">'+esc(selectedDates[0])+' ~ '+esc(selectedDates.at(-1))+' · '+selectedDates.length+'일 · '+ids.length+'명</p>'+
  (full?'<p class="sm-warning">전체 전환: 대상 직원의 모든 기존 시간대 연결과 기존 자동화 일정·반복 규칙을 해제하고 새 일정으로 교체합니다. 기존 출퇴근 기록과 공유 시간대 원본은 유지합니다. 미배정 근무지는 기간 한정으로 추가합니다. 선택 직원만 운영 교대 판정이 활성화됩니다.</p><p class="sm-note">새 일정이 없는 날짜는 기존 시스템의 미설정 처리 규칙을 따릅니다. 휴무가 필요한 날짜는 명시적으로 휴무를 등록하세요.</p>':'<p class="sm-note">선택 날짜의 일정만 수정하며 다른 날짜와 시간대 배정은 유지합니다.</p>')+
  preview.map(p=>'<details class="sm-preview-item"><summary>'+esc(p.employee_name)+' · 기존 날짜 '+p.old_count+'일 / 기존 시간대 '+p.all_bindings+'건'+(p.revision&&full?' · 기존 자동화 전체 해제':'')+'</summary>'+
  (full?'<p>기존 개별 일정 '+p.old_explicit_count+'일 · 반복 규칙 '+(p.old_rule?'있음':'없음')+'</p>'+(p.old_bindings||[]).map(b=>'<p class="sm-note">해제: '+esc(b.workplace)+' · '+esc(b.shift||'개인 시간대')+' '+esc(t(b.start))+'–'+esc(t(b.end))+' ('+esc(b.from||'시작일 미지정')+' ~ '+esc(b.to||'종료일 미지정')+')</p>').join(''):'')+
  (p.missing_places?.length?'<p class="sm-note">신규 근무지: '+p.missing_places.map(id=>esc(places.find(w=>w.id===id)?.name||id)).join(', ')+'</p>':'')+
  (p.existing_outside?'<p class="sm-warning">기존 근무지 기간과 충돌 '+p.existing_outside+'일. 직원 상세에서 기간을 조정하세요.</p>':'')+
  '<div class="sm-preview-scroll"><table><thead><tr><th>날짜</th><th>기존</th><th>변경</th></tr></thead><tbody>'+p.days.map(x=>'<tr><td>'+esc(x.date)+'</td><td>'+ (x.before?line(x.before,places):x.legacy?.length?x.legacy.map(a=>esc(a.workplace)+' / '+esc(a.shift||'기존 배정')+' '+esc(t(a.start))+'–'+esc(t(a.end))).join('<br>'):'미설정')+'</td><td>'+line(x.after,places)+'</td></tr>').join('')+'</tbody></table></div></details>').join('')+
  '<label class="sm-confirm"><input type="checkbox" id="smAccept"> '+(full?'기존 시간대 전체 해제 및 새 일정 전환을 확인했습니다.':'기존 일정의 변경 내용을 확인했습니다.')+'</label><div class="sm-actions"><button type="button" data-back>뒤로</button><button type="button" class="sm-primary" data-apply disabled> '+(full?'덮어쓰기 및 배정':'변경 저장')+'</button></div>';
 const checkbox=content.querySelector('#smAccept'), apply=content.querySelector('[data-apply]');
 const blocked=preview.some(p=>p.existing_outside||(!full&&(p.unsupported_count||!p.pilot_enabled)));
 checkbox.onchange=()=>apply.disabled=!checkbox.checked||blocked;
 content.querySelector('[data-back]').onclick=()=>{content.replaceChildren(draft);status.textContent='';};
 status.textContent=blocked?'근무지 배정 기간 및 운영 교대 활성화 상태를 먼저 확인해 주세요.':'';
 apply.onclick=async()=>{
  if(!checkbox.checked||blocked)return;
  setBusy(dialog,true);status.textContent='저장 중…';
  try{
   await rpc('admin_schedule_studio_assignment_apply',{p_employee_ids:ids,p_days:rows,p_expected:preview.map(p=>({employee_id:p.employee_id,revision:p.revision,signature:p.signature})),p_replace:true,p_full_replace:full});
   dialog.close();try{await onDone?.(ids);}catch(e){console.error('저장 후 새로고침 실패',e);alert('배정은 저장되었습니다. 화면을 새로고침해 주세요.');}
  }catch(e){status.textContent=msg(e);setBusy(dialog,false);apply.disabled=!checkbox.checked||blocked;}
 };
}
// New full transition: independent target selection, source calendar or existing shift cycle.
export async function openScheduleAssignment({profile=null,month=today().slice(0,7),selectedEmployee='',selectedPlace='',legacyShifts=[],firstShift='',onDone}={}){
 const readiness=await rpc('admin_schedule_studio_assignment_readiness');
 if(!readiness?.ready)throw Error('운영 출퇴근 연결이 확인되지 않았습니다. 기존 배정은 변경하지 않았습니다. (SQL 사전확인 필요)');
 const {employees,places}=await refs();
 if(!employees.length||!places.length)throw Error('활성 직원 또는 근무지가 없습니다.');
 const dlg=makeDialog(profile?'일정 추가 배정':'교대근무 배정'),body=dlg.querySelector('.sm-body'),status=dlg.querySelector('.sm-status');
 const period=monthDays(month),sequence=[],shiftMap=new Map();
 for(const shift of legacyShifts.filter(s=>s.is_active!==false)){
   const start=t(shift.start_time),end=t(shift.end_time);
   if(!start||!end)continue;
   shiftMap.set(String(shift.id),{id:String(shift.id),name:shift.name,start,end,nextDay:end<=start,place:String(shift.workplace_id)});
 }
 shiftMap.set('off',{id:'off',name:'휴무',kind:'off'});
 if(firstShift&&shiftMap.has(String(firstShift)))sequence.push(String(firstShift));
 body.innerHTML='<div class="sm-fields"><label>대상 근무지<select data-place>'+namedOptions(places,selectedPlace)+'</select></label><label>적용 시작일<input type="date" data-from value="'+esc(period[0])+'"></label><label>적용 종료일<input type="date" data-to value="'+esc(period.at(-1))+'"></label></div>'+
 (profile?'<p class="sm-note">미리보기에서 가져오는 일정의 근무지는 위에서 선택한 근무지로 변경합니다. 원본 직원의 일정은 별도로 선택하지 않으면 변경하지 않습니다.</p>':'<h3>교대 순서</h3><div data-shift-options class="sm-cycle"></div><div data-sequence class="sm-sequence"></div>')+
 '<h3>배정 직원 선택</h3><input type="search" data-search placeholder="직원 이름 검색" aria-label="직원 이름 검색"><div class="sm-people">'+employees.map(e=>'<label data-person="'+esc(e.name)+'"><input type="checkbox" value="'+esc(e.id)+'" '+(String(e.id)===String(selectedEmployee)?'checked':'')+'>'+esc(e.name)+'</label>').join('')+'</div><p class="sm-note">여러 직원을 선택할 수 있습니다. 기존 배정이 있으면 다음 화면에서 확인합니다.</p><div class="sm-actions"><button type="button" data-cancel>취소</button><button type="button" data-preview class="sm-primary">배정 미리보기</button></div>';
 const place=body.querySelector('[data-place]');
 function drawSequence(){
  if(profile)return;
  const available=[...shiftMap.values()].filter(s=>s.kind==='off'||s.place===place.value);
  body.querySelector('[data-shift-options]').innerHTML=available.map(s=>'<button type="button" data-add="'+esc(s.id)+'">'+esc(s.name)+(s.kind==='off'?'':' '+esc(s.start)+'–'+(s.nextDay?'익일 ':'')+esc(s.end))+'</button>').join('');
  body.querySelector('[data-sequence]').innerHTML=sequence.length?sequence.map((id,i)=>'<button type="button" data-remove="'+i+'">'+(i+1)+'. '+esc(shiftMap.get(id).name)+' ×</button>').join(''):'<span>근무 유형을 순서대로 선택하세요.</span>';
 }
 if(!profile){
  drawSequence();
  place.onchange=()=>{sequence.length=0;drawSequence();};
  body.querySelector('[data-shift-options]').onclick=e=>{const id=e.target.closest('[data-add]')?.dataset.add;if(id&&sequence.length<62){sequence.push(id);drawSequence();}};
  body.querySelector('[data-sequence]').onclick=e=>{const idx=e.target.closest('[data-remove]')?.dataset.remove;if(idx!==undefined){sequence.splice(Number(idx),1);drawSequence();}};
 }
 body.querySelector('[data-search]').oninput=e=>{const q=e.target.value.trim().toLowerCase();for(const el of body.querySelectorAll('[data-person]'))el.hidden=!el.dataset.person.toLowerCase().includes(q);};
 body.querySelector('[data-cancel]').onclick=()=>dlg.close();
 body.querySelector('[data-preview]').onclick=async()=>{
  try{
   const ids=[...body.querySelectorAll('.sm-people input:checked')].map(x=>x.value);
   if(!ids.length||ids.length>50)throw Error('직원을 1~50명 선택하세요.');
   const from=body.querySelector('[data-from]').value,to=body.querySelector('[data-to]').value;
   const rows=profile?setFromProfile(profile,from,to,place.value):cycleDays(sequence.map(id=>shiftMap.get(id)),from,to,place.value);
   await confirmApply(dlg,ids,rows,places,true,onDone);
  }catch(e){status.textContent=msg(e);}
 };
}
// Existing date edit: no full-replacement, same saved JSON row.
async function editMonthEntry(entry,places,refresh){
 const ready=await rpc('admin_schedule_studio_assignment_readiness');if(!ready?.ready)throw Error('운영 출퇴근 연결이 확인되지 않았습니다.');
 const dlg=makeDialog(entry.employee_name+' · 확정 일정 수정'),body=dlg.querySelector('.sm-body'),status=dlg.querySelector('.sm-status');
 body.innerHTML='<label>수정할 날짜<select data-day>'+entry.days.map(d=>'<option value="'+esc(d.date)+'">'+esc(d.date)+' · '+esc(d.label)+'</option>').join('')+'</select></label><div data-fields></div><div class="sm-actions"><button type="button" data-cancel>취소</button><button type="button" class="sm-primary" data-preview>변경 확인</button></div>';
 const day=body.querySelector('[data-day]'),fields=body.querySelector('[data-fields]');
 function render(){
  const row=entry.days.find(d=>d.date===day.value);
  fields.innerHTML='<div class="sm-fields"><label>근무<select data-kind><option value="work">근무</option><option value="off">휴무</option></select></label><label>근무명<input data-label maxlength="100" value="'+esc(row.label)+'"></label><label>근무지<select data-place>'+namedOptions(places,row.place)+'</select></label><label>출근<input type="time" data-start value="'+esc(row.start)+'"></label><label>퇴근<input type="time" data-end value="'+esc(row.end)+'"></label></div><label class="sm-confirm"><input type="checkbox" data-next '+(row.nextDay?'checked':'')+'>익일 퇴근</label><label>메모<input data-memo maxlength="500" value="'+esc(row.memo)+'"></label>';
  const kind=fields.querySelector('[data-kind]');kind.value=row.kind;
  function toggle(){for(const el of fields.querySelectorAll('[data-label],[data-place],[data-start],[data-end],[data-next]'))el.disabled=kind.value==='off';}
  kind.onchange=toggle;toggle();
 }
 day.onchange=render;render();body.querySelector('[data-cancel]').onclick=()=>dlg.close();
 body.querySelector('[data-preview]').onclick=async()=>{
  try{
   const get=(key)=>fields.querySelector('[data-'+key+']').value;
   const row=clean({kind:get('kind'),label:get('label'),place:get('place'),start:get('start'),end:get('end'),nextDay:fields.querySelector('[data-next]').checked,memo:get('memo')},day.value);
   await confirmApply(dlg,[entry.employee_id],{[day.value]:row},places,false,refresh);
  }catch(e){status.textContent=msg(e);}
 };
}
export async function mountScheduleManagement({getShifts,refreshLegacy}){
 const root=document.getElementById('smMonthPanel');if(!root)return;
 const month=root.querySelector('[data-month]'),list=root.querySelector('[data-list]'),status=root.querySelector('[data-status]'),filter=root.querySelector('[data-search]');
 month.value=today().slice(0,7);let entries=[],places=[],request=0;
 const draw=()=>{
  const q=filter.value.trim().toLowerCase();
  const items=entries.filter(e=>e.employee_name.toLowerCase().includes(q)||e.days.some(d=>places.find(p=>p.id===String(d.place))?.name.toLowerCase().includes(q)));
  list.innerHTML=items.length?items.map(e=>{
   const names=[...new Set(e.days.filter(d=>d.kind==='work').map(d=>places.find(p=>p.id===String(d.place))?.name||d.place))];
   const shiftTypes=[...new Set(e.days.filter(d=>d.kind==='work').map(d=>d.label+' '+d.start+'–'+(d.nextDay?'익일 ':'')+d.end))];
   return '<tr><td>'+esc(e.employee_name)+'<small style="display:block;color:#64748b">'+(e.pilot_enabled?'운영 교대 연동':'서버 저장 · 연동 미확인')+'</small></td><td>'+esc(names.join(', ')||'휴무')+'</td><td>'+esc(shiftTypes.join(' / ')||'휴무')+'</td><td>'+e.days.filter(d=>d.kind==='work').length+'일 / 휴무 '+e.days.filter(d=>d.kind==='off').length+'일</td><td><button type="button" class="table-action-btn" data-edit-plan="'+esc(e.employee_id)+'">일정 수정</button></td></tr>';
  }).join(''):'<tr><td colspan="5">확정된 일정이 없습니다.</td></tr>';
  for(const b of list.querySelectorAll('[data-edit-plan]'))b.onclick=async()=>{try{await editMonthEntry(entries.find(e=>e.employee_id===b.dataset.editPlan),places,refresh);}catch(e){status.textContent=msg(e);}};
 };
 async function refresh(){
  const token=++request;status.textContent='확정 일정 조회 중…';
  try{const res=await Promise.all([rpc('admin_schedule_studio_month_list',{p_month:month.value+'-01'}),refs()]);if(token!==request)return;entries=res[0];places=res[1].places;status.textContent='';draw();}catch(e){if(token!==request)return;entries=[];list.innerHTML='';status.textContent='확정 일정 조회 실패: '+msg(e);}
 }
 month.onchange=refresh;filter.oninput=draw;root.querySelector('[data-refresh]').onclick=refresh;
 root.querySelector('[data-new]').onclick=async()=>{try{await openScheduleAssignment({legacyShifts:getShifts(),month:month.value,onDone:async()=>{await refreshLegacy();await refresh();}});}catch(e){status.textContent=msg(e);}};
 document.getElementById('workShiftTableBody')?.addEventListener('click',async ev=>{const b=ev.target.closest('[data-cycle-shift]');if(!b)return;const shift=getShifts().find(s=>String(s.id)===b.dataset.cycleShift);if(!shift)return;
  try{await openScheduleAssignment({legacyShifts:getShifts(),month:month.value,selectedPlace:String(shift.workplace_id),firstShift:String(shift.id),onDone:async()=>{await refreshLegacy();await refresh();}});}catch(e){status.textContent=msg(e);}
 });
 await refresh();
}


function initWorkSchedulesPage(){
const addWorkShiftBtn =
  document.getElementById(
    "addWorkShiftBtn"
  );

const workShiftTableBody =
  document.getElementById(
    "workShiftTableBody"
  );

const totalShiftCount =
  document.getElementById(
    "totalShiftCount"
  );

const activeShiftCount =
  document.getElementById(
    "activeShiftCount"
  );

const shiftWorkplaceCount =
  document.getElementById(
    "shiftWorkplaceCount"
  );

const shiftAssignmentCount =
  document.getElementById(
    "shiftAssignmentCount"
  );

const filteredShiftCount =
  document.getElementById(
    "filteredShiftCount"
  );

const shiftSearchInput =
  document.getElementById(
    "shiftSearchInput"
  );

const shiftWorkplaceFilter =
  document.getElementById(
    "shiftWorkplaceFilter"
  );

const shiftStatusFilter =
  document.getElementById(
    "shiftStatusFilter"
  );

const workShiftModal =
  document.getElementById(
    "workShiftModal"
  );

const workShiftModalTitle =
  document.getElementById(
    "workShiftModalTitle"
  );

const workShiftModalCloseBtn =
  document.getElementById(
    "workShiftModalCloseBtn"
  );

const workShiftModalCancelBtn =
  document.getElementById(
    "workShiftModalCancelBtn"
  );

const workShiftForm =
  document.getElementById(
    "workShiftForm"
  );

const workShiftSaveBtn =
  document.getElementById(
    "workShiftSaveBtn"
  );

const workShiftWorkplaceInput =
  document.getElementById(
    "workShiftWorkplaceInput"
  );

const workShiftNameInput =
  document.getElementById(
    "workShiftNameInput"
  );

const workShiftStartInput =
  document.getElementById(
    "workShiftStartInput"
  );

const workShiftEndInput =
  document.getElementById(
    "workShiftEndInput"
  );

const workShiftBreakInput =
  document.getElementById(
    "workShiftBreakInput"
  );

const workShiftSortInput =
  document.getElementById(
    "workShiftSortInput"
  );

const workShiftActiveInput =
  document.getElementById(
    "workShiftActiveInput"
  );

const workShiftMemoInput =
  document.getElementById(
    "workShiftMemoInput"
  );


let workplaces = [];
const autoCheckoutShiftExcluded = document.getElementById("autoCheckoutShiftExcluded");
let workShifts = [];
let workplaceAssignments = [];

let editingShiftId = null;


function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


function formatTime(value) {
  if (!value) {
    return "-";
  }

  return String(value).slice(0, 5);
}


function getWorkplaceName(
  workplaceId
) {
  const workplace =
    workplaces.find(
      (item) =>
        String(item.id) ===
        String(workplaceId)
    );

  return workplace?.name ||
    "지역 정보 없음";
}


function getShiftAssignmentCount(
  shiftId
) {
  return workplaceAssignments.filter(
    (assignment) =>
      String(
        assignment.work_shift_id
      ) === String(shiftId)
  ).length;
}


function populateWorkplaceOptions() {
  const options =
    workplaces
      .map(
        (workplace) => `
          <option value="${workplace.id}">
            ${escapeHtml(workplace.name)}
          </option>
        `
      )
      .join("");

  shiftWorkplaceFilter.innerHTML = `
    <option value="all">
      전체 지역
    </option>

    ${options}
  `;

  workShiftWorkplaceInput.innerHTML = `
    <option value="">
      지역을 선택해 주세요
    </option>

    ${options}
  `;
}


function updateSummary() {
  totalShiftCount.textContent =
    workShifts.length;

  activeShiftCount.textContent =
    workShifts.filter(
      (shift) =>
        shift.is_active !== false
    ).length;

  shiftWorkplaceCount.textContent =
    new Set(
      workShifts.map(
        (shift) =>
          String(shift.workplace_id)
      )
    ).size;

  shiftAssignmentCount.textContent =
    workplaceAssignments.filter(
      (assignment) =>
        assignment.work_shift_id != null
    ).length;
}


function getFilteredShifts() {
  const keyword =
    shiftSearchInput.value
      .trim()
      .toLowerCase();

  const workplaceValue =
    shiftWorkplaceFilter.value;

  const statusValue =
    shiftStatusFilter.value;

  return workShifts.filter(
    (shift) => {
      const name =
        String(
          shift.name || ""
        ).toLowerCase();

      const workplaceName =
        getWorkplaceName(
          shift.workplace_id
        ).toLowerCase();

      const matchesKeyword =
        !keyword ||
        name.includes(keyword) ||
        workplaceName.includes(
          keyword
        );

      const matchesWorkplace =
        workplaceValue === "all" ||
        String(
          shift.workplace_id
        ) === workplaceValue;

      const matchesStatus =
        statusValue === "all" ||
        (
          statusValue === "active" &&
          shift.is_active !== false
        ) ||
        (
          statusValue === "inactive" &&
          shift.is_active === false
        );

      return (
        matchesKeyword &&
        matchesWorkplace &&
        matchesStatus
      );
    }
  );
}


function renderWorkShiftTable() {
  const filtered =
    getFilteredShifts();

  filteredShiftCount.textContent =
    `${filtered.length}개 시간대`;

  if (!filtered.length) {
    workShiftTableBody.innerHTML = `
      <tr>
        <td
          colspan="8"
          style="
            padding:34px;
            text-align:center;
            color:#737373;
          "
        >
          조건에 맞는 근무 시간대가 없습니다.
        </td>
      </tr>
    `;

    return;
  }

  workShiftTableBody.innerHTML =
    filtered
      .map((shift) => {
        const assignmentCount =
          getShiftAssignmentCount(
            shift.id
          );

        return `
          <tr>
            <td>
              ${escapeHtml(
                getWorkplaceName(
                  shift.workplace_id
                )
              )}
            </td>

            <td>
              <strong>
                ${escapeHtml(
                  shift.name
                )}
              </strong><small style="display:block;color:#64748b;margin-top:4px">자동퇴근: ${shift.auto_checkout_excluded || shift.is_rotating_shift || shift.start_time === shift.end_time ? "제외" : "일반 · 4시간"}</small>
            </td>

            <td>
              <span class="shift-time-text">
                ${formatTime(
                  shift.start_time
                )}
              </span>
            </td>

            <td>
              <span class="shift-time-text">
                ${formatTime(
                  shift.end_time
                )}
              </span>
            </td>

            <td>
              <span class="shift-break-chip">
                ${Number(
                  shift.break_minutes ||
                  0
                )}분
              </span>
            </td>

            <td>
              <span class="shift-assignment-chip">
                ${assignmentCount}명
              </span>
            </td>

            <td>
              <span
                class="shift-status ${
                  shift.is_active !== false
                    ? "active"
                    : "inactive"
                }"
              >
                ${
                  shift.is_active !== false
                    ? "사용 중"
                    : "사용 중지"
                }
              </span>
            </td>

            <td>
              <div class="shift-action-group">
                <button
                  type="button"
                  class="table-action-btn"
                  data-edit-shift="${shift.id}"
                >
                  수정
                </button>
                ${shift.is_active !== false ? `<button type="button" class="table-action-btn" data-cycle-shift="${escapeHtml(shift.id)}">교대</button>` : ""}
                <button
                  type="button"
                  class="table-action-btn"
                  data-toggle-shift="${shift.id}"
                >
                  ${
                    shift.is_active !== false
                      ? "중지"
                      : "사용"
                  }
                </button>

                <button
                  type="button"
                  class="table-action-btn shift-action-danger"
                  data-delete-shift="${shift.id}"
                >
                  삭제
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

  workShiftTableBody
    .querySelectorAll(
      "[data-edit-shift]"
    )
    .forEach((button) => {
      button.addEventListener(
        "click",
        () => {
          openWorkShiftModal(
            button.dataset.editShift
          );
        }
      );
    });

  workShiftTableBody
    .querySelectorAll(
      "[data-toggle-shift]"
    )
    .forEach((button) => {
      button.addEventListener(
        "click",
        () => {
          toggleWorkShift(
            button.dataset.toggleShift
          );
        }
      );
    });

  workShiftTableBody
    .querySelectorAll(
      "[data-delete-shift]"
    )
    .forEach((button) => {
      button.addEventListener(
        "click",
        () => {
          deleteWorkShift(
            button.dataset.deleteShift
          );
        }
      );
    });
}


async function loadWorkShiftData() {
  workShiftTableBody.innerHTML = `
    <tr>
      <td colspan="8">
        근무 시간대를 불러오는 중입니다.
      </td>
    </tr>
  `;

  const [
    workplaceResult,
    shiftResult,
    assignmentResult,
  ] = await Promise.all([
    supabase
      .from("workplaces")
      .select(`
        id,
        name,
        is_active
      `)
      .order("name"),

    supabase
      .from("work_shifts")
      .select("*")
      .order(
        "sort_order",
        {
          ascending: true,
        }
      )
      .order(
        "start_time",
        {
          ascending: true,
        }
      ),

    supabase
      .from("workplace_users")
      .select(`
        id,
        user_id,
        workplace_id,
        work_shift_id
      `),
  ]);

  if (workplaceResult.error) {
    throw workplaceResult.error;
  }

  if (shiftResult.error) {
    throw shiftResult.error;
  }

  if (assignmentResult.error) {
    throw assignmentResult.error;
  }

  workplaces =
    workplaceResult.data || [];

  workShifts =
    shiftResult.data || [];

  workplaceAssignments =
    assignmentResult.data || [];

  populateWorkplaceOptions();
  updateSummary();
  renderWorkShiftTable();
}


function resetWorkShiftForm() {
  workShiftForm.reset();
  autoCheckoutShiftExcluded.checked = false;
  autoCheckoutShiftExcluded.disabled = false;

  workShiftWorkplaceInput.value = "";
  workShiftBreakInput.value = "0";
  workShiftSortInput.value = "0";
  workShiftActiveInput.checked = true;

  editingShiftId = null;
}


function openWorkShiftModal(
  shiftId = null
) {
  resetWorkShiftForm();

  if (shiftId) {
    const shift =
      workShifts.find(
        (item) =>
          String(item.id) ===
          String(shiftId)
      );

    if (!shift) {
      alert(
        "근무 시간대 정보를 찾지 못했습니다."
      );

      return;
    }

    editingShiftId =
      String(shift.id);

    workShiftModalTitle.textContent =
      "근무 시간대 수정";

    workShiftWorkplaceInput.value =
      String(shift.workplace_id);

    workShiftNameInput.value =
      shift.name || "";

    workShiftStartInput.value =
      formatTime(
        shift.start_time
      );

    workShiftEndInput.value =
      formatTime(
        shift.end_time
      );

    workShiftBreakInput.value =
      Number(
        shift.break_minutes || 0
      );

    workShiftSortInput.value =
      Number(
        shift.sort_order || 0
      );

    workShiftActiveInput.checked =
      shift.is_active !== false;
    autoCheckoutShiftExcluded.checked = shift.auto_checkout_excluded === true;

    workShiftMemoInput.value =
      shift.memo || "";
  } else {
    workShiftModalTitle.textContent =
      "근무 시간대 등록";
  }

  workShiftModal.classList.add(
    "open"
  );

  setTimeout(() => {
    workShiftWorkplaceInput.focus();
  }, 0);
}


function closeWorkShiftModal() {
  workShiftModal.classList.remove(
    "open"
  );

  resetWorkShiftForm();
}


async function saveWorkShift(event) {
  event.preventDefault();

  const workplaceId =
    workShiftWorkplaceInput.value;

  const name =
    workShiftNameInput.value.trim();

  const startTime =
    workShiftStartInput.value;

  const endTime =
    workShiftEndInput.value;

  const breakMinutes =
    Number(
      workShiftBreakInput.value || 0
    );

  const sortOrder =
    Number(
      workShiftSortInput.value || 0
    );

  if (!workplaceId) {
    alert(
      "근무 지역을 선택해 주세요."
    );

    workShiftWorkplaceInput.focus();
    return;
  }

  if (!name) {
    alert(
      "시간대명을 입력해 주세요."
    );

    workShiftNameInput.focus();
    return;
  }

  if (!startTime || !endTime) {
    alert(
      "출근 시간과 퇴근 시간을 입력해 주세요."
    );

    return;
  }

  if (
    !Number.isFinite(
      breakMinutes
    ) ||
    breakMinutes < 0 ||
    breakMinutes > 720
  ) {
    alert(
      "휴게 시간은 0분에서 720분 사이로 입력해 주세요."
    );

    return;
  }

  const duplicate =
    workShifts.some(
      (shift) =>
        String(
          shift.workplace_id
        ) === String(workplaceId) &&

        String(
          shift.name || ""
        )
          .trim()
          .toLowerCase() ===
        name.toLowerCase() &&

        String(shift.id) !==
        String(editingShiftId)
    );

  if (duplicate) {
    alert(
      "같은 지역에 동일한 시간대명이 이미 있습니다."
    );

    workShiftNameInput.focus();
    return;
  }

  const payload = {
    workplace_id:
      Number(workplaceId),

    name,

    start_time:
      startTime,

    end_time:
      endTime,

    break_minutes:
      breakMinutes,

    sort_order:
      Number.isFinite(sortOrder)
        ? sortOrder
        : 0,

    is_active:
      workShiftActiveInput.checked,

    auto_checkout_excluded: autoCheckoutShiftExcluded.checked,
    memo:
      workShiftMemoInput.value
        .trim() || null,
  };

  workShiftSaveBtn.disabled = true;
  workShiftSaveBtn.textContent =
    "저장 중...";

  try {
    let result;

    if (editingShiftId) {
      result = await supabase
        .from("work_shifts")
        .update(payload)
        .eq(
          "id",
          editingShiftId
        );
    } else {
      result = await supabase
        .from("work_shifts")
        .insert(payload);
    }

    if (result.error) {
      throw result.error;
    }

    alert(
      editingShiftId
        ? "근무 시간대가 수정되었습니다."
        : "근무 시간대가 등록되었습니다."
    );

    closeWorkShiftModal();
    await loadWorkShiftData();
  } catch (error) {
    console.error(
      "근무 시간대 저장 실패:",
      error
    );

    alert(
      `근무 시간대를 저장하지 못했습니다.\n${
        error.message ||
        "Supabase 권한을 확인해 주세요."
      }`
    );
  } finally {
    workShiftSaveBtn.disabled =
      false;

    workShiftSaveBtn.textContent =
      "저장";
  }
}


async function toggleWorkShift(
  shiftId
) {
  const shift =
    workShifts.find(
      (item) =>
        String(item.id) ===
        String(shiftId)
    );

  if (!shift) {
    return;
  }

  const nextActive =
    shift.is_active === false;

  const confirmed =
    confirm(
      nextActive
        ? `"${shift.name}" 시간대를 다시 사용하시겠습니까?`
        : `"${shift.name}" 시간대 사용을 중지하시겠습니까?\n\n기존 직원 배정은 유지됩니다.`
    );

  if (!confirmed) {
    return;
  }

  try {
    const { error } =
      await supabase
        .from("work_shifts")
        .update({
          is_active:
            nextActive,
        })
        .eq(
          "id",
          shiftId
        );

    if (error) {
      throw error;
    }

    await loadWorkShiftData();
  } catch (error) {
    console.error(
      "근무 시간대 상태 변경 실패:",
      error
    );

    alert(
      `상태를 변경하지 못했습니다.\n${error.message}`
    );
  }
}


async function deleteWorkShift(
  shiftId
) {
  const shift =
    workShifts.find(
      (item) =>
        String(item.id) ===
        String(shiftId)
    );

  if (!shift) {
    return;
  }

  const assignmentCount =
    getShiftAssignmentCount(
      shiftId
    );

  if (assignmentCount > 0) {
    alert(
      `현재 ${assignmentCount}명의 직원이 이 시간대에 배정되어 있습니다.\n삭제 대신 사용 중지하거나 직원 배정을 변경해 주세요.`
    );

    return;
  }

  const confirmed =
    confirm(
      `"${shift.name}" 시간대를 삭제하시겠습니까?`
    );

  if (!confirmed) {
    return;
  }

  try {
    const { error } =
      await supabase
        .from("work_shifts")
        .delete()
        .eq(
          "id",
          shiftId
        );

    if (error) {
      throw error;
    }

    alert(
      "근무 시간대가 삭제되었습니다."
    );

    await loadWorkShiftData();
  } catch (error) {
    console.error(
      "근무 시간대 삭제 실패:",
      error
    );

    alert(
      `근무 시간대를 삭제하지 못했습니다.\n${error.message}`
    );
  }
}


addWorkShiftBtn.addEventListener(
  "click",
  () => {
    openWorkShiftModal();
  }
);

workShiftModalCloseBtn.addEventListener(
  "click",
  closeWorkShiftModal
);

workShiftModalCancelBtn.addEventListener(
  "click",
  closeWorkShiftModal
);

workShiftForm.addEventListener(
  "submit",
  saveWorkShift
);

workShiftModal.addEventListener(
  "click",
  (event) => {
    if (
      event.target ===
      workShiftModal
    ) {
      closeWorkShiftModal();
    }
  }
);

shiftSearchInput.addEventListener(
  "input",
  renderWorkShiftTable
);

shiftWorkplaceFilter.addEventListener(
  "change",
  renderWorkShiftTable
);

shiftStatusFilter.addEventListener(
  "change",
  renderWorkShiftTable
);


async function initPage() {
  const admin =
    await requireAdmin();

  if (!admin) {
    return;
  }

  try {
    await loadWorkShiftData();
    await mountScheduleManagement({getShifts:()=>workShifts,refreshLegacy:loadWorkShiftData});
  } catch (error) {
    console.error(
      "근무 시간대 조회 실패:",
      error
    );

    workShiftTableBody.innerHTML = `
      <tr>
        <td
          colspan="8"
          style="
            padding:34px;
            text-align:center;
            color:#dc2626;
          "
        >
          근무 시간대를 불러오지 못했습니다.
        </td>
      </tr>
    `;

    alert(
      `근무 시간대를 불러오지 못했습니다.\n${error.message}`
    );
  }
}


initPage();
}
if(document.body?.dataset.adminPage==="work-schedules")initWorkSchedulesPage();
