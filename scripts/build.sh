#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
channel="${1:-release}"
rm -rf dist/stage
mkdir -p dist/stage
./node_modules/.bin/tsc -p tsconfig.json
cp src/manifest.json dist/stage/manifest.json
cp src/popup.html dist/stage/popup.html
cp -R src/icons dist/stage/icons

case "$channel" in
  release)
    out="github-extra.zip"
    ;;
  debug)
    version=$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)".*/\1/p' src/manifest.json | head -n 1)
    sed -i -E "0,/\"version\"[[:space:]]*:[[:space:]]*\"[0-9]+\.[0-9]+\.[0-9]+\"/s//\"version\": \"${version}-debug\"/" dist/stage/manifest.json
    out="github-extra-debug.zip"
    ;;
  *)
    echo "Неизвестный канал сборки: $channel (release | debug)" >&2
    exit 1
    ;;
esac

rm -f "dist/$out"
if command -v zip >/dev/null 2>&1; then
  (cd dist/stage && zip -r -q "../$out" . -x '*.DS_Store' '__MACOSX/*')
elif command -v 7z >/dev/null 2>&1; then
  (cd dist/stage && 7z a -tzip "../$out" . >/dev/null)
else
  echo "Нужен zip или 7z" >&2
  exit 1
fi
echo "Собрано: dist/$out ($(du -h "dist/$out" | cut -f1))"
if command -v unzip >/dev/null 2>&1; then
  unzip -l "dist/$out"
fi
