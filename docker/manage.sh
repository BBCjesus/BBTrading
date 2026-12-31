#!/usr/bin/env bash
# Manage only the project recorded by the first-install wizard.
set -Eeuo pipefail
fail() { printf '%s\n' "$*" >&2; exit 1; }
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
action=${1:-status}
(( $# <= 1 )) || fail '用法：bash manage.sh status|start|stop|logs|access'
case $action in status|start|stop|logs|access) ;; *) fail '用法：bash manage.sh status|start|stop|logs|access' ;; esac
[[ -f $root/.bbtrading-project && -f $root/.env && -f $root/compose.yaml ]] || fail '缺少本安装的配置，未操作任何实例。'
read -r project < "$root/.bbtrading-project"
[[ $project =~ ^bbtrading-[0-9]+-[0-9]+$ ]] || fail '安装项目标识无效，未操作任何实例。'
if [[ -n ${DOCKER_CONTEXT:-} ]]; then
    endpoint=$(docker context inspect "$DOCKER_CONTEXT" --format '{{.Endpoints.docker.Host}}')
else
    endpoint=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
fi
[[ $endpoint == unix://* ]] || fail '只支持本机Unix socket Docker，不连接远程Docker。'
dc() (
    unset BBTRADING_BIND_ADDRESS BBTRADING_PORT BBTRADING_PUBLIC_URL BBTRADING_TRUSTED_PROXIES
    docker compose --project-directory "$root" --env-file "$root/.env" -f "$root/compose.yaml" -p "$project" "$@"
)
case $action in
    status) dc ps --all ;;
    start) [[ -f $root/.installed ]] || fail '安装尚未完成，请先查看status或logs，不自动接管未完成安装。'; dc start app ;;
    stop) dc stop app ;;
    logs) dc logs --tail=100 app ;;
    access) dc exec -T app node backend/src/container.ts access ;;
esac
