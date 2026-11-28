#!/bin/sh
set -eu
umask 077
# Explicitly provision a NEW instance only. Never overwrite an existing target.
instance_id=${1:?Specify a new instance identifier}
case "$instance_id" in ''|*[!a-z0-9-]*) echo 'Invalid instance identifier' >&2; exit 1;; esac
instance=/data/docker/bbtrading/$instance_id
authority=/data/docker/bbtrading/$instance_id-ca
if [ -e "$instance" ] || [ -e "$authority" ]; then
  echo 'Instance or authority already exists; refusing overwrite' >&2
  exit 1
fi
[ "$(id -u)" = 1000 ] && [ "$(id -g)" = 1000 ]
[ "$(findmnt -n -o TARGET -T /data)" = /data ]
mkdir -p "$instance/config" "$instance/data" "$instance/browser-backups" "$instance/runtime-home" "$authority"
printf '{}\n' > "$instance/config/user.json"
openssl rand -hex 32 > "$instance/config/access.token"
openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 3650 \
  -keyout "$authority/ca.key" -out "$authority/ca.crt" \
  -subj "/CN=BBTrading $instance_id LAN CA" \
  -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes \
  -keyout "$instance/config/server.key" -out "$authority/server.csr" \
  -subj '/CN=xiaomi-server' 2>/dev/null
printf 'subjectAltName=IP:192.168.5.13,IP:127.0.0.1,DNS:xiaomi-server,DNS:localhost\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n' > "$authority/server.ext"
openssl x509 -req -in "$authority/server.csr" -CA "$authority/ca.crt" -CAkey "$authority/ca.key" \
  -CAcreateserial -out "$instance/config/server.crt" -days 365 -sha256 -extfile "$authority/server.ext" 2>/dev/null
chmod 600 "$instance"/config/* "$authority"/*
echo 'New isolated instance provisioned; no data copied.'
