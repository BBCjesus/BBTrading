"""Build a local, credential-free Win11 x64 trial ZIP from explicit existing runtimes."""
import argparse
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import json
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SKIP_DIRS = {'.git', '.local', '.runtime', '.venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.cache', '.vite', '.bin', 'test', 'tests'}
SKIP_NAMES = {'auth.json', 'credentials.json', '.npmrc', '.pypirc', 'direct_url.json', 'pyvenv.cfg'}
SECRET_SUFFIXES = {'.token', '.key', '.p12', '.pfx', '.log', '.db', '.sqlite', '.sqlite3', '.pyc', '.pyo', '.pdb'}
# Fixed application roots are needed by -m backtest.* / calc.* / core.retrieval_cli.
# Keep isolation from arbitrary cwd, registry Python and user site packages.
PORTABLE_PYTHON_PATHS = '.\nLib\nDLLs\nLib/site-packages\n../../\n../../research/skills/data-access/scripts\nimport site\n'


def digest(file):
    value = hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def safe_file(file):
    if file.is_symlink():
        raise RuntimeError(f'Linked file cannot be packaged: {file.name}')
    return file.name not in SKIP_NAMES and file.suffix.lower() not in SECRET_SUFFIXES and not file.name.startswith('.env')


def copy_file(source, target):
    if not safe_file(source):
        return
    # Public CA bundles are required for HTTPS; do not copy arbitrary PEM files.
    if source.suffix.lower() == '.pem' and source.parent.name not in {'certifi', 'curl_cffi'}:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)


def copy_tree(source, target):
    for item in source.iterdir():
        if item.is_symlink():
            raise RuntimeError(f'Linked dependency cannot be packaged: {item.name}')
        if item.is_dir():
            if item.name not in SKIP_DIRS:
                copy_tree(item, target / item.name)
        else:
            copy_file(item, target / item.name)


def selected_source(relative):
    parts = relative.parts
    if any(part in SKIP_DIRS for part in parts) or relative.name.startswith('test_'):
        return False
    if len(parts) == 1:
        return relative.name in {'bbtrading.config.json', 'LICENSE', 'LICENSE-PUBLIC.md', 'LICENSE-BBLIFE.txt', 'THIRD_PARTY_NOTICES.md'}
    if parts[0] in {'research', 'calc', 'backtest', 'datasources', 'providers', 'knowledge', 'assets'}:
        return True
    if parts[0] == 'backend':
        return parts[1] == 'src' or len(parts) == 2 and relative.name in {'package.json', 'package-lock.json'}
    if parts[0] == 'frontend':
        return len(parts) == 2 and relative.name in {'package.json', 'package-lock.json', 'vite.config.ts', 'vite-token.ts', 'remote-access.ts'}
    if parts[0] == 'scripts':
        return parts[1] == 'local' or len(parts) == 2 and relative.name in {'check-node.mjs', 'start-public-lite.ps1'}
    return False


