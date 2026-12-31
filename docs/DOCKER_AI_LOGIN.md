# Docker AI 订阅登录

以下使用项目名 bbtrading。登录仅由部署者在自己的终端完成，不提供网页终端，不上传账号到本项目。已发布的完整镜像包含订阅CLI，无需先构建；仅API的自建镜像不包含订阅工具。管理入口与 API 使用相同 UID、HOME、CODEX_HOME 和 CLAUDE_CONFIG_DIR；直接 `docker compose exec app codex` 可能使用不同目录，统一使用下面的入口。

管理入口与实际调用共用环境白名单：API key、其他服务凭据及Node注入变量不进入订阅CLI。自托管下三家HOME分别为 /state/agents/codex、claude、codebuddy，XDG配置/缓存/数据/状态也分别归入对应目录；Codex的CODEX_HOME和Claude的CLAUDE_CONFIG_DIR与各自HOME相同。不要混用直接CLI命令登录到容器默认HOME。

## Codex

```sh
docker compose -p bbtrading exec app node backend/src/container.ts agent codex login --device-auth
docker compose -p bbtrading exec app node backend/src/container.ts agent codex login status
```

浏览器输入设备码授权，账号/工作区需允许设备码认证。CODEX_HOME 为 /state/agents/codex，需可写以保存刷新后的状态。只接受 ChatGPT 登录，API key 不冒充订阅。容器重建后沿用 agents 卷；失效后重新执行登录。官方：[无头环境认证](https://learn.chatgpt.com/docs/auth)。

## Claude Code

```sh
docker compose -p bbtrading exec app node backend/src/container.ts agent claude auth login
docker compose -p bbtrading exec app node backend/src/container.ts agent claude auth status
```

CLAUDE_CONFIG_DIR 为 /state/agents/claude。按 CLI 提示在浏览器授权；远程回调过程待实测。如果容器中无法完成浏览器认证，可在自己的可信终端执行官方 `claude setup-token`，将输出保存为仅本人可读的本地文件，再通过标准输入导入：

```sh
docker compose -p bbtrading exec -T app node backend/src/container.ts claude-token < /private/claude-oauth-token
docker compose -p bbtrading restart app
```

此命令明确替换该实例的 Claude token；不把 token 作为命令参数或写入 .env。保存于 agents 卷 claude/oauth-token，启动时加载到 CLAUDE_CODE_OAUTH_TOKEN。续期按官方流程重新生成并导入；正常浏览器登录由 CLI 维护。当前适配严格要求 auth status 确认为 claude.ai/firstParty；OAuth token 路径若返回不同结构，将明确不可用，须定向修适配，不能跳过检查。官方：[认证与 setup-token](https://code.claude.com/docs/en/authentication)。

## WorkBuddy / CodeBuddy

```sh
docker compose -p bbtrading exec app node backend/src/container.ts agent codebuddy
```

使用独立 CodeBuddy Code CLI，选择国内/国际等实际账号站点，按官方流程完成浏览器登录。HOME 为 /state/agents/codebuddy，XDG 配置与缓存也在该目录，整个目录持久化。不能挂载 Windows WorkBuddy 登录文件来绕过桌面认证，也不从桌面进程提取登录。远程无浏览器首次登录、回调/续期和具体 WorkBuddy 套餐在独立 CLI 的权益尚未验收；如果官方交互流程在该环境不可用，应保留“待支持”状态并使用其他已配置来源，不能保证三家均可登录。

页面探针仅执行版本/能力和 initialize 状态查询；只返回状态，不显示原始账号或 token。环境里的 CODEBUDDY_API_KEY/AUTH_TOKEN 不作为订阅登录旁路。官方：[快速入门](https://www.codebuddy.cn/docs/cli/quickstart)、[开发容器](https://www.codebuddy.cn/docs/cli/devcontainer)。

三家均不共享其他服务密钥；Claude、WorkBuddy 使用各自默认模型。实际登录、模型调用、扣费、受控工具和取消行为需在自己的部署环境确认，连接测试可能消耗额度。登录态不进入应用业务导出；不要发布包含 agents 卷的镜像或归档。
