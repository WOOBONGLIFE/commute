import supabase from "./supabase.js";

import {
  getCurrentEmployee,
  getEmployeeSessionToken,
} from "./employeeAuth.js";

const form = document.getElementById("leaveRequestForm");
const startInput = document.getElementById("leaveStartDate");
const endInput = document.getElementById("leaveEndDate");
const reasonInput = document.getElementById("leaveReason");

let submitting = false;

function getTodayKey() {
  const today = new Date();

  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatLeaveDate(dateKey) {
  const [, month, day] = dateKey.split("-");
  return `${month}월 ${day}일`;
}

function getLeavePeriod(startDate, endDate) {
  if (startDate === endDate) {
    return formatLeaveDate(startDate);
  }

  return `${formatLeaveDate(startDate)} ~ ${formatLeaveDate(endDate)}`;
}

async function init() {
  const employee = await getCurrentEmployee();

  if (!employee) {
    return;
  }

  const todayKey = getTodayKey();
  const button = form.querySelector('button[type="submit"]');

  startInput.min = todayKey;
  endInput.min = todayKey;
  startInput.value = todayKey;
  endInput.value = todayKey;

  startInput.addEventListener("change", () => {
    endInput.min = startInput.value || todayKey;

    if (startInput.value && endInput.value < startInput.value) {
      endInput.value = startInput.value;
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (submitting) {
      return;
    }

    const startDate = startInput.value;
    const endDate = endInput.value;
    const reason = reasonInput.value.trim();

    if (!startDate || !endDate) {
      alert("연차 날짜를 선택해 주세요.");
      return;
    }

    if (endDate < startDate) {
      alert("종료일은 시작일보다 빠를 수 없습니다.");
      return;
    }

    const period = getLeavePeriod(startDate, endDate);

    if (!window.confirm(`${period} 연차 신청하시겠습니까?`)) {
      return;
    }

    submitting = true;
    button.disabled = true;
    button.textContent = "연차 신청 중...";

    try {
      const { error } = await supabase.rpc(
        "create_leave_request_by_session",
        {
          p_session_token: getEmployeeSessionToken(),
          p_start_date: startDate,
          p_end_date: endDate,
          p_content: reason,
        }
      );

      if (error) {
        throw error;
      }
    } catch (error) {
      console.error("연차 신청 오류:", error);

      submitting = false;
      button.disabled = false;
      button.textContent = "연차 신청하기";

      alert("연차 신청을 등록하지 못했습니다. 신청 내역을 확인해 주세요.");
      return;
    }

    alert(`${period} 연차 신청이 완료되었습니다.`);
    location.replace("request.html");
  });
}

init();