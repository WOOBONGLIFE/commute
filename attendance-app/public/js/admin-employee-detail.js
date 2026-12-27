/* =========================================================
   🔥 관리자 직원 상세 및 근무표 관리 (Supabase 실시간 DB 연동)
========================================================= */
import supabase from "./supabase.js";

const urlParams = new URLSearchParams(window.location.search);
const targetUserId = urlParams.get("id");

// DOM 연결 (detailAvatar는 HTML에서 삭제되어 안전하게 null 처리됨)
const detailName = document.getElementById("detailName");
const detailInfo = document.getElementById("detailInfo");
const detailPhone = document.getElementById("detailPhone");
const detailAppRole = document.getElementById( "detailAppRole" ); 
const detailAppApproval = document.getElementById( "detailAppApproval" ); const detailJoinDate = document.getElementById("detailJoinDate");
const detailStatus = document.getElementById("detailStatus");
const detailRegionList = document.getElementById("detailRegionList");
const employeeDetailTitle = document.getElementById("employeeDetailTitle");

const statWorkDays = document.getElementById("detailWorkDays");
const statLateCount = document.getElementById("detailLateCount");
const statAbsentCount = document.getElementById("detailAbsentCount");
const statWorkHours = document.getElementById("detailWorkHours");

const viewTabBtns = document.querySelectorAll(".view-tab-btn");
const timeNavigator = document.getElementById("timeNavigator");
const prevTimeBtn = document.getElementById("prevTimeBtn");
const nextTimeBtn = document.getElementById("nextTimeBtn");
const currentTimeDisplay = document.getElementById("currentTimeDisplay");
const customDateFilter = document.getElementById("customDateFilter");
const attendanceStartDate = document.getElementById("attendanceStartDate");
const attendanceEndDate = document.getElementById("attendanceEndDate");
const attendanceSearchBtn = document.getElementById("attendanceSearchBtn");
const detailRecordTableBody = document.getElementById("detailRecordTableBody");

const btnViewMonthly = document.getElementById("btnViewMonthly");
const btnDeactivate = document.getElementById("btnDeactivate");
const btnDeleteAccount = document.getElementById("btnDeleteAccount");
const btnExcelPrint = document.getElementById("btnExcelPrint");

const dailyNoteDate = document.getElementById("dailyNoteDate");
const dailyNoteInput = document.getElementById("dailyNoteInput");
const saveDailyNoteBtn = document.getElementById("saveDailyNoteBtn");
const deleteDailyNoteBtn = document.getElementById("deleteDailyNoteBtn");
const printTitle = document.getElementById("printTitle");
const printSubtitle = document.getElementById("printSubtitle");

const editEmployeeBtn = document.getElementById("editEmployeeBtn");
const btnEditRegion = document.getElementById("btnEditRegion");
const employeeEditModal = document.getElementById("employeeEditModal");
const employeeEditForm = document.getElementById("employeeEditForm");
const employeeEditCloseBtn = document.getElementById("employeeEditCloseBtn");
const employeeEditCancelBtn = document.getElementById("employeeEditCancelBtn");
const editEmployeeName = document.getElementById("editEmployeeName");
const editEmployeePhone = document.getElementById("editEmployeePhone");
const regionEditModal = document.getElementById("regionEditModal");
const regionEditList = document.getElementById("regionEditList");
const regionEditCloseBtn = document.getElementById("regionEditCloseBtn");
const regionEditCancelBtn = document.getElementById("regionEditCancelBtn");
const regionEditSaveBtn = document.getElementById("regionEditSaveBtn");

const editEmployeePosition =
  document.getElementById(
    "editEmployeePosition"
  );

const editEmployeeRole =
  document.getElementById(
    "editEmployeeRole"
  );

const editEmployeeDepartment =
  document.getElementById(
    "editEmployeeDepartment"
  );

const editEmployeeStatus =
  document.getElementById(
    "editEmployeeStatus"
  );

const editEmployeeMemo =
  document.getElementById(
    "editEmployeeMemo"
  );

const editEmployeeAssignmentSummary =
  document.getElementById(
    "editEmployeeAssignmentSummary"
  );

const openRegionFromEmployeeEditBtn =
  document.getElementById(
    "openRegionFromEmployeeEditBtn"
  );

const dailyNoteType = document.getElementById("dailyNoteType");
const toggleAttendanceRowsBtn = document.getElementById( "toggleAttendanceRowsBtn" );

const attendanceEditModal =
  document.getElementById(
    "attendanceEditModal"
  );

const attendanceEditModalTitle =
  document.getElementById(
    "attendanceEditModalTitle"
  );

const attendanceEditModalInfo =
  document.getElementById(
    "attendanceEditModalInfo"
  );

const attendanceEditCloseBtn =
  document.getElementById(
    "attendanceEditCloseBtn"
  );

const attendanceEditCancelBtn =
  document.getElementById(
    "attendanceEditCancelBtn"
  );

const attendanceEditSaveBtn =
  document.getElementById(
    "attendanceEditSaveBtn"
  );

const detailEditCheckIn =
  document.getElementById(
    "detailEditCheckIn"
  );

const detailEditCheckOut =
  document.getElementById(
    "detailEditCheckOut"
  );

const detailEditStatus =
  document.getElementById(
    "detailEditStatus"
  );

const detailEditReason =
  document.getElementById(
    "detailEditReason"
  );

const detailEditMemo =
  document.getElementById(
    "detailEditMemo"
  );

let currentEmployeeData = null;
let viewMode = "monthly"; 
let selectedYear = new Date().getFullYear();
let selectedMonth = new Date().getMonth(); 
let currentAttendanceRecords = [];
let dailyNotes = new Map();
let attendanceExpanded = false;
let selectedDetailAttendance = null;
let selectedDetailAttendanceDate = null;

