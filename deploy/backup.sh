#!/bin/sh
# Local, consistent application backup. No pruning or off-host credential transfer.
set -eu
umask 077
PATH=/usr/local/bin:/usr/bin:/bin
base=/srv/docker/apps/bbtrading
instance=/data/docker/bbtrading/production-20261128
authority=/data/docker/bbtrading/production-20261128-ca
backup_root=/data/backup/bbtrading
test "$(findmnt -n -o TARGET -T /data)" = /data
test -d "$instance" && test -d "$authority" && test -f "$base/production.env"
test -z "$(find "$instance" "$authority" -type l -print -quit)"
exec 9>"$backup_root/.backup.lock"
flock -n 9 || { echo 'BBTrading backup already running'; exit 1; }
cd "$base"
compose() { docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml "$@"; }
restart_needed=0
finish() {
  if [ "$restart_needed" = 1 ]; then
    compose start --wait --wait-timeout 90
  fi
}
trap finish EXIT
running=$(compose ps --status running -q app)
if [ -n "$running" ]; then
  restart_needed=1
  compose stop --timeout 30
fi
day=$(date +%F)
batch=$(date +%Y%m%d-%H%M%S)
mkdir -p "$backup_root/$day"
target="$backup_root/$day/$batch"
mkdir -m 700 "$target"
tar -czf "$target/instance.tar.gz" -C /data/docker/bbtrading production-20261128 production-20261128-ca
image=$(docker inspect --format '{{.Image}}' bbtrading-app-1 2>/dev/null || printf 'not-started')
python3 - "$target" "$image" <<'PY'
import datetime,hashlib,json,pathlib,sys,tarfile
root=pathlib.Path(sys.argv[1]); archive=root/'instance.tar.gz'; files={}
with tarfile.open(archive,'r:gz') as bundle:
    for member in bundle:
        if member.isdir(): continue
        assert member.isfile() and not member.name.startswith('/') and '..' not in pathlib.PurePosixPath(member.name).parts
        digest=hashlib.sha256()
        with bundle.extractfile(member) as stream:
            for chunk in iter(lambda:stream.read(1024*1024),b''): digest.update(chunk)
        files[member.name]=digest.hexdigest()
report={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'consistentStoppedSnapshot':True,
        'imageId':sys.argv[2],'archiveSha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'files':files,
        'privateConfigurationIncluded':True,'offHostCopyPerformed':False}
(root/'manifest.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
(root/'COMPLETE').write_text('archive verified\n',encoding='utf-8')
print('BBTrading protected local backup verified:',root,'files=',len(files))
PY
