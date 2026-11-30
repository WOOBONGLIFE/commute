let popupSequence = 0;

export function showNoticePopup(
  notice,
  {
    index = 1,
    total = 1,
  } = {}
) {
  return new Promise((resolve) => {
    popupSequence += 1;

    const titleId =
      `employee-notice-title-${popupSequence}`;

    const dialog = document.createElement("dialog");

    dialog.className = "employee-notice-popup";
    dialog.setAttribute("aria-labelledby", titleId);

    dialog.innerHTML = `
      <div class="enp-layout">
        <div class="enp-header">
          <span class="enp-tag"></span>
          <span class="enp-counter"></span>
        </div>

        <div class="enp-scroll">
          <h2 class="enp-title"></h2>
          <div class="enp-body"></div>
        </div>

        <div class="enp-footer">
          <label class="enp-hide-option">
            <input
              type="checkbox"
              class="enp-hide-checkbox"
            />
            <span>오늘 그만 보기</span>
          </label>

          <button
            type="button"
            class="enp-close"
            autofocus
          >
            닫기
          </button>
        </div>
      </div>
    `;

    const title = dialog.querySelector(".enp-title");
    const checkbox =
      dialog.querySelector(".enp-hide-checkbox");

    title.id = titleId;
    title.textContent = notice.title || "공지사항";

    dialog.querySelector(".enp-tag").textContent =
      notice.important ? "중요 공지" : "공지사항";

    dialog.querySelector(".enp-counter").textContent =
      total > 1 ? `${index} / ${total}` : "";

    dialog.querySelector(".enp-body").textContent =
      notice.content || "입력된 내용이 없습니다.";

    let completed = false;

    function finish() {
      if (completed) return;
      completed = true;

      const hideToday = checkbox.checked;

      if (dialog.open) {
        dialog.close();
      }

      dialog.remove();

      resolve({ hideToday });
    }

    dialog.querySelector(".enp-close")
      .addEventListener("click", finish);

    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish();
    });

    dialog.addEventListener("close", finish);

    document.body.append(dialog);

    try {
      dialog.showModal();
    } catch (error) {
      console.error("공지 팝업 표시 실패:", error);
      finish();
    }
  });
}