def build(args):
    if sys.platform != 'win32':
        raise RuntimeError('Use the verified Windows x64 build host')
    output = Path(args.output).resolve()
    if not output.is_relative_to(ROOT / '.local'):
        raise RuntimeError('Package output must remain in this worktree .local directory')
    node = Path(args.node).resolve()
    python_base = Path(args.python_base).resolve()
    site = Path(args.python_site).resolve()
    node_license = Path(args.node_license).resolve()
    node_version = subprocess.check_output([node, '--version'], text=True).strip()
    python_version = subprocess.check_output([python_base / 'python.exe', '-I', '-B', '-c', 'import platform; print(platform.python_version())'], text=True).strip()
    if python_version != '.'.join(map(str, sys.version_info[:3])):
        raise RuntimeError('Builder and bundled Python must have the same version')
    if node_license.stat().st_size < 10000 or 'Node.js' not in node_license.read_text(encoding='utf-8'):
        raise RuntimeError('Missing complete Node runtime license')
    version = json.loads((ROOT / 'frontend/package.json').read_text(encoding='utf-8'))['version']
    tag = f'BBTrading-{version}-Windows-x64'
    stage = output / tag
    stage.mkdir(parents=True, exist_ok=False)
    names = subprocess.check_output(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=ROOT).decode('utf-8').split('\0')
    for name in names:
        if name and selected_source(Path(name)):
            copy_file(ROOT / name, stage / name)
    print('Copying current build and locked Node dependencies...', flush=True)
    for folder in ['frontend', 'backend']:
        copy_tree(ROOT / folder / 'node_modules', stage / folder / 'node_modules')
    copy_tree(ROOT / 'frontend/dist', stage / 'frontend/dist')
    (stage / 'runtime/node').mkdir(parents=True)
    copy_file(node, stage / 'runtime/node/node.exe')
    copy_file(node_license, stage / 'runtime/node/LICENSE.txt')
    print('Copying portable Python and installed dependency files...', flush=True)
    python_dest = stage / 'runtime/python'
    for name in ['python.exe', 'python3.dll', 'python312.dll', 'vcruntime140.dll', 'vcruntime140_1.dll', 'LICENSE.txt']:
        copy_file(python_base / name, python_dest / name)
    # Copy standard library without the base interpreter's unrelated site packages.
    for item in (python_base / 'Lib').iterdir():
        if item.name == 'site-packages' or item.name in SKIP_DIRS:
            continue
        if item.is_dir():
            copy_tree(item, python_dest / 'Lib' / item.name)
        else:
            copy_file(item, python_dest / 'Lib' / item.name)
    copy_tree(python_base / 'DLLs', python_dest / 'DLLs')
    distributions = list(importlib.metadata.distributions(path=[str(site)]))
    roots = set()
    versions = {}
    for dist in distributions:
        name = dist.metadata['Name']
        if name.lower() == 'pip':
            continue
        versions[name] = dist.version
        for item in dist.files or []:
            relative = Path(str(item))
            if relative.parts and relative.parts[0] not in {'.', '..'}:
                roots.add(relative.parts[0])
    for name in sorted(roots):
        source = site / name
        if source.is_dir():
            copy_tree(source, python_dest / 'Lib/site-packages' / name)
        elif source.is_file():
            copy_file(source, python_dest / 'Lib/site-packages' / name)
    # _pth makes the copied interpreter independent of registry, PYTHONPATH and user site.
    (python_dest / 'python312._pth').write_text(PORTABLE_PYTHON_PATHS, encoding='ascii')
    script = stage / 'scripts/start-public-lite.ps1'
    script.write_text(script.read_text(encoding='utf-8-sig'), encoding='utf-8-sig')
    (stage / 'README.md').write_text((ROOT / 'docs/WINDOWS_PUBLIC_TEST.md').read_text(encoding='utf-8'), encoding='utf-8-sig')
    launcher = '''@echo off
chcp 65001 >nul
setlocal
echo BBTrading 正在启动，请稍候，不要重复点击启动。
set "PATH=%~dp0runtime\\node;%~dp0runtime\\python;%PATH%"
powershell.exe -STA -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\start-public-lite.ps1" -Node "%~dp0runtime\\node\\node.exe" -Python "%~dp0runtime\\python\\python.exe" -UiPort 35931 -ApiPort 38766 -OpenBrowser -ShowStartup
if errorlevel 1 echo BBTrading could not start. Please check the message above.
pause
'''
    stopper = '''@echo off
chcp 65001 >nul
powershell.exe -STA -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\start-public-lite.ps1" -Stop
pause
'''
    (stage / '启动公开版.cmd').write_bytes(launcher.replace('\n', '\r\n').encode('utf-8'))
    (stage / '停止公开版.cmd').write_bytes(stopper.replace('\n', '\r\n').encode('utf-8'))
    manifest = {
        'product': 'BBTrading 公开版 Win11 x64', 'builtAt': datetime.now(timezone.utc).isoformat(),
        'sourceBranch': subprocess.check_output(['git', 'branch', '--show-current'], cwd=ROOT, text=True).strip(),
        'sourceCommit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
        'includesUncommittedChanges': bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT)),
        'node': node_version, 'python': python_version, 'pythonPackages': dict(sorted(versions.items())),
        'uiPort': 35931, 'apiPort': 38766, 'scheduler': 'off',
        'automaticPublicationDefault': False, 'publicationHoursDefault': 6, 'marketEnhancementDefault': False,
        'dailyPublicationDefault': {'enabled': False, 'time': '09:00'},
        'weeklyPublicationDefault': {'enabled': False, 'time': '22:00', 'weekday': 0},
        'eventHorizonContextDefault': False,
        'files': {},
    }
    for file in sorted(stage.rglob('*')):
        if file.is_file():
            relative = file.relative_to(stage)
            if any(part in {'.local', '.git', '.venv'} for part in relative.parts):
                raise RuntimeError('Private state must not enter the archive')
            manifest['files'][relative.as_posix()] = digest(file)
    (stage / 'package-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    archive = output / (tag + '.zip')
    print(f'Creating ZIP ({len(manifest["files"])} payload files)...', flush=True)
    with zipfile.ZipFile(archive, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as bundle:
        for file in sorted(stage.rglob('*')):
            if file.is_file():
                bundle.write(file, tag + '/' + file.relative_to(stage).as_posix())
    checksum = digest(archive)
    archive.with_suffix('.zip.sha256').write_text(checksum + '  ' + archive.name + '\n', encoding='ascii')
    print(json.dumps({'zip': str(archive), 'stage': str(stage), 'bytes': archive.stat().st_size, 'sha256': checksum}, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--node', required=True)
    parser.add_argument('--node-license', required=True)
    parser.add_argument('--python-base', required=True)
    parser.add_argument('--python-site', required=True)
    parser.add_argument('--output', default=str(ROOT / '.local/packages'))
    build(parser.parse_args())