function formatTimeOnly(timeString) {
  if (!timeString) return "00:00";
  const date = new Date(timeString);
  if (Number.isNaN(date.getTime())) return "00:00";
  return date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function calcWorkMinutes(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  const diffMs = new Date(checkOut) - new Date(checkIn);
  return diffMs > 0 ? Math.floor(diffMs / 1000 / 60) : 0;
}

function formatMinutesToHoursText(totalMinutes) {
  if (totalMinutes <= 0) return "0시간 0분";
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}시간 ${minutes}분`;
}

function getKoreanDayOfWeek(dateString) {
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const date = new Date(`${dateString}T00:00:00`);
  return days[date.getDay()] || "-";
}

function toLocalDateKey(
  year,
  monthIndex,
  day
) {
  return (
    `${year}-` +
    `${String(
      monthIndex + 1
    ).padStart(2, "0")}-` +
    `${String(day).padStart(2, "0")}`
  );
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function fetchEmployeeProfile() {
  if (!targetUserId) {
    alert(
      "직원 ID가 없습니다. 직원 목록으로 이동합니다."
    );

    location.href =
      "admin-employees.html";

    return null;
  }

  try {
    const { data, error } =
      await supabase.rpc(
        "admin_get_employees_v2" );

    if (error) {
      throw error;
    }

    const employeeList =
      Array.isArray(data) ? data : [];

    const employee =
      employeeList.find(
        (item) =>
          String(item.id) ===
          String(targetUserId)
      );

    if (!employee) {
      alert(
        "해당 직원 정보를 찾을 수 없습니다."
      );

      location.href =
        "admin-employees.html";

      return null;
    }

    return {
      ...employee,

      workplaceIds:
        Array.isArray(
          employee.workplaceIds
        )
          ? employee.workplaceIds.map(
              String
            )
          : [],

      workplaceNames:
        Array.isArray(
          employee.workplaceNames
        )
          ? employee.workplaceNames
          : [],
    };
  } catch (error) {
    console.error(
      "직원 상세 정보 조회 실패:",
      error
    );

    alert(
      `직원 정보를 불러오지 못했습니다.\n${
        error.message ||
        "관리자 권한을 확인해 주세요."
      }`
    );

    return null;
  }
}

function getEmployeeStatusText(status) {
  if (status === "active") {
    return "재직(활성)";
  }

  if (status === "pending") {
    return "승인 대기";
  }

  if (status === "inactive") {
    return "비활성";
  }

  if (status === "resigned") {
    return "퇴사";
  }

  if (status === "deleted") {
    return "삭제 처리";
  }

  return status || "상태 미지정";
}

function renderEmployeeWorkplaces(
  workplaceNames
) {
  if (!detailRegionList) return;

  detailRegionList.replaceChildren();

  if (!workplaceNames.length) {
    const emptyChip =
      document.createElement("span");

    emptyChip.className =
      "employee-region-chip empty";

    emptyChip.textContent =
      "배정된 근무지역 없음";

    detailRegionList.appendChild(
      emptyChip
    );

    return;
  }

  workplaceNames.forEach(
    (workplaceName) => {
      const workplaceChip =
        document.createElement("span");

      workplaceChip.className =
        "employee-region-chip";

      workplaceChip.textContent =
        `📍 ${workplaceName}`;

      detailRegionList.appendChild(
        workplaceChip
      );
    }
  );
}

async function
loadAndRenderEmployeeAssignments() {
  if (
    !detailRegionList ||
    !targetUserId
  ) {
    return;
  }

  detailRegionList.innerHTML = `
    <p class="detail-assignment-loading">
      근무 배정 정보를 불러오는 중입니다.
    </p>
  `;

  try {
    const [
      assignmentResult,
      workplaceResult,
      shiftResult,
    ] = await Promise.all([
      supabase
        .from("workplace_users")
        .select(`
          workplace_id,
          start_date,
          end_date,
          days_of_week,
          work_shift_id
        `)
        .eq(
          "user_id",
          targetUserId
        ),

      supabase
        .from("workplaces")
        .select(`
          id,
          name,
          address
        `),

      supabase
        .from("work_shifts")
        .select(`
          id,
          name,
          start_time,
          end_time
        `),
    ]);

    if (assignmentResult.error) {
      throw assignmentResult.error;
    }

    if (workplaceResult.error) {
      throw workplaceResult.error;
    }

    if (shiftResult.error) {
      throw shiftResult.error;
    }

    const assignments =
      assignmentResult.data || [];

    const workplaces =
      workplaceResult.data || [];

    const workShifts =
      shiftResult.data || [];

    if (!assignments.length) {
      detailRegionList.innerHTML = `
        <div class="detail-assignment-empty">
          배정된 근무지역이 없습니다.
        </div>
      `;

      return;
    }

    detailRegionList.innerHTML =
      assignments
        .map((assignment) => {
          const workplace =
            workplaces.find(
              (item) =>
                String(item.id) ===
                String(
                  assignment
                    .workplace_id
                )
            );

          const workShift =
            workShifts.find(
              (item) =>
                String(item.id) ===
                String(
                  assignment
                    .work_shift_id
                )
            );

          const startDate =
            assignment.start_date ||
            "제한 없음";

          const endDate =
            assignment.end_date ||
            "제한 없음";

          const days =
            Array.isArray(
              assignment.days_of_week
            ) &&
            assignment
              .days_of_week.length
              ? assignment
                  .days_of_week
                  .join(" · ")
              : "매일";

          const shiftText =
            workShift
              ? `${workShift.name} · ${String(
                  workShift.start_time
                ).slice(0, 5)}~${String(
                  workShift.end_time
                ).slice(0, 5)}`
              : "근무 시간대 미지정";

          return `
            <article
              class="detail-assignment-card"
            >
              <div
                class="detail-assignment-title"
              >
                <div>
                  <strong>
                    ${escapeHtml(
                      workplace?.name ||
                      "삭제된 근무지역"
                    )}
                  </strong>

                  <small>
                    ${escapeHtml(
                      workplace?.address ||
                      "주소 미등록"
                    )}
                  </small>
                </div>

                <span>
                  배정 중
                </span>
              </div>

              <dl
                class="detail-assignment-info"
              >
                <div>
                  <dt>배정 기간</dt>

                  <dd>
                    ${escapeHtml(
                      startDate
                    )}
                    ~
                    ${escapeHtml(
                      endDate
                    )}
                  </dd>
                </div>

                <div>
                  <dt>근무 요일</dt>

                  <dd>
                    ${escapeHtml(days)}
                  </dd>
                </div>

                <div>
                  <dt>근무 시간대</dt>

                  <dd>
                    ${escapeHtml(
                      shiftText
                    )}
                  </dd>
                </div>
              </dl>
            </article>
          `;
        })
        .join("");
  } catch (error) {
    console.error(
      "근무 배정 상세 조회 실패:",
      error
    );

    detailRegionList.innerHTML = `
      <div
        class="detail-assignment-empty error"
      >
        근무 배정 정보를 불러오지 못했습니다.
      </div>
    `;
  }
}

function renderProfileUI(employee) {
  if (!employee) return;

  const employeeName =
    employee.name || "이름 없음";

  const department =
    employee.department || "소속 미배정";

  const position =
    employee.position || "직급 미지정";

  const workplaceNames =
    Array.isArray(employee.workplaceNames)
      ? employee.workplaceNames
      : [];

  if (employeeDetailTitle) {
    employeeDetailTitle.textContent =
      `${employeeName} · 근태 상세`;
  }

  if (detailName) {
    detailName.textContent =
      employeeName;
  }

  if (detailInfo) {
    detailInfo.textContent =
      `${department} · ${position} · ${getEmployeeStatusText(
        employee.status
      )}`;
  }

  if (detailPhone) {
    detailPhone.textContent =
      employee.phone || "—";
  }

  const roleText = {
    employee:
      "일반 직원",

    team_lead:
      "팀장",

    checklist_admin:
      "점검 관리자",
  }[
    employee.app_role ||
    "employee"
  ] || "일반 직원";

  if (detailAppRole) {
    detailAppRole.textContent =
      roleText;
  }

  if (detailAppApproval) {
    const approvalText = {
      not_requested: "로그인 전",
      pending: "승인 대기",
      approved: "승인 완료",
      rejected: "승인 거절",
    };

    detailAppApproval.textContent =
      approvalText[
        employee.app_approval_status
      ] || "로그인 전";
  }

  if (detailJoinDate) {
    detailJoinDate.textContent =
      employee.created_at
        ? employee.created_at.split("T")[0]
        : "—";
  }

  if (detailStatus) {
    detailStatus.textContent =
      getEmployeeStatusText(
        employee.status
      );
  }

  renderEmployeeWorkplaces(
    workplaceNames
  );

  updateAccountStatusButton();
}

async function fetchAndRenderAttendance() {
  let startDate = "";
  let endDate = "";

  if (viewMode === "monthly") {
    const lastDay =
      new Date(
        selectedYear,
        selectedMonth + 1,
        0
      ).getDate();

    startDate = toLocalDateKey(
      selectedYear,
      selectedMonth,
      1
    );

    endDate = toLocalDateKey(
      selectedYear,
      selectedMonth,
      lastDay
    );

    currentTimeDisplay.textContent =
      `${selectedYear}년 ${
        selectedMonth + 1
      }월`;
  } else if (viewMode === "yearly") {
    startDate =
      `${selectedYear}-01-01`;

    endDate =
      `${selectedYear}-12-31`;

    currentTimeDisplay.textContent =
      `${selectedYear}년 연간 근무표`;
  } else {
    startDate =
      attendanceStartDate.value;

    endDate =
      attendanceEndDate.value;

    if (!startDate || !endDate) {
      return;
    }
  }

  try {
    const [
      attendanceResult,
      noteResult,
    ] = await Promise.all([
      supabase
        .from("attendance")
        .select("*")
        .eq("user_id", targetUserId)
        .gte("work_date", startDate)
        .lte("work_date", endDate)
        .order("work_date", {
          ascending: true,
        }),

      supabase
        .from("employee_daily_notes")
        .select(`
          note_date,
          content,
          day_type
        `)
        .eq("user_id", targetUserId)
        .gte("note_date", startDate)
        .lte("note_date", endDate)
        .order("note_date", {
          ascending: true,
        }),
    ]);

    if (attendanceResult.error) {
      throw attendanceResult.error;
    }

    if (noteResult.error) {
      throw noteResult.error;
    }

    currentAttendanceRecords =
      attendanceResult.data || [];

    dailyNotes = new Map(
      (noteResult.data || []).map(
        (note) => [
          note.note_date,
          {
            content:
              note.content || "",

            dayType:
              note.day_type ||
              "normal",
          },
        ]
      )
    );

    updateSummaryStats(
      currentAttendanceRecords
    );

    renderAttendanceTable(
      currentAttendanceRecords
    );

    toggleAttendanceRowsBtn
  ?.addEventListener(
    "click",
    () => {
      attendanceExpanded =
        !attendanceExpanded;

      renderAttendanceTable(
        currentAttendanceRecords
      );
    }
  );

    syncDailyNoteEditor();
  } catch (error) {
    console.error(
      "출근부 조회 실패:",
      error
    );

    alert(
      `출근부를 불러오지 못했습니다.\n${
        error.message || ""
      }`
    );
  }
}

function updateSummaryStats(list) {
  let totalDays = list.length;
  let lateCount = 0;
  let absentCount = 0;
  let totalMinutes = 0;

  list.forEach((item) => {
    if (item.status === "late" || item.status === "지각") lateCount++;
    if (item.status === "absent" || item.status === "미출근") absentCount++;
    totalMinutes += calcWorkMinutes(item.check_in_time, item.check_out_time);
  });

  if (statWorkDays) statWorkDays.textContent = totalDays;
  if (statLateCount) statLateCount.textContent = lateCount;
  if (statAbsentCount) statAbsentCount.textContent = absentCount;
  if (statWorkHours) statWorkHours.textContent = Math.floor(totalMinutes / 60);
}

function getRecentAttendanceDateKeys(
  displayRows
) {
  const today = new Date();

  const todayKey =
    `${today.getFullYear()}-` +
    `${String(
      today.getMonth() + 1
    ).padStart(2, "0")}-` +
    `${String(
      today.getDate()
    ).padStart(2, "0")}`;

  const rowsUntilToday =
    displayRows.filter(
      (row) =>
        row.dateKey <= todayKey
    );

  const recentRows =
    rowsUntilToday.length
      ? rowsUntilToday.slice(-5)
      : displayRows.slice(0, 5);

  return new Set(
    recentRows.map(
      (row) => row.dateKey
    )
  );
}

function updateAttendanceToggleButton(
  totalRows
) {
  if (!toggleAttendanceRowsBtn) {
    return;
  }

  /*
    월간 근무표는 항상
    해당 월 전체 날짜를 표시합니다.
  */
  if (
    viewMode === "monthly" ||
    totalRows <= 5
  ) {
    toggleAttendanceRowsBtn.hidden =
      true;

    return;
  }

  toggleAttendanceRowsBtn.hidden =
    false;

  toggleAttendanceRowsBtn.textContent =
    attendanceExpanded
      ? "최근 5일만 보기"
      : "전체 기록 보기";
}

function renderAttendanceTable(
  records
) {
  if (!detailRecordTableBody) {
    return;
  }

  let displayRows = [];

  if (viewMode === "monthly") {
    const recordMap = new Map(
      records.map((record) => [
        record.work_date,
        record,
      ])
    );

    const lastDay = new Date(
      selectedYear,
      selectedMonth + 1,
      0
    ).getDate();

    for (
      let day = 1;
      day <= lastDay;
      day += 1
    ) {
      const dateKey =
        toLocalDateKey(
          selectedYear,
          selectedMonth,
          day
        );

      displayRows.push({
        dateKey,
        record:
          recordMap.get(dateKey) ||
          null,
      });
    }
  } else {
    displayRows = records
      .map((record) => ({
        dateKey:
          record.work_date,

        record,
      }))
      .sort(
        (a, b) =>
          a.dateKey.localeCompare(
            b.dateKey
          )
      );
  }

  if (!displayRows.length) {
    detailRecordTableBody.innerHTML = `
      <tr>
        <td colspan="6">
          조회된 기록이 없습니다.
        </td>
      </tr>
    `;

    updateAttendanceToggleButton(0);
    return;
  }

  const recentDateKeys =
    getRecentAttendanceDateKeys(
      displayRows
    );

  detailRecordTableBody.innerHTML =
    displayRows
      .map(({ dateKey, record }) => {
        const date = new Date(
          `${dateKey}T00:00:00`
        );

        const noteData =
          dailyNotes.get(dateKey) || {
            content: "",
            dayType: "normal",
          };

        const isAnnualLeave =
          noteData.dayType ===
          "annual_leave";

        const isCollapsed =
          viewMode !== "monthly" &&
          !attendanceExpanded &&
          !recentDateKeys.has(
            dateKey
          );

        const rowClasses = [];

        if (isAnnualLeave) {
          rowClasses.push(
            "annual-leave-row"
          );
        }

        if (isCollapsed) {
          rowClasses.push(
            "attendance-collapsed-row"
          );
        }

        const dayText = String(
          date.getDate()
        ).padStart(2, "0");

        const monthText =
          date.getMonth() + 1;

        const checkIn =
          record?.check_in_time
            ? formatTimeOnly(
                record.check_in_time
              )
            : "";

        const checkOut =
          record?.check_out_time
            ? formatTimeOnly(
                record.check_out_time
              )
            : "";

        const workTime =
          isAnnualLeave
            ? "연차"
            : checkIn || checkOut
              ? `${
                  checkIn || "—"
                } - ${
                  checkOut || "—"
                }`
              : "";

        const workMinutes =
          record &&
          !isAnnualLeave
            ? calcWorkMinutes(
                record.check_in_time,
                record.check_out_time
              )
            : 0;

        const workTimeText =
          workMinutes > 0
            ? formatMinutesToHoursText(
                workMinutes
              )
            : "";

        return `
          <tr class="${rowClasses.join(" ")}">
            <td>
              <strong>
                ${date.getMonth() + 1}.${dayText}
              </strong>
            </td>

            <td>
              ${getKoreanDayOfWeek(dateKey)}
            </td>

            <td>
              ${
                isAnnualLeave
                  ? `
                    <strong class="annual-leave-text">
                      연차
                    </strong>
                  `
                  : escapeHtml(workTime)
              }
            </td>

            <td>
              ${escapeHtml(workTimeText)}
            </td>

            <td class="daily-note-cell">
              ${escapeHtml(noteData.content)}
            </td>

            <td class="attendance-edit-control">
              ${
                isAnnualLeave
                  ? "—"
                  : `
                    <button
                      type="button"
                      class="detail-attendance-edit-btn"
                      data-attendance-edit-id="${record?.id || ""}"
                      data-attendance-edit-date="${dateKey}"
                    >
                      ${record?.id ? "수정" : "기록 추가"}
                    </button>
                  `
              }
            </td>
          </tr>
        `;
      })
      .join("");

  detailRecordTableBody
    .querySelectorAll(
      "[data-attendance-edit-date]"
    )
  .forEach((button) => {
    button.addEventListener(
      "click",
      () => {
        openDetailAttendanceModal(
          button.dataset
            .attendanceEditDate,

          button.dataset
            .attendanceEditId
        );
      }
    );
  });

  updateAttendanceToggleButton(
    displayRows.length
  );
}

function getAttendanceInputTime(
  value
) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return [
    String(
      date.getHours()
    ).padStart(2, "0"),

    String(
      date.getMinutes()
    ).padStart(2, "0"),
  ].join(":");
}

attendanceEditCloseBtn
  ?.addEventListener(
    "click",
    closeDetailAttendanceModal
  );

attendanceEditCancelBtn
  ?.addEventListener(
    "click",
    closeDetailAttendanceModal
  );

attendanceEditSaveBtn
  ?.addEventListener(
    "click",
    saveDetailAttendance
  );

attendanceEditModal
  ?.addEventListener(
    "click",
    (event) => {
      if (
        event.target ===
        attendanceEditModal
      ) {
        closeDetailAttendanceModal();
      }
    }
  );
  
function normalizeDetailStatus(
  status
) {
  const statusMap = {
    정상: "completed",
    퇴근완료: "completed",
    근무중: "working",
    지각: "late",
    미출근: "absent",
    위치오류: "location_error",
  };

  return (
    statusMap[status] ||
    status ||
    "working"
  );
}

function createDetailDateTime(
  dateValue,
  timeValue
) {
  if (!dateValue || !timeValue) {
    return null;
  }

  const date = new Date(
    `${dateValue}T${timeValue}:00`
  );

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

function openDetailAttendanceModal(
  dateValue,
  attendanceId
) {
  selectedDetailAttendanceDate =
    dateValue;

  selectedDetailAttendance =
    currentAttendanceRecords.find(
      (record) =>
        String(record.id) ===
        String(attendanceId)
    ) || null;

  const employeeName =
    currentEmployeeData?.name ||
    "직원";

  attendanceEditModalTitle.textContent =
    selectedDetailAttendance
      ? "출퇴근 기록 수정"
      : "출퇴근 기록 추가";

  attendanceEditModalInfo.textContent =
    `${employeeName} · ${dateValue}`;

  detailEditCheckIn.value =
    getAttendanceInputTime(
      selectedDetailAttendance
        ?.check_in_time
    );

  detailEditCheckOut.value =
    getAttendanceInputTime(
      selectedDetailAttendance
        ?.check_out_time
    );

  detailEditStatus.value =
    normalizeDetailStatus(
      selectedDetailAttendance
        ?.status
    );

  detailEditReason.value =
    selectedDetailAttendance
      ? "근무시간 조정"
      : "직원 출근 누락";

  detailEditMemo.value = "";

  attendanceEditModal.hidden = false;
  attendanceEditModal.classList.add(
    "open"
  );

  document.body.style.overflow =
    "hidden";
}

function closeDetailAttendanceModal() {
  attendanceEditModal.classList.remove(
    "open"
  );

  attendanceEditModal.hidden = true;

  selectedDetailAttendance = null;
  selectedDetailAttendanceDate = null;

  document.body.style.overflow = "";
}

async function saveDetailAttendance() {
  if (
    !selectedDetailAttendanceDate
  ) {
    return;
  }

  const status =
    detailEditStatus.value;

  let checkIn =
    detailEditCheckIn.value;

  let checkOut =
    detailEditCheckOut.value;

  if (status === "absent") {
    checkIn = "";
    checkOut = "";
  }

  if (
    checkOut &&
    !checkIn
  ) {
    alert(
      "퇴근 시간을 입력하려면 출근 시간도 입력해야 합니다."
    );

    return;
  }

  if (
    checkIn &&
    checkOut &&
    checkOut < checkIn
  ) {
    alert(
      "퇴근 시간은 출근 시간보다 빠를 수 없습니다."
    );

    return;
  }

  if (
    detailEditReason.value ===
      "기타" &&
    !detailEditMemo.value.trim()
  ) {
    alert(
      "수정 사유가 기타인 경우 상세 메모를 입력해주세요."
    );

    return;
  }

  attendanceEditSaveBtn.disabled =
    true;

  attendanceEditSaveBtn.textContent =
    "저장 중...";

  try {
    const { data, error } =
      await supabase.rpc(
        "admin_save_attendance_record",
        {
          p_attendance_id:
            selectedDetailAttendance
              ?.id || null,

          p_user_id:
            targetUserId,

          p_work_date:
            selectedDetailAttendanceDate,

          p_workplace_id:
            selectedDetailAttendance
              ?.workplace_id ??
            currentEmployeeData
              ?.workplace_id ??
            null,

          p_check_in_time:
            createDetailDateTime(
              selectedDetailAttendanceDate,
              checkIn
            ),

          p_check_out_time:
            createDetailDateTime(
              selectedDetailAttendanceDate,
              checkOut
            ),

          p_status:
            status,

          p_edit_reason:
            detailEditReason.value,

          p_memo:
            detailEditMemo.value.trim(),
        }
      );

    if (error) {
      throw error;
    }

    alert(
      data?.created
        ? "출퇴근 기록이 추가되었습니다."
        : "출퇴근 기록이 수정되었습니다."
    );

    closeDetailAttendanceModal();

    await fetchAndRenderAttendance();
  } catch (error) {
    console.error(
      "직원 상세 출퇴근 저장 실패:",
      error
    );

    alert(
      `저장하지 못했습니다.\n${
        error.message ||
        "Supabase 설정을 확인해주세요."
      }`
    );
  } finally {
    attendanceEditSaveBtn.disabled =
      false;

    attendanceEditSaveBtn.textContent =
      "저장";
  }
}

function renderMemoHistory() {
  if (!memoHistoryList || !currentEmployeeData) return;

  const rawMemo = currentEmployeeData.memo || "";
  if (!rawMemo.trim()) {
    memoHistoryList.innerHTML = `<p style="color:#64748b; font-size:13px; margin:0;">등록된 메모가 없습니다.</p>`;
    return;
  }

  const memoItems = rawMemo.split("===").filter((m) => m.trim().length > 0);

  memoHistoryList.innerHTML = memoItems
    .map((item) => {
      const lines = item.trim().split("\n");
      const dateLine = lines[0]; 
      const content = lines.slice(1).join("\n"); 

      return `
        <div class="memo-item">
          <div class="memo-item-top">
            <strong>🗓️ ${dateLine}</strong>
            <span>관리자 작성</span>
          </div>
          <div class="memo-item-content">${content || dateLine}</div>
        </div>
      `;
    })
    .join("");
}

async function handleSaveMemo() {
  const newText = newMemoInput?.value.trim();
  if (!newText) {
    alert("메모 내용을 입력해 주세요.");
    return;
  }

  const nowStr = new Date().toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const formattedNewMemo = `[${nowStr}]\n${newText}`;
  const updatedMemo = currentEmployeeData.memo ? `${formattedNewMemo}\n===\n${currentEmployeeData.memo}` : formattedNewMemo;

  saveMemoBtn.disabled = true;
  saveMemoBtn.textContent = "저장 중...";

  const { error } = await supabase
    .from("users")
    .update({ memo: updatedMemo, updated_at: new Date().toISOString() })
    .eq("id", targetUserId);

  saveMemoBtn.disabled = false;
  saveMemoBtn.textContent = "메모 작성 및 저장";

  if (error) {
    alert("메모 저장에 실패했습니다.");
    console.error(error);
  } else {
    alert("✅ 메모가 저장되었습니다.");
    newMemoInput.value = "";
    currentEmployeeData.memo = updatedMemo;
    renderMemoHistory();
  }
}

async function handleDeleteAccount() {
  if (!currentEmployeeData) return;

  const typedText = prompt(
    `${currentEmployeeData.name} 직원과 관련된 모든 데이터를 영구 삭제합니다.\n\n계속하려면 '삭제'라고 입력하세요.`
  );

  if (typedText === null) {
    return;
  }

  if (typedText.trim() !== "삭제") {
    alert(
      "'삭제'를 정확히 입력해야 합니다."
    );

    return;
  }

  const finalConfirmed = confirm(
    "출퇴근 기록, 요청, 근무지 배정, 로그인 세션을 모두 삭제합니다.\n이 작업은 복구할 수 없습니다.\n\n정말 삭제하시겠습니까?"
  );

  if (!finalConfirmed) {
    return;
  }

  btnDeleteAccount.disabled = true;
  btnDeleteAccount.textContent =
    "삭제 중...";

  try {
    const { error } =
      await supabase.rpc(
        "admin_delete_employee_permanently",
        {
          p_user_id: targetUserId,
          p_confirmation: "삭제",
        }
      );

    if (error) {
      throw error;
    }

    alert(
      "직원과 관련 데이터가 모두 삭제되었습니다."
    );

    location.replace(
      "admin-employees.html"
    );
  } catch (error) {
    console.error(
      "직원 영구 삭제 실패:",
      error
    );

    alert(
      `직원 삭제에 실패했습니다.\n${
        error.message || ""
      }`
    );

    btnDeleteAccount.disabled = false;
    btnDeleteAccount.textContent =
      "계정 삭제";
  }
}

function openEmployeeAttendancePrint(
  title,
  html
) {
  const oldFrame =
    document.getElementById(
      "employeeAttendancePrintFrame"
    );

  oldFrame?.remove();

  const printFrame =
    document.createElement(
      "iframe"
    );

  printFrame.id =
    "employeeAttendancePrintFrame";

  printFrame.title =
    "직원 출근부 인쇄";

  Object.assign(
    printFrame.style,
    {
      position: "fixed",
      right: "0",
      bottom: "0",
      width: "0",
      height: "0",
      border: "0",
      visibility: "hidden",
    }
  );

  document.body.appendChild(
    printFrame
  );

  const printWindow =
    printFrame.contentWindow;

  printWindow.document.open();

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="ko">
      <head>
        <meta charset="UTF-8">

        <title>
          ${escapeHtml(title)}
        </title>

        <style>
          @page {
            size: A4 portrait;
            margin: 7mm;
          }

          * {
            box-sizing: border-box;
          }

          html,
          body {
            margin: 0;
            padding: 0;

            color: #111111;

            font-family:
              "Malgun Gothic",
              "Apple SD Gothic Neo",
              sans-serif;
          }

          .print-document {
            width: 100%;
          }

          .print-header {
            margin-bottom: 6mm;
            text-align: center;
          }

          .print-header h1 {
            margin: 0;

            font-size: 17pt;
            line-height: 1.3;
          }

          .print-header p {
            margin: 2mm 0 0;

            color: #333333;
            font-size: 9pt;
          }

          table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
          }

          th,
          td {
            border: 1px solid #666666;
            text-align: center;
            vertical-align: middle;
          }

          th {
            height: 6mm;
            padding: 1mm;

            background: #eeeeee;
            font-weight: 700;

            print-color-adjust: exact;
            -webkit-print-color-adjust:
              exact;
          }

          td {
            height: 7.7mm;
            padding: 1.1mm 1mm;
          }

          .employee-table {
            font-size: 7.5pt;
          }

          .employee-table th:nth-child(1),
          .employee-table td:nth-child(1) {
            width: 12%;
          }

          .employee-table th:nth-child(2),
          .employee-table td:nth-child(2) {
            width: 8%;
          }

          .employee-table th:nth-child(3),
          .employee-table td:nth-child(3) {
            width: 22%;
          }

          .employee-table th:nth-child(4),
          .employee-table td:nth-child(4) {
            width: 18%;
          }

          .employee-table th:nth-child(5),
          .employee-table td:nth-child(5) {
            width: 40%;
          }

          .weekend {
            background: #f8f8f8;

            print-color-adjust: exact;
            -webkit-print-color-adjust:
              exact;
          }

          .annual-leave-cell {
            background: #fff4cc;
            color: #8a5a00;
            font-weight: 700;

            print-color-adjust: exact;
            -webkit-print-color-adjust:
              exact;
          }

          .late-cell {
            background: #fee2e2;
            color: #b91c1c;
            font-weight: 700;

            print-color-adjust: exact;
            -webkit-print-color-adjust:
              exact;
          }

          .attendance-time-pair {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 1.2mm;

            line-height: 1.2;
            white-space: nowrap;
          }

          .attendance-time-pair
          span + span::before {
            content: "~";
            margin-right: 1.2mm;
          }

          .note-column {
            padding-left: 2mm !important;
            text-align: left;
          }

          .print-signature {
            margin-top: 5mm;
            text-align: right;
            font-size: 9pt;
          }
        </style>
      </head>

      <body>
        ${html}
      </body>
    </html>
  `);

  printWindow.document.close();

  printWindow.addEventListener(
    "load",
    () => {
      window.setTimeout(
        () => {
          printWindow.focus();
          printWindow.print();

          printWindow.onafterprint =
            () => {
              printFrame.remove();
            };
        },
        250
      );
    }
  );
}


