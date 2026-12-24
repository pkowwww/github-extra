#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/github-extra.zip
if command -v zip >/dev/null 2>&1; then
  (cd src && zip -r -q ../dist/github-extra.zip . -x '*.DS_Store' '__MACOSX/*')
elif command -v 7z >/dev/null 2>&1; then
  (cd src && 7z a -tzip ../dist/github-extra.zip . >/dev/null)
else
  echo "Нужен zip или 7z" >&2
  exit 1
fi
echo "Собрано: dist/github-extra.zip ($(du -h dist/github-extra.zip | cut -f1))"
if command -v unzip >/dev/null 2>&1; then
  unzip -l dist/github-extra.zip
fi
