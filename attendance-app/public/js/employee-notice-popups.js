import supabase from "./supabase.js";

import {
  getEmployeeSessionToken,
} from "./employeeAuth.js";

import {
  showNoticePopup,
} from "./notice-popup.js";

const memoryHiddenDates = new Map();

let started = false;
let running = false;
let employeeId = null;
let wasHidden = document.hidden;

function koreanToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const part = (type) =>
    parts.find((item) => item.type === type)?.value;

  return `${part("year")}-${part("month")}-${part("day")}`;
}

function storageKey(noticeId) {
  return [
    "woobong",
    "notice-hide-today",
    employeeId,
    noticeId,
  ].join(":");
}

function isHiddenToday(noticeId) {
  const key = storageKey(noticeId);
  const today = koreanToday();

  if (memoryHiddenDates.get(key) === today) {
    return true;
  }

  try {
    return localStorage.getItem(key) === today;
  } catch {
    return false;
  }
}

function hideToday(noticeId) {
  const key = storageKey(noticeId);
  const today = koreanToday();

  memoryHiddenDates.set(key, today);

  try {
    localStorage.setItem(key, today);
  } catch (error) {
    console.warn("오늘 그만 보기 저장 실패:", error);

    alert(
      "기기의 저장 공간을 사용할 수 없어 " +
      "앱을 다시 열면 공지가 표시될 수 있습니다."
    );
  }
}

async function checkPopups() {
  if (
    running ||
    document.hidden ||
    !employeeId
  ) {
    return;
  }

  const token = getEmployeeSessionToken();

  if (!token) return;

  running = true;

  try {
    const { data, error } = await supabase.rpc(
      "get_my_notice_popups_by_session",
      {
        p_session_token: token,
      }
    );

    if (error) throw error;

    if (
      document.hidden ||
      getEmployeeSessionToken() !== token
    ) {
      return;
    }

    const pending = (data || []).filter(
      (notice) => !isHiddenToday(notice.id)
    );

    for (let index = 0; index < pending.length; index += 1) {
      if (
        document.hidden ||
        getEmployeeSessionToken() !== token
      ) {
        break;
      }

      const notice = pending[index];
      const today = koreanToday();

      // 대기하는 사이 날짜가 바뀌어도 종료된 공지는 제외합니다.
      if (
        today < notice.popup_start_date ||
        today > notice.popup_end_date ||
        isHiddenToday(notice.id)
      ) {
        continue;
      }

      const result = await showNoticePopup(notice, {
        index: index + 1,
        total: pending.length,
      });

      if (result.hideToday) {
        hideToday(notice.id);
      }
    }
  } catch (error) {
    // 공지 조회 실패로 로그인 정보를 지우거나
    // 출퇴근 기능을 중단하지 않습니다.
    console.error("중요 공지 조회 실패:", error);
  } finally {
    running = false;
  }
}

export async function startEmployeeNoticePopups(employee) {
  if (!employee?.id || started) return;

  started = true;
  employeeId = String(employee.id);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      wasHidden = true;
      return;
    }

    if (wasHidden) {
      wasHidden = false;
      void checkPopups();
    }
  });

  // 뒤로 가기 등으로 브라우저가 기존 화면을 복원한 경우
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      void checkPopups();
    }
  });

  await checkPopups();
}