#!/usr/bin/env bash
# Starts HANDSHAKE full screen. Alt+F4 or Super+W closes it.
#   ./start.sh            kiosk
#   ./start.sh --window   normal window
#   EXTRA_FLAGS="--mute-audio" ./start.sh   pass anything else to the browser
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
export PORT="${PORT:-4747}"

for b in brave chromium google-chrome-stable google-chrome; do
  if command -v "$b" >/dev/null; then BROWSER_BIN="$b"; break; fi
done
[ -n "${BROWSER_BIN:-}" ] || { echo "Install Brave, Chromium or Chrome first."; exit 1; }

node server.mjs & SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 0.6
kill -0 $SERVER 2>/dev/null || exit 1

MODE=(--kiosk "http://localhost:$PORT")
[ "${1:-}" = "--window" ] && MODE=(--app="http://localhost:$PORT")

# First run: answer Brave's analytics notice (off) so it does not cover the screen.
if [ ! -e .kiosk/"Local State" ]; then
  mkdir -p .kiosk
  echo '{"brave":{"p3a":{"enabled":false,"notice_acknowledged":true},"stats":{"reporting_enabled":false}}}' > .kiosk/"Local State"
fi

# Own profile: the camera prompt is answered here only, and scores live in ./.kiosk
"$BROWSER_BIN" --user-data-dir="$PWD/.kiosk" --no-first-run --no-default-browser-check \
  --use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required \
  --ignore-gpu-blocklist --disable-session-crashed-bubble --disable-features=Translate \
  ${EXTRA_FLAGS:-} "${MODE[@]}" >/dev/null 2>&1
