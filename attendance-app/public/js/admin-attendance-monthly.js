import supabase from "./supabase.js";

/* =========================
  DOM
========================= */

const monthFilter =
  document.getElementById("monthFilter");

const monthlyWorkplaceFilter =
  document.getElementById("monthlyWorkplaceFilter");

const monthlySearchInput =
  document.getElementById("monthlySearchInput");

const monthlyViewTabs = [
  ...document.querySelectorAll("[data-monthly-view]"),
];

const summaryEmployeeCount =
  document.getElementById("summaryEmployeeCount");

const summaryAttendanceCount =
  document.getElementById("summaryAttendanceCount");

const summaryLateCount =
  document.getElementById("summaryLateCount");

const summaryLeaveEmployeeCount =
  document.getElementById("summaryLeaveEmployeeCount");

const summaryLeaveDayCount =
  document.getElementById("summaryLeaveDayCount");

const attendanceEmployeeBadge =
  document.getElementById("attendanceEmployeeBadge");

const leaveEmployeeBadge =
  document.getElementById("leaveEmployeeBadge");

const monthlyEmployeeTableTitle =
  document.getElementById("monthlyEmployeeTableTitle");

const monthlyEmployeeTableDescription =
  document.getElementById("monthlyEmployeeTableDescription");

const monthlyResultCount =
  document.getElementById("monthlyResultCount");