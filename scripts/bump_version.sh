#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

part="${1:-patch}"
case "$part" in
  patch|minor|major) ;;
  *)
    echo "error: unknown bump part '$part', use patch | minor | major" >&2
    exit 1
    ;;
esac

read_version() {
  sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)".*/\1/p' "$1" | head -n 1
}

files=(src/manifest.json package.json)
v1="$(read_version "${files[0]}")"
v2="$(read_version "${files[1]}")"
if [ -z "$v1" ] || [ -z "$v2" ]; then
  echo "error: no \"version\" field found in ${files[0]} or ${files[1]}" >&2
  exit 1
fi
if [ "$v1" != "$v2" ]; then
  echo "error: versions are out of sync: ${files[0]}=$v1, ${files[1]}=$v2; fix them manually first" >&2
  exit 1
fi

IFS=. read -r major minor patch <<< "$v1"
case "$part" in
  major)
    major=$((major + 1))
    minor=0
    patch=0
    ;;
  minor)
    minor=$((minor + 1))
    patch=0
    ;;
  patch)
    patch=$((patch + 1))
    ;;
esac
new_version="$major.$minor.$patch"

for file in "${files[@]}"; do
  sed -i -E "0,/\"version\"[[:space:]]*:[[:space:]]*\"[0-9]+\.[0-9]+\.[0-9]+\"/s//\"version\": \"$new_version\"/" "$file"
done

if [ "$(read_version "${files[0]}")" != "$new_version" ] || [ "$(read_version "${files[1]}")" != "$new_version" ]; then
  echo "error: failed to update the version in ${files[*]}" >&2
  exit 1
fi

printf '%s\n' "$new_version"
