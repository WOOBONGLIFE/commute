import { applyAdminDesign, adminIcon } from "./admin-design.js";
import supabase from "./supabase.js";
import {
  getRotatingEmployeeIds,
} from "./work-shift-mode.js";

import {
  requireAdmin,
  logoutAdmin,
} from "./adminAuth.js";

/* 관리자 공통 사이드바 */

function escapeAdminHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const sidebarHost = document.getElementById("adminSidebar");

const currentFile =
  location.pathname.split("/").pop() || "admin.html";

const selectedFile =
  currentFile === "admin-employee-detail.html"
    ? "admin-employees.html"
    : currentFile;

// 메뉴 이름·순서·연결 주소는 이곳에서만 관리합니다.
const sidebarGroups = [
  {
    title: "운영관리",
    items: [
      ["대시보드", "home", "admin.html"],
      ["출퇴근 관리", "calendar", [
        ["오늘 출퇴근 현황", "admin-attendance.html"],
        ["지각·미출근 관리", "admin-attendance-issue.html"],
        ["월간 출근부", "admin-attendance-monthly.html"],
        ["출퇴근 기록 수정", "admin-attendance-edit.html"],
      ]],
      ["요청사항 관리", "file", "admin-requests.html"],
      ["청소 점검표", "check", "admin-checklists.html"],
    ],
  },
  {
    title: "조직관리",
    items: [
      ["직원 관리", "users", "admin-employees.html"],
      ["근무 관리", "pin", [
        ["출퇴근 시간 관리", "admin-work-schedules.html"],
        ["지역 관리", "admin-departments.html"],
        ["근무 상세", "admin-work-details.html"],
      ]],
      ["공지사항", "notice", "admin-notices.html"],
      ["설정", "settings", "admin-settings.html"],
    ],
  },
];

function currentAttr(href) {
  return href === selectedFile ? ' aria-current="page"' : "";
}

function renderSidebarItem([label, icon, target]) {
  if (typeof target === "string") {
    return `
      <a class="wb-menu-item" href="${target}"${currentAttr(target)}>
        ${adminIcon(icon)}
        <span>${label}</span>
      </a>
    `;
  }

  const open = target.some(([, href]) => href === selectedFile);

  return `
    <details class="wb-menu-branch"${open ? " open" : ""}>
      <summary class="wb-menu-item">
        ${adminIcon(icon)}
        <span>${label}</span>
      </summary>

      <div class="wb-submenu">
        ${target.map(([text, href]) => `
          <a href="${href}"${currentAttr(href)}>${text}</a>
        `).join("")}
      </div>
    </details>
  `;
}

// 메뉴 틀은 인증과 데이터 조회를 기다리지 않고 표시합니다.
if (sidebarHost) {
  sidebarHost.innerHTML = `
    <aside class="wb-sidebar">
      <a class="wb-brand" href="admin.html" aria-label="우봉라이프 대시보드">
        <b aria-hidden="true">W</b>
        <span>우봉라이프</span>
      </a>

      <nav class="wb-menu" aria-label="관리자 메뉴">
        ${sidebarGroups.map(({ title, items }) => `
          <div class="wb-menu-group">
            <p class="wb-menu-title">${title}</p>
            ${items.map(renderSidebarItem).join("")}
          </div>
        `).join("")}
      </nav>

      <div class="wb-account" id="wbAccount" hidden>
        <strong id="wbAccountName"></strong>
        <small id="wbAccountEmail"></small>
        <button type="button" id="wbLogout">로그아웃</button>
      </div>
    </aside>
  `;
}

if (!document.querySelector(".shell")) {
  applyAdminDesign();
}

export const currentAdmin = await requireAdmin();

if (!currentAdmin) {
  throw new Error("ADMIN_AUTH_REQUIRED");
}

const wbAccount = document.getElementById("wbAccount");


