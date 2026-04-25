#!/bin/bash
# Reload the HUB Marketplace Free First extension in Chrome
# Usage: ./scripts/reload-extension.sh

EXTENSION_ID="helmihbafghplcdaignpggpbbaljmdhm"

# Reload the extension via Chrome's extensions page
osascript -e '
tell application "Google Chrome"
  tell window 1
    -- Find or open chrome://extensions tab
    set found to false
    repeat with i from 1 to count of tabs
      if URL of tab i contains "chrome://extensions" then
        set active tab index of window 1 to i
        set found to true
        exit repeat
      end if
    end repeat
    if not found then
      make new tab with properties {URL:"chrome://extensions"}
    end if
  end tell
  delay 0.5
  tell application "System Events"
    tell process "Google Chrome"
      -- Click the reload button on the extension card
      -- This works if Developer mode is on and the extension card is visible
      keystroke "r" using {command down}
    end tell
  end tell
end tell
'

echo "Extension reload triggered. Check chrome://extensions for status."
