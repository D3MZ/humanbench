#!/usr/bin/env bash
set -euo pipefail

# No runner credentials, network interfaces, Git checkout or writable code.
# Keep Chromium's own process sandbox and the gallery's iframe sandbox on too.
work=$(mktemp -d)
cp -R node_modules render.mjs "$work/"
if [[ "$1" == --test ]]; then
  cp -R checks docs build.mjs "$work/"
  mkdir -p "$work/submissions/sol62-max"
  cp submissions/sol62-max/preview.webp "$work/submissions/sol62-max/"
else
  cp -R _site "$work/"
fi
chmod -R a+rX "$work"
cd "$work"
sudo unshare --net -- runuser -u nobody -- env -i HOME=/tmp PATH="$PATH" \
  CHROMIUM_PATH="$(command -v google-chrome)" node "$@"
