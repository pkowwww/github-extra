#!/usr/bin/env python3
"""Bump the extension version in src/manifest.json and package.json.

The two files are kept in sync. package-lock.json is intentionally left
alone: npm ci ignores the root version stored there, and a regular
`npm install` refreshes it automatically.

Usage:
    python3 scripts/bump_version.py          # patch bump (1.2.0 -> 1.2.1)
    python3 scripts/bump_version.py minor    # 1.2.0 -> 1.3.0
    python3 scripts/bump_version.py major    # 1.2.0 -> 2.0.0

Prints the new version, e.g. "1.2.1".
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = [ROOT / "src" / "manifest.json", ROOT / "package.json"]

VERSION_RE = re.compile(r'("version"\s*:\s*")(\d+)\.(\d+)\.(\d+)(")')


def read_version(path):
    match = VERSION_RE.search(path.read_text(encoding="utf-8"))
    if not match:
        sys.exit(f'error: no "version" field found in {path}')
    return tuple(int(part) for part in match.groups()[1:4])


def main():
    part = sys.argv[1] if len(sys.argv) > 1 else "patch"
    if part not in {"patch", "minor", "major"}:
        sys.exit(f"error: unknown bump part {part!r}, use patch | minor | major")

    versions = {str(path): read_version(path) for path in FILES}
    if len(set(versions.values())) > 1:
        sys.exit(f"error: versions are out of sync: {versions}; fix them manually first")

    major, minor, patch = versions[str(FILES[0])]
    if part == "major":
        major, minor, patch = major + 1, 0, 0
    elif part == "minor":
        minor, patch = minor + 1, 0
    else:
        patch += 1
    new_version = f"{major}.{minor}.{patch}"

    for path in FILES:
        text = path.read_text(encoding="utf-8")
        text, count = VERSION_RE.subn("\\g<1>" + new_version + "\\g<5>", text, count=1)
        if count != 1:
            sys.exit(f"error: failed to update the version in {path}")
        path.write_text(text, encoding="utf-8")

    print(new_version)


if __name__ == "__main__":
    main()
