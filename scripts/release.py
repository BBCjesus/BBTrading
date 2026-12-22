"""Local BBTrading release from a reviewed working tree; never installs or uploads."""
from pathlib import Path, PurePosixPath
import argparse
from datetime import datetime, timezone
import hashlib
import json
import shutil
import socket
import re
import subprocess

SOURCE = Path(__file__).resolve().parents[1]
ALLOWED = {'frontend','backend','research','calc','backtest','datasources','providers','knowledge','assets','scripts'}
ROOT_FILES = {'bbtrading.config.json','LICENSE','LICENSE-BBLIFE.txt','THIRD_PARTY_NOTICES.md'}
SKIP = {'node_modules','.git','.local','.runtime','.venv','__pycache__','.pytest_cache','.mypy_cache','test','tests'}

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def payload():
    files=[]
    for path in SOURCE.rglob('*'):
        rel=path.relative_to(SOURCE)
        if any(part in SKIP for part in rel.parts) or not path.is_file(): continue
        if path.is_symlink(): raise RuntimeError('Linked source files are not publishable')
        if len(rel.parts)==1 and rel.name not in ROOT_FILES: continue
        if len(rel.parts)>1 and rel.parts[0] not in ALLOWED: continue
        if path.suffix in {'.log','.token','.db','.sqlite','.sqlite3','.pyc','.key','.pem'}: continue
        if (path.name.startswith('.env') and path.name!='.env.example') or path.name in {'auth.json','credentials.json','.npmrc','.pypirc'}: continue
        if path.name.startswith('test_'): continue
        files.append((path,rel))
    if not any(rel.as_posix()=='frontend/dist/index.html' for _,rel in files):
        raise RuntimeError('Build frontend before publishing')
    return files

def publish(instance, label='bbtrading-1.0.0-20261128'):
    if not isinstance(label,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,79}',label):
        raise RuntimeError('Invalid release label: use a single version identifier')
    instance=Path(instance).resolve()
    for relative in ['app','releases']:
        if not (instance/relative).resolve().is_relative_to(instance):
            raise RuntimeError('Release directories must stay inside the instance')
    cfg=json.loads((instance/'config/instance.json').read_text(encoding='utf-8'))
    if cfg['mode']!='production': raise RuntimeError('Expected a production instance')
    for port in [cfg['uiPort'],cfg['apiPort']]:
        with socket.socket() as sock:
            sock.settimeout(.3)
            if sock.connect_ex(('127.0.0.1',port))==0:
                raise RuntimeError('Stop the active instance before publishing')
    files=payload()
    app=instance/'app'
    for folder in ['frontend','backend']:
        installed_lock=app/folder/'package-lock.json'
        if installed_lock.exists():
            old=json.loads(installed_lock.read_text(encoding='utf-8'))
            new=json.loads((SOURCE/folder/'package-lock.json').read_text(encoding='utf-8'))
            for obj in [old,new]:
                obj.pop('name',None); obj.pop('version',None)
                obj.get('packages',{}).get('',{}).pop('name',None)
                obj.get('packages',{}).get('',{}).pop('version',None)
            if old!=new: raise RuntimeError('Dependency lock changed: prepare and verify the formal environment first')
    current={rel.as_posix():sha(src) for src,rel in files}
    release=instance/'releases'/label
    previous_file=instance/'releases/active.json'
    previous=json.loads(previous_file.read_text(encoding='utf-8')) if previous_file.exists() else None
    if previous is not None:
        if not isinstance(previous,dict) or not isinstance(previous.get('files'),dict):
            raise RuntimeError('Invalid active manifest files')
        for relative in previous['files']:
            if (not isinstance(relative,str) or not relative or "\\" in relative or
                PurePosixPath(relative).is_absolute() or any(p in {'','.', '..'} for p in relative.split('/')) or
                not (app/relative).resolve().is_relative_to(app.resolve())):
                raise RuntimeError('Invalid active manifest path: refusing access outside app')
    release.mkdir(parents=True,exist_ok=True)
    existing_manifest=release/'manifest.json'
    if existing_manifest.exists() and json.loads(existing_manifest.read_text(encoding='utf-8'))['files']!=current:
        raise RuntimeError('Release label already contains different files; choose a new label')
    if previous:
        for relative,value in previous.get('files',{}).items():
            path=app/relative
            if not path.is_file() or sha(path)!=value:
                raise RuntimeError('Live payload differs from its manifest; preserve and review before publishing')
    if previous and previous.get('files')==current:
        return previous
    if previous:
        history=release/'previous'
        for relative in previous.get('files',{}):
            source=app/relative
            if source.exists():
                target=history/relative
                target.parent.mkdir(parents=True,exist_ok=True)
                shutil.copy2(source,target)
                if relative not in current:
                    # Retired payload remains in the release archive instead of being deleted.
                    retired=release/'retired'/relative
                    retired.parent.mkdir(parents=True,exist_ok=True)
                    source.rename(retired)
    # Initial provisioning may contain test sources; archive those out of the live payload.
    for path in list(app.rglob('*')):
        rel=path.relative_to(app)
        if 'node_modules' in rel.parts or not path.is_file() or rel.as_posix() in current: continue
        retired=release/'retired'/rel
        retired.parent.mkdir(parents=True,exist_ok=True)
        if retired.exists(): raise RuntimeError('Retired payload collision')
        path.rename(retired)
    for src,rel in files:
        dst=app/rel
        dst.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(src,dst)
    if any(sha(app/name)!=value for name,value in current.items()): raise RuntimeError('Payload verification failed')
    revision=None
    if (SOURCE/'.git').exists():
        result=subprocess.run(['git','rev-parse','--verify','HEAD'],cwd=SOURCE,capture_output=True,text=True)
        if result.returncode==0: revision=result.stdout.strip()
    version=json.loads((SOURCE/'backend/package.json').read_text(encoding='utf-8'))['version']
    manifest={'release':label,'version':version,'source':str(SOURCE),'createdAt':datetime.now(timezone.utc).isoformat(),
              'files':current,'git_initialized':(SOURCE/'.git').exists(),'revision':revision,'private_state_included':False}
    raw=json.dumps(manifest,ensure_ascii=False,indent=2)+'\n'
    (release/'manifest.json').write_text(raw,encoding='utf-8')
    previous_file.write_text(raw,encoding='utf-8')
    return manifest

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--instance',required=True)
    parser.add_argument('--label',default=datetime.now().strftime('bbtrading-%Y%m%d-%H%M%S'))
    args=parser.parse_args()
    result=publish(args.instance,args.label)
    print(json.dumps({'release':result['release'],'files':len(result['files']),'uploaded':False}))