// 사이드바 하단 계정을 표시합니다.
const logoutFromSidebar = document.getElementById("wbLogout");
const logoutFromHeader = document.getElementById("logoutBtn");
const headerName = document.getElementById("adminName");

if (headerName) {
  headerName.textContent = currentAdmin.name || "관리자";
}

async function handleLogout() {
  if (window.confirm("관리자 계정에서 로그아웃하시겠습니까?")) {
    await logoutAdmin();
  }
}

logoutFromSidebar?.addEventListener("click", handleLogout);
logoutFromHeader?.addEventListener("click", handleLogout);

/* 관리자 상단 실시간 알림 */

function getAdminTodayKey() {
  const today = new Date();

  const year =
    today.getFullYear();

  const month =
    String(
      today.getMonth() + 1
    ).padStart(2, "0");

  const day =
    String(
      today.getDate()
    ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}


function normalizeAdminStatus(
  status
) {
  return String(status || "")
    .trim()
    .toLowerCase()
    .replaceAll(" ", "_");
}


function isAdminLateStatus(
  status
) {
  const value =
    normalizeAdminStatus(
      status
    );

  return (
    value === "late" ||
    value === "지각"
  );
}


function isAdminLocationErrorStatus(
  status
) {
  const value =
    normalizeAdminStatus(
      status
    );

  return (
    value ===
      "location_error" ||
    value ===
      "위치오류" ||
    value ===
      "위치_오류"
  );
}


function formatAdminRelativeTime(
  value
) {
  if (!value) {
    return "현재";
  }

  const date =
    new Date(value);

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return "현재";
  }

  const difference =
    Math.max(
      0,
      Date.now() -
        date.getTime()
    );

  const minutes =
    Math.floor(
      difference / 60000
    );

  if (minutes < 1) {
    return "방금 전";
  }

  if (minutes < 60) {
    return `${minutes}분 전`;
  }

  const hours =
    Math.floor(
      minutes / 60
    );

  if (hours < 24) {
    return `${hours}시간 전`;
  }

  const days =
    Math.floor(
      hours / 24
    );

  return `${days}일 전`;
}


function getLatestCreatedAt(
  items
) {
  const timestamps =
    items
      .map(
        (item) =>
          item.created_at
      )
      .filter(Boolean)
      .map(
        (value) =>
          new Date(
            value
          ).getTime()
      )
      .filter(
        (value) =>
          !Number.isNaN(
            value
          )
      );

  if (!timestamps.length) {
    return null;
  }

  return new Date(
    Math.max(...timestamps)
  ).toISOString();
}


