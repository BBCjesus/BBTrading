# 局域网、域名与反向代理

默认仅映射宿主127.0.0.1:35931，API8765只在容器回环监听。局域网使用时在 .env 设置 BBTRADING_BIND_ADDRESS 为主机指定局域网IP；设置 BBTRADING_PUBLIC_URL=http://该IP:35931，再重建容器配置。访问链接用该地址；HTTP链路不加密，AI密钥与业务内容也会经过该链路。建议优先使用HTTPS。应用不自动修改防火墙。

域名使用独立根地址，例如 BBTRADING_PUBLIC_URL=https://trading.example.com，不支持子路径。必须保留 Host，并配置 BBTRADING_TRUSTED_PROXIES 为应用容器实际看到的代理来源IP（精确IP、逗号分隔；不支持CIDR或通配符）。HTTPS公开地址下，非可信来源全部拒绝，避免伪造转发头；程序不从任意请求的 X-Forwarded-Host/Proto 推断地址。

反代位于宿主时，仅绑定127.0.0.1；容器看到的连接来源可能是Docker网关IP，不一定是127.0.0.1，需部署者依据实际网络确认。反代也在容器时，将它接入同一专用网络、分配固定IP，映射端口不对外开放；使用 app:8080。不要为方便将可信代理设成任意来源。

Nginx 示例（证书位置由部署者提供，以下尚未经容器实测）：

```nginx
server {
    listen 443 ssl;
    server_name trading.example.com;
    ssl_certificate /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;
    client_max_body_size 129m;
    location / {
        proxy_pass http://127.0.0.1:35931;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $http_host;
        proxy_read_timeout 2100s;
        proxy_send_timeout 2100s;
        proxy_buffering off;
        proxy_request_buffering off;
    }
}
```

Caddy 示例（仍需配置精确可信代理来源）：

```caddyfile
trading.example.com {
    reverse_proxy 127.0.0.1:35931 {
        header_up Host {host}
        flush_interval -1
    }
}
```

HTTP重定向、证书和网络开放由用户自己的代理管理。公共DNS、TLS证书和代理不会由应用自动申请或部署。页面、静态资源和/api都需要实例访问cookie；不要缓存带访问参数的链接，不启用代理访问日志中的敏感查询参数。请求体仍受应用完整JSON128MiB及业务分项上限约束，代理上限不会放宽业务限制。

换协议/域名/端口就是新的浏览器来源；旧浏览器记录不会自动出现。先在原地址完整导出，再在新地址确认导入。服务器卷不能替代浏览器备份。代理配置需在实际部署环境检查深链接刷新、上传恢复、同源写请求、长任务、跨站拒绝和未授权访问；示例不代表所有代理环境均已验收。
