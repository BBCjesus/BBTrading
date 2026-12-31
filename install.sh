#!/usr/bin/env bash
# First installation only; uses the published image and independent named volumes.
set -Eeuo pipefail
umask 077

fail() { printf '\n安装停止：%s\n' "$*" >&2; exit 1; }
ask() { read -r -p "$1" "$2" || fail '输入结束，未继续安装。'; }
ipv4() {
    local part
    local -a parts
    [[ $1 =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || return 1
    IFS=. read -r -a parts <<< "$1"
    for part in "${parts[@]}"; do
        [[ $part == 0 || $part =~ ^[1-9][0-9]{0,2}$ ]] || return 1
        (( part <= 255 )) || return 1
    done
    [[ $1 != 0.0.0.0 && ${parts[0]} -lt 224 ]]
}
private_ipv4() {
    ipv4 "$1" || return 1
    local a b rest
    IFS=. read -r a b rest <<< "$1"
    [[ $a == 10 || ( $a == 192 && $b == 168 ) || ( $a == 172 && $b -ge 16 && $b -le 31 ) ]]
}
domain_name() {
    local label
    local -a labels
    [[ ${#1} -le 253 && $1 == *.* && $1 != *..* && $1 != *. ]] || return 1
    [[ ! $1 =~ ^[0-9.]+$ ]] || return 1
    IFS=. read -r -a labels <<< "$1"
    for label in "${labels[@]}"; do
        [[ ${#label} -le 63 && $label =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$ ]] || return 1
    done
}

if [[ ${1:-} == --help ]]; then
    printf '用法：在源码目录的交互式 Bash 中运行 bash install.sh。\n仅首次安装；已有安装使用安装目录内的 manage.sh。\n'
    exit 0
fi
(( $# == 0 )) || fail '不支持此参数，使用 --help 查看说明。'
command -v docker >/dev/null || fail '请先准备 Docker Engine 和 Compose v2。'
source_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
compose_source="$source_root/docker/compose.release.yaml"
manage_source="$source_root/docker/manage.sh"
[[ -f $compose_source && -f $manage_source ]] || fail '缺少发行配置或管理脚本，请取得完整源码目录。'
if [[ -n ${DOCKER_CONTEXT:-} ]]; then
    endpoint=$(docker context inspect "$DOCKER_CONTEXT" --format '{{.Endpoints.docker.Host}}')
else
    endpoint=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
fi
[[ $endpoint == unix://* ]] || fail '向导只支持本机 Unix socket Docker，不连接远程 Docker。'
docker compose version >/dev/null || fail '需要 Docker Compose v2 或以上。'
docker info >/dev/null 2>&1 || fail '无法连接 Docker，请检查服务和当前用户权限。'
[[ $(docker info --format '{{.OSType}}/{{.Architecture}}') =~ ^linux/(x86_64|amd64)$ ]] || fail '当前仅支持 Linux amd64 Docker。'

printf '\nBBTrading 公开版首次安装\n下载已发布镜像，无需构建或登录 GHCR。配置与命名卷独立，不修改已有安装。\n\n'
default_root="$(cd -- "$HOME" && pwd -P)/bbtrading"
ask "新安装目录 [$default_root]: " install_root
install_root=${install_root:-$default_root}
[[ $install_root == /* && $install_root != / && $install_root != *$'\n'* && $install_root != *$'\r'* ]] || fail '请使用有效的绝对目录路径。'
[[ /$install_root/ != *'/../'* && /$install_root/ != *'/./'* ]] || fail '安装路径不能包含 . 或 .. 路径段。'
install_root=${install_root%/}
cursor=$install_root
while [[ -n $cursor ]]; do
    [[ ! -L $cursor ]] || fail '安装路径不能经过符号链接。'
    cursor=${cursor%/*}
done
[[ ! -e $install_root ]] || fail '目录已存在，未修改；已有安装请使用其中的 manage.sh，未完成安装请保留现场。'
parent=${install_root%/*}
[[ -d ${parent:-/} && -w ${parent:-/} ]] || fail '上一级目录必须存在且当前用户可写。'
parent=$(cd -- "${parent:-/}" && pwd -P)
install_root="${parent%/}/${install_root##*/}"
[[ $install_root/ != "$source_root/"* && $source_root/ != "$install_root/"* ]] || fail '安装目录必须与源码目录分开。'

printf '\n访问方式：\n  1. 仅部署主机（默认）\n  2. 可信局域网 HTTP\n  3. 域名与已有 HTTPS 反向代理（代理位于本机）\n'
ask '选择 [1]: ' mode
mode=${mode:-1}
bind_address=127.0.0.1
trusted_proxies=
case $mode in
    1) public_host=127.0.0.1 ;;
    2)
        printf 'HTTP 不加密，只用于可信局域网。向导不会修改防火墙或配置公网映射。\n'
        ask '部署主机的局域网 IPv4（例如 192.168.1.20）: ' bind_address
        private_ipv4 "$bind_address" || fail '请填写10.x、172.16–31.x或192.168.x的有效私有IPv4，不使用公网或通配地址。'
        command -v ip >/dev/null || fail '局域网模式需要 ip 命令（iproute2）检查本机地址。'
        addresses=$(ip -o -4 address show)
        local_address=0
        while read -r _ _ _ address _; do
            if [[ ${address%/*} == "$bind_address" ]]; then local_address=1; fi
        done <<< "$addresses"
        (( local_address )) || fail '该IPv4未配置在本机网卡上，未继续安装。'
        public_host=$bind_address ;;
    3)
        ask '访问域名（例如 trading.example.com，不含协议、端口或路径）: ' public_host
        domain_name "$public_host" || fail '请填写有效域名，不带协议、端口或路径。'
        ask '容器看到的可信代理 IPv4（精确地址，多个用逗号分隔）: ' trusted_proxies
        [[ -n $trusted_proxies && $trusted_proxies != ,* && $trusted_proxies != *, && $trusted_proxies != *,,* ]] || fail '必须填写精确可信代理地址，不支持CIDR或通配符。'
        IFS=, read -r -a peers <<< "$trusted_proxies"
        for peer in "${peers[@]}"; do ipv4 "$peer" || fail '可信代理必须是精确IPv4，不带空格、CIDR或通配符。'; done ;;
    *) fail '请选择1、2或3。' ;;
esac
ask '宿主端口 [35931]: ' port
port=${port:-35931}
[[ $port =~ ^[1-9][0-9]{3,4}$ ]] && (( port >= 1024 && port <= 65535 )) || fail '端口必须是1024–65535的整数，不含前导零。'
if [[ $mode == 3 ]]; then public_url="https://$public_host"; else public_url="http://$public_host:$port"; fi
if command -v ss >/dev/null; then
    listeners=$(ss -H -ltn "sport = :$port") || fail '无法检查端口占用。'
    [[ -z $listeners ]] || fail '所选端口已被占用，请保留已有服务并选择其他端口。'
else
    printf '提示：未找到ss，端口占用将在Docker启动时检查。\n'
fi

project="bbtrading-${RANDOM}-${RANDOM}"
existing_containers=$(docker ps -aq --filter "label=com.docker.compose.project=$project")
existing_volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$project")
[[ -z $existing_containers && -z $existing_volumes ]] || fail '本次项目名已存在，请重新运行以生成独立项目。'
# Explicit env-file avoids reading the source checkout's private .env.
image=$(
    unset BBTRADING_BIND_ADDRESS BBTRADING_PORT BBTRADING_PUBLIC_URL BBTRADING_TRUSTED_PROXIES
    docker compose --env-file /dev/null -f "$compose_source" -p "$project" config --images
)
[[ $image =~ ^ghcr\.io/bbcjesus/bbtrading:[a-zA-Z0-9._-]+@sha256:[0-9a-f]{64}$ ]] || fail '发行配置必须包含唯一的官方固定标签与摘要镜像。'
printf '\n安装目录：%s\n访问地址：%s\n宿主监听：%s:%s\n镜像：%s\n' "$install_root" "$public_url" "$bind_address" "$port" "$image"
[[ $mode != 3 ]] || printf '已有反向代理须保留Host并接入本机上游；向导不创建代理、证书或DNS。\n'
ask '确认首次安装？输入 yes 继续 [取消]: ' confirmation
[[ $confirmation == yes ]] || fail '已取消，未创建安装目录或启动容器。'

reserved=0
may_have_started=0
dc() (
    unset BBTRADING_BIND_ADDRESS BBTRADING_PORT BBTRADING_PUBLIC_URL BBTRADING_TRUSTED_PROXIES
    docker compose --project-directory "$install_root" --env-file "$install_root/.env" -f "$install_root/compose.yaml" -p "$project" "$@"
)
finish() {
    local result=$?
    if (( result != 0 && reserved )); then
        if (( may_have_started )); then dc stop app >/dev/null 2>&1 || true; fi
        printf '\n安装未完成，目录及本次数据卷已保留：%s\n使用其中的manage.sh status或logs查看，不覆盖重装，不删除卷。\n' "$install_root" >&2
    fi
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf '\n[1/3] 拉取固定摘要镜像…\n'
docker pull --platform linux/amd64 "$image" || fail '镜像拉取失败，未创建安装目录；检查网络后可重试。'
[[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image") == linux/amd64 ]] || fail '镜像平台不匹配，未创建安装目录。'
printf '\n[2/3] 准备独立安装配置…\n'
mkdir -m 0700 -- "$install_root"
reserved=1
cp -- "$compose_source" "$install_root/compose.yaml"
cp -- "$manage_source" "$install_root/manage.sh"
printf '%s\n' "$project" > "$install_root/.bbtrading-project"
printf 'BBTRADING_BIND_ADDRESS=%s\nBBTRADING_PORT=%s\nBBTRADING_PUBLIC_URL=%s\nBBTRADING_TRUSTED_PROXIES=%s\n' "$bind_address" "$port" "$public_url" "$trusted_proxies" > "$install_root/.env"
dc config --quiet
printf '\n[3/3] 启动与健康检查…\n'
may_have_started=1
dc up -d --no-build --pull never app
container=$(dc ps -q app)
[[ -n $container && $container != *$'\n'* ]] || fail '未找到本次安装的唯一应用容器。'
healthy=0
for (( attempt=0; attempt<60; attempt++ )); do
    state=$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container")
    if [[ $state == 'running healthy' ]]; then healthy=1; break; fi
    [[ $state == running* && $state != *unhealthy ]] || fail '应用已退出或健康检查失败，请保留现场查看本实例日志。'
    sleep 2
done
(( healthy )) || fail '健康检查超时，请保留现场。'
printf '\n健康检查通过。\n'
if [[ $mode == 3 ]]; then
    printf '请先将已有HTTPS代理接入 http://127.0.0.1:%s，再从域名打开下方私有链接。\n' "$port"
fi
printf '以下为私有访问链接，请勿公开分享：\n'
dc exec -T app node backend/src/container.ts access
: > "$install_root/.installed"
printf '\n安装成功。首次进入请自行配置AI，需要时再开启自动出刊。\n'
printf '\n状态：bash "%s/manage.sh" status\n停止：bash "%s/manage.sh" stop\n启动：bash "%s/manage.sh" start\n' "$install_root" "$install_root" "$install_root"
printf '业务、配置与登录保存在Docker命名卷，卡片等浏览器记录还需应用导出备份。\n'
