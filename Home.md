# Univer Community 使用文档

群晖上的 Excel、Word、PPT 在线编辑工作台，共用文件、团队空间与分享权限。通过配置文件选择 GitLab 或企业微信作为全站登录及群组来源。项目介绍、功能及支持边界保留在 [仓库 README](https://github.com/EternalSunLhx/Univer-Community-Publish)；部署与可选集成的操作步骤集中在本 Wiki。

## 开始使用

| 文档 | 内容 |
| --- | --- |
| [群晖部署](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/群晖部署) | 目录与 UID/GID、离线镜像下载/校验/导入、完整 Compose、启动验收、端口与排错 |
| [GitLab 登录配置](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/GitLab登录配置) | OAuth Application、HTTPS 回调、已有账号绑定、只保留 GitLab 登录 |
| [企业微信登录配置](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/企业微信登录配置) | CorpID、AgentID、可信域名与 IP、官方登录、已有账号关联、部门／标签授权 |
| [文档分享与权限](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/文档分享与权限) | 登录后链接访问、指定用户或群组、只读／编辑、团队外单文档分享与撤销 |
| [企业微信分享配置](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/企业微信分享配置) | 自建应用、可信域名和出口 IP、Compose 开关、企微内选择会话分享、真实联调 |
| [企业微信分享排障](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/企业微信分享排障) | token/ticket、凭据所属应用、原生鉴权诊断、端口对照、临时页面清理 |
| [回收站管理](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/回收站管理) | 文档与文件夹批量回收、单项/批量永久删除、清空、保留天数、权限与失败重试 |
| [升级与备份](https://github.com/EternalSunLhx/Univer-Community-Publish/wiki/升级与备份) | 停机备份完整 data、保存配置与 Release 身份、升级验收、匹配版本回退 |

首次部署按“群晖部署 → 登录验证 → 可选集成”进行；已有安装升级前先阅读“升级与备份”。所有文档中的地址、日期标签和凭据均为占位或格式示例，需要按实际环境填写。

## 下载与项目说明

- [下载已验证镜像和 SHA256SUMS](https://github.com/EternalSunLhx/Univer-Community-Publish/releases)
- [功能范围](https://github.com/EternalSunLhx/Univer-Community-Publish#能做什么)
- [支持边界](https://github.com/EternalSunLhx/Univer-Community-Publish#支持边界)
- [自动更新与发布](https://github.com/EternalSunLhx/Univer-Community-Publish#自动更新与发布)
- [Compose 源模板](https://github.com/EternalSunLhx/Univer-Community-Publish/blob/main/deploy/compose.yaml)
- [发布与兼容策略](https://github.com/EternalSunLhx/Univer-Community-Publish/blob/main/docs/releases.md)
- [应用结构与本地构建](https://github.com/EternalSunLhx/Univer-Community-Publish/blob/main/overlay/experiments/oss-office/README.md)
