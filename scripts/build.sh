#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist/stage
mkdir -p dist/stage
./node_modules/.bin/tsc -p tsconfig.json
cp src/manifest.json dist/stage/manifest.json
cp src/popup.html dist/stage/popup.html
cp -R src/icons dist/stage/icons
rm -f dist/github-extra.zip
if command -v zip >/dev/null 2>&1; then
  (cd dist/stage && zip -r -q ../github-extra.zip . -x '*.DS_Store' '__MACOSX/*')
elif command -v 7z >/dev/null 2>&1; then
  (cd dist/stage && 7z a -tzip ../github-extra.zip . >/dev/null)
else
  echo "zip or 7z is required" >&2
  exit 1
fi
echo "Built: dist/github-extra.zip ($(du -h dist/github-extra.zip | cut -f1))"
if command -v unzip >/dev/null 2>&1; then
  unzip -l dist/github-extra.zip
fi
