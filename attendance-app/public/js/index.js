import supabase from "./supabase.js";
import {
  getEmployeeSessionToken,
  getCurrentEmployee,
} from "./employeeAuth.js";

const todayDate = document.getElementById("todayDate");
const userName = document.getElementById("userName");

const attendanceBtn = document.getElementById("attendanceBtn");
const buttonText = document.getElementById("buttonText");
const workStatus = document.getElementById("workStatus");
const checkInTime = document.getElementById("checkInTime");
const checkOutTime = document.getElementById("checkOutTime");

const locationStatusText = document.getElementById( "locationStatusText" );
const locationStatusBadge = document.getElementById( "locationStatusBadge" );
const homeNoticeList = document.getElementById("homeNoticeList");
const noticeMoreBtn = document.getElementById("noticeMoreBtn");

let currentEmployee = null;
let todayAttendance = null;
let attendanceReady = false;



// 상단에 오늘 날짜 표시
function setTodayDate() {
  if (!todayDate) return;

  const today = new Date();
  const formatted = today.toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  todayDate.textContent = formatted;
}

// 시간 포맷 (예: 09:02)
function formatTime(dateString) {
  if (!dateString) return "--:--";

  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "--:--";

  return date.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// 브라우저/스마트폰 GPS 위치 가져오기
function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("이 브라우저에서는 위치 정보를 사용할 수 없습니다."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      (error) => {
        reject(error);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
}


function setLocationStatus(
  text,
  badgeText,
  statusClass
) {
  if (locationStatusText) {
    locationStatusText.textContent = text;
  }

  if (locationStatusBadge) {
    locationStatusBadge.textContent =
      badgeText;

    locationStatusBadge.className =
      `status-badge ${statusClass}`;
  }
}


// 화면 UI 상태 업데이트 (출근 전 / 근무 중 / 근무 완료)
const CHECK_OUT_DELAY_MS = 30_000;

let attendanceBusy = false;
let checkOutTimer = null;

function getCheckOutWaitSeconds() {
  if (
    !todayAttendance?.check_in_time ||
    todayAttendance.check_out_time
  ) {
    return 0;
  }

  const checkInAt = Date.parse(todayAttendance.check_in_time);

  if (!Number.isFinite(checkInAt)) {
    return 0;
  }

  const remainingMs = checkInAt + CHECK_OUT_DELAY_MS - Date.now();

  return Math.max(0, Math.ceil(remainingMs / 1000));
}

function updateAttendanceUI() {
  window.clearTimeout(checkOutTimer);
  checkOutTimer = null;

  if (
    !attendanceBtn ||
    !workStatus ||
    !buttonText ||
    !checkInTime ||
    !checkOutTime
  ) {
    return;
  }

  const checkedIn = Boolean(todayAttendance?.check_in_time);
  const checkedOut = Boolean(todayAttendance?.check_out_time);

  checkInTime.textContent = checkedIn
    ? formatTime(todayAttendance.check_in_time)
    : "--:--";

  checkOutTime.textContent = checkedOut
    ? formatTime(todayAttendance.check_out_time)
    : "--:--";

  workStatus.textContent = checkedOut
    ? "근무 완료"
    : checkedIn
      ? "근무 중"
      : "출근 전";

  if (!attendanceReady) {
    attendanceBtn.disabled = true;
    buttonText.textContent = "근무 기록 확인 중";
    return;
  }

  if (attendanceBusy) {
    attendanceBtn.disabled = true;
    buttonText.textContent = "처리 중...";
    return;
  }

  if (checkedOut) {
    attendanceBtn.disabled = true;
    buttonText.textContent = "퇴근 완료";
    return;
  }

  if (!todayAttendance) {
    attendanceBtn.disabled = false;
    buttonText.textContent = "출근하기";
    return;
  }

  if (!checkedIn) {
    attendanceBtn.disabled = true;
    buttonText.textContent = "출근 기록 없음";
    return;
  }

  const seconds = getCheckOutWaitSeconds();

  if (seconds > 0) {
    attendanceBtn.disabled = true;
    buttonText.textContent = `${seconds}초 후 퇴근 가능`;

    // 매번 저장된 출근 시각으로 다시 계산합니다.
    checkOutTimer = window.setTimeout(updateAttendanceUI, 250);
    return;
  }

  attendanceBtn.disabled = false;
  buttonText.textContent = "퇴근하기";
}

// 에러 메시지 한글화
function getErrorMessage(error) {
  if (error?.code === 1) {
    return "위치 권한을 허용한 후 다시 시도해 주세요.";
  }

  if (error?.code === 2) {
    return "현재 위치를 확인할 수 없습니다. 위치 설정을 확인해 주세요.";
  }

  if (error?.code === 3) {
    return "위치 확인 시간이 초과되었습니다. 다시 시도해 주세요.";
  }

  const message = String(error?.message || "");

  if (message.includes("INVALID_SESSION")) {
    return "로그인 정보를 확인할 수 없습니다. 로그인 상태를 확인해 주세요.";
  }

  if (message.includes("ALREADY_CHECKED_IN")) {
    return "이미 오늘 출근 처리되었습니다.";
  }

  if (message.includes("OUT_OF_WORKPLACE_RANGE_OR_SCHEDULE")) {
    return "배정 근무지 범위 또는 근무 일정을 확인해 주세요.";
  }

  if (
    message.includes("OUT_OF_WORKPLACE_RANGE") ||
    message.includes("OUT_OF_ASSIGNED_WORKPLACE_RANGE")
  ) {
    return "지정된 근무지 범위를 벗어났습니다.";
  }

  if (message.includes("NO_WORKING_ATTENDANCE")) {
    return "퇴근 처리할 출근 기록이 없습니다.";
  }

  if (message.includes("SCHEDULE_DAY_OFF")) return "오늘은 확정된 휴무일입니다.";
  if (message.includes("SCHEDULE_ANNUAL_LEAVE")) return "연차일에는 출근할 수 없습니다.";
  if (message.includes("SCHEDULE_ENDED")) return "예정 근무시간이 종료되었습니다.";
  if (message.includes("PREVIOUS_ATTENDANCE_OPEN")) return "이전 출근 기록의 퇴근 처리가 필요합니다.";
  if (message.includes("SCHEDULE_UNAVAILABLE")) return "확정 근무 일정을 확인할 수 없습니다.";
  if (message.includes("INVALID_LOCATION")) {
    return "위치 정보를 확인하지 못했습니다. 다시 시도해 주세요.";
  }

  return "처리하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.";
}

// 오늘 출퇴근 기록 조회
async function loadTodayAttendance({ silent = false } = {}) {
  attendanceReady = false;
  updateAttendanceUI();

  const token = getEmployeeSessionToken();

  if (!token) {
    location.replace("../employee/login.html");
    return;
  }

  try {
    const { data, error } = await supabase.rpc(
      "get_my_today_attendance",
      {
        p_session_token: token,
      }
    );

    if (error) {
      throw new Error("ATTENDANCE_LOAD_FAILED");
    }

    todayAttendance = data?.[0] || null;
    attendanceReady = true;
    return true;
  } catch {
    // 오류 객체 전체나 요청 데이터를 출력하지 않습니다.
    console.warn("오늘 근무 기록 조회 실패");

    if (!silent) alert("오늘 근무 정보를 불러오지 못했습니다. 인터넷 연결 확인 후 화면을 새로 열어 주세요.");
    return false;
  } finally {
    updateAttendanceUI();
  }
}

// 출근 처리 함수
async function requestAttendancePosition() {
  setLocationStatus(
    "이번 출퇴근 처리를 위해 위치를 확인하고 있습니다.",
    "확인 중",
    "neutral"
  );

  try {
    return await getCurrentPosition();
  } catch (error) {
    const message = getErrorMessage(error);

    setLocationStatus(
      message,
      "확인 실패",
      "warning"
    );

    // 브라우저 오류 객체 전체를 전달하지 않습니다.
    throw new Error(message);
  }
}

// Trace identifiers live only in this operation's memory. Never write trace data to
// localStorage, IndexedDB, CacheStorage, service-worker queues or device files.
function reportTrace(token, requestId, action, eventType) {
  try {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 3000);
    Promise.resolve(supabase.rpc("employee_attendance_trace_event", {
      p_session_token: token, p_request_id: requestId, p_action: action, p_event_type: eventType
    }).abortSignal(abort.signal)).catch(() => {}).finally(() => clearTimeout(timer));
  } catch { /* Diagnostic transport must not block attendance. */ }
}

function missingTraceRpc(error) {
  return error?.code === "PGRST202" &&
    String(error?.message || "").includes("employee_attendance_submit_traced");
}

async function submitAttendance(action) {
  const token = getEmployeeSessionToken();
  if (!token) { location.replace("../employee/login.html"); return; }
  const isCheckIn = action === "check_in";
  const requestId = crypto.randomUUID();
  const report = type => reportTrace(token, requestId, action, type);
  report("button_confirmed");
  let position;
  try { position = await requestAttendancePosition(); report("gps_ok"); }
  catch (error) { report("gps_failed"); throw error; }

  let response;
  try {
    response = await supabase.rpc("employee_attendance_submit_traced", {
      p_session_token: token, p_request_id: requestId, p_action: action,
      p_lat: position.latitude, p_lng: position.longitude
    });
    // Rollout compatibility: only fall back when PostgREST explicitly says the new RPC is absent.
    // Never retry a write after a timeout, transport error or unknown response.
    if (missingTraceRpc(response.error)) {
      const legacy = await supabase.rpc(isCheckIn ? "employee_check_in" : "employee_check_out", {
        p_session_token: token, p_lat: position.latitude, p_lng: position.longitude
      });
      response = { error: legacy.error, data: legacy.error ? null : {ok:true,record:legacy.data?.[0] || null} };
    }
  } catch {
    report("response_unknown");
    await loadTodayAttendance({silent:true});
    throw new Error("서버 응답을 확인하지 못했습니다. 현재 근무 기록을 확인한 뒤에만 다시 시도해 주세요.");
  }

  if (response.error || response.data?.ok !== true) {
    const code = response.data?.code;
    // The server may have committed the write even when the response was lost or unverifiable.
    if (response.error || !code || code === "RECORD_UNVERIFIED") report("response_unknown");
    await loadTodayAttendance({silent:true});
    const message = code === "RECORD_UNVERIFIED"
      ? "저장 결과를 확인하지 못했습니다. 현재 근무 기록을 확인해 주세요."
      : getErrorMessage(response.error || {message:code});
    setLocationStatus(message,"처리 확인 필요","warning");
    throw new Error(message);
  }

  // A successful RPC response is followed by an independent read. The expected
  // attendance ID and relevant time must match; no success alert on a failed read.
  const expected = response.data.record;
  let confirmed = null;
  if (expected?.id) {
    try {
      const verified = await supabase.rpc("employee_attendance_trace_verify", {
        p_session_token:token,p_attendance_id:expected.id
      });
      if (!verified.error) confirmed = verified.data;
      else if (verified.error.code === "PGRST202" && String(verified.error.message || "").includes("employee_attendance_trace_verify")) {
        if (await loadTodayAttendance({silent:true})) confirmed = todayAttendance;
      }
    } catch { /* No retry of attendance write. */ }
  }
  const field = isCheckIn ? "check_in_time" : "check_out_time";
  if (!confirmed || !expected?.id || !expected?.[field] || !confirmed?.[field] ||
      String(confirmed.id) !== String(expected.id) ||
      Date.parse(confirmed[field]) !== Date.parse(expected[field])) {
    attendanceReady = false;
    report("verify_failed");
    setLocationStatus("저장 응답은 받았으나 기록을 다시 확인해야 합니다.","확인 필요","warning");
    throw new Error("출퇴근 기록을 다시 확인하지 못했습니다. 앱을 새로고침하고 관리자에게 문의해 주세요.");
  }
  todayAttendance = confirmed;
  attendanceReady = true;
  report("verify_ok");
  setLocationStatus("근무지 범위 및 서버 저장 기록을 확인했습니다.","확인 완료","success");
  updateAttendanceUI();
  alert(isCheckIn ? "출근이 완료되었습니다." : "퇴근이 완료되었습니다.");
}

async function checkIn() { return submitAttendance("check_in"); }
async function checkOut() { return submitAttendance("check_out"); }

// 🔥 핵심: 출퇴근 버튼 클릭 이벤트 (확인창 팝업 기능 추가!)
attendanceBtn?.addEventListener("click", async () => {
  if (
    !attendanceReady ||
    attendanceBusy ||
    attendanceBtn.disabled
  ) {
    return;
  }

  const isCheckIn = !todayAttendance;

  if (!isCheckIn) {
    const canCheckOut =
      todayAttendance.check_in_time &&
      !todayAttendance.check_out_time &&
      getCheckOutWaitSeconds() === 0;

    if (!canCheckOut) {
      updateAttendanceUI();
      return;
    }
  }

  const question = isCheckIn
    ? "출근하시겠습니까?"
    : "퇴근하시겠습니까?";

  if (!window.confirm(question)) {
    return;
  }

  attendanceBusy = true;
  updateAttendanceUI();

  try {
    if (isCheckIn) {
      await checkIn();
    } else {
      await checkOut();
    }
  } catch (error) {
    console.warn("출퇴근 처리 실패");

    alert(
      error?.message ||
      "출퇴근 처리 중 오류가 발생했습니다."
    );
  } finally {
    attendanceBusy = false;
    updateAttendanceUI();
  }
});

async function loadHomeNoticeFeed() {
  const token = getEmployeeSessionToken();

  if (!token || !homeNoticeList) {
    return;
  }

  const [
    notificationResult,
    workplaceResult,
    noticeResult,
  ] = await Promise.all([
    supabase.rpc(
      "get_my_notifications",
      {
        p_session_token: token,
      }
    ),

    supabase.rpc(
      "get_my_workplaces",
      {
        p_session_token: token,
      }
    ),

    supabase.rpc(
      "get_my_notices_by_session",
      {
        p_session_token: token,
      }
    ),
  ]);

  if (notificationResult.error) {
    console.error(
      "개인 알림 조회 실패:",
      notificationResult.error
    );
  }

  if (noticeResult.error) {
    console.error(
      "공지사항 조회 실패:",
      noticeResult.error
    );
  }

  const targets = new Set([
    "전체 직원",
    currentEmployee?.department,
    ...(workplaceResult.data || []).map(
      (workplace) =>
        workplace.workplace_name
    ),
  ].filter(Boolean));

  const personalNotifications =
    (notificationResult.data || []).map(
      (notification) => ({
        id: notification.id,
        source: "notification",
        title: notification.title,
        content: notification.content,
        createdAt: notification.created_at,
        unread: !notification.read_at,
        important: true,
        type: notification.type,
      })
    );

  const publicNotices =
    (noticeResult.data || [])
      .map((notice) => ({
        id: notice.id,
        source: "notice",
        title: notice.title,
        content: notice.content,
        createdAt: notice.created_at,
        unread: false,
        important:
          notice.important === true,
        type: "notice",
      }));

  const feed = [
    ...personalNotifications,
    ...publicNotices,
  ].sort(
    (a, b) =>
      new Date(b.createdAt) -
      new Date(a.createdAt)
  );

  const latest = feed[0];

  if (!latest) {
    homeNoticeList.innerHTML = `
      <article class="notice-item">
        <div class="notice-icon">🔔</div>

        <div>
          <p class="notice-text">
            새로운 공지사항이 없습니다.
          </p>
        </div>
      </article>
    `;

    return;
  }

  const isLeaveNotification =
    latest.type === "annual_leave";

  homeNoticeList.innerHTML = `
    <button
      class="notice-item ${
        latest.unread ? "unread" : ""
      }"
      type="button"
    >
      <div class="notice-icon">
        ${
          isLeaveNotification
            ? "🌴"
            : latest.important
              ? "!"
              : "🔔"
        }
      </div>

      <div class="home-notice-content">
        <span class="home-notice-kind">
          ${
            latest.source === "notification"
              ? isLeaveNotification
                ? "연차 알림"
                : "개인 알림"
              : "공지"
          }
        </span>

        <p class="notice-text"></p>

        <span class="notice-date">
          ${new Date(
            latest.createdAt
          ).toLocaleDateString("ko-KR")}
        </span>
      </div>
    </button>
  `;

  const noticeButton =
    homeNoticeList.querySelector(
      ".notice-item"
    );

  noticeButton
    .querySelector(".notice-text")
    .textContent = latest.title;

  noticeButton.addEventListener(
    "click",
    async () => {
      if (
        latest.source === "notification" &&
        latest.unread
      ) {
        await supabase.rpc(
          "mark_my_notification_read",
          {
            p_session_token: token,
            p_notification_id: latest.id,
          }
        );
      }

      if (
        latest.source === "notification"
      ) {
        location.href =
          `notices.html?notification=${latest.id}`;
      } else {
        location.href =
          `notices.html?notice=${latest.id}`;
      }
    }
  );
}

// 🔥 핵심: 메인 홈 화면 전용 올바른 초기화 함수
async function init() {
  setLocationStatus(
    "출퇴근 버튼을 누르면 위치를 확인합니다.",
    "확인 전",
    "neutral"
  );

  updateAttendanceUI();

  try {
    currentEmployee = await getCurrentEmployee();

    if (!currentEmployee) {
      return;
    }

    if (userName) {
      userName.textContent =
        currentEmployee.name || "직원";
    }

    setTodayDate();

    noticeMoreBtn?.addEventListener("click", () => {
      location.href = "notices.html";
    });

    try {
      const { startEmployeeNoticePopups } =
        await import("./employee-notice-popups.js?v=1");

      await startEmployeeNoticePopups(currentEmployee);
    } catch {
      console.warn("중요 공지 초기화 실패");
    }

    await loadTodayAttendance();
    homeInitialized = true;
    await loadHomeNoticeFeed();
  } catch {
    console.warn("직원 홈 초기화 실패");

    alert(
      "화면을 불러오지 못했습니다. 인터넷 연결 확인 후 다시 열어 주세요."
    );
  }
}

let resumeRefreshRunning = false;
let homeInitialized = false;
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || !homeInitialized || !currentEmployee || attendanceBusy || resumeRefreshRunning) return;
  resumeRefreshRunning = true;
  try { await loadTodayAttendance({silent:true}); }
  finally { resumeRefreshRunning = false; }
});
init();
