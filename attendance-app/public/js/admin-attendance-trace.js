import supabase from "./supabase.js";
import { requireAdmin } from "./adminAuth.js";

const $ = id => document.getElementById(id);
const labels = { button_confirmed: "버튼 확인", gps_ok: "위치 확인 성공", gps_failed: "위치 확인 실패", rpc_received: "서버 요청 수신", rpc_success: "서버 처리 성공", rpc_failed: "서버 처리 실패", rpc_unverified: "저장 확인 불가", verify_ok: "앱 재조회 일치", verify_failed: "앱 재조회 불일치/실패", response_unknown: "응답 확인 필요", db_insert: "DB 생성", db_update: "DB 수정", db_delete: "DB 삭제" };
const sources = { client_report: "직원 앱 보고", server_rpc: "서버 RPC", employee_rpc: "출퇴근 서버 처리", admin: "활성 관리자", auto_close: "자동 퇴근", unknown_db: "DB · 처리 주체 미확인" };
const actions = { check_in: "출근", check_out: "퇴근", db: "DB 변경" };
const bad = new Set(["gps_failed", "rpc_failed", "rpc_unverified", "verify_failed", "response_unknown", "db_delete"]);
const good = new Set(["gps_ok", "rpc_success", "verify_ok", "db_insert"]);
const pretty = t => t ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "medium", hourCycle: "h23" }).format(new Date(t)) : "—";
const dateKst = d => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

let cursor = null, loading = false, filters = null, loaded = 0;

function cell(tr, value) { const td = document.createElement("td"); td.textContent = value ?? "—"; tr.append(td); return td; }
function detail(row) {
    const box = $("traceDetail"); box.replaceChildren(); const dl = document.createElement("dl");
    for (const [a, b] of [["로그 번호", row.id], ["발생 시간", pretty(row.occurred_at)], ["직원", row.employee_name || row.employee_id], ["관리자", row.admin_name || "확인되지 않음"], ["출처", sources[row.source] || row.source], ["출근 기록 ID", row.attendance_id], ["시도 ID", row.request_id], ["결과 코드", row.result_code]]) { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = a; dd.textContent = b ?? "—"; dl.append(dt, dd); } box.append(dl);
    if (row.request_id) { const b = document.createElement("button"); b.textContent = "이 시도의 전체 기록 보기"; b.onclick = () => { $("traceRequest").value = row.request_id; $("traceEvent").value = ""; $("traceName").value = ""; $("traceDialog").close(); load(true); }; box.append(b); }
    for (const [title, data] of [["변경 전", row.before_data], ["변경 후", row.after_data]]) { if (!data) continue; const h = document.createElement("h3"), p = document.createElement("pre"); h.textContent = title; p.textContent = JSON.stringify(data, null, 2); box.append(h, p); }
    $("traceDialog").showModal();
}

function render(row) { const tr = document.createElement("tr"); cell(tr, pretty(row.occurred_at)); cell(tr, row.employee_name || "삭제/미확인 직원"); cell(tr, actions[row.action] || row.action); const event = cell(tr, ""); const badge = document.createElement("span"); badge.className = "trace-tag" + (bad.has(row.event_type) ? " bad" : good.has(row.event_type) ? " good" : ""); badge.textContent = labels[row.event_type] || row.event_type; event.append(badge); cell(tr, sources[row.source] || row.source); cell(tr, row.result_code || "—"); const d = cell(tr, ""), button = document.createElement("button"); button.textContent = "보기"; button.onclick = () => detail(row); d.append(button); $("traceRows").append(tr); }

async function load(reset) {
    if (loading) return;
    if (reset) { filters = { p_from: $("traceFrom").value, p_to: $("traceTo").value, p_name: $("traceName").value.trim() || null, p_event: $("traceEvent").value || null, p_request_id: $("traceRequest").value.trim() || null }; cursor = null; loaded = 0; $("traceRows").replaceChildren(); $("traceMore").hidden = true; }
    if (!filters) return; loading = true; $("traceMore").disabled = true; $("traceStatus").textContent = "조회 중…";
    try {
        const { data, error } = await supabase.rpc("admin_attendance_trace_list", { ...filters, p_before_id: cursor, p_limit: 50 }); if (error) throw error; if (!Array.isArray(data)) throw Error("INVALID_TRACE_RESPONSE");
        for (const row of data) render(row); loaded += data.length; if (data.length) cursor = data.at(-1).id; $("traceMore").hidden = data.length < 50; $("traceStatus").textContent = loaded ? String(loaded) + "건 조회됨" : "조건에 해당하는 기록이 없습니다.";
    } catch (error) { $("traceStatus").textContent = error?.code === "PGRST202" ? "기록 추적 SQL이 아직 설치되지 않았습니다." : "기록 조회에 실패했습니다. 날짜 범위(최대 31일)와 관리자 권한을 확인해 주세요."; }
    finally { loading = false; $("traceMore").disabled = false; }
}

$("traceClose").onclick = () => $("traceDialog").close();
(async () => { const admin = await requireAdmin(); if (!admin) return; const now = new Date(); $("traceFrom").value = dateKst(now); $("traceTo").value = dateKst(now); $("traceFilters").onsubmit = e => { e.preventDefault(); load(true); }; $("traceMore").onclick = () => load(false); await load(true); })().catch(() => $("traceStatus").textContent = "관리자 인증을 확인하지 못했습니다.");
