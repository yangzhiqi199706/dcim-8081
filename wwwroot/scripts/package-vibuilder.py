"""Build a complete offline VIBuilder system update, excluding site content."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import tarfile
import zipfile


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def image_references(value):
    if isinstance(value, dict):
        for child in value.values():
            yield from image_references(child)
    elif isinstance(value, list):
        for child in value:
            yield from image_references(child)
    elif isinstance(value, str) and value.startswith('Images/'):
        yield value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--name', required=True)
    parser.add_argument('--readme', type=Path, required=True)
    parser.add_argument('--verified-build', type=Path, required=True)
    parser.add_argument('--validation-report', type=Path, action='append', default=[])
    args = parser.parse_args()
    build = args.build.resolve()
    root = args.output.resolve() / args.name
    if root.exists():
        raise ValueError(f'Output already exists: {root}')
    verified = json.loads(args.verified_build.read_text(encoding='utf-8-sig'))
    for item in verified['files']:
        if digest(build / item['path']) != item['sha256']:
            raise ValueError(f'Previously verified build changed: {item["path"]}')
    payload = root / 'VIBuilder'
    payload.mkdir(parents=True)
    for folder in ['static', 'Images/icon', 'Images/dcim', 'css', 'js']:
        shutil.copytree(build / folder, payload / folder)
    for filename in ['index.html', 'login.html', 'runtime-endpoints.js',
                     'asset-manifest.json', 'service-worker.js', '.htaccess']:
        shutil.copy2(build / filename, payload / filename)
    for item in build.glob('precache-manifest.*.js'):
        shutil.copy2(item, payload / item.name)
    runtime = payload / 'runtime-endpoints.js'
    text = runtime.read_text(encoding='utf-8-sig')
    text, count = re.subn(r"appPort:\s*'8081'", "appPort: '8086/VIBuilder'", text)
    if count != 1:
        raise ValueError('Unexpected runtime defaults; inspect appPort before packaging')
    runtime.write_text(text, encoding='utf-8', newline='\n')
    icons = sorted((payload / 'Images/icon/palette').glob('*.svg'))
    source_icons = Path(__file__).parents[1] / 'public/Images/icon/palette'
    expected = {path.name for path in source_icons.glob('*.svg')}
    if len(icons) < 40 or {path.name for path in icons} != expected:
        raise ValueError('Palette resource inventory is incomplete')
    for icon in icons:
        if digest(icon) != digest(source_icons / icon.name):
            raise ValueError(f'Palette resource differs from source: {icon.name}')
    references = set()
    for name in ['BasicComponents', 'ScreenTemplate', 'PageTemplate', 'GifImages']:
        source = Path(__file__).parents[1] / f'src/Page/Data/{name}.json'
        references.update(image_references(json.loads(source.read_text(encoding='utf-8-sig'))))
    for reference in references:
        if not (payload / reference).is_file():
            raise ValueError(f'Missing default component image: {reference}')
    for url in json.loads((payload / 'asset-manifest.json').read_text()).values():
        if not isinstance(url, str) or not url.startswith('/VIBuilder/'):
            raise ValueError(f'Unexpected asset URL: {url}')
        if not (payload / url.removeprefix('/VIBuilder/')).is_file():
            raise ValueError(f'Missing compiled resource: {url}')
    files = sorted(p.relative_to(payload).as_posix() for p in payload.rglob('*') if p.is_file())
    files.remove('index.html')
    files.append('index.html')
    for rel in files:
        if not re.fullmatch(r'[a-zA-Z0-9_./ ()~-]+', rel):
            raise ValueError(f'Unsupported system filename: {rel}')
        if (payload / rel).is_symlink():
            raise ValueError(f'Symlink in payload: {rel}')
    (root / 'files.txt').write_text(''.join(f'{rel}\n' for rel in files), encoding='utf-8', newline='\n')
    (root / 'manifest.sha256').write_text(''.join(f'{digest(payload / rel)}  {rel}\n' for rel in files), encoding='utf-8', newline='\n')
    script = Path(__file__).with_name('vibuilder-update.sh').read_text(encoding='utf-8-sig')
    (root / 'update.sh').write_text(script, encoding='utf-8', newline='\n')
    shutil.copyfile(args.readme, root / 'README.md')
    for report in args.validation_report:
        if report.suffix == '.json' and json.loads(report.read_text(encoding='utf-8-sig')).get('passed') is not True:
            raise ValueError(f'Validation report has not passed: {report}')
        (root / 'verification').mkdir(exist_ok=True)
        shutil.copyfile(report, root / 'verification' / report.name)
    metadata = {'formatVersion': 1, 'name': args.name, 'files': len(files),
                'paletteIcons': len(icons), 'defaultImages': len(list((payload / 'Images/dcim').rglob('*.*'))),
                'defaultResourceReferences': len(references),
                'runtimePolicy': 'install only when absent',
                'excludedSiteContent': ['Images/page', 'Images/uploads', 'Images/pagetpl',
                                        'Images/pagetplbackup', 'Images/exports', 'Images/master-controls'],
                'verifiedBuildFiles': len(verified['files'])}
    (root / 'package-manifest.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
    archives = []
    for suffix in ['.tar.gz', '.zip']:
        dest = root.with_name(root.name + suffix)
        if suffix == '.tar.gz':
            with tarfile.open(dest, 'w:gz') as archive:
                def permissions(info):
                    info.mode = 0o755 if info.isdir() else 0o644
                    info.uid = info.gid = 0
                    info.uname = info.gname = 'root'
                    return info
                archive.add(root, arcname=root.name, filter=permissions)
        else:
            with zipfile.ZipFile(dest, 'w', zipfile.ZIP_DEFLATED) as archive:
                for p in root.rglob('*'):
                    if p.is_file():
                        archive.write(p, p.relative_to(root.parent).as_posix())
        archives.append({'file': dest.name, 'bytes': dest.stat().st_size, 'sha256': digest(dest)})
    root.with_name(root.name + '.sha256').write_text(''.join(f'{a["sha256"]}  {a["file"]}\n' for a in archives), encoding='ascii')
    print(json.dumps({'package': metadata, 'archives': archives}, indent=2))


if __name__ == '__main__':
    main()
