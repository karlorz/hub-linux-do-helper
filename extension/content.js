/**
 * HUB Marketplace Free First - Content Script
 * When activated, scans all pages via pagination to find Free=Yes channels.
 * Collects their row data (name, link, type, models, owner, etc.).
 * Then on page 1, reorders: Free rows first, non-Free after.
 * Keeps the original paginated view intact.
 */

const SORT_LABEL = "Free first";
const ACTIVE_CLASS = "hub-free-first-active";
const BUTTON_ID = "hub-free-first-btn";
const INDICATOR_ID = "hub-free-first-count";
const FREE_COLUMN_INDEX = 9;
const PAGINATION_ROW_SELECTOR = ".flex.items-center.justify-between.pt-2";
const CLONED_ATTR = "clonedFromOtherPage";
const HIDDEN_CLASS = "hub-free-first-hidden";
const SCROLL_HOST_CLASS = "hub-free-scroll-host";

let isFreeFirstActive = false;
let observer = null;

// --- Utility ---

const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
  window.HTMLInputElement.prototype, "value"
).set;

function waitForEl(selector, timeout = 10000) {
  return new Promise((resolve) => {
    const el = document.querySelector(selector);
    if (el) return resolve(el);
    const obs = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) { obs.disconnect(); resolve(el); }
    });
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { obs.disconnect(); resolve(null); }, timeout);
  });
}

function findSortCombobox() {
  return [...document.querySelectorAll('[role="combobox"]')]
    .find(cb => {
      const text = cb.textContent?.trim() || "";
      return text.includes("Newest first") || text.includes("Highest") ||
             text.includes("Lowest") || text.includes("Most models") ||
             text.includes("multiplier") || text.includes("Name A-Z");
    });
}

function isRowFree(row) {
  const freeCell = row.querySelector(`td:nth-child(${FREE_COLUMN_INDEX})`);
  return freeCell && freeCell.textContent?.trim() === 'Yes';
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function getFirstCellText() {
  return document.querySelector('table tbody tr td')?.textContent?.trim();
}

function waitForPageChange(oldFirstCell, timeout = 10000) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeout);
    const tbody = document.querySelector('table tbody');
    if (!tbody) { clearTimeout(timer); resolve(); return; }

    let debounce = null;
    const obs = new MutationObserver(() => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const current = getFirstCellText();
        if (current && current !== oldFirstCell) {
          clearTimeout(timer);
          obs.disconnect();
          resolve();
        }
      }, 150);
    });
    obs.observe(tbody, { childList: true, subtree: true, characterData: true });
  });
}

function findButtonByText(text) {
  return [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === text);
}

function findSearchInput() {
  return [...document.querySelectorAll('input')].find(i =>
    i.placeholder?.includes('Search channels') || i.placeholder?.includes('Search')
  );
}