function handlePrintTableOnly() {
  if (!currentEmployeeData) {
    return;
  }

  const monthNumber =
    selectedMonth + 1;

  const daysInMonth =
    new Date(
      selectedYear,
      monthNumber,
      0
    ).getDate();

  const attendanceMap =
    new Map();

  currentAttendanceRecords.forEach(
    (record) => {
      const existing =
        attendanceMap.get(
          record.work_date
        );

      if (
        !existing ||
        (
          record.check_in_time &&
          !existing.check_in_time
        )
      ) {
        attendanceMap.set(
          record.work_date,
          record
        );
      }
    }
  );

  let totalWorkMinutes = 0;

  const rows = [];

  for (
    let day = 1;
    day <= daysInMonth;
    day += 1
  ) {
    const dateKey =
      toLocalDateKey(
        selectedYear,
        selectedMonth,
        day
      );

    const weekDay =
      getKoreanDayOfWeek(
        dateKey
      );

    const record =
      attendanceMap.get(
        dateKey
      );

    const note =
      dailyNotes.get(
        dateKey
      ) || {
        content: "",
        dayType: "normal",
      };

    const isAnnualLeave =
      note.dayType ===
      "annual_leave";

    const workMinutes =
      isAnnualLeave
        ? 0
        : calcWorkMinutes(
            record?.check_in_time,
            record?.check_out_time
          );

    totalWorkMinutes +=
      workMinutes;

    const isLate =
      [
        "late",
        "지각",
      ].includes(
        String(
          record?.status || ""
        ).toLowerCase()
      );

    const timeCellClass =
      isAnnualLeave
        ? "annual-leave-cell"
        : isLate
          ? "late-cell"
          : "";

    const rowClass =
      weekDay === "토" ||
      weekDay === "일"
        ? "weekend"
        : "";

    const checkInText =
      record?.check_in_time
        ? formatTimeOnly(
            record.check_in_time
          )
        : "—";

    const checkOutText =
      record?.check_out_time
        ? formatTimeOnly(
            record.check_out_time
          )
        : "—";

    rows.push(`
      <tr class="${rowClass}">
        <td>
          ${monthNumber}.${String(
            day
          ).padStart(2, "0")}
        </td>

        <td>
          ${weekDay}
        </td>

        <td class="${timeCellClass}">
          ${
            isAnnualLeave
              ? `
                <strong>
                  연차
                </strong>
              `
              : `
                <div class="attendance-time-pair">
                  <span>
                    ${escapeHtml(
                      checkInText
                    )}
                  </span>

                  <span>
                    ${escapeHtml(
                      checkOutText
                    )}
                  </span>
                </div>
              `
          }
        </td>

        <td>
          ${
            workMinutes > 0
              ? escapeHtml(
                  formatMinutesToHoursText(
                    workMinutes
                  )
                )
              : ""
          }
        </td>

        <td class="note-column">
          ${escapeHtml(
            note.content ||
            record?.memo ||
            ""
          )}
        </td>
      </tr>
    `);
  }

  const title =
    `${selectedYear}년 ` +
    `${monthNumber}월 출근부`;

  const department =
    currentEmployeeData.department ||
    "소속 미지정";

  const employeeName =
    currentEmployeeData.name ||
    "이름 없음";

  const workplaceNames =
    Array.isArray(
      currentEmployeeData
        .workplaceNames
    )
      ? [
          ...new Set(
            currentEmployeeData
              .workplaceNames
          ),
        ]
      : [];

  openEmployeeAttendancePrint(
    title,

    `
      <main class="print-document">
        <header class="print-header">
          <h1>
            ${escapeHtml(title)}
          </h1>

          <p>
            소속:
            ${escapeHtml(department)}
            |
            성명:
            ${escapeHtml(employeeName)}
            |
            근무지:
            ${escapeHtml(
              workplaceNames.join(", ") ||
              "미배정"
            )}
          </p>
        </header>

        <table class="employee-table">
          <thead>
            <tr>
              <th>일자</th>
              <th>요일</th>
              <th>출퇴근 시간</th>
              <th>시간합계</th>
              <th>기타사항</th>
            </tr>
          </thead>

          <tbody>
            ${rows.join("")}
          </tbody>
        </table>

        <div class="print-signature">
          총 근무시간:
          <strong>
            ${escapeHtml(
              formatMinutesToHoursText(
                totalWorkMinutes
              )
            )}
          </strong>
        </div>
      </main>
    `
  );
}

async function openEmployeeEditModal() {
  if (
    !employeeEditModal ||
    !currentEmployeeData
  ) {
    return;
  }

  editEmployeeName.value =
    currentEmployeeData.name || "";

  editEmployeePhone.value =
    currentEmployeeData.phone || "";

  editEmployeeRole.value =
    currentEmployeeData.app_role ||
    "employee";

  editEmployeeStatus.value =
    currentEmployeeData.status ||
    "active";

  editEmployeeMemo.value =
    currentEmployeeData.memo || "";

  editEmployeePosition.innerHTML = `
    <option value="">
      직급 미지정
    </option>
  `;

  editEmployeeDepartment.innerHTML = `
    <option value="">
      소속 미지정
    </option>
  `;

  try {
    const [
      positionResult,
      departmentResult,
      assignmentResult,
      shiftResult,
    ] = await Promise.all([
      supabase
        .from("job_positions")
        .select(`
          name,
          is_active,
          sort_order
        `)
        .order("sort_order"),

      supabase
        .from("employee_departments")
        .select(`
          name,
          is_active,
          sort_order
        `)
        .order("sort_order"),

      supabase
        .from("workplace_users")
        .select(`
          workplace_id,
          start_date,
          end_date,
          days_of_week,
          work_shift_id
        `)
        .eq(
          "user_id",
          targetUserId
        ),

        supabase
        .from("work_shifts")
        .select(`
          id,
          workplace_id,
          name,
          start_time,
          end_time,
          break_minutes,
          is_active,
          sort_order
        `)
        .eq("is_active", true)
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
    ]);

    if (positionResult.error) {
      throw positionResult.error;
    }

    if (departmentResult.error) {
      throw departmentResult.error;
    }

    if (assignmentResult.error) {
      throw assignmentResult.error;
    }

    if (shiftResult.error) {
      throw shiftResult.error;
    }

    const currentPosition =
      currentEmployeeData.position ||
      "";

    const currentDepartment =
      currentEmployeeData.department ||
      "";

    editEmployeePosition.innerHTML +=
      (positionResult.data || [])
        .filter(
          (item) =>
            item.is_active !== false ||
            item.name === currentPosition
        )
        .map(
          (item) => `
            <option value="${escapeHtml(
              item.name
            )}">
              ${escapeHtml(
                item.name
              )}
            </option>
          `
        )
        .join("");

    editEmployeeDepartment.innerHTML +=
      (departmentResult.data || [])
        .filter(
          (item) =>
            item.is_active !== false ||
            item.name === currentDepartment
        )
        .map(
          (item) => `
            <option value="${escapeHtml(
              item.name
            )}">
              ${escapeHtml(
                item.name
              )}
            </option>
          `
        )
        .join("");

    editEmployeePosition.value =
      currentPosition;

    editEmployeeDepartment.value =
      currentDepartment;

    const assignmentCount =
      (
        assignmentResult.data ||
        []
      ).length;

    editEmployeeAssignmentSummary
      .textContent =
      assignmentCount > 0
        ? `${assignmentCount}개 근무지역이 배정되어 있습니다.`
        : "배정된 근무지역과 시간대가 없습니다.";
  } catch (error) {
    console.error(
      "직원 수정 선택지 조회 실패:",
      error
    );

    editEmployeeAssignmentSummary
      .textContent =
      "배정 정보를 불러오지 못했습니다.";
  }

  employeeEditModal.classList.add(
    "open"
  );

  employeeEditModal.setAttribute(
    "aria-hidden",
    "false"
  );
}

function closeEmployeeEditModal() {
  employeeEditModal?.classList.remove(
    "open"
  );

  employeeEditModal?.setAttribute(
    "aria-hidden",
    "true"
  );
}

async function saveEmployeeProfile(
  event
) {
  event.preventDefault();

  const name =
    editEmployeeName.value
      .trim();

  const phone =
    editEmployeePhone.value
      .trim();

  const selectedPositionOption =
    editEmployeePosition
      .selectedOptions[0];

  const position =
    editEmployeePosition
      .selectedIndex > 0
      ? selectedPositionOption
          ?.textContent
          .trim() || null
      : null;

  const department =
    editEmployeeDepartment.value ||
    null;

  const appRole =
    editEmployeeRole.value;

  const nextStatus =
    editEmployeeStatus.value;

  const memo =
    editEmployeeMemo.value
      .trim() || null;

  if (!name || !phone) {
    alert(
      "직원명과 연락처를 모두 입력해 주세요."
    );

    return;
  }

  const saveButton =
    employeeEditForm.querySelector(
      'button[type="submit"]'
    );

  saveButton.disabled = true;
  saveButton.textContent =
    "저장 중...";

  try {
    const {
      error: profileError,
    } = await supabase
      .from("users")
      .update({
        name,
        phone,
        position,
        department,

        app_role:
          appRole,

        memo,
        updated_at:
          new Date()
            .toISOString(),
      })
      .eq(
        "id",
        targetUserId
      );

    if (profileError) {
      throw profileError;
    }

    if (
      nextStatus !==
      currentEmployeeData.status
    ) {
      const {
        error: statusError,
      } = await supabase.rpc(
        "admin_set_employee_status",
        {
          p_user_id:
            targetUserId,

          p_status:
            nextStatus,
        }
      );

      if (statusError) {
        throw statusError;
      }
    }

    const refreshedEmployee =
      await fetchEmployeeProfile();

    currentEmployeeData =
      refreshedEmployee || {
        ...currentEmployeeData,
        name,
        phone,
        position,
        department,
        app_role:
          appRole,

        attendance_exempt:
          attendanceExempt,

        status:
          nextStatus,
        memo,
      };

    renderProfileUI(
      currentEmployeeData
    );

    updateAccountStatusButton();
    closeEmployeeEditModal();

    alert(
      "직원 정보가 수정되었습니다."
    );
  } catch (error) {
    console.error(
      "직원 정보 수정 실패:",
      error
    );

    alert(
      `직원 정보 수정에 실패했습니다.\n${
        error.message || ""
      }`
    );
  } finally {
    saveButton.disabled =
      false;

    saveButton.textContent =
      "수정 저장";
  }
}

