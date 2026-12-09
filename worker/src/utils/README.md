# Worker utils 目录

按领域分组，便于定位与扩展。跨语言语义以 `doc/*.md` 与 `doc/vectors/*.json` 为准，本目录只放实现。

| 目录 | 职责 | 文件 |
| --- | --- | --- |
| `core/` | 与业务无关的基础能力 | `markdown`、`time` |
| `security/` | 访问控制与输入安全 | `auth`、`cors`、`origin`、`rateLimit`、`security` |
| `settings/` | Settings 键值、导出、管理员邮箱、表情源 | `settings`、`settingsExport`、`adminEmails`、`emoji` |
| `comment/` | 评论功能域 | `commentFeatures`、`commentLike`、`avatar`、`linkSecurity`、`spam`、`statsDistribution` |
| `mail/` | 邮件渲染、发送与日志 | `email`、`emailEmoji`、`mailLog`、`dormantNotice` |
| `verify/` | 无感验证（协议 v2）与 D1 记录 | `verify`、`verifySettings`、`verifyCrypto`、`verifyRecord`、`hashwx`、`instrumentation` |

启动自迁移已移到 `worker/src/db/migrations.ts`（它不属于「工具函数」）。