function reactSetInputValue(input, value) {
  nativeInputValueSetter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function resetButtonStyle(btn) {
  btn.style.background = "hsl(var(--background))";
  btn.style.color = "hsl(var(--foreground))";
  btn.style.borderColor = "hsl(var(--border))";
}

// --- Scan all pages for free rows ---

async function scanAllPagesForFreeRows() {
  const freeRowsFromOtherPages = [];
  let pageCount = 0;
  const searchInput = findSearchInput();
  const savedFilter = searchInput?.value || '';

  // page 1 is handled separately later
  const page1FreeNames = new Set();
  const page1Rows = [...document.querySelectorAll('table tbody tr')];
  for (const row of page1Rows) {
    if (isRowFree(row)) {
      const name = row.querySelector('td')?.textContent?.trim();
      if (name) page1FreeNames.add(name);
    }
  }

  const nextBtn = findButtonByText('Next Page');
  if (!nextBtn || nextBtn.disabled) {
    return { freeRows: [], pageCount: 1 };
  }

  const oldFirst = getFirstCellText();
  nextBtn.click();
  await waitForPageChange(oldFirst);

  while (true) {
    pageCount++;
    const rows = [...document.querySelectorAll('table tbody tr')];

    for (const row of rows) {
      if (isRowFree(row)) {
        const name = row.querySelector('td')?.textContent?.trim();
        if (name && page1FreeNames.has(name)) continue;
        const cells = [...row.querySelectorAll('td')];
        const rowData = cells.map(td => td.innerHTML);
        freeRowsFromOtherPages.push({ rowData, isFree: true });
      }
    }

    const nextBtn2 = findButtonByText('Next Page');
    if (!nextBtn2 || nextBtn2.disabled) break;
    if (pageCount >= 50) break;

    const oldFirst2 = getFirstCellText();
    nextBtn2.click();
    await waitForPageChange(oldFirst2);
  }

  const firstBtn = findButtonByText('First Page');
  if (firstBtn && !firstBtn.disabled) {
    firstBtn.click();
    await sleep(500);
  }

  // React-compatible restore
  if (savedFilter && searchInput && searchInput.value !== savedFilter) {
    reactSetInputValue(searchInput, savedFilter);
    await sleep(800);
  }

  return { freeRows: freeRowsFromOtherPages, pageCount: pageCount + 1 };
}

// --- Build a TR element from stored row data ---

function buildFreeRow(data) {
  const tr = document.createElement('tr');
  tr.className = 'hub-free-item';
  for (const cellHtml of data.rowData) {
    const td = document.createElement('td');
    td.innerHTML = cellHtml;
    tr.appendChild(td);
  }
  return tr;
}

// --- Button injection ---

function injectToggleButton() {
  if (document.getElementById(BUTTON_ID)) return;

  // The filter bar layout: outer flex > grid(Search, Sort) + count
  // We add a 3rd grid column so the button sits on the same row as Search & Sort.
  const sortDiv = [...document.querySelectorAll(".space-y-1")]
    .find(d => d.querySelector("p")?.textContent === "Sort");
  if (!sortDiv) return;

  const grid = sortDiv.parentElement; // .grid.gap-3.md:grid-cols-2
  if (!grid) return;

  // Channel Hub has Search+Tags+Sort (3 native cols), Model Hub has Search+Sort (2).
  // Expand grid to fit the new Filter column alongside the existing ones.
  const nativeChildCount = grid.children.length;
  grid.classList.remove("md:grid-cols-2", "md:grid-cols-3");
  grid.classList.add("md:grid-cols-" + (nativeChildCount + 1));

  // Create a wrapper div matching the space-y-1 pattern of Search/Sort
  const col = document.createElement("div");
  col.className = "space-y-1";

  const label = document.createElement("p");
  label.className = "text-muted-foreground text-xs font-medium uppercase tracking-wide";
  label.textContent = "Filter";
  col.appendChild(label);

  const btn = document.createElement("button");
  btn.id = BUTTON_ID;
  btn.type = "button";
  btn.textContent = SORT_LABEL;
  btn.title = "Show free channels first (across all pages)";

  // Match the Sort combobox style (14px font, 36px height, 12px radius, full-width)
  btn.style.cssText = [
    "display: inline-flex",
    "align-items: center",
    "justify-content: center",
    "gap: 0.25rem",
    "white-space: nowrap",
    "font-size: 0.875rem",
    "line-height: 1.25rem",
    "font-weight: 500",
    "padding: 0.5rem 0.75rem",
    "border-radius: 0.75rem",
    "border: 1px solid hsl(var(--border))",
    "background: hsl(var(--background))",
    "color: hsl(var(--foreground))",
    "cursor: pointer",
    "transition: all 0.15s",
    "user-select: none",
    "width: 100%",
    "height: 36px",
  ].join(";");

  btn.addEventListener("click", toggleFreeFirst);
  btn.addEventListener("mouseenter", () => {
    if (!isFreeFirstActive) btn.style.background = "hsl(var(--accent))";
  });
  btn.addEventListener("mouseleave", () => {
    if (!isFreeFirstActive) btn.style.background = "hsl(var(--background))";
  });

  col.appendChild(btn);
  grid.appendChild(col);
}

// --- Scroll fix helpers ---

let scrollFixInterval = null;
let cachedSidebarWrapper = null;

function applyScrollFix() {
  if (!isFreeFirstActive) return;

  // Something keeps setting display:none on #root
  const root = document.getElementById('root');
  if (root) {
    if (root.style.display === 'none') root.style.display = '';
    if (root.classList.contains(HIDDEN_CLASS)) root.classList.remove(HIDDEN_CLASS);
  }

  const prByClass = document.querySelector(PAGINATION_ROW_SELECTOR);
  if (prByClass && prByClass.id !== 'root') {
    if (!prByClass.classList.contains(HIDDEN_CLASS)) {
      prByClass.style.display = 'none';
      prByClass.classList.add(HIDDEN_CLASS);
    }
  }

  const contentEl = document.getElementById('content');
  if (!contentEl) return;

  if (!cachedSidebarWrapper || !cachedSidebarWrapper.isConnected) {
    cachedSidebarWrapper = document.querySelector('[class*="sidebar-wrapper"]');
  }
  const targetHeight = (cachedSidebarWrapper?.offsetHeight || window.innerHeight) + 'px';
  if (contentEl.style.height !== targetHeight) contentEl.style.height = targetHeight;
  if (contentEl.style.overflowY !== 'auto') contentEl.style.overflowY = 'auto';
  if (!contentEl.classList.contains(SCROLL_HOST_CLASS)) contentEl.classList.add(SCROLL_HOST_CLASS);
}

function cleanupOverflowFix() {
  document.querySelectorAll('.hub-free-first-overflow-fix').forEach(el => {
    el.style.overflowY = '';
    el.classList.remove('hub-free-first-overflow-fix');
  });
}

function startScrollFixGuard() {
  stopScrollFixGuard();
  cleanupOverflowFix();
  applyScrollFix();
  scrollFixInterval = setInterval(applyScrollFix, 200);
}

function stopScrollFixGuard() {
  if (scrollFixInterval) {
    clearInterval(scrollFixInterval);
    scrollFixInterval = null;
  }
  cachedSidebarWrapper = null;
}

// --- Toggle ---

async function toggleFreeFirst() {
  const btn = document.getElementById(BUTTON_ID);
  if (!btn) return;

  if (isFreeFirstActive) {
    document.querySelectorAll('tr.hub-free-item').forEach(row => {
      if (row.dataset[CLONED_ATTR] === 'true') row.remove();
      else row.classList.remove('hub-free-item');
    });
    document.querySelectorAll(`.${HIDDEN_CLASS}`).forEach(el => {
      el.style.display = '';
      el.classList.remove(HIDDEN_CLASS);
    });
    const scrollContainer = document.querySelector(`.${SCROLL_HOST_CLASS}`);
    if (scrollContainer) {
      scrollContainer.style.overflowY = scrollContainer._hubOriginalOverflowY || '';
      scrollContainer.style.height = scrollContainer._hubOriginalHeight || '';
      scrollContainer.classList.remove(SCROLL_HOST_CLASS);
    }
    stopScrollFixGuard();
    chrome.runtime.sendMessage({ type: 'stopGuard' });
    const indicator = document.getElementById(INDICATOR_ID);
    if (indicator) indicator.remove();

    const tbody = document.querySelector('table tbody');
    if (tbody) {
      const rows = [...tbody.querySelectorAll('tr')];
      rows.sort((a, b) => a._originalIndex - b._originalIndex);
      rows.forEach(r => { delete r._originalIndex; tbody.appendChild(r); });
    }

    isFreeFirstActive = false;
    btn.classList.remove(ACTIVE_CLASS);
    resetButtonStyle(btn);
    btn.textContent = SORT_LABEL;

    // Re-inject the button into the Sort div (current location was the wrapper col)
    // First remove the old wrapper column, then re-add button to Sort div
    const oldCol = btn.closest('.space-y-1');
    const sortDiv = [...document.querySelectorAll('.space-y-1')]
      .find(d => d.querySelector('p')?.textContent === 'Sort');
    if (oldCol && oldCol.querySelector('#' + BUTTON_ID)) {
      const grid = oldCol.parentElement;
      oldCol.remove();
      if (grid) {
        const classes = [...grid.classList];
        const gridColClass = classes.find(c => c.startsWith('md:grid-cols-'));
        if (gridColClass) {
          const currentCols = parseInt(gridColClass.split('-').pop(), 10);
          grid.classList.remove(gridColClass);
          grid.classList.add('md:grid-cols-' + (currentCols - 1));
        }
      }
    }
    if (sortDiv) sortDiv.appendChild(btn);
    return;
  }

  isFreeFirstActive = true;
  btn.classList.add(ACTIVE_CLASS);
  btn.style.background = "#059669";
  btn.style.color = "white";
  btn.style.borderColor = "#059669";
  btn.disabled = true;
  btn.textContent = "Scanning pages...";

  try {
    const result = await scanAllPagesForFreeRows();
    const freeRowData = result.freeRows;
    const pagesScanned = result.pageCount;

    const tbody = document.querySelector('table tbody');
    if (tbody) {
      const currentRows = [...tbody.querySelectorAll('tr')];
      const page1Free = [];
      const page1NonFree = [];

      currentRows.forEach((row, i) => { row._originalIndex = i; });

      for (const row of currentRows) {
        if (isRowFree(row)) {
          row.classList.add('hub-free-item');
          page1Free.push(row);
        } else {
          page1NonFree.push(row);
        }
      }

      [...page1Free, ...page1NonFree].forEach(row => tbody.appendChild(row));

      const insertBefore = page1NonFree.length > 0 ? page1NonFree[0] : null;
      const page1FreeNames = new Set(
        page1Free.map(r => r.querySelector('td')?.textContent?.trim())
      );

      for (const data of freeRowData) {
        const nameEl = document.createElement('div');
        nameEl.innerHTML = data.rowData[0];
        const name = nameEl.textContent?.trim();
        if (name && page1FreeNames.has(name)) continue;
        const clonedRow = buildFreeRow(data);
        clonedRow.dataset[CLONED_ATTR] = 'true';
        if (insertBefore) {
          tbody.insertBefore(clonedRow, insertBefore);
        } else {
          tbody.appendChild(clonedRow);
        }
      }

      const nextBtnForPagination = findButtonByText('Next Page');
      const paginationRow = nextBtnForPagination?.closest('.flex.items-center.justify-between');
      if (paginationRow) {
        paginationRow.style.display = 'none';
        paginationRow.classList.add(HIDDEN_CLASS);
      } else {
        const prByClass = document.querySelector(PAGINATION_ROW_SELECTOR);
        if (prByClass) {
          prByClass.style.display = 'none';
          prByClass.classList.add(HIDDEN_CLASS);
        }
      }

      const contentEl = document.getElementById('content');
      if (contentEl) {
        contentEl._hubOriginalHeight = contentEl.style.height;
        contentEl._hubOriginalOverflowY = contentEl.style.overflowY;
      }

      const allRows = [...tbody.querySelectorAll('tr')];
      const freeCount = allRows.filter(r => r.classList.contains('hub-free-item')).length;
      const totalCount = allRows.length;
      const indicator = document.createElement('div');
      indicator.id = INDICATOR_ID;
      indicator.style.cssText = [
        'text-align: center',
        'padding: 0.75rem',
        'font-size: 0.875rem',
        'color: hsl(var(--muted-foreground))',
      ].join(';');
      indicator.textContent = `Showing all ${totalCount} channels (${freeCount} free) — scroll to browse`;
      const spaceY4 = paginationRow?.parentElement;
      if (!spaceY4) {
        const table = document.querySelector('table');
        const fallback = table?.closest('.space-y-4');
        if (fallback) fallback.appendChild(indicator);
      } else {
        spaceY4.appendChild(indicator);
      }

      // Dual-guard: content-script guard + MAIN-world guard via background script.
      // Content-script isolated world CAN modify DOM styles/classes.
      // MAIN-world guard is kept for debugging/verification from page context.
      startScrollFixGuard();
      chrome.runtime.sendMessage({ type: 'startGuard' });

      // Must run in MAIN world to access React fiber props.
      setTimeout(() => {
        chrome.runtime.sendMessage({ type: 'attachHandlers' });
      }, 500);
    }

    btn.textContent = `${SORT_LABEL} (${freeRowData.length} free from ${pagesScanned} pages)`;
    btn.disabled = false;
  } catch (e) {
    console.error("Free first error:", e);
    btn.textContent = SORT_LABEL + " (error)";
    btn.style.background = "#dc2626";
    setTimeout(() => {
      btn.textContent = SORT_LABEL;
      resetButtonStyle(btn);
      btn.disabled = false;
      isFreeFirstActive = false;
      btn.classList.remove(ACTIVE_CLASS);
    }, 3000);
  }
}

// --- Watch for SPA navigation ---

function watchForChanges() {
  if (observer) observer.disconnect();

  let timer = null;
  observer = new MutationObserver(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (findSortCombobox()) {
        injectToggleButton();
      }
    }, 500);
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

// --- Init ---

async function init() {
  await waitForEl('[role="combobox"]');

  const channelTab = [...document.querySelectorAll('[role="tab"]')]
    .find(t => t.textContent?.includes("Channel Hub"));

  if (channelTab && channelTab.getAttribute("aria-selected") === "true") {
    injectToggleButton();
    watchForChanges();
  } else if (channelTab) {
    chrome.runtime.sendMessage({ type: 'clickChannelTab' });
    watchForChanges();
  } else {
    document.querySelectorAll('[role="tab"]').forEach(tab => {
      tab.addEventListener("click", () => {
        setTimeout(() => {
          injectToggleButton();
        }, 300);
      });
    });
    watchForChanges();
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