async function openRegionEditModal() {
  if (
    !regionEditModal ||
    !currentEmployeeData
  ) {
    return;
  }

  regionEditList.innerHTML =
    "근무지 정보를 불러오는 중입니다.";

  regionEditModal.classList.add(
    "open"
  );

  regionEditModal.setAttribute(
    "aria-hidden",
    "false"
  );

  try {
    const [
      workplaceResult,
      assignmentResult,
      shiftResult,
    ] = await Promise.all([
      supabase
        .from("workplaces")
        .select(`
          id,
          name,
          address,
          is_active
        `)
        .eq("is_active", true)
        .order("name", {
          ascending: true,
        }),

      supabase
        .from("workplace_users")
        .select(`
          workplace_id,
          start_date,
          end_date,
          days_of_week,
          work_shift_id
        `)
        .eq(
          "user_id",
          targetUserId
        ),

      supabase
        .from("work_shifts")
        .select(`
          id,
          workplace_id,
          name,
          start_time,
          end_time,
          break_minutes,
          is_active,
          sort_order
        `)
        .eq("is_active", true)
        .order("sort_order", {
          ascending: true,
        })
        .order("start_time", {
          ascending: true,
        }),
    ]);

    if (workplaceResult.error) {
      throw workplaceResult.error;
    }

    if (assignmentResult.error) {
      throw assignmentResult.error;
    }

    if (shiftResult.error) {
      throw shiftResult.error;
    }

    const workplaces =
      workplaceResult.data || [];

    const assignments =
      assignmentResult.data || [];

    const assignmentMap =
      new Map(
        assignments.map(
          (assignment) => [
            String(
              assignment.workplace_id
            ),
            assignment,
          ]
        )
      );

    const workShifts =
      shiftResult.data || [];

    if (!workplaces.length) {
      regionEditList.innerHTML = `
        <div class="detail-workplace-empty">
          등록된 활성 근무지가 없습니다.
        </div>
      `;

      return;
    }

    const weekDays = [
      "월",
      "화",
      "수",
      "목",
      "금",
      "토",
      "일",
    ];

    regionEditList.innerHTML =
      workplaces
        .map(
          (
            workplace,
            workplaceIndex
          ) => {
            const workplaceId =
              String(workplace.id);

            const assignment =
              assignmentMap.get(
                workplaceId
              );

            const isAssigned =
              Boolean(assignment);

            const savedDays =
              Array.isArray(
                assignment
                  ?.days_of_week
              )
                ? assignment
                    .days_of_week
                : [];

            const isEveryDay =
              savedDays.length === 0;

            return `
              <article
                class="detail-workplace-card ${
                  isAssigned
                    ? "selected"
                    : ""
                }"
                data-workplace-id="${escapeHtml(
                  workplaceId
                )}"
              >
                <div class="detail-workplace-card-top">
                  <input
                    id="detailWorkplace${workplaceIndex}"
                    class="detail-workplace-select"
                    type="checkbox"
                    ${
                      isAssigned
                        ? "checked"
                        : ""
                    }
                  />

                  <label
                    for="detailWorkplace${workplaceIndex}"
                    class="detail-workplace-main-label"
                  >
                    <span class="detail-workplace-check"></span>

                    <span>
                      <strong>
                        ${escapeHtml(
                          workplace.name
                        )}
                      </strong>

                      <small>
                        ${escapeHtml(
                          workplace.address ||
                          "주소 미등록"
                        )}
                      </small>
                    </span>
                  </label>
                </div>

                <div class="detail-workplace-schedule">
                  <div class="detail-workplace-period">
                    <label>
                      배정 시작일

                      <input
                        class="detail-workplace-start-date"
                        type="date"
                        value="${escapeHtml(
                          assignment
                            ?.start_date ||
                          ""
                        )}"
                      />
                    </label>

                    <label>
                      배정 종료일

                      <input
                        class="detail-workplace-end-date"
                        type="date"
                        value="${escapeHtml(
                          assignment
                            ?.end_date ||
                          ""
                        )}"
                      />
                    </label>
                  </div>

                  <div class="detail-workplace-time">
                    <label>
                      근무 시간대

                      <select
                        class="detail-workplace-shift-select"
                      >
                        <option value="">
                          시간대 미지정
                        </option>

                        ${workShifts
                          .filter(
                            (shift) =>
                              String(
                                shift.workplace_id
                              ) === workplaceId
                          )
                          .map(
                            (shift) => `
                              <option
                                value="${escapeHtml(
                                  shift.id
                                )}"
                                ${
                                  String(
                                    assignment
                                      ?.work_shift_id ||
                                    ""
                                  ) ===
                                  String(shift.id)
                                    ? "selected"
                                    : ""
                                }
                              >
                                ${escapeHtml(
                                  shift.name
                                )}
                                (${escapeHtml(
                                  String(
                                    shift.start_time
                                  ).slice(0, 5)
                                )}
                                ~
                                ${escapeHtml(
                                  String(
                                    shift.end_time
                                  ).slice(0, 5)
                                )})
                              </option>
                            `
                          )
                          .join("")}
                      </select>

                      <small>
                        출퇴근 시간 관리에서 등록한 시간대가 표시됩니다.
                      </small>
                    </label>
                  </div>

                  <div class="detail-workplace-days">
                    <span class="detail-workplace-days-title">
                      출근 가능 요일
                    </span>

                    <div class="detail-workplace-day-list">
                      <label class="detail-day-option every-day">
                        <input
                          class="detail-every-day-check"
                          type="checkbox"
                          ${
                            isEveryDay
                              ? "checked"
                              : ""
                          }
                        />

                        <span>
                          매일
                        </span>
                      </label>

                      ${weekDays
                        .map(
                          (
                            day,
                            dayIndex
                          ) => `
                            <label class="detail-day-option">
                              <input
                                class="detail-weekday-check"
                                type="checkbox"
                                value="${day}"
                                ${
                                  savedDays.includes(
                                    day
                                  )
                                    ? "checked"
                                    : ""
                                }
                                ${
                                  isEveryDay
                                    ? "disabled"
                                    : ""
                                }
                              />

                              <span>
                                ${day}
                              </span>
                            </label>
                          `
                        )
                        .join("")}
                    </div>
                  </div>
                </div>
              </article>
            `;
          }
        )
        .join("");

    regionEditList
      .querySelectorAll(
        ".detail-workplace-card"
      )
      .forEach((card) => {
        const workplaceCheck =
          card.querySelector(
            ".detail-workplace-select"
          );

        const everyDayCheck =
          card.querySelector(
            ".detail-every-day-check"
          );

        const weekdayChecks = [
          ...card.querySelectorAll(
            ".detail-weekday-check"
          ),
        ];

        const scheduleInputs = [
          ...card.querySelectorAll(
            `
              input[type="date"],
              .detail-workplace-shift-select
            `
          ),
        ];

        function syncCardState() {
          const assigned =
            workplaceCheck.checked;

          card.classList.toggle(
            "selected",
            assigned
          );

          everyDayCheck.disabled =
            !assigned;

          scheduleInputs.forEach(
            (input) => {
              input.disabled =
                !assigned;
            }
          );

          weekdayChecks.forEach(
            (input) => {
              input.disabled =
                !assigned ||
                everyDayCheck.checked;
            }
          );
        }

        workplaceCheck.addEventListener(
          "change",
          syncCardState
        );

        everyDayCheck.addEventListener(
          "change",
          () => {
            if (
              everyDayCheck.checked
            ) {
              weekdayChecks.forEach(
                (input) => {
                  input.checked =
                    false;
                }
              );
            }

            syncCardState();
          }
        );

        weekdayChecks.forEach(
          (weekdayCheck) => {
            weekdayCheck
              .addEventListener(
                "change",
                () => {
                  const hasSelectedDay =
                    weekdayChecks.some(
                      (input) =>
                        input.checked
                    );

                  everyDayCheck.checked =
                    !hasSelectedDay;

                  syncCardState();
                }
              );
          }
        );

        syncCardState();
      });
  } catch (error) {
    console.error(
      "근무지 배정 정보 조회 실패:",
      error
    );

    regionEditList.textContent =
      "근무지 정보를 불러오지 못했습니다.";
  }
}

function closeRegionEditModal() {
  regionEditModal?.classList.remove(
    "open"
  );

  regionEditModal?.setAttribute(
    "aria-hidden",
    "true"
  );
}

async function saveEmployeeRegions() {
  const selectedCards = [
    ...regionEditList
      .querySelectorAll(
        ".detail-workplace-card"
      ),
  ].filter((card) =>
    card.querySelector(
      ".detail-workplace-select"
    )?.checked
  );

  const assignments = [];

  for (
    const card of selectedCards
  ) {
    const workplaceId =
      card.dataset.workplaceId;

    const startDate =
      card.querySelector(
        ".detail-workplace-start-date"
      )?.value || null;

    const endDate =
      card.querySelector(
        ".detail-workplace-end-date"
      )?.value || null;

    const workShiftId =
      card.querySelector(
        ".detail-workplace-shift-select"
      )?.value || null;

    if (
      startDate &&
      endDate &&
      endDate < startDate
    ) {
      alert(
        "배정 종료일은 시작일보다 빠를 수 없습니다."
      );

      return;
    }

    const everyDay =
      card.querySelector(
        ".detail-every-day-check"
      )?.checked;

    const daysOfWeek =
      everyDay
        ? []
        : [
            ...card.querySelectorAll(
              ".detail-weekday-check:checked"
            ),
          ].map(
            (input) =>
              input.value
          );

    assignments.push({
      workplace_id:
        Number(workplaceId),

      start_date:
        startDate,

      end_date:
        endDate,

      days_of_week:
        daysOfWeek,

      work_shift_id:
        workShiftId
          ? Number(workShiftId)
          : null,
    });
  }

  regionEditSaveBtn.disabled =
    true;

  regionEditSaveBtn.textContent =
    "저장 중...";

  try {
    const { data, error } =
      await supabase.rpc(
        "admin_set_user_workplace_schedules",
        {
          p_user_id:
            targetUserId,

          p_assignments:
            assignments,
        }
      );

    if (error) {
      throw error;
    }

    const refreshedEmployee =
      await fetchEmployeeProfile();

    if (refreshedEmployee) {
      currentEmployeeData =
        refreshedEmployee;

      renderProfileUI(
        currentEmployeeData
      );
    }

    await loadAndRenderEmployeeAssignments();

    closeRegionEditModal();

    alert(
      `${data?.saved_count ?? assignments.length}개 근무지 배정이 저장되었습니다.`
    );
  } catch (error) {
    console.error(
      "근무지 배정 저장 실패:",
      error
    );

    const message =
      error.message || "";

    if (
      message.includes(
        "INVALID_ASSIGNMENT_PERIOD"
      )
    ) {
      alert(
        "배정 시작일과 종료일을 확인해주세요."
      );
    } else if (
      message.includes(
        "WORKPLACE_NOT_FOUND_OR_INACTIVE"
      )
    ) {
      alert(
        "삭제되었거나 비활성화된 근무지가 포함되어 있습니다."
      );
    } else {
      alert(
        `근무지 배정에 실패했습니다.\n${message}`
      );
    }
  } finally {
    regionEditSaveBtn.disabled =
      false;

    regionEditSaveBtn.textContent =
      "근무지 배정 저장";
  }
}

editEmployeeBtn?.addEventListener(
  "click",
  openEmployeeEditModal
);

employeeEditCloseBtn?.addEventListener(
  "click",
  closeEmployeeEditModal
);

employeeEditCancelBtn?.addEventListener(
  "click",
  closeEmployeeEditModal
);

employeeEditForm?.addEventListener(
  "submit",
  saveEmployeeProfile
);

btnEditRegion?.addEventListener(
  "click",
  openRegionEditModal
);

regionEditCloseBtn?.addEventListener(
  "click",
  closeRegionEditModal
);

regionEditCancelBtn?.addEventListener(
  "click",
  closeRegionEditModal
);

regionEditSaveBtn?.addEventListener(
  "click",
  saveEmployeeRegions
);

btnDeactivate?.addEventListener(
  "click",
  toggleEmployeeStatus
);

btnDeleteAccount?.addEventListener(
  "click",
  handleDeleteAccount
);

function updateAccountStatusButton() {
  if (
    !btnDeactivate ||
    !currentEmployeeData
  ) {
    return;
  }

  const isActive =
    currentEmployeeData.status ===
    "active";

  btnDeactivate.textContent =
    isActive
      ? "계정 비활성화"
      : "계정 활성화";

  btnDeactivate.classList.toggle(
    "is-activate",
    !isActive
  );
}

async function toggleEmployeeStatus() {
  if (!currentEmployeeData) return;

  const isActive =
    currentEmployeeData.status ===
    "active";

  const nextStatus =
    isActive
      ? "inactive"
      : "active";

  const actionText =
    isActive
      ? "비활성화"
      : "활성화";

  const confirmed = confirm(
    `${currentEmployeeData.name} 직원을 ${actionText}하시겠습니까?`
  );

  if (!confirmed) return;

  btnDeactivate.disabled = true;

  try {
    const { data, error } =
      await supabase.rpc(
        "admin_set_employee_status",
        {
          p_user_id: targetUserId,
          p_status: nextStatus,
        }
      );

    if (error) {
      throw error;
    }

    currentEmployeeData.status =
      data;

    renderProfileUI(
      currentEmployeeData
    );

    updateAccountStatusButton();

    alert(
      `계정이 ${actionText}되었습니다.`
    );
  } catch (error) {
    console.error(
      "계정 상태 변경 실패:",
      error
    );

    alert(
      `상태 변경에 실패했습니다.\n${
        error.message || ""
      }`
    );
  } finally {
    btnDeactivate.disabled = false;
  }
}

