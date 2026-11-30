// 제출 내역과 점검표 구성은 각각 독립적으로 탭을 전환합니다.
document
  .querySelectorAll("[data-checklist-tabs]")
  .forEach((group) => {
    const tabList = group.querySelector('[role="tablist"]');
    const tabs = [...tabList.querySelectorAll('[role="tab"]')];

    function activateTab(selectedTab, moveFocus = false) {
      tabs.forEach((tab) => {
        const active = tab === selectedTab;
        const panel = document.getElementById(
          tab.getAttribute("aria-controls")
        );

        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;

        if (panel) panel.hidden = !active;
      });

      if (moveFocus) selectedTab.focus();
    }

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => activateTab(tab));

      tab.addEventListener("keydown", (event) => {
        let nextIndex;

        if (event.key === "ArrowRight") {
          nextIndex = (index + 1) % tabs.length;
        } else if (event.key === "ArrowLeft") {
          nextIndex = (index - 1 + tabs.length) % tabs.length;
        } else if (event.key === "Home") {
          nextIndex = 0;
        } else if (event.key === "End") {
          nextIndex = tabs.length - 1;
        } else {
          return;
        }

        event.preventDefault();
        activateTab(tabs[nextIndex], true);
      });
    });
  });

// 기존 청소 현장 목록에서 선택지 목록만 가져옵니다.
// 청소/시설의 선택값과 저장 동작은 공유하지 않습니다.
const cleaningSelect = document.getElementById(
  "checklistWorkplaceSelect"
);
const facilitySelect = document.getElementById(
  "facilityWorkplaceSelect"
);
const facilityPreview = document.getElementById(
  "facilityPreviewWorkplace"
);

function updateFacilityPreview() {
  if (!facilitySelect || !facilityPreview) return;

  facilityPreview.textContent = facilitySelect.value
    ? facilitySelect.selectedOptions[0]?.textContent ||
      "현장을 선택해 주세요."
    : "현장을 선택해 주세요.";
}

function syncFacilityWorkplaces() {
  if (!cleaningSelect || !facilitySelect) return;

  const previousValue = facilitySelect.value;

  const workplaces = [...cleaningSelect.options]
    .filter((option) => option.value !== "");

  facilitySelect.replaceChildren(
    new Option(
      workplaces.length
        ? "현장을 선택하세요"
        : "선택 가능한 현장이 없습니다",
      ""
    ),
    ...workplaces.map((option) =>
      new Option(option.textContent, option.value)
    )
  );

  facilitySelect.disabled = workplaces.length === 0;

  if (
    workplaces.some((option) => option.value === previousValue)
  ) {
    facilitySelect.value = previousValue;
  }

  updateFacilityPreview();
}

if (cleaningSelect && facilitySelect) {
  syncFacilityWorkplaces();

  // 기존 JS가 현장을 비동기로 불러온 뒤에도 선택지를 반영합니다.
  const observer = new MutationObserver(syncFacilityWorkplaces);

  observer.observe(cleaningSelect, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  facilitySelect.addEventListener(
    "change",
    updateFacilityPreview
  );

  window.addEventListener(
    "pagehide",
    (event) => {
      if (!event.persisted) observer.disconnect();
    }
  );
}