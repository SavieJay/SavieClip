#!/usr/bin/env bash
# Builds savieclip-extension.zip for the Chrome Web Store (or for "Load unpacked" testing, use this folder as is).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -f savieclip-extension.zip
zip -q -r savieclip-extension.zip manifest.json background.js classify.js popup.html popup.css popup.js options.html options.js icons
echo "extension/savieclip-extension.zip"
