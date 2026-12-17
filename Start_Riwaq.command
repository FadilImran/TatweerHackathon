#!/bin/bash
# Double-click in Finder to install (first run) and start Riwaq on macOS. Keep the window open.
# Also works from a terminal on macOS or Linux: ./Start_Riwaq.command
cd "$(dirname "$0")" || exit 1

# Finder starts a plain shell: add the usual Node.js locations (Homebrew, installer, nvm).
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
fi

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "Riwaq needs Node.js 22.13 or newer, which was not found on this computer."
  echo "Install the Node.js 22 LTS from https://nodejs.org, then double-click this file again."
  (command -v open >/dev/null && open "https://nodejs.org/en/download") >/dev/null 2>&1
  echo
  read -r -p "Press Enter to close this window."
  exit 1
fi

node scripts/start.mjs
status=$?
if [ $status -ne 0 ]; then
  echo
  read -r -p "Press Enter to close this window."
fi
exit $status
