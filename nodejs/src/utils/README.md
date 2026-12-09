# Node.js utils 目录

按领域分组，便于定位与扩展。跨语言语义以 `doc/*.md` 与 `doc/vectors/*.json` 为准，本目录只放实现。

| 目录 | 职责 | 文件 |
| --- | --- | --- |
| `core/` | 与业务无关的基础能力 | `baseUrl`、`log`、`markdown`、`url` |
| `security/` | 访问控制与输入安全 | `ip`、`ipSecurity`、`origin`、`rateLimit`、`security` |
| `settings/` | Settings 键值、导出、管理员邮箱、表情源 | `settings`、`settingsExport`、`adminEmails`、`emoji` |
| `comment/` | 评论功能域 | `commentFeatures`、`content`、`avatar`、`linkSecurity`、`linkSync`、`spam`、`statsDistribution` |
| `mail/` | 邮件渲染、发送与日志 | `email`、`emailEmoji`、`mailLog`、`dormantNotice`、`smtp` |
| `verify/` | 无感验证（协议 v2） | `verify`、`verifySettings`、`hashwx`、`hashwxWasm`、`instrumentation` |

新增文件时先判断它读不读 `Settings`、是否只服务单一领域，再放进对应子目录，避免重新堆回根目录。
