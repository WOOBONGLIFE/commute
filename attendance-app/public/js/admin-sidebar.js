(() => {
  const host = document.getElementById("adminSidebar");
  if (!host || host.dataset.ready === "true") return;

  const page = location.pathname.split("/").pop() || "admin.html";
  const currentPage =
    page === "admin-employee-detail.html" ? "admin-employees.html" : page;

  const paths = {
    dashboard: `
      <rect x="3" y="3" width="7" height="7" rx="2"/>
      <rect x="14" y="3" width="7" height="7" rx="2"/>
      <rect x="3" y="14" width="7" height="7" rx="2"/>
      <rect x="14" y="14" width="7" height="7" rx="2"/>`,
    calendar: `
      <rect x="3" y="5" width="18" height="16" rx="3"/>
      <path d="M7 3v4m10-4v4M3 10h18"/>`,
    request: `
      <rect x="4" y="3" width="16" height="18" rx="3"/>
      <path d="M8 8h8m-8 4h8m-8 4h4"/>`,
    checklist: `
      <rect x="4" y="5" width="16" height="17" rx="3"/>
      <rect x="8" y="2" width="8" height="5" rx="2"/>
      <path d="m8 14 3 3 5-6"/>`,
    employees: `
      <circle cx="9" cy="8" r="3.4"/>
      <path d="M2.5 21v-2a6.5 6.5 0 0 1 13 0v2m1-16a3.5 3.5 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>`,
    workplace: `
      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/>
      <circle cx="12" cy="10" r="2.5"/>`,
    notice: `
      <path d="m3 10 16-6v15L3 13v-3Zm3 4 2 7h3l-2-6"/>`,
    settings: `
      <path d="m9.5 3-.7 2.1-2 .9-2.1-.4-2 3.4 1.4 1.6v2.7l-1.4 1.6 2 3.4 2.1-.4 2 .9.7 2.2h5l.7-2.2 2-.9 2.1.4 2-3.4-1.4-1.6v-2.7l1.4-1.6-2-3.4-2.1.4-2-.9-.7-2.1z"/>
      <circle cx="12" cy="12" r="3"/>`,
  };

  const groups = [
    {
      title: "운영관리",
      items: [
        { label: "대시보드", icon: "dashboard", href: "admin.html" },
        {
          label: "출퇴근 관리",
          icon: "calendar",
          children: [
            ["오늘 출퇴근 현황", "admin-attendance.html"],
            ["지각·미출근 관리", "admin-attendance-issue.html"],
            ["월간 출근부", "admin-attendance-monthly.html"],
            ["출퇴근 기록 수정", "admin-attendance-edit.html"],
            ["출퇴근 기록 추적", "admin-attendance-trace.html"],
          ],
        },
        { label: "요청사항 관리", icon: "request", href: "admin-requests.html" },
        { label: "청소 점검표", icon: "checklist", href: "admin-checklists.html" },
      ],
    },
    {
      title: "조직관리",
      items: [
        { label: "직원 관리", icon: "employees", href: "admin-employees.html" },
        {
          label: "근무 관리",
          icon: "workplace",
          children: [
            ["출퇴근 시간 관리", "admin-work-schedules.html"],
            ["지역 관리", "admin-departments.html"],
            ["근무 상세", "admin-work-details.html"],
          ],
        },
        { label: "공지사항", icon: "notice", href: "admin-notices.html" },
        { label: "설정", icon: "settings", href: "admin-settings.html" },
      ],
    },
  ];

  function icon(name) {
    return `
      <svg class="wb-side-icon" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.65"
           stroke-linecap="round" stroke-linejoin="round"
           aria-hidden="true">
        ${paths[name]}
      </svg>`;
  }

  function active(href) {
    return href === currentPage ? ' aria-current="page"' : "";
  }

  function itemHtml(item) {
    if (!item.children) {
      return `
        <a class="wb-side-item" href="${item.href}"${active(item.href)}>
          ${icon(item.icon)}<span>${item.label}</span>
        </a>`;
    }

    const isOpen = item.children.some(([, href]) => href === currentPage);

    return `
      <details class="wb-side-branch"${isOpen ? " open" : ""}>
        <summary class="wb-side-item">
          ${icon(item.icon)}<span>${item.label}</span>
        </summary>
        <div class="wb-side-children">
          ${item.children.map(([label, href]) => `
            <a href="${href}"${active(href)}>${label}</a>
          `).join("")}
        </div>
      </details>`;
  }

  host.innerHTML = `
    <aside class="wb-sidebar">
      <a class="wb-brand" href="admin.html" aria-label="우봉라이프 대시보드">
        <b aria-hidden="true">W</b><span>우봉라이프</span>
      </a>

      <nav class="wb-side-nav" aria-label="관리자 메뉴">
        ${groups.map((group) => `
          <div class="wb-side-group">
            <p class="wb-side-title">${group.title}</p>
            ${group.items.map(itemHtml).join("")}
          </div>
        `).join("")}
      </nav>

      <div class="wb-side-account" id="wbSideAccount" hidden>
        <strong id="wbSideName"></strong>
        <small id="wbSideEmail"></small>
        <button id="adminLogoutBtn" type="button">로그아웃</button>
      </div>
    </aside>`;

  host.dataset.ready = "true";
})();
