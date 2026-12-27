/* Shared region assignment presentation. No database writes. */
const pinIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
const buildingIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 21h18M5 21V10h4V3h10v18M12 7h3m-3 4h3m-3 4h3M7 14v3m6 4v-3h3v3"/></svg>';
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
const time = v => String(v || "").slice(0,5);

export function mountRegionAssignment({root, employee, workplaces, originalIds, rows, shifts = [], supabase, detailed = false, onMissing = false}) {
  const modal = root.closest(".assignment-modal");
  const save = modal.querySelector(".assignment-save");
  const clear = modal.querySelector(".assignment-clear");
  const original = new Set(originalIds.map(String));
  const lookup = new Map(workplaces.map(w => [String(w.id),w]));
  let focused = null, countRequest = 0, clearing = false;
  const entries = rows.map(row => {
    const input = row.querySelector('input[type="checkbox"]');
    const id = String(row.dataset.workplaceId || input.value);
    const workplace = lookup.get(id);
    const schedule = row.querySelector(".detail-workplace-schedule");
    if (schedule) { row.assignmentSchedule = schedule; schedule.remove(); }
    const label = row.querySelector("label");
    label.classList.add("assignment-row-label");
    const name = document.createElement("span");
    name.className = "assignment-row-copy";
    name.innerHTML = '<strong>'+esc(workplace.name)+(workplace.is_active===false ? " (비활성)" : "")+'</strong><small>'+esc(workplace.address || "주소 미등록")+'</small>';
    if (detailed) {
      const check = label.querySelector(".detail-workplace-check");
      label.replaceChildren(check, name);
    } else label.replaceChildren(name);
    const badge = document.createElement("span");
    badge.className = "assignment-badge";
    label.append(badge);
    const inspect = document.createElement("button");
    inspect.type = "button";
    inspect.className = "assignment-inspect";
    inspect.textContent = "›";
    inspect.setAttribute("aria-label", workplace.name+" 상세 보기");
    (detailed ? row.querySelector(".detail-workplace-card-top") : row).append(inspect);
    row.classList.add("assignment-row");
    return {row,input,id,workplace,schedule,badge,inspect};
  });
  const names = ids => ids.map(id => lookup.get(id)?.name || employee.workplaceNames?.[originalIds.indexOf(id)] || "확인할 수 없는 지역").join(", ") || "미배정";
  root.innerHTML = `
    <div class="assignment-profile">
      <div class="assignment-person"><span class="assignment-avatar">${esc((employee.name || "직원").slice(0,1))}</span><div><strong>${esc(employee.name || "직원")}</strong><small>${esc(employee.department || "소속 미지정")} · ${esc(employee.position || "직급 미지정")}</small></div></div>
      <div class="assignment-current"><span class="assignment-badge neutral">현재 배정</span><strong>${esc(names([...original]))}</strong></div>
    </div>
    ${onMissing ? '<p class="assignment-warning">현재 배정 중 조회되지 않는 지역이 있습니다. 기존 배정 보호를 위해 저장을 중지했습니다.</p>' : ""}
    <div class="assignment-columns">
      <section class="assignment-left">
        <div class="assignment-heading"><h3>근무 지역 선택</h3><span>총 ${entries.length}곳</span></div>
        <label class="assignment-search"><span aria-hidden="true">⌕</span><input type="search" placeholder="지역명 또는 주소 검색" aria-label="지역명 또는 주소 검색"></label>
        <div class="assignment-list">
          <div class="assignment-pinned"><h4>현재 배정 및 선택 지역 <span></span></h4><div class="assignment-pinned-rows"></div></div>
          <div class="assignment-available"><h4>선택 가능한 지역</h4><div class="assignment-available-rows"></div><p class="assignment-no-results" hidden>추가로 선택할 지역이 없습니다.</p></div>
        </div>
        <p class="assignment-hint">여러 지역을 선택할 수 있습니다. 오른쪽 화살표로 상세 정보를 확인할 수 있습니다.</p>
      </section>
      <section class="assignment-right">
        <h3>선택한 지역</h3><div class="assignment-preview"></div>
        <div class="assignment-change"><h3>배정 변경 내용</h3>
          <div><span class="assignment-badge neutral">현재</span><strong class="assignment-before"></strong></div>
          <span class="assignment-down" aria-hidden="true">↓</span>
          <div class="assignment-after-row"><span class="assignment-badge blue">변경</span><strong class="assignment-after"></strong></div>
          <p class="assignment-hint assignment-status" aria-live="polite"></p>
        </div>
        <div class="assignment-schedule-slot"></div>
      </section>
    </div>`;
  const find = selector => root.querySelector(selector);
  const pinned = find(".assignment-pinned-rows"), available = find(".assignment-available-rows");
  const search = find(".assignment-search input"), preview = find(".assignment-preview"), slot = find(".assignment-schedule-slot");
  find(".assignment-before").textContent = names([...original]);
  modal.querySelector(".assignment-title-icon").innerHTML = pinIcon;
  function renderList() {
    const q = search.value.trim().toLocaleLowerCase();
    let availableCount = 0, pinnedCount = 0;
    for (const e of entries) {
      const isPinned = original.has(e.id) || e.input.checked;
      const match = (e.workplace.name+" "+(e.workplace.address || "")).toLocaleLowerCase().includes(q);
      e.row.hidden = !isPinned && !match;
      const target = isPinned ? pinned : available;
      if (e.row.parentElement !== target) target.append(e.row);
      if (isPinned) pinnedCount++; else if (match) availableCount++;
      e.badge.hidden = !isPinned;
      e.badge.textContent = original.has(e.id) ? (e.input.checked ? "현재 배정" : "해제 예정") : "선택";
      e.badge.classList.toggle("blue", !original.has(e.id));
      e.row.classList.toggle("assignment-focused", focused === e);
    }
    find(".assignment-pinned").hidden = pinnedCount === 0;
    find(".assignment-pinned h4 span").textContent = pinnedCount+"곳";
    find(".assignment-no-results").hidden = availableCount > 0;
    const selected = entries.filter(e=>e.input.checked).map(e=>e.id);
    find(".assignment-after").textContent = names(selected);
    const same = selected.length === original.size && selected.every(id=>original.has(id));
    find(".assignment-status").textContent = same ? (detailed ? "배정 지역 변경 없음 · 기간, 시간대 및 요일은 수정할 수 있습니다." : "배정 지역 변경 없음") : selected.length ? selected.length+"개 지역으로 배정됩니다." : "저장하면 모든 지역의 배정이 해제됩니다.";
    clear.disabled = !selected.length || onMissing;
    save.disabled = onMissing || !entries.length;
  }
  function show(e) {
    focused = e || null;
    const token = ++countRequest;
    slot.replaceChildren();
    if (!e) { preview.innerHTML = '<p class="assignment-placeholder">지역을 선택하면 상세 정보가 표시됩니다.</p>'; return; }
    const w = e.workplace;
    const shiftText = shifts.filter(s=>String(s.workplace_id)===e.id && s.is_active!==false).map(s=>esc(s.name)+" "+esc(time(s.start_time))+"–"+esc(time(s.end_time))).join("<br>") || "등록된 시간대 없음";
    preview.innerHTML = `<div class="assignment-location"><span class="assignment-building">${buildingIcon}</span><div><strong>${esc(w.name)}</strong><small>${esc(w.address || "주소 미등록")}</small></div></div>
      <dl><div><dt>등록 근무시간</dt><dd>${shiftText}</dd></div><div><dt>출퇴근 허용 반경</dt><dd>${w.radius_m == null ? "미등록" : esc(w.radius_m)+"m"}</dd></div><div><dt>배정 직원</dt><dd class="assignment-employee-count">조회 중…</dd></div></dl>`;
    if (e.schedule && e.input.checked) { slot.append(e.schedule); }
    else if (detailed) slot.innerHTML = '<p class="assignment-hint">지역을 체크하면 배정 기간, 시간대, 요일을 설정할 수 있습니다.</p>';
    else slot.innerHTML = '<p class="assignment-hint">배정 기간, 시간대, 요일은 직원 상세에서 수정할 수 있습니다.</p>';
    Promise.resolve(supabase.from("workplace_users").select("user_id",{count:"exact",head:true}).eq("workplace_id",w.id))
      .then(({count,error})=>{if(token===countRequest && preview.isConnected) preview.querySelector(".assignment-employee-count").textContent = !error && count != null ? count+"명" : "조회 불가";})
      .catch(()=>{if(token===countRequest && preview.querySelector(".assignment-employee-count")) preview.querySelector(".assignment-employee-count").textContent="조회 불가";});
  }
  search.addEventListener("input",renderList);
  for (const e of entries) {
    e.input.addEventListener("change",()=>{if(!clearing) {show(e);renderList();}});
    e.inspect.addEventListener("click",()=>{show(e);renderList();});
  }
  clear.onclick = () => {
    clearing = true;
    for(const e of entries) if(e.input.checked) {e.input.checked=false; e.input.dispatchEvent(new Event("change"));}
    clearing = false;
    show(null);renderList();
  };
  show(entries.find(e=>e.input.checked) || null);
  renderList();
}
