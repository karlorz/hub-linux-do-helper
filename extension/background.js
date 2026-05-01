// Background script for HUB Free First extension
// Handles chrome.scripting.executeScript for MAIN world injection

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'clickChannelTab') {
    const tabId = sender.tab?.id;
    if (!tabId) { sendResponse({ ok: false }); return; }
    chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: function () {
        var tabs = document.querySelectorAll('[role="tab"]');
        for (var i = 0; i < tabs.length; i++) {
          if (tabs[i].textContent && tabs[i].textContent.indexOf('Channel Hub') !== -1 && tabs[i].getAttribute('aria-selected') !== 'true') {
            tabs[i].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, composed: true }));
            return 'clicked';
          }
        }
        return 'not found or already selected';
      }
    }).then(function(res) { sendResponse({ ok: true, result: res?.[0]?.result }); })
      .catch(function(e) { console.warn('[hub-free bg] clickChannelTab failed:', e.message); sendResponse({ ok: false }); });
    return true;
  } else if (msg.type === 'attachHandlers') {
    const tabId = sender.tab?.id;
    if (!tabId) return;
    sendResponse({ ok: true });
    chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: function () {
        if (window._hubHandlersAttached) return;
        var nativeRow = document.querySelector('table tbody tr:not([data-cloned-from-other-page="true"])');
        if (!nativeRow) return;
        var nativeBtn = nativeRow.querySelector('button');
        if (!nativeBtn) return;
        var fk = Object.keys(nativeBtn).find(function(k) { return k.startsWith('__reactFiber'); });
        if (!fk) return;
        var fiber = nativeBtn[fk];
        var p = fiber;
        var onOpenPricing, onCreateApiKey;
        for (var j = 0; j < 10 && p; j++) {
          if (p.memoizedProps && p.memoizedProps.onOpenPricing) {
            onOpenPricing = p.memoizedProps.onOpenPricing;
            onCreateApiKey = p.memoizedProps.onCreateApiKey;
            break;
          }
          p = p.return;
        }
        if (!onOpenPricing || !onCreateApiKey) {
          console.warn('[hub-free] Could not find onOpenPricing/onCreateApiKey handlers');
          return;
        }

        var actions = [
          ['View Pricing', onOpenPricing],
          ['Create API Key', onCreateApiKey]
        ];
        var cloned = document.querySelectorAll('table tbody tr[data-cloned-from-other-page="true"]');
        var attached = 0;
        for (var k = 0; k < cloned.length; k++) {
          var row = cloned[k];
          var idP = (row.querySelector('td') || {}).querySelector('p.text-muted-foreground');
          var cid = idP ? idP.textContent.trim().replace('#', '') : '';
          if (!cid) continue;
          var channel = { id: 'gid://axonhub/Channel/' + cid };
          var btns = row.querySelectorAll('button');
          for (var b = 0; b < btns.length; b++) {
            var text = btns[b].textContent.trim();
            for (var a = 0; a < actions.length; a++) {
              if (text.indexOf(actions[a][0]) !== -1) {
                (function(btn, handler, ch) { btn.addEventListener('click', function() { handler(ch); }); })(btns[b], actions[a][1], channel);
                attached++;
                break;
              }
            }
          }
        }
        console.log('[hub-free] Attached ' + attached + ' handlers to ' + cloned.length + ' cloned rows');
        window._hubHandlersAttached = true;
      }
    }).catch(function(e) { console.warn('[hub-free bg] attachHandlers failed:', e.message); });
  } else if (msg.type === 'startGuard') {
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
        window._hubHandlersAttached = false;
      }
    }).catch(() => {});
  }
});
