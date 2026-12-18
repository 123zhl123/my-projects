#!/usr/bin/env python3
"""Import an immutable Orca source archive without cloning or changing branches."""
import argparse
import hashlib
import json
import pathlib
import shutil
import tarfile
import tempfile
import urllib.request

COMMIT = '4d4e19de072f9ffeb67c8db50463fa4fc1beb266'
REPOSITORY = 'https://github.com/stablyai/orca'
ROOT = pathlib.Path(__file__).resolve().parents[1]


def import_source(archive, destination):
    if destination.exists():
        raise ValueError(f'目标目录已存在，保留已有文件：{destination}')
    with tempfile.TemporaryDirectory(prefix='codex-workbench-orca-') as staging:
        staging = pathlib.Path(staging)
        with tarfile.open(archive) as source:
            prefix = f'orca-{COMMIT}'
            for member in source.getmembers():
                if pathlib.PurePosixPath(member.name).parts[0] != prefix:
                    raise ValueError('源码归档的根目录与固定提交不符。')
            source.extractall(staging, filter='data')
        extracted = staging / prefix
        manifest = {}
        for path in sorted(extracted.rglob('*')):
            if path.is_symlink():
                manifest[path.relative_to(extracted).as_posix()] = {'symlink': path.readlink().as_posix()}
            elif path.is_file():
                manifest[path.relative_to(extracted).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(extracted), destination)
    metadata = {
        'repository': REPOSITORY,
        'commit': COMMIT,
        'archiveSha256': hashlib.file_digest(archive.open('rb'), 'sha256').hexdigest(),
        'sourceDirectory': destination.relative_to(ROOT).as_posix(),
        'files': manifest,
    }
    (ROOT / 'orca-source.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'commit': COMMIT, 'files': len(manifest), 'directory': str(destination)}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=pathlib.Path)
    args = parser.parse_args()
    if args.archive:
        import_source(args.archive, ROOT / 'orca')
    else:
        with tempfile.TemporaryDirectory(prefix='codex-workbench-download-') as folder:
            archive = pathlib.Path(folder) / 'orca.tar.gz'
            with urllib.request.urlopen(f'https://codeload.github.com/stablyai/orca/tar.gz/{COMMIT}', timeout=60) as response:
                with archive.open('wb') as output:
                    shutil.copyfileobj(response, output)
            import_source(archive, ROOT / 'orca')


if __name__ == '__main__':
    main()
