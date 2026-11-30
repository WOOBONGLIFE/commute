import supabase from "./supabase.js";
import { requireAdmin } from "./adminAuth.js";
import { showNoticePopup, } from "./notice-popup.js";

const $ = (id) => document.getElementById(id);

const screen =
  document.querySelector("[data-notice-screen]")
    ?.dataset.noticeScreen;

const columns = `
  id,
  title,
  content,
  category,
  target,
  status,
  important,
  views,
  published_at,
  created_at,
  updated_at,
  popup_start_date,
  popup_end_date
`;

let notices = [];
let activeStatus = "all";
let page = 1;
let selectedIds = new Set();
let deleting = false;

let editingId =
  new URLSearchParams(location.search).get("id");

let existingNotice = null;
let editorReady = false;
let saving = false;
let savedSnapshot = "";

let appliedFilters = {
  field: "both",
  keyword: "",
  category: "all",
  target: "all",
  start: "",
  end: "",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setMessage(message = "", isError = false) {
  $("noticeMessage").textContent = message;
  $("noticeMessage").dataset.error = String(isError);
}

function dateKey(value) {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const get = (type) =>
    parts.find((part) => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function formatDate(value) {
  return dateKey(value).replaceAll("-", ".") || "—";
}

function stateClass(status) {
  if (status === "게시중") return "nt-state-published";
  if (status === "예약") return "nt-state-scheduled";
  if (status === "게시종료") return "nt-state-ended";
  return "";
}

function stateLabel(status) {
  if (status === "게시중") return "게시 중";
  if (status === "게시종료") return "게시 종료";
  return status || "상태 없음";
}

function editUrl(id) {
  return `admin-notice-write.html?id=${encodeURIComponent(id)}`;
}

function addOption(select, value) {
  if (!value) return;

  const exists = [...select.options].some(
    (option) => option.value === value
  );

  if (!exists) {
    select.add(new Option(value, value));
  }
}

function showPreview(notice) {
  void showNoticePopup(notice);
}

function bindPreview() {}

/* 공지 목록 */

async function loadNotices() {
  // 기본 조회 개수 제한으로 목록이 누락되지 않도록 나누어 조회합니다.
  const result = [];
  const batchSize = 500;

  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await supabase
      .from("notices")
      .select(columns)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (error) throw error;

    const rows = data || [];
    result.push(...rows);

    if (rows.length < batchSize) break;
  }

  notices = result.sort((a, b) => {
    const importantDifference =
      Number(Boolean(b.important)) -
      Number(Boolean(a.important));

    return importantDifference ||
      String(b.created_at || "")
        .localeCompare(String(a.created_at || ""));
  });

  const existingIds = new Set(
    notices.map((notice) => String(notice.id))
  );

  selectedIds = new Set(
    [...selectedIds].filter((id) => existingIds.has(id))
  );

  const oldTarget = $("noticeTargetFilter").value;
  const oldCategory = $("noticeCategoryFilter").value;

  $("noticeTargetFilter").replaceChildren(
    new Option("전체 게시 대상", "all")
  );

  [...new Set(notices.map((notice) => notice.target).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ko"))
    .forEach((target) => {
      addOption($("noticeTargetFilter"), target);
    });

  notices.forEach((notice) => {
    addOption($("noticeCategoryFilter"), notice.category);
  });

  addOption($("noticeTargetFilter"), oldTarget === "all" ? "" : oldTarget);
  $("noticeTargetFilter").value = oldTarget;
  $("noticeCategoryFilter").value = oldCategory;

  updateSummary();
  renderList();
}

function countStatus(status) {
  return status === "all"
    ? notices.length
    : notices.filter((notice) => notice.status === status).length;
}

function updateSummary() {
  $("totalNoticeCount").textContent = notices.length;
  $("publishedNoticeCount").textContent = countStatus("게시중");
  $("scheduledNoticeCount").textContent = countStatus("예약");
  $("draftNoticeCount").textContent = countStatus("임시저장");
  $("draftShortcutCount").textContent = countStatus("임시저장");

  document.querySelectorAll("[data-count]").forEach((span) => {
    span.textContent = countStatus(span.dataset.count);
  });
}

function filteredNotices() {
  const f = appliedFilters;

  return notices.filter((notice) => {
    const title = String(notice.title || "").toLowerCase();
    const content = String(notice.content || "").toLowerCase();

    const searchText =
      f.field === "title"
        ? title
        : f.field === "content"
          ? content
          : `${title} ${content}`;

    const created = dateKey(notice.created_at);

    return (
      (activeStatus === "all" || notice.status === activeStatus) &&
      (!f.keyword || searchText.includes(f.keyword)) &&
      (f.category === "all" || notice.category === f.category) &&
      (f.target === "all" || notice.target === f.target) &&
      (!f.start || (created && created >= f.start)) &&
      (!f.end || (created && created <= f.end))
    );
  });
}

function pageSize() {
  return Number($("noticePageSize").value) || 10;
}

function currentPageRows() {
  const rows = filteredNotices();
  const start = (page - 1) * pageSize();
  return rows.slice(start, start + pageSize());
}

function renderList() {
  const rows = filteredNotices();
  const size = pageSize();
  const totalPages = Math.max(1, Math.ceil(rows.length / size));

  page = Math.min(Math.max(1, page), totalPages);

  const offset = (page - 1) * size;
  const visibleRows = rows.slice(offset, offset + size);

  $("noticeResultCount").textContent = `총 ${rows.length}건`;

  $("noticeTableBody").innerHTML = visibleRows.length
    ? visibleRows.map((notice, index) => {
        const id = escapeHtml(notice.id);
        const checked = selectedIds.has(String(notice.id));
        const number = rows.length - offset - index;

        return `
          <tr class="${notice.important ? "nt-important-row" : ""}">
            <td>
              <input
                type="checkbox"
                data-select-notice="${id}"
                aria-label="${escapeHtml(notice.title)} 선택"
                ${checked ? "checked" : ""}
              />
            </td>
            <td>${number}</td>
            <td>
              <div class="nt-title-cell">
                <button
                  type="button"
                  class="nt-title-link"
                  data-view-notice="${id}"
                >${escapeHtml(notice.title)}</button>
                ${
                  notice.important
                    ? '<span class="nt-badge">중요</span>'
                    : ""
                }
              </div>
            </td>
            <td>${escapeHtml(notice.category || "—")}</td>
            <td>${escapeHtml(notice.target || "—")}</td>
            <td>
              <span class="nt-state ${stateClass(notice.status)}">
                ${escapeHtml(stateLabel(notice.status))}
              </span>
            </td>
            <td>${formatDate(notice.created_at)}</td>
            <td>${Number(notice.views) || 0}</td>
            <td>
              <div class="nt-row-actions">
                <button
                  type="button"
                  class="nt-button"
                  data-view-notice="${id}"
                >상세</button>
                <a
                  class="nt-button"
                  href="${escapeHtml(editUrl(notice.id))}"
                >${notice.status === "임시저장" ? "이어서 작성" : "수정"}</a>
                <button
                  type="button"
                  class="nt-button nt-danger"
                  data-delete-notice="${id}"
                >삭제</button>
              </div>
            </td>
          </tr>
        `;
      }).join("")
    : `
      <tr>
        <td colspan="9" class="nt-empty">
          조건에 맞는 공지사항이 없습니다.
        </td>
      </tr>
    `;

  renderPagination(totalPages);

  $("noticePageInfo").textContent = rows.length
    ? `${rows.length}건 중 ${offset + 1}–${offset + visibleRows.length}건 표시`
    : "0건";

  updateSelection();
}

function renderPagination(totalPages) {
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);

  let html = `
    <button type="button" data-page="${page - 1}"
      ${page === 1 ? "disabled" : ""}>‹ 이전</button>
  `;

  for (let number = start; number <= end; number += 1) {
    html += `
      <button
        type="button"
        data-page="${number}"
        ${number === page ? 'aria-current="page"' : ""}
      >${number}</button>
    `;
  }

  html += `
    <button type="button" data-page="${page + 1}"
      ${page === totalPages ? "disabled" : ""}>다음 ›</button>
  `;

  $("noticePagination").innerHTML = html;
}

function updateSelection() {
  const visible = currentPageRows();

  const selectedVisible = visible.filter((notice) =>
    selectedIds.has(String(notice.id))
  ).length;

  $("selectPageCheck").checked =
    visible.length > 0 && selectedVisible === visible.length;

  $("selectPageCheck").indeterminate =
    selectedVisible > 0 && selectedVisible < visible.length;

  $("selectPageCheck").disabled = visible.length === 0 || deleting;

  $("selectedNoticeCount").textContent =
    `${selectedIds.size}건 선택`;

  $("deleteSelectedBtn").disabled =
    selectedIds.size === 0 || deleting;
}

function selectStatus(status) {
  activeStatus = status;
  page = 1;
  selectedIds.clear();

  document.querySelectorAll("[data-status]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.status === status)
    );
  });

  renderList();
}

function applyFilters() {
  const start = $("noticeStartDate").value;
  const end = $("noticeEndDate").value;

  if (start && end && start > end) {
    alert("시작일은 종료일보다 늦을 수 없습니다.");
    return;
  }

  appliedFilters = {
    field: $("noticeSearchField").value,
    keyword: $("noticeSearchInput").value.trim().toLowerCase(),
    category: $("noticeCategoryFilter").value,
    target: $("noticeTargetFilter").value,
    start,
    end,
  };

  page = 1;
  selectedIds.clear();
  renderList();
}

async function deleteNotices(ids) {
  if (deleting || !ids.length) return;

  if (!confirm(
    `선택한 공지 ${ids.length}건을 삭제하시겠습니까?\n삭제한 공지는 앱에서도 사라집니다.`
  )) return;

  deleting = true;
  updateSelection();

  try {
    const { data, error } = await supabase
      .from("notices")
      .delete()
      .in("id", ids)
      .select("id");

    if (error) throw error;

    const deletedCount = data?.length || 0;

    if (deletedCount !== ids.length) {
      setMessage(
        `${deletedCount}건이 삭제되었습니다. 나머지는 삭제 권한 또는 이미 삭제된 항목인지 확인해 주세요.`,
        true
      );
    } else {
      setMessage(`${deletedCount}건의 공지를 삭제했습니다.`);
    }

    selectedIds.clear();
    await loadNotices();
  } catch (error) {
    console.error(error);
    setMessage(`삭제 처리에 실패했습니다. ${error.message || ""}`, true);
  } finally {
    deleting = false;
    updateSelection();
  }
}

function bindList() {
  $("noticeFilterForm").addEventListener("submit", (event) => {
    event.preventDefault();
    applyFilters();
  });

  $("resetFiltersBtn").addEventListener("click", () => {
    $("noticeFilterForm").reset();
    applyFilters();
    selectStatus("all");
  });

  document.querySelectorAll("[data-status]").forEach((button) => {
    button.addEventListener("click", () => {
      selectStatus(button.dataset.status);
    });
  });

  $("showDraftsBtn").addEventListener("click", () => {
    $("noticeFilterForm").reset();
    applyFilters();
    selectStatus("임시저장");
  });

  $("noticePageSize").addEventListener("change", () => {
    page = 1;
    selectedIds.clear();
    renderList();
  });

  $("noticePagination").addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;

    page = Number(button.dataset.page);
    renderList();
  });

  $("selectPageCheck").addEventListener("change", (event) => {
    currentPageRows().forEach((notice) => {
      const id = String(notice.id);

      if (event.target.checked) selectedIds.add(id);
      else selectedIds.delete(id);
    });

    renderList();
  });

  $("noticeTableBody").addEventListener("change", (event) => {
    const input = event.target.closest("[data-select-notice]");
    if (!input) return;

    const id = input.dataset.selectNotice;

    if (input.checked) selectedIds.add(id);
    else selectedIds.delete(id);

    updateSelection();
  });

  $("noticeTableBody").addEventListener("click", (event) => {
    const viewButton = event.target.closest("[data-view-notice]");
    const deleteButton = event.target.closest("[data-delete-notice]");

    if (viewButton) {
      const notice = notices.find(
        (item) => String(item.id) === viewButton.dataset.viewNotice
      );

      if (notice) showPreview(notice);
    }

    if (deleteButton) {
      deleteNotices([deleteButton.dataset.deleteNotice]);
    }
  });

  $("deleteSelectedBtn").addEventListener("click", () => {
    deleteNotices([...selectedIds]);
  });
}