function setupEventListeners() {
  /* 월간·연간·직접 기간 탭 */

  viewTabBtns.forEach((button) => {
    button.addEventListener(
      "click",
      async () => {
        viewTabBtns.forEach(
          (item) =>
            item.classList.remove(
              "active"
            )
        );

        button.classList.add(
          "active"
        );

        viewMode =
          button.dataset.mode;

        if (viewMode === "custom") {
          if (timeNavigator) {
            timeNavigator.style.display =
              "none";
          }

          if (customDateFilter) {
            customDateFilter.style.display =
              "flex";
          }

          return;
        }

        if (timeNavigator) {
          timeNavigator.style.display =
            "flex";
        }

        if (customDateFilter) {
          customDateFilter.style.display =
            "none";
        }

        attendanceExpanded = false;
        await fetchAndRenderAttendance();
      }
    );
  });


  /* 이전 기간 */

  prevTimeBtn?.addEventListener(
    "click",
    async () => {
      if (viewMode === "monthly") {
        selectedMonth -= 1;

        if (selectedMonth < 0) {
          selectedMonth = 11;
          selectedYear -= 1;
        }
      } else if (
        viewMode === "yearly"
      ) {
        selectedYear -= 1;
      }

      attendanceExpanded = false;
      await fetchAndRenderAttendance();
    }
  );


  /* 다음 기간 */

  nextTimeBtn?.addEventListener(
    "click",
    async () => {
      if (viewMode === "monthly") {
        selectedMonth += 1;

        if (selectedMonth > 11) {
          selectedMonth = 0;
          selectedYear += 1;
        }
      } else if (
        viewMode === "yearly"
      ) {
        selectedYear += 1;
      }

      attendanceExpanded = false;
      await fetchAndRenderAttendance();
    }
  );


  /* 직접 기간 조회 */

  attendanceSearchBtn?.addEventListener(
    "click",
    async () => {
      attendanceExpanded = false;
      await fetchAndRenderAttendance();
    }
  );


  /* 상단 월간 출근부 출력 */

  btnViewMonthly?.addEventListener(
    "click",
    async () => {
      viewMode = "monthly";

      viewTabBtns.forEach(
        (button) => {
          button.classList.toggle(
            "active",
            button.dataset.mode ===
              "monthly"
          );
        }
      );

      if (timeNavigator) {
        timeNavigator.style.display =
          "flex";
      }

      if (customDateFilter) {
        customDateFilter.style.display =
          "none";
      }

      attendanceExpanded = false;
      await fetchAndRenderAttendance();

      handlePrintTableOnly();
    }
  );


  /* 현재 표시된 출근부 출력 */

  btnExcelPrint?.addEventListener(
    "click",
    handlePrintTableOnly
  );


  /* 관리자 메모 저장 */

  dailyNoteDate?.addEventListener(
    "change",
    syncDailyNoteEditor
  );

  saveDailyNoteBtn?.addEventListener(
    "click",
    saveDailyNote
  );

  deleteDailyNoteBtn?.addEventListener(
    "click",
    deleteDailyNote
  );

  /* 모달 바깥 클릭 닫기 */

  employeeEditModal?.addEventListener(
    "click",
    (event) => {
      if (
        event.target ===
        employeeEditModal
      ) {
        closeEmployeeEditModal();
      }
    }
  );

  regionEditModal?.addEventListener(
    "click",
    (event) => {
      if (
        event.target ===
        regionEditModal
      ) {
        closeRegionEditModal();
      }
    }
  );


  /* ESC로 모달 닫기 */

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") {
        return;
      }

      if (
        employeeEditModal
          ?.classList
          .contains("open")
      ) {
        closeEmployeeEditModal();
        return;
      }

      if (
        regionEditModal
          ?.classList
          .contains("open")
      ) {
        closeRegionEditModal();
      }
    }
  );
}

function syncDailyNoteEditor() {
  if (
    !dailyNoteDate ||
    !dailyNoteInput ||
    !dailyNoteType
  ) {
    return;
  }

  if (!dailyNoteDate.value) {
    const today = new Date();

    const isCurrentMonth =
      today.getFullYear() ===
        selectedYear &&
      today.getMonth() ===
        selectedMonth;

    dailyNoteDate.value =
      isCurrentMonth
        ? toLocalDateKey(
            selectedYear,
            selectedMonth,
            today.getDate()
          )
        : toLocalDateKey(
            selectedYear,
            selectedMonth,
            1
          );
  }

  const noteData =
    dailyNotes.get(
      dailyNoteDate.value
    );

  dailyNoteInput.value =
    noteData?.content || "";

  dailyNoteType.value =
    noteData?.dayType ||
    "normal";
}

async function saveDailyNote() {
  const noteDate =
    dailyNoteDate.value;

  const content =
    dailyNoteInput.value.trim();

  const dayType =
    dailyNoteType.value ||
    "normal";

  if (!noteDate) {
    alert(
      "날짜를 선택해 주세요."
    );

    return;
  }

  if (
    dayType === "normal" &&
    !content
  ) {
    alert(
      "기타사항을 입력하거나 연차를 선택해 주세요."
    );

    return;
  }

  saveDailyNoteBtn.disabled = true;
  saveDailyNoteBtn.textContent =
    "저장 중...";

  try {
    const { error } =
      await supabase
        .from(
          "employee_daily_notes"
        )
        .upsert(
          {
            user_id:
              targetUserId,

            note_date:
              noteDate,

            day_type:
              dayType,

            content:
              content,

            updated_at:
              new Date()
                .toISOString(),
          },
          {
            onConflict:
              "user_id,note_date",
          }
        );

    if (error) {
      throw error;
    }

    dailyNotes.set(
      noteDate,
      {
        content,
        dayType,
      }
    );

    renderAttendanceTable(
      currentAttendanceRecords
    );

    alert(
      dayType === "annual_leave"
        ? "연차가 등록되었습니다."
        : "기타사항이 저장되었습니다."
    );
  } catch (error) {
    console.error(
      "기타사항 저장 실패:",
      error
    );

    alert(
      `저장에 실패했습니다.\n${
        error.message || ""
      }`
    );
  } finally {
    saveDailyNoteBtn.disabled =
      false;

    saveDailyNoteBtn.textContent =
      "기타사항 저장";

    dailyNoteType.value = "normal";
  }
}


async function deleteDailyNote() {
  const noteDate =
    dailyNoteDate.value;

  if (!noteDate) {
    return;
  }

  const confirmed = confirm(
    `${noteDate} 기타사항을 삭제하시겠습니까?`
  );

  if (!confirmed) return;

  const { error } = await supabase
    .from("employee_daily_notes")
    .delete()
    .eq("user_id", targetUserId)
    .eq("note_date", noteDate);

  if (error) {
    alert(
      "기타사항을 삭제하지 못했습니다."
    );

    console.error(error);
    return;
  }

  dailyNotes.delete(noteDate);
  dailyNoteInput.value = "";

  renderAttendanceTable(
    currentAttendanceRecords
  );

  alert(
    "기타사항이 삭제되었습니다."
  );
}

async function init() {
  currentEmployeeData =
    await fetchEmployeeProfile();

  if (!currentEmployeeData) {
    return;
  }

  renderProfileUI(
    currentEmployeeData
  );

  await loadAndRenderEmployeeAssignments();

  setupEventListeners();

  const today = new Date();

  const todayStr =
    `${today.getFullYear()}-` +
    `${String(
      today.getMonth() + 1
    ).padStart(2, "0")}-` +
    `${String(
      today.getDate()
    ).padStart(2, "0")}`;

  const firstDay =
    `${selectedYear}-` +
    `${String(
      selectedMonth + 1
    ).padStart(2, "0")}-01`;

  if (attendanceStartDate) {
    attendanceStartDate.value =
      firstDay;
  }

  if (attendanceEndDate) {
    attendanceEndDate.value =
      todayStr;
  }

  attendanceExpanded = false;
  await fetchAndRenderAttendance();

  openRegionFromEmployeeEditBtn
  ?.addEventListener(
    "click",
    () => {
      closeEmployeeEditModal();
      openRegionEditModal();
    }
  );
}

init();

/* =========================================================
   직원 상세 — 월간 근무 일정
   기존 admin-employee-detail.js 맨 아래에 추가
========================================================= */