async function loadAdminNotifications() {
  const today =
    getAdminTodayKey();

  const [
    userResult,
    assignmentResult,
    attendanceResult,
    requestResult,
  ] = await Promise.all([
    supabase
      .from("users")
      .select(`
        id,
        name,
        status,
        app_approval_status,
        created_at
      `),

    supabase
      .from(
        "workplace_users"
      )
      .select(
        "user_id"
      ),

    supabase
      .from("attendance")
      .select(`
        id,
        status,
        created_at
      `)
      .eq(
        "work_date",
        today
      ),

    supabase.rpc(
      "admin_get_employee_requests"
    ),
  ]);

  if (userResult.error) {
    console.error(
      "관리자 알림 직원 조회 실패:",
      userResult.error
    );
  }

  if (
    assignmentResult.error
  ) {
    console.error(
      "관리자 알림 근무지 조회 실패:",
      assignmentResult.error
    );
  }

  if (
    attendanceResult.error
  ) {
    console.error(
      "관리자 알림 출퇴근 조회 실패:",
      attendanceResult.error
    );
  }

  if (requestResult.error) {
    console.error(
      "관리자 알림 요청 조회 실패:",
      requestResult.error
    );
  }

  const users =
    userResult.data || [];

  const assignments =
    assignmentResult.data ||
    [];

  const attendance =
    attendanceResult.data ||
    [];

  const requests =
    requestResult.data || [];

  const notifications = [];

  const pendingEmployees =
    users.filter(
      (user) =>
        user.status !==
          "deleted" &&
        user.app_approval_status ===
          "pending"
    );

  if (
    pendingEmployees.length > 0
  ) {
    notifications.push({
      type: "가입 승인",
      tone: "approval",

      title:
        `앱 사용 승인 대기 ${pendingEmployees.length}명`,

      desc:
        "앱 로그인을 시도한 직원의 사용 승인이 필요합니다.",

      time:
        formatAdminRelativeTime(
          getLatestCreatedAt(
            pendingEmployees
          )
        ),

      link:
        "admin-employees.html",

      count:
        pendingEmployees.length,
    });
  }

  const pendingRequests =
    requests.filter(
      (request) =>
        request.status ===
        "pending"
    );

  const requestGroups = [
    {
      type:
        "annual_leave",

      label:
        "연차 신청",

      desc:
        "승인 대기 중인 연차 신청이 있습니다.",
    },

    {
      type:
        "supply_request",

      label:
        "비품 요청",

      desc:
        "확인이 필요한 비품 요청이 있습니다.",
    },

    {
      type:
        "general_request",

      label:
        "요청 사항",

      desc:
        "직원이 등록한 요청 사항이 있습니다.",
    },
  ];

  requestGroups.forEach(
    (definition) => {
      const groupItems =
        pendingRequests.filter(
          (request) =>
            request.request_type ===
            definition.type
        );

      if (!groupItems.length) {
        return;
      }

      notifications.push({
        type:
          definition.label,

        tone:
          definition.type ===
          "annual_leave"
            ? "leave"
            : "request",

        title:
          `${definition.label} ${groupItems.length}건 대기`,

        desc:
          definition.desc,

        time:
          formatAdminRelativeTime(
            getLatestCreatedAt(
              groupItems
            )
          ),

        link:
          "admin-requests.html",

        count:
          groupItems.length,
      });
    }
  );

  const profileRequests =
    pendingRequests.filter(
      (request) =>
        request.request_type ===
          "phone_change" ||
        request.request_type ===
          "profile_change"
    );

  if (
    profileRequests.length > 0
  ) {
    notifications.push({
      type:
        "정보 변경",

      tone:
        "profile",

      title:
        `직원 정보 변경 ${profileRequests.length}건 대기`,

      desc:
        "연락처 또는 직원 정보 변경 요청을 확인해 주세요.",

      time:
        formatAdminRelativeTime(
          getLatestCreatedAt(
            profileRequests
          )
        ),

      link:
        "admin-requests.html",

      count:
        profileRequests.length,
    });
  }

  const otherRequests =
    pendingRequests.filter(
      (request) =>
        ![
          "annual_leave",
          "supply_request",
          "general_request",
          "phone_change",
          "profile_change",
        ].includes(
          request.request_type
        )
    );

  if (
    otherRequests.length > 0
  ) {
    notifications.push({
      type:
        "직원 요청",

      tone:
        "request",

      title:
        `기타 직원 요청 ${otherRequests.length}건 대기`,

      desc:
        "확인이 필요한 직원 요청이 있습니다.",

      time:
        formatAdminRelativeTime(
          getLatestCreatedAt(
            otherRequests
          )
        ),

      link:
        "admin-requests.html",

      count:
        otherRequests.length,
    });
  }

  const lateRecords =
    attendance.filter(
      (record) =>
        isAdminLateStatus(
          record.status
        )
    );

  if (
    lateRecords.length > 0
  ) {
    notifications.push({
      type:
        "지각",

      tone:
        "attendance",

      title:
        `오늘 지각 기록 ${lateRecords.length}건`,

      desc:
        "오늘 지각 처리된 출근 기록을 확인해 주세요.",

      time:
        formatAdminRelativeTime(
          getLatestCreatedAt(
            lateRecords
          )
        ),

      link:
        "admin-attendance-issue.html",

      count:
        lateRecords.length,
    });
  }

  const locationErrors =
    attendance.filter(
      (record) =>
        isAdminLocationErrorStatus(
          record.status
        )
    );

  if (
    locationErrors.length > 0
  ) {
    notifications.push({
      type:
        "위치 오류",

      tone:
        "location",

      title:
        `위치 오류 기록 ${locationErrors.length}건`,

      desc:
        "배정된 근무지역 밖에서 시도한 출근 기록이 있습니다.",

      time:
        formatAdminRelativeTime(
          getLatestCreatedAt(
            locationErrors
          )
        ),

      link:
        "admin-attendance-issue.html",

      count:
        locationErrors.length,
    });
  }

  const assignedUserIds =
    new Set(
      assignments.map(
        (assignment) =>
          String(
            assignment.user_id
          )
      )
    );

  const unassignedEmployees =
    users.filter(
      (user) =>
        user.status ===
          "active" &&
        user.app_approval_status !==
          "pending" &&
        !assignedUserIds.has(
          String(user.id)
        )
    );

  if (
    unassignedEmployees.length > 0
  ) {
    notifications.push({
      type:
        "근무지 미배정",

      tone:
        "assignment",

      title:
        `근무지 미배정 직원 ${unassignedEmployees.length}명`,

      desc:
        "활성 직원의 근무지역 배정이 필요합니다.",

      time:
        "현재",

      link:
        "admin-employees.html",

      count:
        unassignedEmployees.length,
    });
  }

  return notifications;
}