/* 공지 작성·수정 */

function readEditor() {
  return {
    title: $("noticeTitleInput").value.trim(),
    content: $("noticeContentInput").value.trim(),
    category: $("noticeCategoryInput").value,
    target: $("noticeTargetInput").value,
    status: $("noticeStatusInput").value,
    important: $("noticeImportantInput").checked,

    popup_start_date:
      $("noticePopupStartInput").value || null,

    popup_end_date:
      $("noticePopupEndInput").value || null,
  };
}

function snapshot() {
  return JSON.stringify(readEditor());
}

function updateEditorReview() {
  const notice = readEditor();

  $("noticePopupSettings").hidden =
    !notice.important;

  $("noticePopupEndInput").min =
    notice.popup_start_date || "";

  // 임시저장은 기간 입력 전에도 가능합니다.
  // 게시할 때의 필수 검사는 saveEditor에서 처리합니다.
  $("noticePopupStartInput").required = false;
  $("noticePopupEndInput").required = false;

  $("reviewTarget").textContent = notice.target;
  $("reviewStatus").textContent = stateLabel(notice.status);
  $("reviewImportant").textContent =
    notice.important ? "중요 공지" : "일반 공지";

  $("noticeContentCount").textContent =
    `${$("noticeContentInput").value.length.toLocaleString()}자`;

  const labels = {
    게시중: "게시하기",
    임시저장: "임시저장",
    예약: "예약 상태로 저장",
    게시종료: "게시 종료로 저장",
  };

  document.querySelectorAll("[data-save-notice]").forEach((button) => {
    button.textContent = saving
      ? "저장 중…"
      : labels[notice.status] || "저장";
  });

  const guides = {
    게시중: "저장하면 게시 중 상태로 등록됩니다.",
    임시저장: "작성한 내용을 임시저장 상태로 보관합니다.",
    예약: "현재는 예약 상태만 저장합니다. 지정 시간 자동 게시는 연결되어 있지 않습니다.",
    게시종료: "게시 종료 상태로 변경합니다.",
  };

  $("noticeStatusGuide").textContent =
    guides[notice.status] || "";

  if (editorReady) {
    $("noticeEditorState").textContent =
      snapshot() === savedSnapshot ? "변경 없음" : "작성 중";
  }
}

