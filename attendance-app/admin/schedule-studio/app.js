import { DEFAULT_SHIFTS, clone, dayNumber, plusDays, monthDays, parseDelimited, candidate, matchShift, fromShift, validateDay, validateRule, profileErrors, effectiveDay, csvExport, suggestedDate, suggestedShifts } from './core.js?v=58';
import { detectGrid, readCells, stopReader } from './image-reader.js?v=58';
const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const fresh = () => ({ schemaVersion: 1, shifts: clone(DEFAULT_SHIFTS), rule: null, days: {}, revision: 0 });
let profile = fresh(), baseline = clone(profile), history = [], candidates = [], sequence = [], editingDate = '', busy = false, backend = null;
let employees = [{ id: 'test-01', name: '테스트직원01' }, { id: 'test-02', name: '테스트직원02' }], places = [{ id: 'test-place-a', name: '테스트현장A' }, { id: 'test-place-b', name: '테스트현장B' }];
let employeeId = employees[0].id, month = today.slice(0, 7), source = document.createElement('canvas'), grid = { xs: [], ys: [] }, crop = null, abort = null;
const key = () => `woobong.schedule.v1.${employeeId}`;
const dirty = () => JSON.stringify(profile) !== JSON.stringify(baseline);
let toastTimer;
function tell(msg) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 8000); }
function checkpoint() { history.push(clone(profile)); if (history.length > 15) history.shift(); }
function options(items, value) { return items.map(x => `<option value="${esc(x.id)}" ${x.id === value ? 'selected' : ''}>${esc(x.name)}</option>`).join(''); }
function defaultPlace() { return $('place').value; }
function placeName(id) { return places.find(p => p.id === id)?.name || id || ''; }
function syncPeople() { $('employee').innerHTML = options(employees, employeeId); $('place').innerHTML = options(places, places[0]?.id); $('dayPlace').innerHTML = options(places, places[0]?.id); }
function clearImports() { candidates = []; $('candidatePanel').hidden = true; $('cropViewer').hidden = true; }
function anyDraft() { return dirty() || candidates.length > 0; }
function discardQuestion() { return !anyDraft() || confirm('저장하지 않은 변경과 가져온 후보가 사라집니다. 계속할까요?'); }
function storageRead() { try { const raw = localStorage.getItem(key()); return raw ? validateBackup(JSON.parse(raw)) : fresh(); } catch (e) { throw Error('저장된 일정을 읽지 못했습니다. 백업을 확인하세요. ' + e.message); } }
async function loadProfile() {
  profile = backend ? await backend.load(employeeId) : storageRead(); baseline = clone(profile); history = []; clearImports(); renderAll();
}
function renderAll() { renderShifts(); renderRule(); renderCalendar(); $('shiftConfirmed').checked = false; }
function renderShifts() {
  $('shifts').innerHTML = profile.shifts.map((s, i) => `<div class="shift-row" data-shift="${i}"><div class="fields"><label>근무명<input data-sfield="name" maxlength="50" value="${esc(s.name)}"></label><label>인식 기호<input data-sfield="aliases" value="${esc(s.aliases.join(', '))}" maxlength="200"></label></div>${s.kind !== 'off' ? `<div class="fields"><label>출근<input type="time" data-sfield="start" value="${esc(s.start)}"></label><label>퇴근<input type="time" data-sfield="end" value="${esc(s.end)}"></label></div><label class="check"><input type="checkbox" data-sfield="nextDay" ${s.nextDay ? 'checked' : ''}>익일 퇴근</label>` : '<small class="muted">휴무는 근무시간을 만들지 않습니다.</small>'}</div>`).join(''); refreshShiftOptions();
}
function refreshShiftOptions() {
  const prev = $('weeklyShift').value; $('weeklyShift').innerHTML = options(profile.shifts.filter(s => s.kind !== 'off'), prev);
  $('sequenceButtons').innerHTML = profile.shifts.map(s => `<button data-seq-add="${esc(s.id)}">＋ ${esc(s.name)}</button>`).join(''); renderSequence();
}
function renderSequence() { $('sequence').innerHTML = sequence.length ? sequence.map((id, i) => `<button data-seq-remove="${i}">${i + 1}. ${esc(profile.shifts.find(s => s.id === id)?.name || '?')} ×</button>`).join('') : '<span class="hint">버튼을 눌러 하루씩 순서를 만드세요.</span>'; }
function renderRule() {
  const r = profile.rule; $('ruleMode').value = r?.mode || 'weekly'; $('ruleFrom').value = r?.from || month + '-01'; $('ruleTo').value = r?.to || monthDays(month).at(-1); $('ruleForever').checked = !!r && !r.to; $('ruleTo').disabled = $('ruleForever').checked; $('cycleAnchor').value = r?.anchor || month + '-01'; sequence = clone(r?.sequence || []);
  $('weekdays').innerHTML = ['일', '월', '화', '수', '목', '금', '토'].map((name, i) => `<label><input type="checkbox" value="${i}" ${(r?.weekdays || [1, 2, 3, 4, 5]).includes(i) ? 'checked' : ''}>${name}</label>`).join('');
  if (r?.shift) $('weeklyShift').value = r.shift; $('weeklyOther').value = r?.other || 'off'; renderSequence(); toggleRule();
}
function toggleRule() { const c = $('ruleMode').value === 'cycle'; $('cycleForm').hidden = !c; $('weeklyForm').hidden = c; }
function renderCalendar() {
  const dates = monthDays(month), first = new Date(dates[0] + 'T00:00:00Z').getUTCDay(); let work = 0, off = 0, changes = 0;
  $('calendarTitle').textContent = `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월 일정`;
  $('calendar').innerHTML = ['일', '월', '화', '수', '목', '금', '토'].map(x => `<div class="weekday">${x}</div>`).join('') + '<div></div>'.repeat(first) + dates.map(date => {
    const row = effectiveDay(profile, date), old = effectiveDay(baseline, date), changed = JSON.stringify(row) !== JSON.stringify(old); if (changed) changes++; if (row?.kind === 'work') work++; if (row?.kind === 'off') off++;
    return `<button class="day" data-date="${date}" data-kind="${row?.kind || 'none'}" data-changed="${changed}" aria-label="${date} ${esc(row?.label || '일정 없음')} 수정"><strong>${Number(date.slice(-2))}${changed ? ' ·' : ''}</strong><span class="day-label">${esc(row?.label || '—')}</span>${row?.kind === 'work' ? `<time>${esc(row.start)}<br>${row.nextDay ? '익일 ' : ''}${esc(row.end)}</time>` : ''}<small>${row ? (Object.hasOwn(profile.days, date) ? '개별 일정' : '반복 일정') : '일정 없음'}</small></button>`;
  }).join('');
  $('stats').innerHTML = `<span>근무 <b>${work}</b>일</span><span>휴무 <b>${off}</b>일</span><span>미설정 <b>${dates.length - work - off}</b>일</span><span>변경 <b>${changes}</b>일</span>`;
  const errs = profileErrors(profile, month); $('validation').textContent = errs.join('\n'); $('save').disabled = busy || errs.length > 0 || !dirty(); $('undo').disabled = !history.length || busy;
  $('saveStatus').textContent = dirty() ? '저장하지 않은 변경이 있습니다.' : profile.revision ? '확정된 일정을 보고 있습니다.' : '아직 저장하지 않았습니다.';
}
function cleanRow(r) { return { date: r.date, kind: r.kind, label: r.kind === 'off' ? '휴무' : r.label, place: r.kind === 'off' ? '' : r.place, start: r.kind === 'off' ? '' : r.start, end: r.kind === 'off' ? '' : r.end, nextDay: r.kind === 'off' ? false : !!r.nextDay, memo: r.memo || '' }; }
function openDay(date) {
  editingDate = date; $('savedDayLookup').hidden = !backend; $('lookupResult').textContent = ''; const r = effectiveDay(profile, date); $('dayTitle').textContent = date + ' 일정'; $('dayShift').innerHTML = '<option value="custom">직접 설정</option>' + options(profile.shifts, ''); $('dayShift').value = r?.kind === 'off' ? 'off' : 'custom'; $('dayLabel').value = r?.label || '근무'; $('dayStart').value = r?.start || ''; $('dayEnd').value = r?.end || ''; $('dayNext').checked = !!r?.nextDay; $('dayPlace').value = r?.place || defaultPlace(); $('dayMemo').value = r?.memo || ''; $('dayError').textContent = ''; toggleDay(); $('dayDialog').showModal();
}
function toggleDay() { const off = $('dayShift').value === 'off'; $('customFields').hidden = off; $('dayPlace').disabled = off; }
function newCandidates(items) { candidates = items.map((item, i) => ({ ...candidate(item.raw, month, profile.shifts, defaultPlace()), images: item.images || [], alternatives: item.alternatives || {}, dateSuggestion: suggestedDate(items, i, month), id: i })); $('candidateFilter').value = 'all'; renderCandidates(); $('candidatePanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function candidateErrors(c) { const errors = validateDay(c); if (c.date && !c.date.startsWith(month + '-')) errors.push('조회 월 밖의 날짜입니다.'); if (c.selected && c.date && candidates.filter(x => x.selected && x.date === c.date).length > 1) errors.push('동일한 날짜가 중복 선택되었습니다.'); return [...new Set(errors)]; }
function renderCandidates() {
  $('candidatePanel').hidden = !candidates.length;
  const selected = candidates.filter(c => c.selected), invalid = selected.filter(c => candidateErrors(c).length), reviewed = selected.filter(c => c.reviewed && !candidateErrors(c).length);
  $('candidateCount').textContent = `${candidates.length}개 · 확인 ${reviewed.length}/${selected.length} · 오류 ${invalid.length}`;
  $('applyCandidates').disabled = !selected.length || !!invalid.length || reviewed.length !== selected.length;
  const filter = $('candidateFilter').value;
  $('candidates').innerHTML = candidates.map((c, i) => {
    const errors = candidateErrors(c); if (filter === 'issues' && (!c.selected || (!errors.length && !c.notes.length))) return ''; if (filter === 'unreviewed' && (!c.selected || c.reviewed)) return '';
    const suggestions = suggestedShifts(c.raw, profile.shifts).map(s => `<button type="button" class="suggestion" data-suggest="${esc(s.id)}">${esc(s.name)} 제안</button>`).join('');
    const alternatives = Object.entries(c.alternatives || {}).flatMap(([field, values]) => values.map(v => `<button type="button" class="suggestion" data-alt-field="${esc(field)}" data-alt-value="${esc(v)}">${esc(({ date: '날짜', code: '근무', start: '출근', end: '퇴근' })[field] || field)} ${esc(v)}</button>`)).join('');
    return `<tr data-candidate="${i}" class="${c.selected && errors.length ? 'invalid' : c.reviewed ? 'reviewed' : ''}"><td><input type="checkbox" data-cfield="selected" ${c.selected ? 'checked' : ''} aria-label="${i + 1}행 적용"></td><td><input type="date" data-cfield="date" value="${esc(c.date)}" aria-label="${i + 1}행 날짜">${!c.date && c.dateSuggestion ? `<button type="button" class="suggestion" data-suggest-date="${esc(c.dateSuggestion)}">${esc(c.dateSuggestion)} 제안</button>` : ''}</td><td><select data-cfield="shift" aria-label="${i + 1}행 근무"><option value="original">${c.kind === 'unknown' ? '선택 필요' : '현재 후보'}</option><option value="custom">직접 시간 설정</option>${options(profile.shifts, '')}</select>${c.kind !== 'off' ? `<div class="candidate-times"><input data-cfield="label" aria-label="${i + 1}행 근무명" value="${esc(c.label)}" placeholder="근무명"><label>출근<input type="time" data-cfield="start" value="${esc(c.start)}"></label><label>퇴근<input type="time" data-cfield="end" value="${esc(c.end)}"></label><label class="check"><input type="checkbox" data-cfield="nextDay" ${c.nextDay ? 'checked' : ''}>익일</label></div>` : '<p class="hint">휴무</p>'}</td><td><button data-source="${i}">원본 보기</button><p class="hint">읽힌 값: ${esc([c.raw.date, c.raw.code, c.raw.start, c.raw.end].filter(Boolean).join(' / ') || '없음')}</p>${suggestions}${alternatives}<p class="hint">${esc([...errors, ...c.notes].join(' / '))}</p></td><td><input type="checkbox" data-cfield="reviewed" ${c.reviewed ? 'checked' : ''} ${errors.length ? 'disabled' : ''} aria-label="${i + 1}행 원본 확인 완료"></td></tr>`;
  }).join('');
  const unknown = [...new Set(candidates.filter(c => c.kind === 'unknown' && c.raw.code).map(c => c.raw.code))]; $('aliasFix').innerHTML = unknown.length ? '<p class="hint">같은 기호는 한 번에 연결할 수 있습니다. 연결 후 시간과 원본을 확인하세요.</p>' + unknown.map((code, i) => `<label>${esc(code)}<select data-alias-index="${i}"><option value="">근무 선택</option>${options(profile.shifts, '')}</select></label>`).join('') : ''; $('aliasFix')._codes = unknown;
}
function applyChosenShift(c, id) { const s = profile.shifts.find(x => x.id === id); if (!s) return; Object.assign(c, fromShift(s, c.date, defaultPlace())); c.reviewed = false; c.notes = ['관리자가 등록된 근무로 변경했습니다.']; }
function showSource(i) { const c = candidates[i]; $('cropViewer').hidden = false; $('cropViewer').innerHTML = `<strong>${esc(c.date || '날짜 확인 필요')} 원본</strong>` + (c.images.length ? c.images.map(x => `<img src="${x.url}" alt="${esc(x.field)} 원본 칸">`).join('') : `<pre>${esc(JSON.stringify(c.raw, null, 2))}</pre>`); }
function imagePoint(event) { const box = $('sourceCanvas').getBoundingClientRect(); return { x: Math.max(0, Math.min(source.width, (event.clientX - box.left) * source.width / box.width)), y: Math.max(0, Math.min(source.height, (event.clientY - box.top) * source.height / box.height)) }; }
function drawImage() { if (!source.width) return; const canvas = $('sourceCanvas'); canvas.width = source.width; canvas.height = source.height; const ctx = canvas.getContext('2d'); ctx.drawImage(source, 0, 0); ctx.strokeStyle = '#2263e9'; ctx.lineWidth = Math.max(2, source.width / 550); for (const x of grid.xs) { ctx.beginPath(); ctx.moveTo(x, grid.ys[0] ?? 0); ctx.lineTo(x, grid.ys.at(-1) ?? source.height); ctx.stroke(); } for (const y of grid.ys) { ctx.beginPath(); ctx.moveTo(grid.xs[0] ?? 0, y); ctx.lineTo(grid.xs.at(-1) ?? source.width, y); ctx.stroke(); } if (crop) { ctx.strokeStyle = '#ed8c23'; ctx.strokeRect(crop.left, crop.top, crop.right - crop.left, crop.bottom - crop.top); } $('gridInfo').textContent = `${Math.max(0, grid.ys.length - 1)}행 · ${Math.max(0, grid.xs.length - 1)}열`; $('gridXs').value = grid.xs.join(','); $('gridYs').value = grid.ys.join(','); if (grid.xs.length > 1) $('gridCols').value = grid.xs.length - 1; if (grid.ys.length > 1) $('gridRows').value = grid.ys.length - 1; }
async function loadImage(file) {
  if (busy) return; if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Error('PNG, JPG, WEBP 이미지를 선택하세요.'); if (file.size > 5 * 1024 * 1024) throw Error('5MB 이하 이미지를 선택하세요.');
  const image = await createImageBitmap(file); if (image.width * image.height > 12000000) { image.close(); throw Error('이미지가 너무 큽니다. 1200만 픽셀 이하로 줄여주세요.'); } const scale=Math.min(1,1800/image.width,1600/image.height);source.width=Math.max(1,Math.round(image.width*scale));source.height=Math.max(1,Math.round(image.height*scale)); const ctx = source.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, source.width, source.height); ctx.drawImage(image, 0, 0, source.width,source.height); image.close(); grid = detectGrid(source); crop = null; $('imageTools').hidden = false; $('gridConfirmed').checked = false; clearImports(); drawImage(); $('ocrStatus').textContent = grid.xs.length > 1 && grid.ys.length > 1 ? '표 경계 후보를 찾았습니다. 선과 칸이 일치하는지 확인하세요.' : '표 선을 충분히 찾지 못했습니다. 표 영역을 드래그하고 균등 분할을 사용하세요.';
}
function readJobs() {
  const rows = grid.ys.length - 1, cols = grid.xs.length - 1; if (rows < 1 || cols < 1) throw Error('표 경계를 먼저 설정하세요.'); const num = id => Number($(id).value); const jobs = [];
  if ($('layout').value === 'list') {
    const first = num('firstRow') - 1; if (first < 0 || first >= rows) throw Error('첫 일정 행을 확인하세요.');
    const mapping = { date: num('dateCol') - 1, code: num('codeCol') - 1, start: num('startCol') - 1, end: num('endCol') - 1, next: num('nextCol') - 1 };
    for (const [field, c] of Object.entries(mapping)) if (c >= cols || c < -1 || !Number.isInteger(c) || (c < 0 && ['date', 'code'].includes(field))) throw Error(`${field} 열 번호를 확인하세요. 없는 시간 열은 0입니다.`);
    for (let r = first; r < rows; r++) { const cells = {}; for (const [field, c] of Object.entries(mapping)) if (c >= 0) cells[field] = { r, c }; jobs.push({ cells }); }
  } else {
    if (!$('continuous').checked) throw Error('첫 칸부터 날짜가 하루씩 이어지는지 확인하세요.'); const r = num('employeeRow') - 1, c = num('firstCol') - 1, n = num('matrixCount'), start = $('matrixStart').value; dayNumber(start); if (r < 0 || r >= rows || c < 0 || c + n > cols || n < 1 || n > 31 || ![r, c, n].every(Number.isInteger)) throw Error('직원 행, 시작 열, 날짜 수를 확인하세요.'); for (let i = 0; i < n; i++)jobs.push({ date: plusDays(start, i), cells: { code: { r, c: c + i } } });
  } if (jobs.reduce((n,j)=>n+Object.keys(j.cells).length,0)>120) throw Error('한 번에 120칸 이하로 나누거나 표준 CSV를 사용하세요.'); return jobs;
}
function setBusy(value,ocr=false) {
  busy=value; document.body.classList.toggle('working',value);
  for(const id of ['readImage','imageFile','autoGrid','rotate','uniformGrid','applyGrid','employee','month','place','save','demo','connect','assignOthers']) $(id).disabled=value||(id==='connect'&&!!backend);
  $('cancelOcr').hidden=!(value&&ocr); $('ocrProgress').hidden=!(value&&ocr);
  renderCalendar();
}
// Prevent other draft edits during async operations, including paste, rule and backup changes.
for(const event of ['click','change','input','submit','keydown','drop'])document.addEventListener(event,e=>{
 if(busy && e.target.closest?.('.schedule-studio') && !e.target.closest('#cancelOcr,#stdCancel')){e.preventDefault();e.stopImmediatePropagation();}
},true);
function download(name, text, type) { const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function validateBackup(p) {
  if (!p || p.schemaVersion !== 1 || !Array.isArray(p.shifts) || p.shifts.length > 40 || !p.days || typeof p.days !== 'object' || Array.isArray(p.days)) throw Error('지원하지 않는 백업 형식입니다.');
  const result = fresh(); const ids = new Set(); result.shifts = p.shifts.map(s => { if (!s || !/^[-a-zA-Z0-9_]{1,60}$/.test(s.id) || ids.has(s.id) || typeof s.name !== 'string' || s.name.length > 50 || !Array.isArray(s.aliases) || s.aliases.length > 50 || s.aliases.some(a => typeof a !== 'string' || a.length > 100)) throw Error('근무 유형 형식이 올바르지 않습니다.'); ids.add(s.id); const t = { id: s.id, name: s.name, aliases: s.aliases }; if (s.kind === 'off') t.kind = 'off'; else Object.assign(t, { start: s.start, end: s.end, nextDay: !!s.nextDay }); const err = validateDay(fromShift(t, '2026-01-01', 'validation')); if (err.length) throw Error(err[0]); return t; }); if (!result.shifts.some(s => s.id === 'off' && s.kind === 'off')) throw Error('휴무 유형이 없습니다.');
  if (Object.keys(p.days).length > 10000) throw Error('개별 일정이 너무 많습니다.'); for (const [date, row] of Object.entries(p.days)) { dayNumber(date); if (!row || row.date !== date) throw Error('일정 날짜가 일치하지 않습니다.'); const err = validateDay(row); if (err.length) throw Error(err[0]); result.days[date] = cleanRow(row); }
  result.rule = p.rule ? clone(p.rule) : null; const errs = validateRule(result.rule, result.shifts); if (errs.length) throw Error(errs[0]); result.revision = Number.isSafeInteger(p.revision) && p.revision >= 0 ? p.revision : 0; return result;
}
function safe(handler) { return async event => { try { await handler(event); } catch (e) { console.error(e); tell(e.message || '처리하지 못했습니다.'); } }; }
document.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => { if (busy) return; document.querySelectorAll('[data-tab]').forEach(b => { const active = b === button; b.setAttribute('aria-selected', active); $('pane-' + b.dataset.tab).hidden = !active; }); });
$('shifts').addEventListener('change', safe(event => { const input = event.target, field = input.dataset.sfield; if (!field) return; checkpoint(); const s = profile.shifts[Number(input.closest('[data-shift]').dataset.shift)]; s[field] = field === 'aliases' ? input.value.split(',').map(x => x.trim()).filter(Boolean) : input.type === 'checkbox' ? input.checked : input.value; $('shiftConfirmed').checked = false; refreshShiftOptions(); renderCalendar(); }));
$('addShift').onclick = () => { checkpoint(); profile.shifts.push({ id: 'shift_' + Date.now(), name: '새 근무', aliases: [], start: '09:00', end: '18:00', nextDay: false }); renderShifts(); renderCalendar(); $('shiftConfirmed').checked = false; };
$('ruleMode').onchange = toggleRule; $('ruleForever').onchange = () => $('ruleTo').disabled = $('ruleForever').checked;
$('sequenceButtons').onclick = e => { const b = e.target.closest('[data-seq-add]'); if (b && sequence.length < 62) { sequence.push(b.dataset.seqAdd); renderSequence(); } };
$('sequence').onclick = e => { const b = e.target.closest('[data-seq-remove]'); if (b) { sequence.splice(Number(b.dataset.seqRemove), 1); renderSequence(); } };
$('applyRule').onclick = safe(() => {
  if (!$('shiftConfirmed').checked) throw Error('근무시간 설정을 먼저 확인해 주세요.'); const r = { mode: $('ruleMode').value, from: $('ruleFrom').value, to: $('ruleForever').checked ? null : $('ruleTo').value, place: defaultPlace(), weekdays: Array.from($('weekdays').querySelectorAll(':checked'), x => Number(x.value)), shift: $('weeklyShift').value, other: $('weeklyOther').value, sequence: clone(sequence), anchor: $('cycleAnchor').value };
  if (!$('ruleForever').checked && !r.to) throw Error('종료일을 입력하거나 종료 없이 반복을 선택하세요.'); const errors = validateRule(r, profile.shifts); if (errors.length) throw Error(errors.join('\n'));
  if (profile.rule && !confirm('기존 반복 규칙을 바꿀까요? 개별 날짜 수정은 유지됩니다.')) return; checkpoint(); profile.rule = r; renderCalendar(); tell('반복 규칙을 미리보기에 적용했습니다. 아직 저장하지 않았습니다.');
});
$('removeRule').onclick = () => { if (profile.rule && confirm('반복 규칙을 해제할까요? 개별 일정은 유지합니다.')) { checkpoint(); profile.rule = null; renderRule(); renderCalendar(); } };
$('calendar').onclick = e => { const b = e.target.closest('[data-date]'); if (b && !busy) openDay(b.dataset.date); };
$('lookupDay').onclick = safe(async () => { if (!backend) return; const date = editingDate, employee = employeeId; const button = $('lookupDay'); button.disabled = true; $('lookupResult').textContent = '서버 일정 조회 중…'; try { const result = await backend.day(employee, date); if (editingDate !== date || employeeId !== employee || !$('dayDialog').open) return; const format = t => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)); $('lookupResult').textContent = result.state === 'work' ? `확정 근무 · ${placeName(result.workplace_id)} · ${format(result.scheduled_start_at)} ~ ${format(result.scheduled_end_at)} · 수정번호 ${result.revision}` : ({ off: '확정 휴무', unset: '날짜 미설정', no_profile: '확정된 일정 프로필 없음' })[result.state] || '일정을 확인할 수 없습니다.'; } catch (e) { $('lookupResult').textContent = '서버 확정 일정 조회 실패: ' + e.message; } finally { button.disabled = false; } });
$('closeDialog').onclick = () => $('dayDialog').close(); $('dayShift').onchange = () => { const s = profile.shifts.find(x => x.id === $('dayShift').value); if (s && s.kind !== 'off') { $('dayLabel').value = s.name; $('dayStart').value = s.start; $('dayEnd').value = s.end; $('dayNext').checked = s.nextDay; } toggleDay(); };
$('dayForm').onsubmit = e => { e.preventDefault(); const r = cleanRow({ date: editingDate, kind: $('dayShift').value === 'off' ? 'off' : 'work', label: $('dayLabel').value.trim(), start: $('dayStart').value, end: $('dayEnd').value, nextDay: $('dayNext').checked, place: $('dayPlace').value, memo: $('dayMemo').value.trim() }); const errors = validateDay(r); if (errors.length) { $('dayError').textContent = errors.join(' '); return; } checkpoint(); profile.days[editingDate] = r; renderCalendar(); $('dayDialog').close(); };
$('inheritDay').onclick = () => { checkpoint(); delete profile.days[editingDate]; renderCalendar(); $('dayDialog').close(); };
$('undo').onclick = () => { if (history.length) { profile = history.pop(); renderAll(); tell('직전 일정 변경을 되돌렸습니다.'); } };
$('month').onchange = safe(() => { const next = $('month').value; if (!next) { $('month').value = month; return; } monthDays(next); if (candidates.length && !confirm('가져온 후보를 비우고 조회 월을 바꿀까요?')) { $('month').value = month; return; } month = next; clearImports(); renderCalendar(); renderRule(); $('matrixStart').value = month + '-01'; });
$('employee').onchange = safe(async () => { const next = $('employee').value; if (!discardQuestion()) { $('employee').value = employeeId; return; } const old = employeeId; employeeId = next; setBusy(true); try { await loadProfile(); } catch (e) { employeeId = old; $('employee').value = old; throw e; } finally{setBusy(false);} });
$('place').onchange = () => { for (const c of candidates) { c.reviewed = false; if (c.kind === 'work') c.place = defaultPlace(); } renderCandidates(); };
$('save').onclick = safe(async () => {
  if (busy) return; if(backend)throw Error('운영 배정은 직원·근무지 추가 배정에서 확인 후 저장하세요.'); const errors = profileErrors(profile, month); if (errors.length) throw Error(errors.join('\n')); validateBackup(profile);
  if (!confirm(`${employees.find(x => x.id === employeeId)?.name}의 일정과 반복 규칙을 ${backend ? '서버에' : '현재 브라우저에'} 확정 저장할까요?\n실제 출퇴근 기록은 변경하지 않습니다.`)) return;
  const next = clone(profile); if (backend) { setBusy(true); try { next.revision = await backend.save(employeeId, next, baseline.revision); } finally { setBusy(false); } } else { const saved = storageRead(); if (saved.revision !== baseline.revision) throw Error('다른 탭에서 변경되었습니다. 백업을 내보낸 뒤 다시 열어주세요.'); next.revision = baseline.revision + 1; localStorage.setItem(key(), JSON.stringify(next)); }
  profile = next; baseline = clone(next); history = []; renderCalendar(); tell(backend ? '서버에 일정 초안을 확정 저장했습니다. 운영 전환 여부는 배정 화면에서 확인하세요.' : '이 브라우저에 저장했습니다. 다른 기기로 옮기려면 백업을 내보내세요.');
});
$('exportCsv').onclick = () => download(`schedule-${month}.csv`, csvExport(profile, month), 'text/csv;charset=utf-8');
$('exportJson').onclick = () => download(`schedule-backup-${employeeId}.json`, JSON.stringify({ employeeId, employeeName: employees.find(x => x.id === employeeId)?.name, profile }, null, 2), 'application/json');
$('importJson').onchange = safe(async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; if (file.size > 5 * 1024 * 1024) throw Error('백업은 5MB 이하로 선택하세요.'); const data = JSON.parse(await file.text()), p = validateBackup(data.profile || data); if (!confirm(`이 백업을 현재 직원에게 적용할까요?\n백업 직원: ${data.employeeName || '표시 없음'}\n현재 직원: ${employees.find(x => x.id === employeeId)?.name}\n아직 저장하지 않습니다.`)) return; checkpoint(); p.revision = baseline.revision; profile = p; clearImports(); renderAll(); });
$('readPaste').onclick = safe(() => { if ($('pasteText').value.length>100000) throw Error('표가 너무 큽니다.'); if (!$('pasteText').value.trim()) throw Error('표를 붙여넣으세요.'); const data = parseDelimited($('pasteText').value); if ($('hasHeader').checked) data.shift(); if (data.length > 62) throw Error('한 번에 62행 이하로 나누어 가져오세요.'); const map = { date: 'pasteDate', code: 'pasteCode', start: 'pasteStart', end: 'pasteEnd', next: 'pasteNext' }; newCandidates(data.map(row => ({ raw: Object.fromEntries(Object.entries(map).map(([key, id]) => [key, row[Number($(id).value) - 1] || ''])) }))); });
$('candidateFilter').onchange = renderCandidates;
$('candidates').onchange = e => { const tr = e.target.closest('[data-candidate]'); if (!tr) return; const c = candidates[Number(tr.dataset.candidate)], field = e.target.dataset.cfield; if (field === 'shift') { if (e.target.value === 'original') { const old = candidate(c.raw, month, profile.shifts, defaultPlace()); Object.assign(c, old, { selected: c.selected }); } else if (e.target.value === 'custom') { c.kind = 'work'; c.place = defaultPlace(); c.label = c.label || '근무'; c.reviewed = false; } else applyChosenShift(c, e.target.value); } else if (field === 'selected' || field === 'reviewed') c[field] = e.target.checked; else if (['date', 'start', 'end', 'nextDay', 'label'].includes(field)) { c[field] = field === 'nextDay' ? e.target.checked : e.target.value; if (field !== 'date' && c.kind === 'unknown') { c.kind = 'work'; c.place = defaultPlace(); c.label = c.label || '근무'; } c.reviewed = false; } renderCandidates(); };
$('candidates').onclick = e => { const tr = e.target.closest('[data-candidate]'), b = e.target.closest('button'); if (!tr || !b) return; const c = candidates[Number(tr.dataset.candidate)]; if (b.dataset.source !== undefined) { showSource(Number(b.dataset.source)); return; } if (b.dataset.suggest) { applyChosenShift(c, b.dataset.suggest); } else if (b.dataset.suggestDate) { c.date = b.dataset.suggestDate; c.reviewed = false; } else if (b.dataset.altField) { const field = b.dataset.altField, value = b.dataset.altValue; if (field === 'date') { c.date = candidate({ date: value }, month, profile.shifts, defaultPlace()).date; } else if (field === 'code') { const shift = matchShift(value, profile.shifts); if (shift) { if (shift.kind === 'off') { if (c.start || c.end) { c.notes.push('휴무와 시간이 충돌합니다. 직접 근무 또는 휴무를 선택하세요.'); } else applyChosenShift(c, shift.id); } else { c.label = shift.name; c.kind = 'work'; c.place = defaultPlace(); if (!String(c.raw.start || '').trim() && !String(c.raw.end || '').trim()) applyChosenShift(c, shift.id); } } } else if (field === 'start' || field === 'end') { const parsed = candidate({ date: c.date, code: c.raw.code, start: field === 'start' ? value : c.start, end: field === 'end' ? value : c.end }, month, profile.shifts, defaultPlace()); c[field] = parsed[field]; if (c.kind !== 'off') { c.kind = 'work'; c.place = defaultPlace(); c.label = c.label || '근무'; } } c.reviewed = false; c.notes.push('대체 인식 후보를 선택했습니다. 원본을 확인하세요.'); } else return; renderCandidates(); };
$('aliasFix').onchange = e => { const index = e.target.dataset.aliasIndex; if (index === undefined || !e.target.value) return; const code = $('aliasFix')._codes[Number(index)], id = e.target.value; for (const c of candidates.filter(x => x.raw.code === code)) applyChosenShift(c, id); if (confirm(`「${code}」를 다음에도 같은 근무로 인식하도록 등록할까요?`)) { checkpoint(); const s = profile.shifts.find(x => x.id === id); if (!s.aliases.includes(code)) s.aliases.push(code); renderShifts(); renderCalendar(); } renderCandidates(); };
$('reviewAll').onclick = () => { const valid = candidates.filter(c => c.selected && !candidateErrors(c).length); if (valid.length && confirm(`선택된 유효한 ${valid.length}행을 원본과 대조했나요? 읽힌 시간이 맞는지도 확인해 주세요.`)) { valid.forEach(c => c.reviewed = true); renderCandidates(); } };
$('excludeInvalid').onclick = () => { const indices = candidates.map((c, i) => candidateErrors(c).length ? i : -1).filter(i => i >= 0); indices.forEach(i => candidates[i].selected = false); renderCandidates(); };
$('applyCandidates').onclick = safe(() => {
  const selected = candidates.filter(c => c.selected); if (!selected.length) throw Error('적용할 행을 선택하세요.'); if (selected.some(c => candidateErrors(c).length || !c.reviewed)) throw Error('선택한 행의 오류를 해결하고 원본 확인을 완료하세요.');
  if (!confirm(`${selected.length}일의 미리보기를 변경할까요?\n현재 직원: ${employees.find(x => x.id === employeeId)?.name}\n다른 날짜는 유지하며 아직 서버에 저장하지 않습니다.`)) return;
  checkpoint(); for (const c of selected) profile.days[c.date] = cleanRow({ ...c, memo: effectiveDay(profile, c.date)?.memo || '' }); renderCalendar(); clearImports(); tell('달력에 적용했습니다. 날짜를 눌러 수정한 뒤 확정 저장하세요.');
});
$('imageFile').onchange = safe(e => loadImage(e.target.files[0]));
$('dropzone').ondragover = e => e.preventDefault(); $('dropzone').ondrop = safe(e => { e.preventDefault(); return loadImage(e.dataTransfer.files[0]); });
$('autoGrid').onclick = () => { grid = detectGrid(source); crop = null; $('gridConfirmed').checked = false; drawImage(); };
$('rotate').onclick = () => { const rotated = document.createElement('canvas'); rotated.width = source.height; rotated.height = source.width; const ctx = rotated.getContext('2d'); ctx.translate(rotated.width, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(source, 0, 0); source = rotated; grid = detectGrid(source); crop = null; $('gridConfirmed').checked = false; clearImports(); drawImage(); };
let dragStart = null;
$('sourceCanvas').onpointerdown = e => { if (busy) return; dragStart = imagePoint(e); e.currentTarget.setPointerCapture(e.pointerId); };
$('sourceCanvas').onpointermove = e => { if (!dragStart) return; const p = imagePoint(e); crop = { left: Math.round(Math.min(p.x, dragStart.x)), top: Math.round(Math.min(p.y, dragStart.y)), right: Math.round(Math.max(p.x, dragStart.x)), bottom: Math.round(Math.max(p.y, dragStart.y)) }; drawImage(); };
$('sourceCanvas').onpointerup = () => { dragStart = null; $('gridConfirmed').checked = false; }; $('sourceCanvas').onpointercancel = () => dragStart = null;
$('uniformGrid').onclick = safe(() => { const r = Number($('gridRows').value), c = Number($('gridCols').value); if (!Number.isInteger(r) || !Number.isInteger(c) || r < 1 || r > 100 || c < 1 || c > 64) throw Error('행은 1~100, 열은 1~64로 입력하세요.'); const b = crop || { left: grid.xs[0] ?? 0, right: grid.xs.at(-1) ?? source.width, top: grid.ys[0] ?? 0, bottom: grid.ys.at(-1) ?? source.height }; if ((b.right - b.left) / c < 10 || (b.bottom - b.top) / r < 10) throw Error('칸 크기가 너무 작습니다. 표 영역과 행·열 수를 확인하세요.'); grid = { xs: Array.from({ length: c + 1 }, (_, i) => Math.round(b.left + (b.right - b.left) * i / c)), ys: Array.from({ length: r + 1 }, (_, i) => Math.round(b.top + (b.bottom - b.top) * i / r)) }; crop = null; $('gridConfirmed').checked = false; drawImage(); });
$('applyGrid').onclick = safe(() => { const read = (id, max) => { const a = $(id).value.split(',').map(x => Number(x.trim())); if (a.length < 2 || a.length > 101 || a.some((x, i) => !Number.isFinite(x) || x < 0 || x > max || (i > 0 && x - a[i - 1] < 10))) throw Error('경계는 이미지 범위 안에서 10픽셀 이상 간격의 오름차순이어야 합니다.'); return a; }; grid = { xs: read('gridXs', source.width), ys: read('gridYs', source.height) }; crop = null; $('gridConfirmed').checked = false; drawImage(); });
$('layout').onchange = () => { const matrix = $('layout').value === 'matrix'; $('listMap').hidden = matrix; $('matrixMap').hidden = !matrix; $('gridConfirmed').checked = false; };
$('imageTools').addEventListener('change', e => { if (e.target.id !== 'gridConfirmed') $('gridConfirmed').checked = false; });
$('readImage').onclick = safe(async () => { if (!$('gridConfirmed').checked) throw Error('표 경계와 위치 확인란을 체크하세요.'); const jobs = readJobs(); clearImports(); abort = new AbortController(); setBusy(true,true); $('ocrProgress').value = 0; $('ocrStatus').textContent = '인식기를 준비하고 있습니다. 첫 실행은 시간이 걸릴 수 있습니다.'; try { const items = await readCells(source, grid, jobs, (done, total) => { $('ocrProgress').value = done / total * 100; $('ocrStatus').textContent = `${done}/${total}행 인식 중`; }, abort.signal, profile.shifts, month); newCandidates(items); $('ocrStatus').textContent = '인식 완료. 원본 칸과 후보를 확인하세요.'; } catch (e) { $('ocrStatus').textContent = abort.signal.aborted ? '인식을 취소했습니다.' : '인식 실패: ' + e.message; if (!abort.signal.aborted) throw e; } finally { await stopReader(); setBusy(false); } });
$('cancelOcr').onclick = () => { abort?.abort(); $('ocrStatus').textContent = '인식을 취소하는 중입니다.'; };
$('demo').onclick = () => { if (!discardQuestion()) return; if (backend) { tell('운영 연결 중에는 테스트 데이터를 넣지 않습니다. 새 탭에서 로컬 모드로 열어주세요.'); return; } checkpoint(); profile = fresh(); month = '2026-12'; $('month').value = month; profile.rule = { mode: 'cycle', from: '2026-12-01', to: null, anchor: '2026-12-01', sequence: ['day', 'day', 'night', 'off', 'off'], place: defaultPlace(), weekdays: [], shift: 'day', other: 'off' }; profile.days['2026-12-12'] = fromShift(profile.shifts.find(s => s.id === 'off'), '2026-12-12', ''); clearImports(); renderAll(); tell('가상 교대 일정입니다. 날짜를 눌러 수정하거나 입력 방식을 바꿔보세요.'); };
$('connect').onclick = safe(async () => {
  if (busy||backend||!discardQuestion()) return; setBusy(true); try { const { connect } = await import('./supabase-adapter.js'); const client = await connect(); const [users, workplaces] = await Promise.all([client.employees(), client.places()]); if (!users.length || !workplaces.length) throw Error('활성 직원 또는 근무지가 없습니다.'); const first = await client.load(users[0].id); backend = client; employees = users; places = workplaces; employeeId = employees[0].id; profile = first; baseline = clone(first); history = []; clearImports(); syncPeople(); renderAll(); $('modeBadge').textContent = '관리자 서버 연결'; $('connect').textContent = '운영 연결됨'; $('connect').disabled = true; $('connect').dataset.connected='true'; $('assignOthers').hidden=false; $('save').hidden=true; $('storageNote').textContent = '운영 연결에서는 달력이 미리보기입니다. 직원·근무지 추가 배정에서 기존 시간대를 확인하고 저장하세요. 개별 날짜 수정은 출퇴근 시간 관리에서 가능합니다.'; } finally {setBusy(false);}
});
$('assignOthers').onclick=safe(async()=>{
 if(!backend)throw Error('운영 계정을 먼저 연결하세요.');
 if(profileErrors(profile,month).length)throw Error('달력의 오류를 먼저 해결하세요.');
 const {openScheduleAssignment}=await import('../../public/js/admin-work-schedules.js?v=58');
 await openScheduleAssignment({profile:clone(profile),month,selectedPlace:defaultPlace(),onDone:async(ids)=>{
   if(ids.map(String).includes(String(employeeId)))await loadProfile();
   tell('대상 직원의 새 일정이 저장되었습니다. 출퇴근 시간 관리에서도 확인할 수 있습니다.');
 }});
});
window.addEventListener('beforeunload', e => { if (dirty() || busy) { e.preventDefault(); e.returnValue = ''; } });
$('month').value = month; $('matrixStart').value = month + '-01'; syncPeople(); loadProfile().catch(e => { tell(e.message); renderAll(); });

// 표준 양식은 근무 유형만 먼저 검토, 이후 반복 규칙/날짜/직원 배정은 별도 확인.
import('./document-panel.js?v=58').then(({mountDocumentPanel})=>mountDocumentPanel({
 isBusy:()=>busy, setBusy:value=>setBusy(value),
 employeeKey:()=>String(employeeId), employeeName:()=>employees.find(x=>String(x.id)===String(employeeId))?.name||'선택 직원',
 addShifts:rows=>{
  if(busy)throw Error('일정 처리 중입니다.');
  const staged=[], ids=[];
  for(const r of rows){
   if(r.kind==='off'){ids.push('off');continue;}
   const shift={id:'doc_'+Date.now()+'_'+staged.length,name:r.name.trim(),aliases:[],start:r.start,end:r.end,nextDay:!!r.nextDay};
   const errs=validateDay(fromShift(shift,'2026-01-01',defaultPlace()));if(errs.length)throw Error(shift.name+': '+errs.join(' / '));
   const sameTime=x=>x.kind!=='off'&&x.start===shift.start&&x.end===shift.end&&!!x.nextDay===shift.nextDay;
   let pool=[...profile.shifts,...staged];
   let same=pool.find(x=>x.name===shift.name&&sameTime(x));
   if(same){ids.push(same.id);continue;}
   if(pool.some(x=>x.name===shift.name))shift.name=(r.role? r.role+' · ':'')+shift.name+' '+r.start+'–'+(r.nextDay?'익일 ':'')+r.end;
   shift.name=shift.name.slice(0,50);
   let fallback=shift.name;
   for(let i=2;pool.some(x=>x.name===shift.name&&!sameTime(x));i++)shift.name=fallback.slice(0,45)+' '+i;
   same=pool.find(x=>x.name===shift.name&&sameTime(x));
   if(same){ids.push(same.id);continue;}
   staged.push(shift);ids.push(shift.id);
  }
  if(profile.shifts.length+staged.length>40)throw Error('근무 유형은 최대 40개입니다.');
  if(!confirm('선택한 '+rows.length+'행을 현재 직원의 근무 유형으로 준비할까요? 기존 시간대·출퇴근 기록은 변경하지 않습니다.'))return null;
  if(staged.length){checkpoint();profile.shifts.push(...staged);renderShifts();renderCalendar();$('shiftConfirmed').checked=false;}
  return {message:'새 유형 '+staged.length+'개 · 기존 유형 '+(ids.length-staged.length)+'개 연결. 반복 규칙을 직접 확인하세요.',ids};
 },
 prepareRule:(ids,mode)=>{
  if(busy||!ids.length||ids.some(id=>!profile.shifts.some(s=>s.id===id)))throw Error('현재 직원에서 근무 유형을 먼저 추가하세요.');
  if(mode==='weekly'&&(ids.length!==1||ids[0]==='off'))throw Error('고정 요일은 근무 유형 하나만 선택하세요.');
  if(mode==='cycle'&&ids.length>62)throw Error('교대 순서는 62일 이하로 구성하세요.');
  document.querySelector('[data-tab="rule"]').click();$('ruleMode').value=mode;toggleRule();
  $('ruleFrom').value=month+'-01';$('ruleTo').value=monthDays(month).at(-1);$('ruleForever').checked=false;$('ruleTo').disabled=false;$('cycleAnchor').value=month+'-01';
  if(mode==='weekly')$('weeklyShift').value=ids[0];
  else{sequence=ids.slice();renderSequence();}
  $('shiftConfirmed').checked=false;$('pane-rule').scrollIntoView({block:'start',behavior:'smooth'});
 }
})).catch(error=>{console.error('표준 문서 초기화 실패',error);tell('표준 문서 읽기 기능을 불러오지 못했습니다. 파일 업데이트를 확인하세요.');});