function getAdminNotificationTotal(
  notifications
) {
  return notifications.reduce(
    (
      total,
      notification
    ) =>
      total +
      Number(
        notification.count ||
        0
      ),
    0
  );
}


function renderAdminNotificationList(
  notifications
) {
  const notificationBadge =
    document.getElementById(
      "adminNotificationBadge"
    );

  const notificationCount =
    document.getElementById(
      "adminNotificationCount"
    );

  const notificationList =
    document.getElementById(
      "adminNotificationList"
    );

  if (
    !notificationBadge ||
    !notificationCount ||
    !notificationList
  ) {
    return;
  }

  const total =
    getAdminNotificationTotal(
      notifications
    );

  notificationBadge.textContent =
    total > 99
      ? "99+"
      : String(total);

  notificationCount.textContent =
    `${total}건`;

  notificationBadge.classList.toggle(
    "is-empty",
    total === 0
  );

  if (
    notifications.length === 0
  ) {
    notificationList.innerHTML = `
      <div class="admin-notification-empty">
        <strong>
          새로운 알림이 없습니다.
        </strong>

        <p>
          현재 확인할 요청이나 오류가 없습니다.
        </p>
      </div>
    `;

    return;
  }

  notificationList.innerHTML =
    notifications
      .map(
        (notice) => `
          <a
            href="${escapeAdminHtml(
              notice.link
            )}"
            class="admin-notification-item ${
              escapeAdminHtml(
                notice.tone
              )
            }"
          >
            <div class="admin-notification-item-top">
              <span>
                ${escapeAdminHtml(
                  notice.type
                )}
              </span>

              <em>
                ${escapeAdminHtml(
                  notice.time
                )}
              </em>
            </div>

            <strong>
              ${escapeAdminHtml(
                notice.title
              )}
            </strong>

            <p>
              ${escapeAdminHtml(
                notice.desc
              )}
            </p>
          </a>
        `
      )
      .join("");
}

