# HUB Marketplace Free First Chrome Extension

## Architecture
- MV3 Chrome extension: content.js + background.js + styles.css
- Target: `hub.linux.do/marketplace` — React SPA (Radix UI + shadcn/ui, Vite-bundled)
- Design spec at `docs/superpowers/specs/2026-04-25-marketplace-free-first-design.md` is **outdated**: says "inject into sort dropdown" but implementation uses a separate toggle button in the filter grid row

## Key Patterns
- **MV3 script injection**: Content scripts CANNOT inject inline `<script>` elements. Use `chrome.scripting.executeScript({ world: "MAIN" })` via background.js for page-context code
- **Dual-guard for React re-renders**: Content script's isolated world CAN modify DOM (setInterval guard at 200ms). Background script sends `startGuard`/`stopGuard` messages for MAIN-world guard
- **React-compatible input setting**: Use `Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set` + dispatch `input`/`change` events — direct `.value=` assignment won't trigger React state
- **Dynamic grid columns**: Channel Hub has 3 native cols (Search, Tags, Sort) → needs `md:grid-cols-4` for button. Model Hub has 2 (Search, Sort) → needs `md:grid-cols-3`. Use `nativeChildCount + 1` at runtime
- **Pagination scan**: Clicks "Next Page" buttons sequentially, waits for DOM change via first-cell text comparison, caps at 50 pages. Returns to page 1 via "First Page" button after scan

## E2E Testing
- Playwright CLI configured at `.playwright/cli.config.json` — CDP endpoint `localhost:9222`
- Launch Chrome with `--remote-debugging-port=9222` before testing
- `playwright-cli` skill available for browser automation

## Free Column
- List view: `td:nth-child(9)` — "Yes" (green badge) or "No" (muted)
- Cards view: look for `bg-emerald-600` badge or "Yes" text
