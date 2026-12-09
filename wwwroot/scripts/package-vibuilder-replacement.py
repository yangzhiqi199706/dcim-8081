"""Package a standalone VIBuilder directory for rename-and-replace deployments."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tarfile
import zipfile

SITE_DIRECTORIES = ['page', 'uploads', 'pagetpl', 'pagetplbackup', 'exports', 'master-controls']


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--system-package', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--name', required=True)
    parser.add_argument('--readme', type=Path, required=True)
    args = parser.parse_args()
    source = args.system_package.resolve()
    stage = args.output.resolve() / args.name
    if stage.exists():
        raise ValueError(f'Output already exists: {stage}')
    expected = {}
    for line in (source / 'manifest.sha256').read_text().splitlines():
        checksum, rel = line.split('  ', 1)
        path = source / 'VIBuilder' / rel
        if not path.resolve().is_relative_to((source / 'VIBuilder').resolve()) or path.is_symlink():
            raise ValueError(f'Unsafe source path: {rel}')
        if sha(path) != checksum:
            raise ValueError(f'System package checksum mismatch: {rel}')
        expected[rel] = checksum
    payload = stage / 'VIBuilder'
    shutil.copytree(source / 'VIBuilder', payload)
    actual = {p.relative_to(payload).as_posix(): sha(p) for p in payload.rglob('*') if p.is_file()}
    if actual != expected:
        raise ValueError('System payload does not match the verified inventory')
    for directory in SITE_DIRECTORIES:
        path = payload / 'Images' / directory
        path.mkdir(parents=True, exist_ok=True)
        if list(path.iterdir()):
            raise ValueError(f'Site directory must be empty: {directory}')
    palette = {path.name for path in (payload / 'Images/icon/palette').glob('*.svg')}
    source_palette = {path.name for path in (Path(__file__).parents[1] / 'public/Images/icon/palette').glob('*.svg')}
    if not source_palette or palette != source_palette:
        raise ValueError('Palette icon inventory is incomplete')
    archives = []
    for suffix in ['.tar.gz', '.zip']:
        dest = stage.with_name(args.name + suffix)
        if suffix == '.tar.gz':
            def permissions(info):
                info.mode = 0o755 if info.isdir() else 0o644
                info.uid = info.gid = 0
                info.uname = info.gname = 'root'
                return info
            with tarfile.open(dest, 'w:gz') as archive:
                archive.add(payload, arcname='VIBuilder', filter=permissions)
        else:
            with zipfile.ZipFile(dest, 'w', zipfile.ZIP_DEFLATED) as archive:
                archive.write(payload, 'VIBuilder/')
                for path in sorted(payload.rglob('*')):
                    archive.write(path, path.relative_to(stage).as_posix())
        archives.append({'file': dest.name, 'bytes': dest.stat().st_size, 'sha256': sha(dest)})
    stage.with_name(args.name + '.sha256').write_text(
        ''.join(f'{item["sha256"]}  {item["file"]}\n' for item in archives), encoding='ascii', newline='\n')
    stage.with_name(args.name + '.files.sha256').write_text(
        ''.join(f'{checksum}  VIBuilder/{rel}\n' for rel, checksum in sorted(expected.items())),
        encoding='ascii', newline='\n')
    shutil.copyfile(args.readme, stage.with_name(args.name + '-使用说明.md'))
    metadata = {'archiveRoot': 'VIBuilder/', 'deploymentMode': 'rename old directory and upload complete new directory',
                'systemFiles': len(expected), 'paletteIcons': len(palette), 'siteDirectories': SITE_DIRECTORIES,
                'siteDataPolicy': 'empty in package; migrate from the renamed production directory',
                'archives': archives}
    stage.with_name(args.name + '.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
    print(json.dumps(metadata, indent=2))


if __name__ == '__main__':
    main()