function mountSharedTopbar() {
  const actions = document.querySelector(
    ".shared-topbar > .header-actions"
  );

  if (!actions || actions.querySelector(".shared-account")) return;

  const date = document.createElement("time");
  date.className = "shared-topbar-date";

  const formatter = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  function refreshTopbarDate() {
    const parts = formatter.formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    const iso = `${get("year")}-${get("month")}-${get("day")}`;

    if (date.dateTime === iso) return;
    date.dateTime = iso;
    date.textContent = iso.replaceAll("-", ".");
  }

  refreshTopbarDate();
  window.setInterval(refreshTopbarDate, 60_000);

  const account = document.createElement("details");
  account.className = "shared-account";
  account.innerHTML = `
    <summary aria-label="계정 메뉴">
      <svg width="18" height="18" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.6"
           stroke-linecap="round" aria-hidden="true">
        <circle cx="12" cy="8" r="3.5"></circle>
        <path d="M4 21v-2a8 8 0 0 1 16 0v2"></path>
      </svg>
      <span class="shared-account-name"></span>
      <span class="shared-account-arrow" aria-hidden="true">▾</span>
    </summary>
    <div class="shared-account-menu">
      <button type="button">로그아웃</button>
    </div>
  `;

  const accountName = currentAdmin.name || "관리자";
  account.querySelector(".shared-account-name").textContent = accountName;
  account.querySelector("summary").setAttribute(
    "aria-label", `${accountName} 계정 메뉴`
  );

  account.querySelector("button").addEventListener("click", async () => {
    account.open = false;
    if (window.confirm("관리자 계정에서 로그아웃하시겠습니까?")) {
      await logoutAdmin();
    }
  });

  document.addEventListener("click", (event) => {
    if (!account.contains(event.target)) account.open = false;
  });

  account.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && account.open) {
      account.open = false;
      account.querySelector("summary").focus();
    }
  });

  actions.append(date, account);
}

mountSharedTopbar();

async function createAdminNotification() {
  const headerActions =
    document.querySelector(
      ".top-header .header-actions"
    );

  if (!headerActions) {
    return;
  }

  const notificationBox =
    document.createElement(
      "div"
    );

  notificationBox.className =
    "admin-notification";

  notificationBox.innerHTML = `
    <button
      type="button"
      class="admin-notification-button"
      id="adminNotificationBtn"
      aria-expanded="false"
    >
      <span>알림</span>

      <strong
        id="adminNotificationBadge"
      >
        0
      </strong>
    </button>

    <div
      class="admin-notification-dropdown"
      id="adminNotificationDropdown"
    >
      <div class="admin-notification-header">
        <strong>알림</strong>

        <span
          id="adminNotificationCount"
        >
          불러오는 중
        </span>
      </div>

      <div
        class="admin-notification-list"
        id="adminNotificationList"
      >
        <div class="admin-notification-empty">
          <p>
            알림을 불러오는 중입니다.
          </p>
        </div>
      </div>

      <a
        href="admin.html"
        class="admin-notification-more"
      >
        대시보드에서 전체 현황 보기 ›
      </a>
    </div>
  `;

  headerActions.prepend(
    notificationBox
  );

  const notificationBtn =
    document.getElementById(
      "adminNotificationBtn"
    );

  const notificationDropdown =
    document.getElementById(
      "adminNotificationDropdown"
    );

  notificationBtn.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();

      const isOpen =
        notificationDropdown
          .classList
          .toggle("open");

      notificationBtn.setAttribute(
        "aria-expanded",
        String(isOpen)
      );
    }
  );

  document.addEventListener(
    "click",
    (event) => {
      if (
        !notificationBox.contains(
          event.target
        )
      ) {
        notificationDropdown
          .classList
          .remove("open");

        notificationBtn.setAttribute(
          "aria-expanded",
          "false"
        );
      }
    }
  );

  try {
    const notifications =
      await loadAdminNotifications();

    renderAdminNotificationList(
      notifications
    );
  } catch (error) {
    console.error(
      "관리자 알림 조회 실패:",
      error
    );

    const notificationCount =
      document.getElementById(
        "adminNotificationCount"
      );

    const notificationList =
      document.getElementById(
        "adminNotificationList"
      );

    if (notificationCount) {
      notificationCount.textContent =
        "조회 실패";
    }

    if (notificationList) {
      notificationList.innerHTML = `
        <div class="admin-notification-empty error">
          <strong>
            알림을 불러오지 못했습니다.
          </strong>

          <p>
            페이지를 새로고침해 주세요.
          </p>
        </div>
      `;
    }
  }
}


