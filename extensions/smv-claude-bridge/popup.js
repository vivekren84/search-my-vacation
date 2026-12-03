// SMV Claude Bridge — popup.js
// Shows active/inactive status based on current tab's origin

document.addEventListener("DOMContentLoaded", () => {
  const pill = document.getElementById("status-pill");
  const text = document.getElementById("status-text");

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const url = tabs[0]?.url ?? "";
    const smvOrigins = [
      "searchmyvacation.com",
      "search-my-vacation-preprod.vercel.app",
      "localhost:3000",
    ];
    const isSmv = smvOrigins.some((o) => url.includes(o));
    const isClaude = url.includes("claude.ai");

    if (isSmv) {
      pill.className = "status-pill active";
      text.textContent = "Active on SMV Portal";
    } else if (isClaude) {
      pill.className = "status-pill active";
      text.textContent = "Active on Claude.ai";
    } else {
      pill.className = "status-pill inactive";
      text.textContent = "Inactive on this page";
    }
  });
});