function updateEditorControls() {
  $("noticeEditorFields").disabled = !editorReady || saving;

  document.querySelectorAll(
    "[data-save-notice], [data-save-draft], [data-preview-notice]"
  ).forEach((button) => {
    button.disabled = !editorReady || saving;
  });

  updateEditorReview();
}

async function loadEditorTargets() {
  const [workplaces, employees] = await Promise.all([
    supabase.from("workplaces").select("name").order("name"),
    supabase.from("users").select("department")
      .not("department", "is", null),
  ]);

  if (workplaces.error) throw workplaces.error;
  if (employees.error) throw employees.error;

  const targets = new Set([
    "전체 직원",
    ...(workplaces.data || []).map((item) => item.name),
    ...(employees.data || []).map((item) => item.department),
  ]);

  [...targets].filter(Boolean).forEach((target) => {
    addOption($("noticeTargetInput"), target);
  });
}

async function loadEditor() {
  updateEditorControls();

  let targetWarning = "";

  try {
    await loadEditorTargets();
  } catch (error) {
    console.error(error);
    targetWarning =
      "게시 대상 목록을 일부 불러오지 못했습니다. 현재 선택 가능한 대상을 확인해 주세요.";
  }

  if (editingId) {
    const { data, error } = await supabase
      .from("notices")
      .select(columns)
      .eq("id", editingId)
      .single();

    if (error) throw error;

    existingNotice = data;

    $("noticeEditorTitle").textContent = "공지 수정";
    $("noticeTopbarTitle").textContent = "공지 수정";
    document.title = "공지 수정 | 우봉라이프";

    $("noticeTitleInput").value = data.title || "";
    $("noticeContentInput").value = data.content || "";

    addOption($("noticeCategoryInput"), data.category);
    addOption($("noticeTargetInput"), data.target);
    addOption($("noticeStatusInput"), data.status);

    $("noticeCategoryInput").value = data.category || "전체공지";
    $("noticeTargetInput").value = data.target || "전체 직원";
    $("noticeStatusInput").value = data.status || "임시저장";
    $("noticeImportantInput").checked = Boolean(data.important);

    $("noticePopupStartInput").value = data.popup_start_date || "";
    $("noticePopupEndInput").value = data.popup_end_date || "";
  }

  savedSnapshot = snapshot();
  editorReady = true;
  updateEditorControls();
  setMessage(targetWarning, Boolean(targetWarning));
}