createAdminNotification();

/* 대시보드 전용 기능: admin.html에서만 실행합니다. */
function initOperationsDashboard() {
  const $ = (id) => document.getElementById(id);

  const dateFormatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
  });

  const timeFormatter = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const shortDateFormatter = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
  });

  const time = (value) =>
    value ? timeFormatter.format(new Date(value)) : "—";

  const shortDate = (value) =>
    value ? shortDateFormatter.format(new Date(value)) : "—";

  let employees = [];
  let selectedTab = "all";
  let loaded = false;

  function link(text, href) {
    const el = document.createElement("a");
    el.textContent = text;
    el.href = href;
    return el;
  }

  function badge(text) {
    const colors = {
      미출근: "red",
      반려: "red",
      지각: "amber",
      "퇴근 완료": "green",
      "승인 완료": "green",
      연차: "purple",
      "승인 철회": "purple",
    };

    const el = document.createElement("span");
    const dot = document.createElement("i");
    dot.className = `dot ${colors[text] || ""}`;
    dot.setAttribute("aria-hidden", "true");
    el.append(dot, text);
    return el;
  }

  function renderTable(id, rows, emptyText = "표시할 내역이 없습니다.") {
    const body = $(id);
    const fragment = document.createDocumentFragment();

    if (!rows.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.className = "empty";
      td.colSpan = body.closest("table").tHead.rows[0].cells.length;
      td.textContent = emptyText;
      tr.append(td);
      fragment.append(tr);
    }

    for (const cells of rows) {
      const tr = document.createElement("tr");
      for (const value of cells) {
        const td = document.createElement("td");
        td.append(value ?? "—");
        tr.append(td);
      }
      fragment.append(tr);
    }

    body.replaceChildren(fragment);
  }

  function renderAttendance() {
    if (!loaded) return;

    const search = $("employeeSearch").value.trim().toLowerCase();
    const rows = employees.filter((employee) => {
      const matchesTab =
        selectedTab === "all" || selectedTab === employee.kind;

      const matchesSearch =
        `${employee.name} ${employee.region}`
          .toLowerCase()
          .includes(search);

      return matchesTab && matchesSearch;
    });

    renderTable(
      "peopleRows",
      rows.map((employee) => [
        link(
          employee.name,
          `admin-employee-detail.html?id=${encodeURIComponent(employee.id)}`
        ),
        employee.region,
        time(employee.record?.check_in_time),
        time(employee.record?.check_out_time),
        badge(employee.label),
      ]),
      "조건에 맞는 직원이 없습니다."
    );
  }

  async function getData(date) {
    const results = await Promise.all([
      supabase
        .from("users")
        .select("id,name,status,app_approval_status")
        .neq("status", "deleted"),

      supabase
        .from("workplaces")
        .select("id,name")
        .eq("is_active", true)
        .order("name"),

      supabase
        .from("workplace_users")
        .select(`
          user_id,
          workplace_id,
          start_date,
          end_date,
          workplaces (
            is_active
          ),
          work_shifts (
            is_rotating_shift,
            is_active
          )
        `),

      supabase
        .from("attendance")
        .select("user_id,workplace_id,check_in_time,check_out_time,status")
        .or(
          `work_date.eq.${date},and(work_date.lt.${date},check_in_time.not.is.null,check_out_time.is.null)`
        ),

      supabase
        .from("employee_daily_notes")
        .select("user_id")
        .eq("note_date", date)
        .eq("day_type", "annual_leave"),

      supabase.rpc("admin_get_employee_requests"),

      supabase
        .from("notices")
        .select("title,created_at")
        .order("created_at", { ascending: false })
        .limit(3),

      supabase
        .from("cleaning_checklist_submissions")
        .select("user_id,workplace_id,created_at")
        .order("created_at", { ascending: false })
        .limit(3),
    ]);

    // 출퇴근·배정 데이터가 실패하면 0명으로 잘못 표시하지 않습니다.
    for (const result of results.slice(0, 5)) {
      if (result.error) throw result.error;
    }

    return results;
  }

  function render(date, results) {
    const [
      userResult, placeResult, assignmentResult, attendanceResult,
      leaveResult, requestResult, noticeResult, cleanResult,
    ] = results;

    const users = userResult.data || [];
    const places = new Map(
      (placeResult.data || []).map((p) => [String(p.id), p.name])
    );
    const names = new Map(users.map((u) => [String(u.id), u.name]));
    const leave = new Set((leaveResult.data || []).map((r) => String(r.user_id)));
    const records = attendanceResult.data || [];

    const rotatingEmployeeIds =
      getRotatingEmployeeIds(
        assignmentResult.data,
        date
      );

    const assigned = new Map();
    const byEmployee = new Map();

    for (const row of assignmentResult.data || []) {
      const userId = String(row.user_id);
      const placeId = String(row.workplace_id);

      if (!places.has(placeId)) continue;
      if (row.start_date && row.start_date > date) continue;
      if (row.end_date && row.end_date < date) continue;

      if (!assigned.has(userId)) assigned.set(userId, new Set());
      assigned.get(userId).add(placeId);
    }

    for (const record of records) {
      if (!record.check_in_time) continue;
      const id = String(record.user_id);
      if (!byEmployee.has(id)) byEmployee.set(id, []);
      byEmployee.get(id).push(record);
    }

    employees = users
      .filter((user) => user.status === "active")
      .map((user) => {
        const id = String(user.id);
        const ids = assigned.get(id) || new Set();
        const history = (byEmployee.get(id) || []).sort(
          (a, b) => Date.parse(b.check_in_time) - Date.parse(a.check_in_time)
        );
        const record = history.find((r) => !r.check_out_time) || history[0];

        const isRotating = rotatingEmployeeIds.has(id);

        let kind = isRotating ? "unscheduled" : "absent";
        let label = isRotating ? "삼교대·출근 전" : "미출근";

        if (leave.has(id)) {
          kind = "leave";
          label = "연차";
        } else if (record?.check_out_time) {
          kind = "done";
          label = "퇴근 완료";
        } else if (record?.check_in_time) {
          kind = "working";
          label = ["late", "지각"].includes(record.status) ? "지각" : "근무 중";
        }

        return {
          id, ids, record, kind, label,
          name: user.name || "이름 없음",
          region: [...ids].map((key) => places.get(key)).join(", ") || "미배정",
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));

    const count = (kind) => employees.filter((e) => e.kind === kind).length;
    const absent = count("absent");
    const pendingUsers = users.filter((u) => u.app_approval_status === "pending").length;
    const requests = requestResult.data || [];
    const pendingRequests = requests.filter((r) => r.status === "pending").length;

    // 기존 대시보드 기준: 기록 확인 = 지각 또는 위치 오류 상태의 근태 기록.
    const review = records.filter((r) =>
      ["late", "지각", "location_error", "위치오류", "위치 오류"].includes(r.status)
    ).length;

    $("statAbsent").textContent = `${absent}명`;
    $("statApproval").textContent = `${pendingUsers}명`;
    $("statReview").textContent = `${review}건`;
    $("statRequests").textContent = requestResult.error ? "—" : `${pendingRequests}건`;
    $("taskCount").textContent = requestResult.error
      ? "—"
      : `${absent + pendingUsers + pendingRequests + review}건`;

    $("todayTotals").textContent =
      `배정 ${employees.filter((e) => e.ids.size).length}명 · ` +
      `출근 ${count("working") + count("done")}명 · ` +
      `미출근 ${absent}명 · 연차 ${count("leave")}명`;

    loaded = true;
    renderAttendance();

    renderTable(
      "regionRows",
      [...places].map(([id, name]) => {
        const group = employees.filter((e) => e.ids.has(id));
        return [
          name,
          group.length,
          group.filter((e) => e.record && String(e.record.workplace_id) === id).length,
          group.filter((e) => e.kind === "absent").length,
        ];
      })
    );

    const types = {
      annual_leave: "연차",
      supply_request: "비품",
      general_request: "일반",
      phone_change: "연락처",
      profile_change: "정보 변경",
    };
    const states = {
      pending: "승인 대기",
      approved: "승인 완료",
      rejected: "반려",
      revoked: "승인 철회",
    };

    renderTable(
      "requestRows",
      [...requests]
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, 5)
        .map((r) => [
          r.user_name || "—",
          types[r.request_type] || "기타",
          link(r.title || "요청 상세", "admin-requests.html"),
          badge(states[r.status] || r.status || "미확인"),
        ]),
      requestResult.error ? "요청사항을 불러오지 못했습니다." : "최근 요청이 없습니다."
    );

    renderTable(
      "cleanRows",
      (cleanResult.data || []).map((r) => [
        `${shortDate(r.created_at)} ${time(r.created_at)}`,
        names.get(String(r.user_id)) || "직원 미확인",
        places.get(String(r.workplace_id)) || "현장 미확인",
      ]),
      cleanResult.error ? "청소점검을 불러오지 못했습니다." : "최근 제출된 점검표가 없습니다."
    );

    renderTable(
      "noticeRows",
      (noticeResult.data || []).map((r) => [
        shortDate(r.created_at),
        link(r.title || "공지", "admin-notices.html"),
      ]),
      noticeResult.error ? "공지사항을 불러오지 못했습니다." : "등록된 공지가 없습니다."
    );
  }

  async function refresh() {
    const button = $("refreshBtn");
    const dateElement = $("todayDate");
    const message = $("dashboardMessage");

    if (button) {
      button.disabled = true;
    }

    const date = dateFormatter.format(new Date());

    // 공통 상단바를 사용하는 화면에는 없어도 됩니다.
    if (dateElement) {
      dateElement.textContent = date.replaceAll("-", ".");
    }

    if (message) {
      message.textContent = "현황을 불러오는 중입니다.";
    }

    try {
      const results = await getData(date);

      render(date, results);

      if (message) {
        message.textContent = results.some((result) => result.error)
          ? "일부 항목을 불러오지 못했습니다. 새로고침해 주세요."
          : "";
      }
    } catch (error) {
      console.error("대시보드 조회 실패:", error);

      if (message) {
        message.textContent = loaded
          ? "새로고침에 실패했습니다. 직전에 조회한 내용을 표시합니다."
          : "현황을 불러오지 못했습니다. 새로고침해 주세요.";
      }

      if (!loaded) {
        const tableIds = [
          "peopleRows",
          "requestRows",
          "regionRows",
          "cleanRows",
          "noticeRows",
        ];

        for (const id of tableIds) {
          if ($(id)) {
            renderTable(id, [], "조회하지 못했습니다.");
          }
        }
      }
    } finally {
      if (button) {
        button.disabled = false;
      }
    }
  }

  $("refreshBtn")?.addEventListener("click", refresh);

  $("employeeSearch")?.addEventListener(
    "input",
    renderAttendance
  );

  $("statusTabs")?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tab]");

    if (!button) {
      return;
    }

    selectedTab = button.dataset.tab;

    for (const tab of $("statusTabs").querySelectorAll("button[data-tab]")) {
      tab.setAttribute(
        "aria-pressed",
        String(tab === button)
      );
    }

    renderAttendance();
  });

  // 새로고침 버튼이 없어도 처음 접속하면 조회합니다.
  refresh();
}

if (
  document.getElementById("peopleRows") &&
  document.getElementById("statusTabs")
) {
  initOperationsDashboard();
}