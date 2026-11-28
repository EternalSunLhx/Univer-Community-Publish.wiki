# GitLab 登录配置

GitLab 只提供登录身份。文件、个人空间、团队成员与查看/编辑权限由本工作台管理，不会根据 GitLab 群组自动授予文件权限，也不需要接入 FileBrowser。

## 创建应用

在实际 GitLab 实例中创建 OAuth Application：

- Redirect URI：工作台实际 HTTPS 访问地址加 `/api/auth/gitlab/callback`，必须精确包含非标准端口。
- 启用 **Confidential**。
- 勾选 **read_user** scope。

例如工作台实际访问地址为 `https://office.example.test:18443`，回调就是 `https://office.example.test:18443/api/auth/gitlab/callback`。`example.test` 是说明用域名，需替换。

## 修改 Compose

| 配置项 | 填写方式 |
| --- | --- |
| `POC_PUBLIC_ORIGIN` | 浏览器实际访问的工作台地址，含协议及端口，不加路径 |
| `GITLAB_ISSUER_URL` | 自建 GitLab 的 HTTPS 根地址，含实际端口，不加路径、查询参数或片段 |
| `GITLAB_CLIENT_ID` | GitLab 显示的 Application ID |
| `GITLAB_CLIENT_SECRET` | GitLab 生成的 Secret，不是登录密码、PAT 或 JWT 密钥 |
| `GITLAB_CALLBACK_URL` | 可保持空，自动从公开地址生成；显式填写时必须与 Application 的回调完全相同 |

模板不包含凭据；不用 GitLab 时所有 GitLab 配置保持空。启用时填齐 issuer、Application ID 与 Secret。ID 和 Secret 必须成对配置；只填一个会阻止启动。浏览器和容器都应能访问并信任 GitLab 的 HTTPS 证书。

OAuth 的非本机回调要求 HTTPS；HTTP 回调仅供 `localhost`、`127.0.0.1`、`[::1]` 调试使用。群晖内网 IP 上的普通 HTTP 地址可以用于本地账号测试，但不能直接作为正式 GitLab 回调。

保存配置后重新创建容器：

```sh
cd /volume1/docker/univer-community
sudo docker compose -f compose.yaml config --quiet
sudo docker compose -f compose.yaml up -d --force-recreate --pull never
```

登录页出现“使用 GitLab 继续”后，先验证授权、返回工作台、退出后再次登录的完整流程。所有能通过该 GitLab 身份验证的用户都可进入工作台；首次登录会创建对应 Community 身份。

## 已有账户与仅 GitLab 登录

已有本地账户应先登录，在个人设置中显式绑定 GitLab。系统不会仅凭相同邮箱或用户名自动合并两个身份。GitLab 只启用这一种有效登录方式时，个人设置会阻止解绑以免无法再次登录。

确认 GitLab 可用后，可以修改：

```yaml
PASSWORD_AUTH_ENABLED: "false"
REGISTRATION_ENABLED: "false"
```

前者关闭本地密码登录，后者关闭本地账号注册；GitLab 首次登录仍按其登录流程创建身份。没有配置 GitLab 时直接关闭密码登录会被启动校验拒绝。配置文件含 Secret，应限制读取权限，不要提交到公开仓库或贴进问题日志。

## 首次配置时保留本地登录

完整 Compose、目录权限和镜像导入步骤见 [群晖部署](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/群晖部署)。首次部署先用本地注册验证工作台能创建、保存文件，再接入 GitLab。已有本地账号应走显式绑定流程，避免无意中创建第二个独立账户。

## 排查登录问题

| 现象 | 检查方法 |
| --- | --- |
| 没有出现“使用 GitLab 继续” | issuer、Application ID 与 Secret 是否填齐；修改 YAML 后是否重新创建当前项目容器 |
| Redirect URI 不匹配 | GitLab Application 与实际回调是否完全相同，包括 `https://`、端口及 `/api/auth/gitlab/callback` |
| 回调后写接口失败 | `POC_PUBLIC_ORIGIN` 是否与浏览器当前协议、域名和端口一致 |
| 容器不能连接 GitLab | 容器的 DNS、路由及 HTTPS 证书信任是否正确；浏览器可访问不等于容器可访问 |
| 登录后没有看到原文件 | 当前是否进入了另一独立身份；已有账号应先在个人设置显式绑定 GitLab，不按同名或邮箱自动合并 |
| GitLab 用户能登录但打不开分享文件 | 登录身份和文件权限分开；在工作台授予文件/文件夹权限，或加入对应团队空间 |

不要把 OAuth Secret 或其他凭据写进公开 issue。升级前的配置保存与数据备份见 [升级与备份](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/升级与备份)。

[Wiki 首页](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/) · [群晖部署](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/群晖部署) · [企业微信分享配置](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/企业微信分享配置)