async function saveEditor(asDraft = false) {
  if (!editorReady || saving) return;

  const value = readEditor();

  if (!value.title) {
    alert("공지 제목을 입력해 주세요.");
    $("noticeTitleInput").focus();
    return;
  }

  if (!value.content) {
    alert("공지 내용을 입력해 주세요.");
    $("noticeContentInput").focus();
    return;
  }

  const status = asDraft ? "임시저장" : value.status;

  if (value.important) {
    const start = value.popup_start_date;
    const end = value.popup_end_date;

    if (status === "게시중" && (!start || !end)) {
      alert(
        "중요 공지를 게시하려면 " +
        "팝업 노출 시작일과 종료일을 입력해 주세요."
      );

      $("noticePopupStartInput").focus();
      return;
    }

    if (start && end && start > end) {
      alert(
        "팝업 종료일은 시작일보다 " +
        "빠를 수 없습니다."
      );

      $("noticePopupEndInput").focus();
      return;
    }
  }

  if (
    asDraft &&
    existingNotice?.status === "게시중" &&
    !confirm("게시 중인 공지를 임시저장 상태로 변경하시겠습니까?")
  ) return;

  const now = new Date().toISOString();

  const noticeData = {
    ...value,

    status,

    updated_at: now,

    published_at:
      status === "게시중"
        ? existingNotice?.published_at || now
        : existingNotice?.published_at || null,

    popup_start_date:
      value.important
        ? value.popup_start_date
        : null,

    popup_end_date:
      value.important
        ? value.popup_end_date
        : null,
  };

  saving = true;
  updateEditorControls();
  setMessage("저장하고 있습니다.");

  try {
    const query = editingId
      ? supabase.from("notices").update(noticeData).eq("id", editingId)
      : supabase.from("notices").insert(noticeData);

    const { data, error } = await query
      .select(columns)
      .single();

    if (error) throw error;

    existingNotice = data;
    editingId = String(data.id);

    $("noticeStatusInput").value = status;
    savedSnapshot = snapshot();

    // 저장 후 새로고침해도 같은 공지를 수정합니다.
    history.replaceState(null, "", editUrl(editingId));

    $("noticeEditorTitle").textContent = "공지 수정";
    $("noticeTopbarTitle").textContent = "공지 수정";
    document.title = "공지 수정 | 우봉라이프";

    if (status === "임시저장") {
      setMessage("임시저장되었습니다.");
    } else {
      alert("공지사항이 저장되었습니다.");
      location.assign("admin-notices.html");
    }
  } catch (error) {
    console.error(error);
    setMessage(
      `공지사항을 저장하지 못했습니다. ${error.message || ""}`,
      true
    );
  } finally {
    saving = false;
    updateEditorControls();
  }
}