(async function initEmployeeMonthlySchedule() {
  const host = document.getElementById("employeeSchedule");

  if (!host) return;

  // 같은 화면에서 중복 실행 방지
  if (host.dataset.scheduleInitialized === "true") return;
  host.dataset.scheduleInitialized = "true";

  const [
    { default: scheduleDb },
    { requireAdmin: requireScheduleAdmin },
  ] = await Promise.all([
    import("./supabase.js"),
    import("./adminAuth.js"),
  ]);

  const employeeId =
    new URLSearchParams(location.search).get("id");

  const pad = (value) =>
    String(value).padStart(2, "0");

  const escapeHtml = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");

  function getTodayKey() {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }

  let currentMonth = getTodayKey().slice(0, 7);

  let scheduleRows = [];
  let workplaces = [];
  let originalValues = new Map();
  let selectedDates = new Set();

  let busy = false;
  let loaded = false;

  /* -------------------------
     날짜·변경 상태
  ------------------------- */

  function addDays(dateKey, count) {
    const date = new Date(`${dateKey}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + count);

    return date.toISOString().slice(0, 10);
  }

  function koreaDateTime(value) {
    if (!value) {
      return {
        date: "",
        time: "",
      };
    }

    const timestamp = Date.parse(value);

    if (!Number.isFinite(timestamp)) {
      throw new Error("저장된 일정의 날짜 형식이 올바르지 않습니다.");
    }

    const shifted = new Date(
      timestamp + 9 * 60 * 60 * 1000
    ).toISOString();

    return {
      date: shifted.slice(0, 10),
      time: shifted.slice(11, 16),
    };
  }

  function serializeRow(row) {
    return JSON.stringify([
      row.kind,
      row.workplaceId,
      row.label,
      row.start,
      row.end,
      row.nextDay,
      row.memo,
    ]);
  }

  function getChangedRows() {
    return scheduleRows.filter(
      (row) =>
        serializeRow(row) !==
        originalValues.get(row.date)
    );
  }

  function confirmDiscard() {
    return (
      getChangedRows().length === 0 ||
      window.confirm(
        "저장하지 않은 일정 변경을 취소할까요?"
      )
    );
  }

  function showMessage(text, isError = false) {
    const element =
      host.querySelector(".es-message");

    if (!element) return;

    element.textContent = text;
    element.dataset.error = String(isError);
  }

  function setBusy(value) {
    busy = value;

    const fieldset =
      host.querySelector("fieldset");

    if (fieldset) {
      fieldset.disabled = value;
    }
  }

  /* -------------------------
     선택 항목
  ------------------------- */

  function workplaceOptions(selectedId = "") {
    return `
      <option value="">근무지 선택</option>

      ${workplaces.map((workplace) => `
        <option
          value="${escapeHtml(workplace.id)}"
          ${
            String(workplace.id) === String(selectedId)
              ? "selected"
              : ""
          }
        >
          ${escapeHtml(workplace.name)}
          ${
            workplace.is_active === false
              ? " (사용 중지)"
              : ""
          }
        </option>
      `).join("")}
    `;
  }

  function kindOptions(selectedKind) {
    const options = [
      ["inherit", "개별 일정 없음"],
      ["work", "근무"],
      ["off", "휴무"],
    ];

    return options.map(([value, label]) => `
      <option
        value="${value}"
        ${selectedKind === value ? "selected" : ""}
      >
        ${label}
      </option>
    `).join("");
  }

  /* -------------------------
     화면 구성
  ------------------------- */

  function renderShell() {
    host.innerHTML = `
      <fieldset>
        <div class="es-header">
          <div>
            <h2>월간 근무 일정</h2>

            <p class="es-description">
              날짜를 선택해 일괄 변경하거나,
              아래 표에서 그달 전체 일정을 수정할 수 있습니다.
            </p>
          </div>

          <div class="es-navigation">
            <button type="button" data-action="prev">
              ‹ 이전
            </button>

            <input
              type="month"
              data-month
              aria-label="조회 월"
              value="${currentMonth}"
            />

            <button type="button" data-action="next">
              다음 ›
            </button>
          </div>
        </div>

        <section class="es-import" aria-label="일정표 이미지 읽기">
          <div>
            <h3>일정표 이미지 읽기</h3>
            <p class="es-description">
              이미지를 읽은 뒤 원본과 인식 내용을 비교해 주세요.
              인식 결과는 아직 근무 일정에 반영되지 않습니다.
            </p>
          </div>

          <div class="es-import-tools">
            <label>
              일정표 이미지
              <input
                type="file"
                data-ocr-file
                accept="image/jpeg,image/png,image/webp"
              >
            </label>

            <button type="button" data-action="ocr-read">
              이미지 글자 읽기
            </button>

            <button type="button" data-action="ocr-clear">
              이미지·인식 내용 지우기
            </button>
          </div>

          <p
            class="es-description"
            data-ocr-status
            role="status"
            aria-live="polite"
          ></p>

          <div class="es-import-preview" hidden>
            <figure>
              <img data-ocr-image alt="선택한 일정표 원본">
              <figcaption>선택한 원본 이미지</figcaption>
            </figure>

            <label>
              인식 내용 · 직접 수정 가능
              <textarea
                data-ocr-text
                rows="12"
                spellcheck="false"
                placeholder="이미지에서 읽은 글자가 표시됩니다."
              ></textarea>
            </label>
          </div>
          <div data-ocr-review></div>
        </section>

        <div data-schedule-builder></div>
        <div class="es-calendar-scroll">
          <div class="es-calendar"></div>
        </div>

        <div class="es-bulk">
          <button type="button" data-action="all">
            전체 날짜 선택
          </button>

          <button type="button" data-action="none">
            선택 해제
          </button>

          <strong data-selected-count>
            0일 선택
          </strong>

          <label>
            일정 구분
            <select data-bulk="kind">
              ${kindOptions("work")}
            </select>
          </label>

          <label>
            근무지
            <select data-bulk="workplaceId">
              ${workplaceOptions()}
            </select>
          </label>

          <label>
            근무명
            <input
              data-bulk="label"
              maxlength="50"
              placeholder="주간·오후·야간"
            />
          </label>

          <label>
            출근
            <input
              type="time"
              data-bulk="start"
            />
          </label>

          <label>
            퇴근
            <input
              type="time"
              data-bulk="end"
            />
          </label>

          <label>
            익일 퇴근
            <input
              type="checkbox"
              data-bulk="nextDay"
            />
          </label>

          <button type="button" data-action="bulk">
            선택 날짜에 넣기
          </button>
        </div>

        <p class="es-description">
          ‘개별 일정 없음’은 휴무가 아닙니다.
          저장된 개별 일정이 있으면 확정 저장 시 삭제합니다.
          다음 날 퇴근하는 일정은 ‘익일’을 체크하세요.
          선택 날짜 일괄 변경 시 메모는 유지됩니다.
        </p>

        <div class="es-table-scroll">
          <table>
            <thead>
              <tr>
                <th>선택</th>
                <th>날짜</th>
                <th>구분</th>
                <th>근무지</th>
                <th>근무명</th>
                <th>출근</th>
                <th>퇴근</th>
                <th>익일</th>
                <th>메모</th>
              </tr>
            </thead>

            <tbody></tbody>
          </table>
        </div>

        <div class="es-actions">
          <strong data-change-count>
            변경 0일
          </strong>

          <div>
            <button type="button" data-action="reload">
              변경 취소·다시 불러오기
            </button>

            <button
              type="button"
              class="es-primary"
              data-action="save"
            >
              변경 일정 확정 저장
            </button>
          </div>
        </div>
      </fieldset>

      <p
        class="es-message"
        role="status"
        aria-live="polite"
      ></p>
    `;

    renderTable();
    syncBulkFields();
    mountScheduleBuilder();
  }

  function renderCalendar() {
    const calendar =
      host.querySelector(".es-calendar");

    if (!calendar) return;

    const firstWeekday = new Date(
      `${currentMonth}-01T00:00:00Z`
    ).getUTCDay();

    calendar.innerHTML = `
      ${["일", "월", "화", "수", "목", "금", "토"]
        .map((day) => `
          <div class="es-weekday">${day}</div>
        `)
        .join("")}

      ${Array.from(
        { length: firstWeekday },
        () => '<div aria-hidden="true"></div>'
      ).join("")}

      ${scheduleRows.map((row) => {
        const workplace = workplaces.find(
          (item) =>
            String(item.id) === row.workplaceId
        );

        const label =
          row.kind === "off"
            ? "휴무"
            : row.kind === "work"
              ? row.label || "근무"
              : "개별 일정 없음";

        const time =
          row.kind === "work"
            ? `${row.start || "--:--"} ~ ${
                row.nextDay ? "익일 " : ""
              }${row.end || "--:--"}`
            : "";

        const changed =
          serializeRow(row) !==
          originalValues.get(row.date);

        return `
          <button
            type="button"
            class="es-day"
            data-date="${row.date}"
            data-kind="${row.kind}"
            aria-pressed="${selectedDates.has(row.date)}"
            aria-label="${row.date} ${escapeHtml(label)} 선택"
          >
            <strong>
              ${Number(row.date.slice(-2))}
              ${changed ? " ·" : ""}
            </strong>

            <span>${escapeHtml(label)}</span>
            <span>${escapeHtml(time)}</span>

            <small>
              ${escapeHtml(workplace?.name || "")}
            </small>
          </button>
        `;
      }).join("")}
    `;

    host.querySelector(
      "[data-selected-count]"
    ).textContent = `${selectedDates.size}일 선택`;

    host.querySelector(
      "[data-change-count]"
    ).textContent =
      `변경 ${getChangedRows().length}일`;
  }

  function renderTable() {
    const tbody = host.querySelector("tbody");

    if (!tbody) return;

    tbody.innerHTML = scheduleRows.map((row) => {
      const disabled =
        row.kind !== "work" ? "disabled" : "";

      return `
        <tr data-row-date="${row.date}">
          <td>
            <input
              type="checkbox"
              data-select-date="${row.date}"
              aria-label="${row.date} 선택"
              ${selectedDates.has(row.date) ? "checked" : ""}
            />
          </td>

          <td>${row.date.slice(5)}</td>

          <td>
            <select
              data-field="kind"
              aria-label="${row.date} 일정 구분"
            >
              ${kindOptions(row.kind)}
            </select>
          </td>

          <td>
            <select
              data-field="workplaceId"
              aria-label="${row.date} 근무지"
              ${disabled}
            >
              ${workplaceOptions(row.workplaceId)}
            </select>
          </td>

          <td>
            <input
              data-field="label"
              aria-label="${row.date} 근무명"
              value="${escapeHtml(row.label)}"
              maxlength="50"
              placeholder="주간·야간 등"
              ${disabled}
            />
          </td>

          <td>
            <input
              type="time"
              data-field="start"
              aria-label="${row.date} 출근 예정 시간"
              value="${row.start}"
              ${disabled}
            />
          </td>

          <td>
            <input
              type="time"
              data-field="end"
              aria-label="${row.date} 퇴근 예정 시간"
              value="${row.end}"
              ${disabled}
            />
          </td>

          <td>
            <input
              type="checkbox"
              data-field="nextDay"
              aria-label="${row.date} 다음 날 퇴근"
              ${row.nextDay ? "checked" : ""}
              ${disabled}
            />
          </td>

          <td>
            <input
              data-field="memo"
              aria-label="${row.date} 일정 메모"
              value="${escapeHtml(row.memo)}"
              maxlength="500"
              ${
                row.kind === "inherit"
                  ? "disabled"
                  : ""
              }
            />
          </td>
        </tr>
      `;
    }).join("");

    renderCalendar();
  }

  function syncBulkFields() {
    const kind = host.querySelector(
      '[data-bulk="kind"]'
    )?.value;

    for (const field of [
      "workplaceId",
      "label",
      "start",
      "end",
      "nextDay",
    ]) {
      const input = host.querySelector(
        `[data-bulk="${field}"]`
      );

      if (input) {
        input.disabled = kind !== "work";
      }
    }
  }

  /* -------------------------
     월간 일정 조회
  ------------------------- */

  async function loadMonth(nextMonth) {
    if (!/^\d{4}-\d{2}$/.test(nextMonth)) {
      showMessage("조회 월을 선택해 주세요.", true);
      return;
    }

    setBusy(true);

    try {
      const [year, monthNumber] =
        nextMonth.split("-").map(Number);

      if (
        year < 1900 ||
        year > 9998 ||
        monthNumber < 1 ||
        monthNumber > 12
      ) {
        throw new Error("올바른 연월을 선택해 주세요.");
      }

      const days = new Date(
        Date.UTC(year, monthNumber, 0)
      ).getUTCDate();

      const { data, error } = await scheduleDb
        .from("employee_schedule_days")
        .select("*")
        .eq("user_id", employeeId)
        .gte("work_date", `${nextMonth}-01`)
        .lte(
          "work_date",
          `${nextMonth}-${pad(days)}`
        )
        .order("work_date");

      if (error) throw error;

      const savedByDate = new Map(
        (data || []).map((item) => [
          item.work_date,
          item,
        ])
      );

      const nextRows = Array.from(
        { length: days },
        (_, index) => {
          const date =
            `${nextMonth}-${pad(index + 1)}`;

          const item = savedByDate.get(date);
          const start =
            koreaDateTime(item?.starts_at);
          const end =
            koreaDateTime(item?.ends_at);

          if (
            item?.day_type === "work" &&
            end.date !== date &&
            end.date !== addDays(date, 1)
          ) {
            throw new Error(
              `${date}: 다음다음 날 이후까지 이어지는 일정이 있습니다. ` +
              "현재 화면에서는 편집할 수 없으니 등록 내용을 확인해 주세요."
            );
          }

          return {
            date,
            kind: item?.day_type || "inherit",

            workplaceId:
              item?.workplace_id == null
                ? ""
                : String(item.workplace_id),

            label: item?.shift_label || "",
            start: start.time,
            end: end.time,

            nextDay: Boolean(
              end.date && end.date !== date
            ),

            memo: item?.memo || "",
            revision: item?.revision || 0,
          };
        }
      );

      currentMonth = nextMonth;
      scheduleRows = nextRows;
      selectedDates = new Set();

      originalValues = new Map(
        scheduleRows.map((row) => [
          row.date,
          serializeRow(row),
        ])
      );

      loaded = true;

      renderShell();
      showMessage("일정을 불러왔습니다.");
    } catch (error) {
      const monthInput =
        host.querySelector("[data-month]");

      if (monthInput) {
        monthInput.value = currentMonth;
      }

      showMessage(
        `일정을 불러오지 못했습니다.\n${error.message || ""}`,
        true
      );
    } finally {
      setBusy(false);
    }
  }

  async function moveMonth(offset) {
    if (!confirmDiscard()) return;

    const [year, monthNumber] =
      currentMonth.split("-").map(Number);

    const date = new Date(
      Date.UTC(year, monthNumber - 1 + offset, 1)
    );

    await loadMonth(
      `${date.getUTCFullYear()}-${pad(
        date.getUTCMonth() + 1
      )}`
    );
  }

  /* -------------------------
     일괄 변경
  ------------------------- */

  function applyBulk() {
    if (!selectedDates.size) {
      showMessage(
        "변경할 날짜를 먼저 선택해 주세요.",
        true
      );
      return;
    }

    const read = (field) =>
      host.querySelector(
        `[data-bulk="${field}"]`
      ).value;

    const kind = read("kind");

    for (const row of scheduleRows) {
      if (!selectedDates.has(row.date)) continue;

      row.kind = kind;

      if (kind === "work") {
        row.workplaceId = read("workplaceId");
        row.label = read("label");
        row.start = read("start");
        row.end = read("end");

        row.nextDay = host.querySelector(
          '[data-bulk="nextDay"]'
        ).checked;
      } else {
        clearWorkFields(row);

        if (kind === "inherit") {
          row.memo = "";
        }
      }
    }

    renderTable();

    showMessage(
      "미리보기에 반영했습니다. 확정 저장을 눌러야 서버에 저장됩니다."
    );
  }

  function clearWorkFields(row) {
    row.workplaceId = "";
    row.label = "";
    row.start = "";
    row.end = "";
    row.nextDay = false;
  }

  /* -------------------------
     저장 데이터 검증
  ------------------------- */

  function createPayload(row) {
    const base = {
      user_id: employeeId,
      work_date: row.date,
      expected_revision: row.revision,
    };

    if (row.kind === "inherit") {
      return {
        ...base,
        action: "delete",
      };
    }

    if (row.kind === "off") {
      return {
        ...base,
        action: "save",
        day_type: "off",
        workplace_id: null,
        shift_label: "휴무",
        starts_at: null,
        ends_at: null,
        memo: row.memo.trim(),
      };
    }

    const workplace = workplaces.find(
      (item) =>
        String(item.id) === row.workplaceId
    );

    if (
      !workplace ||
      workplace.is_active === false
    ) {
      throw new Error(
        `${row.date}: 사용 중인 근무지를 선택해 주세요.`
      );
    }

    if (!row.start || !row.end) {
      throw new Error(
        `${row.date}: 출근·퇴근 예정 시간을 입력해 주세요.`
      );
    }

    const endDate = row.nextDay
      ? addDays(row.date, 1)
      : row.date;

    const start = new Date(
      `${row.date}T${row.start}:00+09:00`
    );

    const end = new Date(
      `${endDate}T${row.end}:00+09:00`
    );

    if (
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      end <= start
    ) {
      throw new Error(
        `${row.date}: 퇴근은 출근 이후여야 합니다. ` +
        "다음 날 퇴근하는 야간 근무는 ‘익일’을 체크해 주세요."
      );
    }

    return {
      ...base,
      action: "save",
      day_type: "work",
      workplace_id: Number(row.workplaceId),
      shift_label: row.label.trim(),
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      memo: row.memo.trim(),
    };
  }

  /* -------------------------
     확정 저장
  ------------------------- */

  async function saveSchedules() {
    const changed = getChangedRows();

    if (!changed.length) {
      showMessage("변경된 일정이 없습니다.");
      return;
    }

    let payload;

    try {
      payload = changed.map(createPayload);
    } catch (error) {
      showMessage(error.message, true);
      return;
    }

    const hasPast = changed.some(
      (row) => row.date < getTodayKey()
    );

    const question =
      `${changed.length}일의 변경 일정을 저장할까요?` +
      (
        hasPast
          ? "\n과거 날짜가 포함되어 있습니다. 실제 출퇴근 시각은 변경되지 않습니다."
          : ""
      );

    if (!window.confirm(question)) return;

    setBusy(true);

    try {
      const { error } = await scheduleDb.rpc(
        "admin_apply_schedule_days",
        {
          p_rows: payload,
        }
      );

      if (error) throw error;

      // 저장된 값과 화면 값을 일치시킵니다.
      for (const row of changed) {
        if (row.kind === "inherit") {
          row.revision = 0;
          row.memo = "";
          clearWorkFields(row);
        } else {
          row.revision += 1;
          row.memo = row.memo.trim();

          if (row.kind === "off") {
            clearWorkFields(row);
            row.label = "휴무";
          } else {
            row.label = row.label.trim();
          }
        }

        originalValues.set(
          row.date,
          serializeRow(row)
        );
      }

      renderTable();

      showMessage(
        "변경 일정을 저장했습니다."
      );
    } catch (error) {
      const detail = String(
        error.message || ""
      );

      let text =
        `저장하지 못했습니다.\n${detail}`;

      if (
        detail.includes(
          "SCHEDULE_CHANGED_RELOAD_REQUIRED"
        )
      ) {
        text =
          "다른 관리자가 일정을 변경했습니다. " +
          "현재 변경 내용을 확인한 뒤 다시 불러와 수정해 주세요.";
      } else if (
        detail.includes("EMPLOYEE_NOT_ACTIVE")
      ) {
        text =
          "활성 상태인 직원의 일정만 저장할 수 있습니다.";
      } else if (
        detail.includes("ADMIN_ONLY")
      ) {
        text =
          "관리자 로그인 상태와 권한을 확인해 주세요.";
      } else if (
        detail.includes("WORKPLACE_NOT_ACTIVE")
      ) {
        text =
          "삭제되었거나 사용 중지된 근무지가 포함되어 있습니다.";
      }

      showMessage(text, true);
    } finally {
      setBusy(false);
    }
  }

  /* -------------------------
     입력 이벤트
  ------------------------- */

  function updateRowFromInput(input) {
    const field = input.dataset.field;
    const tr = input.closest("[data-row-date]");

    if (!field || !tr) return;

    const row = scheduleRows.find(
      (item) =>
        item.date === tr.dataset.rowDate
    );

    if (!row) return;

    row[field] =
      input.type === "checkbox"
        ? input.checked
        : input.value;

    if (field === "kind") {
      if (row.kind !== "work") {
        clearWorkFields(row);

        if (row.kind === "inherit") {
          row.memo = "";
        }
      }

      renderTable();
    } else {
      renderCalendar();
    }
  }

  function setOcrStatus(message) {
    const status =
      host.querySelector("[data-ocr-status]");

    if (status) {
      status.textContent = message;
    }
  }

  function clearScheduleOcr() {
    const fileInput =
      host.querySelector("[data-ocr-file]");

    const image =
      host.querySelector("[data-ocr-image]");

    const text =
      host.querySelector("[data-ocr-text]");

    const preview =
      host.querySelector(".es-import-preview");

    if (fileInput) fileInput.value = "";
    if (text) text.value = "";

    if (image) {
      image.removeAttribute("src");
    }

    if (preview) {
      preview.hidden = true;
    }

    const review =
      host.querySelector("[data-ocr-review]");

    if (review) {
      review.innerHTML = "";
      review.onclick = null;
      review.onchange = null;
    }

    setOcrStatus("");
  }

  async function readScheduleImage() {
    const fileInput =
      host.querySelector("[data-ocr-file]");

    const file = fileInput?.files?.[0];

    if (!file) {
      setOcrStatus("먼저 일정표 이미지를 선택해 주세요.");
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setOcrStatus(
        "JPG, PNG, WEBP 이미지만 사용할 수 있습니다."
      );
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setOcrStatus(
        "15MB 이하의 이미지를 선택해 주세요."
      );
      return;
    }

    if (!window.Tesseract?.createWorker) {
      setOcrStatus(
        "OCR 실행 파일을 불러오지 못했습니다. 스크립트 경로를 확인해 주세요."
      );
      return;
    }

    const text =
      host.querySelector("[data-ocr-text]");

    if (
      text.value.trim() &&
      !confirm(
        "현재 인식 내용을 새 이미지의 인식 결과로 바꿀까요?"
      )
    ) {
      return;
    }

    const preview =
      host.querySelector(".es-import-preview");

    const image =
      host.querySelector("[data-ocr-image]");

    const assetBase = new URL(
      "../vendor/tesseract/",
      import.meta.url
    );

    let worker = null;
    let imageUrl = null;

    setBusy(true);
    text.value = "";

    const review =
      host.querySelector("[data-ocr-review]");

    if (review) {
      review.innerHTML = "";
      review.onclick = null;
      review.onchange = null;
    }

    try {
      imageUrl = URL.createObjectURL(file);

      image.src = imageUrl;
      preview.hidden = false;

      setOcrStatus("이미지를 확인하고 있습니다.");

      await image.decode();

      /*
        지나치게 큰 이미지는 브라우저 메모리 사용량이
        커질 수 있으므로 인식 전에 제한합니다.
      */
      const pixelCount =
        image.naturalWidth * image.naturalHeight;

      if (pixelCount > 24000000) {
        throw new Error(
          "이미지 해상도가 너무 큽니다. 가로·세로 크기를 줄이거나 필요한 부분만 잘라 주세요."
        );
      }

      setOcrStatus(
        "글자 인식기를 준비하고 있습니다. 처음에는 시간이 걸릴 수 있습니다."
      );

      worker = await window.Tesseract.createWorker(
        ["kor", "eng"],
        1,
        {
          workerPath: new URL(
            "worker.min.js",
            assetBase
          ).href,

          corePath: new URL(
            "core/",
            assetBase
          ).href,

          langPath: new URL(
            "lang/",
            assetBase
          ).href,

          workerBlobURL: false,

          logger(message) {
            if (
              message.status === "recognizing text"
            ) {
              const percent = Math.round(
                (message.progress || 0) * 100
              );

              setOcrStatus(
                `일정표 글자를 읽는 중입니다. ${percent}%`
              );
            }
          },
        }
      );

      const result = await worker.recognize(file);

      text.value = result.data.text.trim();

      if (!text.value) {
        setOcrStatus(
          "읽을 수 있는 글자를 찾지 못했습니다. 더 선명한 이미지를 선택해 주세요."
        );
        return;
      }

      renderScheduleOcrReview();

      setOcrStatus(
        "날짜별 검토 화면을 만들었습니다. 원본과 비교해 확인할 날짜를 선택해 주세요. 일정은 아직 저장되지 않았습니다."
      );
    } catch (error) {
      console.error("일정표 OCR 오류:", error);

      setOcrStatus(
        error.message ||
        "이미지를 읽지 못했습니다. 이미지와 OCR 파일 경로를 확인해 주세요."
      );
    } finally {
      try {
        if (worker) {
          await worker.terminate();
        }
      } catch (error) {
        console.warn("OCR 종료 오류:", error);
      }

      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
      }

      setBusy(false);
    }
  }

  function mountScheduleBuilder() {
    const root =
      host.querySelector("[data-schedule-builder]");

    if (!root || !scheduleRows.length) return;

    const firstDate = scheduleRows[0].date;
    const lastDate =
      scheduleRows[scheduleRows.length - 1].date;

    /*
      아래 시간은 입력 예시입니다.
      관리자가 확인해야 생성할 수 있습니다.
    */
    const examples = [
      ["day", "주간", "09:00", "18:00", false],
      ["evening", "오후", "13:00", "21:00", false],
      ["night", "야간", "22:00", "06:00", true],
    ];

    let sequence = [];

    root.innerHTML = `
      <section class="es-builder">
        <h3>규칙으로 일정 만들기</h3>

        <p class="es-description">
          근무 규칙을 선택하면 현재 월의 일정이 채워집니다.
          생성 후 달력에서 수정하고 확정 저장하세요.
        </p>

        <div class="es-builder-fields">
          <label>
            만드는 방법
            <select data-rule-mode>
              <option value="weekly">매주 같은 요일</option>
              <option value="cycle">근무 순서 반복</option>
            </select>
          </label>

          <label>
            적용 시작일
            <input
              type="date"
              data-rule-from
              min="${firstDate}"
              max="${lastDate}"
              value="${firstDate}"
            >
          </label>

          <label>
            적용 종료일
            <input
              type="date"
              data-rule-to
              min="${firstDate}"
              max="${lastDate}"
              value="${lastDate}"
            >
          </label>

          <label>
            근무지
            <select data-rule-place>
              ${workplaceOptions()}
            </select>
          </label>
        </div>

        <details class="es-rule-times" open>
          <summary>근무 이름과 시간 설정</summary>

          <p class="es-description">
            아래 시간은 예시입니다. 실제 근무시간으로 변경해 주세요.
          </p>

          <div class="es-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>근무명</th>
                  <th>출근</th>
                  <th>퇴근</th>
                  <th>익일 퇴근</th>
                </tr>
              </thead>

              <tbody>
                ${examples.map(([key, name, start, end, next]) => `
                  <tr data-rule-template="${key}">
                    <td>
                      <input
                        data-template-name
                        value="${name}"
                        maxlength="50"
                        aria-label="근무명"
                      >
                    </td>

                    <td>
                      <input
                        type="time"
                        data-template-start
                        value="${start}"
                        aria-label="출근 시간"
                      >
                    </td>

                    <td>
                      <input
                        type="time"
                        data-template-end
                        value="${end}"
                        aria-label="퇴근 시간"
                      >
                    </td>

                    <td>
                      <input
                        type="checkbox"
                        data-template-next
                        aria-label="익일 퇴근"
                        ${next ? "checked" : ""}
                      >
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </details>

        <div data-weekly-options>
          <div class="es-builder-days">
            ${["일", "월", "화", "수", "목", "금", "토"]
              .map((name, day) => `
                <label>
                  <input
                    type="checkbox"
                    data-rule-weekday
                    value="${day}"
                    ${day >= 1 && day <= 5 ? "checked" : ""}
                  >
                  ${name}요일
                </label>
              `).join("")}
          </div>

          <div class="es-builder-fields">
            <label>
              선택한 요일의 근무
              <select data-weekly-template>
                <option value="day">주간</option>
                <option value="evening">오후</option>
                <option value="night">야간</option>
              </select>
            </label>

            <label>
              선택하지 않은 요일
              <select data-weekly-other>
                <option value="keep">기존 일정 유지</option>
                <option value="off">휴무로 변경</option>
              </select>
            </label>
          </div>
        </div>

        <div data-cycle-options hidden>
          <label class="es-builder-anchor">
            반복의 첫째 날
            <input
              type="date"
              data-cycle-anchor
              value="${firstDate}"
            >
          </label>

          <p class="es-description">
            아래 버튼을 하루씩 순서대로 누르세요.
            예: 주간 → 주간 → 야간 → 휴무.
            이전 달부터 이어지는 반복은 실제 시작일을 입력하세요.
          </p>

          <div class="es-builder-sequence-tools">
            <button type="button" data-sequence-add="day">주간 추가</button>
            <button type="button" data-sequence-add="evening">오후 추가</button>
            <button type="button" data-sequence-add="night">야간 추가</button>
            <button type="button" data-sequence-add="off">휴무 추가</button>
            <button type="button" data-sequence-clear>순서 비우기</button>
          </div>

          <div
            class="es-builder-sequence"
            data-sequence-list
            aria-label="반복 순서"
          ></div>
        </div>

        <label class="es-builder-confirm">
          <input type="checkbox" data-rule-confirm>
          근무지, 시간, 적용 기간과 반복 규칙을 확인했습니다.
        </label>

        <button
          type="button"
          class="es-primary"
          data-rule-generate
        >
          월간 미리보기에 적용
        </button>

        <p
          class="es-description"
          data-rule-message
          role="status"
          aria-live="polite"
        ></p>
      </section>
    `;

    const get = (selector) =>
      root.querySelector(selector);

    function tell(message) {
      get("[data-rule-message]").textContent = message;
    }

    function templateName(key) {
      if (key === "off") return "휴무";

      return root.querySelector(
        `[data-rule-template="${key}"] [data-template-name]`
      ).value.trim() || "이름 없는 근무";
    }

    function refreshNames() {
      root.querySelectorAll("[data-sequence-add]")
        .forEach((button) => {
          button.textContent =
            `${templateName(button.dataset.sequenceAdd)} 추가`;
        });

      Array.from(
        get("[data-weekly-template]").options
      ).forEach((option) => {
        option.textContent = templateName(option.value);
      });

      get("[data-sequence-list]").innerHTML =
        sequence.length
          ? sequence.map((key, index) => `
              <button
                type="button"
                data-sequence-remove="${index}"
                title="누르면 이 날을 순서에서 제거합니다"
              >
                ${index + 1}일째
                ${escapeHtml(templateName(key))} ×
              </button>
            `).join("")
          : '<span>아직 반복 순서를 선택하지 않았습니다.</span>';
    }

    function dateNumber(value) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new Error("날짜를 올바르게 입력해 주세요.");
      }

      const number = Date.parse(`${value}T00:00:00Z`);

      if (
        !Number.isFinite(number) ||
        new Date(number).toISOString().slice(0, 10) !== value
      ) {
        throw new Error("존재하지 않는 날짜입니다.");
      }

      return number / 86400000;
    }

    function readTemplate(key, workplaceId) {
      if (key === "off") {
        return {
          kind: "off",
          workplaceId: "",
          label: "휴무",
          start: "",
          end: "",
          nextDay: false,
        };
      }

      const row = root.querySelector(
        `[data-rule-template="${key}"]`
      );

      const label =
        row.querySelector("[data-template-name]").value.trim();

      const start =
        row.querySelector("[data-template-start]").value;

      const end =
        row.querySelector("[data-template-end]").value;

      const nextDay =
        row.querySelector("[data-template-next]").checked;

      if (!label || !start || !end) {
        throw new Error(
          "사용할 근무의 이름과 출퇴근 시간을 입력해 주세요."
        );
      }

      if (
        !/^\d{2}:\d{2}$/.test(start) ||
        !/^\d{2}:\d{2}$/.test(end)
      ) {
        throw new Error("출퇴근 시간 형식을 확인해 주세요.");
      }

      const minutes = (time) => {
        const [hour, minute] = time.split(":").map(Number);

        if (hour > 23 || minute > 59) {
          throw new Error("출퇴근 시간 범위를 확인해 주세요.");
        }

        return hour * 60 + minute;
      };

      const duration =
        minutes(end) + (nextDay ? 1440 : 0) - minutes(start);

      if (duration <= 0 || duration > 1440) {
        throw new Error(
          `${label}: 퇴근은 출근 이후여야 하고, 근무 구간은 24시간 이내여야 합니다. 익일 설정을 확인해 주세요.`
        );
      }

      return {
        kind: "work",
        workplaceId,
        label,
        start,
        end,
        nextDay,
      };
    }

    function generate() {
      if (busy || !loaded) return;

      try {
        if (!get("[data-rule-confirm]").checked) {
          throw new Error(
            "설정 내용을 확인한 뒤 확인란을 체크해 주세요."
          );
        }

        const from = get("[data-rule-from]").value;
        const to = get("[data-rule-to]").value;

        const fromNumber = dateNumber(from);
        const toNumber = dateNumber(to);

        if (
          fromNumber > toNumber ||
          from < firstDate ||
          to > lastDate
        ) {
          throw new Error(
            "적용 기간은 현재 표시된 월 안에서 선택해 주세요."
          );
        }

        const mode = get("[data-rule-mode]").value;
        const workplaceId = get("[data-rule-place]").value;

        const weekdays = new Set(
          Array.from(
            root.querySelectorAll("[data-rule-weekday]:checked"),
            (input) => Number(input.value)
          )
        );

        let anchorNumber = 0;

        if (mode === "cycle") {
          if (!sequence.length) {
            throw new Error("반복할 근무 순서를 추가해 주세요.");
          }

          anchorNumber = dateNumber(
            get("[data-cycle-anchor]").value
          );

          if (anchorNumber > fromNumber) {
            throw new Error(
              "반복의 첫째 날은 적용 시작일보다 늦을 수 없습니다."
            );
          }
        } else if (!weekdays.size) {
          throw new Error("근무할 요일을 선택해 주세요.");
        }

        const candidates = [];

        for (const row of scheduleRows) {
          if (row.date < from || row.date > to) continue;

          let key;

          if (mode === "cycle") {
            const offset = dateNumber(row.date) - anchorNumber;
            key = sequence[offset % sequence.length];
          } else {
            const weekday = new Date(
              `${row.date}T00:00:00Z`
            ).getUTCDay();

            if (weekdays.has(weekday)) {
              key = get("[data-weekly-template]").value;
            } else if (get("[data-weekly-other]").value === "off") {
              key = "off";
            } else {
              continue;
            }
          }

          candidates.push({
            ...row,
            ...readTemplate(key, workplaceId),
          });
        }

        if (!candidates.length) {
          throw new Error("선택한 기간에 적용할 날짜가 없습니다.");
        }

        if (candidates.some((row) => row.kind === "work")) {
          const place = workplaces.find(
            (item) => String(item.id) === workplaceId
          );

          if (!place || place.is_active === false) {
            throw new Error("사용 가능한 근무지를 선택해 주세요.");
          }
        }

        const proposed = new Map(
          candidates.map((row) => [row.date, row])
        );

        const changes = candidates.filter((row) => {
          const current = scheduleRows.find(
            (item) => item.date === row.date
          );

          return serializeRow(current) !== serializeRow(row);
        });

        if (!changes.length) {
          tell("현재 일정과 같아서 변경할 내용이 없습니다.");
          return;
        }

        const replaces = changes.filter((row) => {
          const current = scheduleRows.find(
            (item) => item.date === row.date
          );

          return current.kind !== "inherit";
        }).length;

        const hasPast = changes.some(
          (row) => row.date < getTodayKey()
        );

        const message = [
          `${changes.length}일의 미리보기를 변경합니다.`,
          `이미 근무·휴무가 입력된 날짜 중 변경: ${replaces}일`,
          hasPast ? "과거 날짜도 포함되어 있습니다." : "",
          "메모는 유지하며, 아직 서버에 저장하지 않습니다.",
          "적용할까요?",
        ].filter(Boolean).join("\n");

        if (!confirm(message)) return;

        scheduleRows = scheduleRows.map(
          (row) => proposed.get(row.date) || row
        );

        selectedDates = new Set(
          changes.map((row) => row.date)
        );

        renderTable();

        tell(
          `${changes.length}일을 미리보기에 적용했습니다. 달력에서 수정한 뒤 ‘변경 일정 확정 저장’을 눌러 주세요.`
        );

        showMessage(
          "규칙으로 생성한 일정은 아직 저장되지 않았습니다."
        );
      } catch (error) {
        tell(error.message || "일정을 만들지 못했습니다.");
      }
    }

    root.addEventListener("input", (event) => {
      if (event.target.matches("[data-template-name]")) {
        refreshNames();
      }

      if (!event.target.matches("[data-rule-confirm]")) {
        get("[data-rule-confirm]").checked = false;
      }
    });

    root.addEventListener("change", (event) => {
      if (!event.target.matches("[data-rule-confirm]")) {
        get("[data-rule-confirm]").checked = false;
      }

      if (event.target.matches("[data-rule-mode]")) {
        const cycle = event.target.value === "cycle";

        get("[data-weekly-options]").hidden = cycle;
        get("[data-cycle-options]").hidden = !cycle;
      }
    });

    root.addEventListener("click", (event) => {
      if (busy) return;

      const button = event.target.closest("button");
      if (!button || !root.contains(button)) return;

      if (button.hasAttribute("data-sequence-add")) {
        if (sequence.length >= 62) {
          tell("반복 순서는 최대 62일까지 설정할 수 있습니다.");
          return;
        }

        sequence.push(button.dataset.sequenceAdd);
      } else if (button.hasAttribute("data-sequence-remove")) {
        sequence.splice(
          Number(button.dataset.sequenceRemove),
          1
        );
      } else if (button.hasAttribute("data-sequence-clear")) {
        sequence = [];
      } else if (button.hasAttribute("data-rule-generate")) {
        generate();
        return;
      } else {
        return;
      }

      get("[data-rule-confirm]").checked = false;
      refreshNames();
    });

    refreshNames();
  }
  
  function renderScheduleOcrReview() {
    const root =
      host.querySelector("[data-ocr-review]");

    const text =
      host.querySelector("[data-ocr-text]")?.value || "";

    if (!root || !loaded) return;

    /*
      OCR은 후보만 만듭니다.
      원본에 없는 날짜나 잘못 읽힌 날짜를 추측해서
      근무·휴무로 확정하지 않습니다.
    */
    const found = new Map();
    let ignoredLineCount = 0;

    const lines = text
      .normalize("NFKC")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    function validDate(year, month, day) {
      const key =
        `${year}-${String(month).padStart(2, "0")}-` +
        String(day).padStart(2, "0");

      const parsed = new Date(`${key}T00:00:00Z`);

      if (
        !Number.isFinite(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== key
      ) {
        return null;
      }

      return key;
    }

    function extractTimes(line) {
      /*
        09:00, 18.00, 0900 형태만 후보로 읽습니다.
        09100 같은 다섯 자리 숫자는 임의 복원하지 않습니다.
      */
      const matches = Array.from(
        line.matchAll(
          /(?<!\d)([01]\d|2[0-3])[:. ]?([0-5]\d)(?!\d)/g
        )
      );

      return matches.map(
        (match) => `${match[1]}:${match[2]}`
      );
    }

    for (const line of lines) {
      /*
        표의 한 행처럼 날짜로 시작하는 줄만 처리합니다.
        제목, 시험 기간, 설명 문장은 일정으로 가져오지 않습니다.
      */
      const match = line.match(
        /^[\s_|ㅣ.“"'「]*(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)(.*)$/
      );

      if (!match) {
        if (/\d/.test(line)) ignoredLineCount += 1;
        continue;
      }

      const date = validDate(
        Number(match[1]),
        Number(match[2]),
        Number(match[3])
      );

      if (!date || !date.startsWith(`${currentMonth}-`)) {
        ignoredLineCount += 1;
        continue;
      }

      const body = match[4];
      const times = extractTimes(body);

      let suggestion = "keep";
      let note = "근무 구분을 확인해 주세요.";
      let detected = null;

      const isOff = /휴무|비번/.test(body);
      const hasWorkWord = /주간|오후|야간|근무/.test(body);

      if (isOff && !hasWorkWord && times.length === 0) {
        suggestion = "off";
        note = "휴무로 읽었습니다. 원본 확인이 필요합니다.";
      } else if (!isOff && times.length === 2) {
        const [start, end] = times;
        const nextDay = /익일|다음\s*날/.test(body);

        /*
          퇴근 시간이 더 이르다는 이유만으로
          익일 퇴근을 자동 확정하지 않습니다.
        */
        if (nextDay || end > start) {
          suggestion = "detected";

          detected = {
            kind: "work",
            label:
              /야간/.test(body) ? "야간" :
              /오후/.test(body) ? "오후" :
              /주간/.test(body) ? "주간" : "근무",
            start,
            end,
            nextDay,
          };

          note =
            `${start} → ${nextDay ? "익일 " : ""}${end}` +
            "로 읽었습니다. 정확한 시간인지 확인해 주세요.";
        } else {
          note =
            "퇴근 시간 또는 익일 여부가 불명확합니다. 근무를 직접 선택해 주세요.";
        }
      } else if (isOff && (hasWorkWord || times.length)) {
        note =
          "휴무와 근무 정보가 함께 읽혔습니다. 직접 선택해 주세요.";
      } else {
        note =
          "시간을 정확히 읽지 못했습니다. 설정된 근무를 선택해 주세요.";
      }

      if (found.has(date)) {
        const previous = found.get(date);

        found.set(date, {
          suggestion: "keep",
          detected: null,
          note:
            "같은 날짜가 여러 번 읽혔습니다. 원본에서 해당 직원의 일정을 확인해 주세요.",
          source: `${previous.source}\n${line}`,
        });
      } else {
        found.set(date, {
          suggestion,
          detected,
          note,
          source: line,
        });
      }
    }

    const templateLabels = {
      day: "주간",
      evening: "오후",
      night: "야간",
    };

    for (const key of Object.keys(templateLabels)) {
      const name = host.querySelector(
        `[data-rule-template="${key}"] [data-template-name]`
      )?.value.trim();

      if (name) templateLabels[key] = name;
    }

    root.innerHTML = `
      <section class="es-ocr-review">
        <h3>이미지 일정 확인</h3>

        <p class="es-description">
          현재 직원 상세 페이지의 직원에게 적용합니다.
          이미지의 직원과 일치하는지 먼저 확인해 주세요.
        </p>

        <p class="es-description">
          날짜를 찾은 항목: ${found.size}일.
          날짜로 해석하지 않은 숫자 포함 줄: ${ignoredLineCount}개.
          해석하지 않은 줄에는 제목이나 설명도 포함될 수 있습니다.
        </p>

        <label class="es-ocr-place">
          적용할 근무지
          <select data-ocr-place>
            ${workplaceOptions()}
          </select>
        </label>

        <p class="es-description">
          설정 근무를 선택하면 위 ‘근무 이름과 시간 설정’의 값을 사용합니다.
          ‘기존 일정 유지’는 해당 날짜를 변경하지 않습니다.
        </p>

        <div class="es-table-scroll">
          <table>
            <thead>
              <tr>
                <th>확인</th>
                <th>날짜</th>
                <th>적용할 일정</th>
                <th>확인할 내용</th>
              </tr>
            </thead>

            <tbody>
              ${scheduleRows.map((row) => {
                const item = found.get(row.date);
                const choice = item?.suggestion || "keep";

                const options = [
                  ["keep", "기존 일정 유지"],
                  ["off", "휴무"],
                  ["day", `설정 근무: ${templateLabels.day}`],
                  ["evening", `설정 근무: ${templateLabels.evening}`],
                  ["night", `설정 근무: ${templateLabels.night}`],
                ];

                if (item?.detected) {
                  options.push([
                    "detected",
                    `읽힌 시간: ${item.detected.start} → ${
                      item.detected.nextDay ? "익일 " : ""
                    }${item.detected.end}`,
                  ]);
                }

                return `
                  <tr
                    data-ocr-date="${row.date}"
                    class="${item ? "" : "es-ocr-unread"}"
                  >
                    <td>
                      <input
                        type="checkbox"
                        data-ocr-checked
                        aria-label="${row.date} 원본 확인 완료"
                      >
                    </td>

                    <td>${row.date.slice(5)}</td>

                    <td>
                      <select data-ocr-choice>
                        ${options.map(([value, label]) => `
                          <option
                            value="${value}"
                            ${value === choice ? "selected" : ""}
                          >
                            ${escapeHtml(label)}
                          </option>
                        `).join("")}
                      </select>
                    </td>

                    <td>
                      <span>
                        ${escapeHtml(
                          item?.note ||
                          "이 날짜를 읽지 못했거나 이미지에 없습니다. 기존 일정을 유지합니다."
                        )}
                      </span>

                      ${item ? `
                        <details>
                          <summary>읽힌 원문 확인</summary>
                          <pre>${escapeHtml(item.source)}</pre>
                        </details>
                      ` : ""}
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>

        <label class="es-builder-confirm">
          <input type="checkbox" data-ocr-owner-confirm>
          현재 직원과 근무지를 확인했습니다.
        </label>

        <button
          type="button"
          class="es-primary"
          data-ocr-apply
        >
          확인한 날짜를 월간 미리보기에 적용
        </button>

        <p
          class="es-description"
          data-ocr-review-message
          role="status"
        ></p>
      </section>
    `;

    const message = root.querySelector(
      "[data-ocr-review-message]"
    );

    function readChosenWork(key) {
      const template = host.querySelector(
        `[data-rule-template="${key}"]`
      );

      if (!template) {
        throw new Error(
          "위쪽의 규칙으로 일정 만들기 영역을 먼저 확인해 주세요."
        );
      }

      return {
        kind: "work",

        label:
          template.querySelector(
            "[data-template-name]"
          ).value.trim(),

        start:
          template.querySelector(
            "[data-template-start]"
          ).value,

        end:
          template.querySelector(
            "[data-template-end]"
          ).value,

        nextDay:
          template.querySelector(
            "[data-template-next]"
          ).checked,
      };
    }

    /*
      다시 인식해 화면을 재생성해도
      이벤트가 중복 등록되지 않도록 속성에 할당합니다.
    */
    root.onchange = (event) => {
      if (event.target.matches("[data-ocr-choice]")) {
        event.target.closest("tr")
          .querySelector("[data-ocr-checked]").checked = false;
      }

      if (event.target.matches("[data-ocr-place]")) {
        root.querySelector(
          "[data-ocr-owner-confirm]"
        ).checked = false;
      }
    };

    root.onclick = (event) => {
      const button = event.target.closest("[data-ocr-apply]");
      if (!button || busy || !loaded) return;

      try {
        if (!root.querySelector(
          "[data-ocr-owner-confirm]"
        ).checked) {
          throw new Error(
            "현재 직원과 근무지를 확인한 뒤 확인란을 체크해 주세요."
          );
        }

        const workplaceId = root.querySelector(
          "[data-ocr-place]"
        ).value;

        const changes = [];

        for (const tr of root.querySelectorAll("[data-ocr-date]")) {
          if (!tr.querySelector("[data-ocr-checked]").checked) {
            continue;
          }

          const date = tr.dataset.ocrDate;

          const choice = tr.querySelector(
            "[data-ocr-choice]"
          ).value;

          if (choice === "keep") continue;

          const existing = scheduleRows.find(
            (row) => row.date === date
          );

          if (!existing) {
            throw new Error("조회 월이 변경되었습니다. 다시 인식해 주세요.");
          }

          let candidate;

          if (choice === "off") {
            candidate = {
              ...existing,
              kind: "off",
              workplaceId: "",
              label: "휴무",
              start: "",
              end: "",
              nextDay: false,
            };
          } else {
            const work = choice === "detected"
              ? found.get(date)?.detected
              : readChosenWork(choice);

            if (!work) {
              throw new Error(`${date}: 근무를 다시 선택해 주세요.`);
            }

            candidate = {
              ...existing,
              ...work,
              workplaceId,
            };

            const place = workplaces.find(
              (item) => String(item.id) === workplaceId
            );

            if (!place || place.is_active === false) {
              throw new Error("사용 가능한 근무지를 선택해 주세요.");
            }

            if (
              !candidate.label ||
              !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(candidate.start) ||
              !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(candidate.end)
            ) {
              throw new Error(`${date}: 근무 이름과 시간을 확인해 주세요.`);
            }

            const toMinutes = (value) => {
              const [h, m] = value.split(":").map(Number);
              return h * 60 + m;
            };

            const duration =
              toMinutes(candidate.end) +
              (candidate.nextDay ? 1440 : 0) -
              toMinutes(candidate.start);

            if (duration <= 0 || duration > 1440) {
              throw new Error(
                `${date}: 퇴근 시간과 익일 여부를 확인해 주세요. 근무 구간은 24시간 이내여야 합니다.`
              );
            }
          }

          if (serializeRow(existing) !== serializeRow(candidate)) {
            changes.push(candidate);
          }
        }

        if (!changes.length) {
          throw new Error(
            "변경할 일정이 없습니다. 적용할 일정을 선택하고 해당 날짜의 확인란을 체크해 주세요."
          );
        }

        const hasPast = changes.some(
          (row) => row.date < getTodayKey()
        );

        if (!confirm([
          `${changes.length}일의 현재 미리보기를 변경합니다.`,
          hasPast ? "과거 날짜가 포함되어 있습니다." : "",
          "체크하지 않은 날짜와 기존 메모는 유지합니다.",
          "아직 서버에 저장하지 않습니다. 적용할까요?",
        ].filter(Boolean).join("\n"))) {
          return;
        }

        const changesByDate = new Map(
          changes.map((row) => [row.date, row])
        );

        scheduleRows = scheduleRows.map(
          (row) => changesByDate.get(row.date) || row
        );

        selectedDates = new Set(
          changes.map((row) => row.date)
        );

        renderTable();

        message.textContent =
          `${changes.length}일을 미리보기에 적용했습니다. ` +
          "달력에서 최종 확인 후 ‘변경 일정 확정 저장’을 눌러 주세요.";

        showMessage(
          "이미지에서 가져온 일정은 아직 저장되지 않았습니다."
        );
      } catch (error) {
        message.textContent =
          error.message || "일정을 적용하지 못했습니다.";
      }
    };
  }

  function bindEvents() {
    host.addEventListener("click", async (event) => {
      if (busy) return;

      const dayButton =
        event.target.closest("[data-date]");

      if (dayButton && loaded) {
        const date = dayButton.dataset.date;

        if (selectedDates.has(date)) {
          selectedDates.delete(date);
        } else {
          selectedDates.add(date);
        }

        renderTable();
        return;
      }

      const button =
        event.target.closest("[data-action]");

      if (!button) return;

      const action = button.dataset.action;

      if (action === "prev") {
        await moveMonth(-1);
        return;
      }

      if (action === "next") {
        await moveMonth(1);
        return;
      }

      if (action === "reload") {
        if (confirmDiscard()) {
          await loadMonth(currentMonth);
        }
        return;
      }

      if (action === "ocr-read") {
        await readScheduleImage();
        return;
      }

      if (action === "ocr-clear") {
        const text =
          host.querySelector("[data-ocr-text]");

        if (
          text?.value.trim() &&
          !confirm("이미지와 인식 내용을 지울까요?")
        ) {
          return;
        }

        clearScheduleOcr();
        return;
      }

      if (!loaded) return;

      if (action === "all") {
        selectedDates = new Set(
          scheduleRows.map((row) => row.date)
        );

        renderTable();
      }

      if (action === "none") {
        selectedDates.clear();
        renderTable();
      }

      if (action === "bulk") {
        applyBulk();
      }

      if (action === "save") {
        await saveSchedules();
      }
    });

    // 타이핑 중인 변경도 즉시 추적합니다.
    host.addEventListener("input", (event) => {
      if (busy || !loaded) return;

      const input = event.target;

      if (
        input.matches(
          'input[data-field]:not([type="checkbox"])'
        )
      ) {
        updateRowFromInput(input);
      }
    });

    host.addEventListener("change", async (event) => {
      if (busy) return;

      const input = event.target;

      if (input.matches("[data-month]")) {
        const nextMonth = input.value;

        if (!nextMonth || !confirmDiscard()) {
          input.value = currentMonth;
          return;
        }

        await loadMonth(nextMonth);
        return;
      }

      if (input.matches('[data-bulk="kind"]')) {
        syncBulkFields();
        return;
      }

      if (!loaded) return;

      if (input.matches("[data-select-date]")) {
        const date = input.dataset.selectDate;

        if (input.checked) {
          selectedDates.add(date);
        } else {
          selectedDates.delete(date);
        }

        renderCalendar();
        return;
      }

      if (input.matches("[data-field]")) {
        updateRowFromInput(input);
      }
    });

    window.addEventListener(
      "beforeunload",
      (event) => {
        if (!getChangedRows().length) return;

        event.preventDefault();
        event.returnValue = "";
      }
    );
  }

  /* -------------------------
     초기 실행
  ------------------------- */

  try {
    const admin =
      await requireScheduleAdmin();

    if (!admin) return;

    if (!employeeId) {
      throw new Error(
        "직원 ID가 없습니다. 직원 목록에서 다시 열어 주세요."
      );
    }

    const [
      employeeResult,
      workplaceResult,
    ] = await Promise.all([
      scheduleDb
        .from("users")
        .select("id, name, status")
        .eq("id", employeeId)
        .single(),

      scheduleDb
        .from("workplaces")
        .select("id, name, is_active")
        .order("name"),
    ]);

    if (employeeResult.error) {
      throw employeeResult.error;
    }

    if (workplaceResult.error) {
      throw workplaceResult.error;
    }

    workplaces =
      workplaceResult.data || [];

    renderShell();
    bindEvents();

    await loadMonth(currentMonth);
  } catch (error) {
    host.textContent =
      "근무 일정 화면을 열지 못했습니다. " +
      (error.message || "");
  }
})().catch((error) => {
  console.error("월간 일정 초기화 실패:", error);

  const host =
    document.getElementById("employeeSchedule");

  if (host) {
    host.textContent =
      "근무 일정 화면을 불러오지 못했습니다. " +
      "새로고침 후 다시 확인해 주세요.";
  }
});