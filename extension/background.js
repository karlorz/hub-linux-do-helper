// Background script for HUB Free First extension
// Handles chrome.scripting.executeScript for MAIN world injection

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'startGuard') {
    const tabId = sender.tab?.id;
    if (!tabId) return;
    chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: function () {
        if (window._hubGuardStarted) return;
        window._hubGuardStarted = true;
        // One-time cleanup of stale overflow-fix classes from old extension versions
        document.querySelectorAll(".hub-free-first-overflow-fix").forEach(function (el) {
          el.style.overflowY = "";
          el.classList.remove("hub-free-first-overflow-fix");
        });
        window._hubGuardInterval = setInterval(function () {
          var r = document.getElementById("root");
          if (r && (r.style.display === "none" || r.classList.contains("hub-free-first-hidden"))) {
            r.style.display = "";
            r.classList.remove("hub-free-first-hidden");
          }
          var p = document.querySelector(".flex.items-center.justify-between.pt-2");
          if (p && p.id !== "root" && !p.classList.contains("hub-free-first-hidden")) {
            p.style.display = "none";
            p.classList.add("hub-free-first-hidden");
          }
          var c = document.getElementById("content");
          if (!c) return;
          var s = document.querySelector("[class*=sidebar-wrapper]");
          var h = (s ? s.offsetHeight : window.innerHeight) + "px";
          if (c.style.height !== h) c.style.height = h;
          if (c.style.overflowY !== "auto") c.style.overflowY = "auto";
          if (!c.classList.contains("hub-free-scroll-host")) c.classList.add("hub-free-scroll-host");
        }, 500);
        window._hubStopGuard = function () {
          clearInterval(window._hubGuardInterval);
          window._hubGuardStarted = false;
        };
      }
    }).catch(e => console.warn('[hub-free bg] MAIN world injection failed:', e.message));
  } else if (msg.type === 'stopGuard') {
    const tabId = sender.tab?.id;
    if (!tabId) return;
    chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: function () {
        if (window._hubStopGuard) window._hubStopGuard();
      }
    }).catch(() => {});
  }
});