function bindEditor() {
  $("noticeEditorForm").addEventListener("submit", (event) => {
    event.preventDefault();
    saveEditor(false);
  });

  document.querySelectorAll("[data-save-draft]").forEach((button) => {
    button.addEventListener("click", () => saveEditor(true));
  });

  document.querySelectorAll("[data-preview-notice]").forEach((button) => {
    button.addEventListener("click", () => {
      if (editorReady) showPreview(readEditor());
    });
  });

  $("noticeEditorForm").addEventListener("input", updateEditorReview);
  $("noticeEditorForm").addEventListener("change", updateEditorReview);

  window.addEventListener("beforeunload", (event) => {
    if (editorReady && snapshot() !== savedSnapshot) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}

/* 초기 실행 */

async function init() {
  if (!screen) return;

  if (screen === "write") {
    updateEditorControls();
  }

  try {
    const admin = await requireAdmin();
    if (!admin) return;

    bindPreview();

    if (screen === "list") {
      bindList();
      await loadNotices();
    } else {
      bindEditor();
      await loadEditor();
    }
  } catch (error) {
    console.error("공지 화면 초기화 실패:", error);

    setMessage(
      `화면을 불러오지 못했습니다. ${error.message || ""}`,
      true
    );

    if (screen === "list") {
      $("noticeTableBody").innerHTML = `
        <tr>
          <td colspan="9" class="nt-empty">
            공지사항을 불러오지 못했습니다. 새로고침해 주세요.
          </td>
        </tr>
      `;
    }
  }
}

init();