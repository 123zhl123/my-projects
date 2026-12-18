#!/usr/bin/env python3
"""Report every local difference from the imported Orca commit."""
import hashlib
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parents[1]
metadata = json.loads((root / 'orca-source.json').read_text())
source = root / metadata['sourceDirectory']
missing, changed = [], []
for name, expected in metadata['files'].items():
    path = source / name
    if isinstance(expected, dict):
        if not path.is_symlink() or path.readlink().as_posix() != expected['symlink']:
            changed.append(name)
    elif not path.is_file():
        missing.append(name)
    elif hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        changed.append(name)
report = {
    'commit': metadata['commit'],
    'upstreamFiles': len(metadata['files']),
    'missing': missing,
    'adapted': changed,
}
print(json.dumps(report, ensure_ascii=False, indent=2))
sys.exit(1 if missing else 0)
