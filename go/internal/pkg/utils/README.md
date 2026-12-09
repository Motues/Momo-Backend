# Go utils 目录

按领域拆分为子包，`internal/pkg/utils` 根包只保留兼容门面 `utils.go`：handler / repository
继续使用 `utils.Xxx`，子包之间不再互相“平铺”依赖。

| 子包 | 职责 | 文件 |
| --- | --- | --- |
| `core/` | 跨领域最小工具（文本计数、截断、HTML 转义、SHA-256、十进制解析） | `text` |
| `security/` | 净化 / 来源校验 / 限流 / 管理员会话 / Markdown 渲染 | `sanitize`、`origin`、`rate_limit`、`auth`、`markdown` |
| `settings/` | Settings 键值、导出、管理员邮箱、表情源 | `settings`、`settings_export`、`admin_emails`、`emoji` |
| `comment/` | 评论功能域 | `comment_settings`、`avatar`、`link_security`、`spam`、`stats_distribution` |
| `mail/` | SMTP 发信、模板渲染与邮件日志 | `email`、`email_emoji`、`mail_log` |
| `verify/` | 无感验证（协议 v2）与 HashWX / Instrumentation | `verify`、`verify_settings`、`hashwx`、`instrumentation`、`vendor/hashwx` |
| `internal/testutil/` | 各子包测试共用的 sqlite 环境与向量读取工具 | `testutil` |

依赖方向必须保持单向：`settings` 只依赖 `core`；`security` / `comment` 依赖 `settings`、`core`；
`mail` / `verify` 再依赖上述子包。禁止出现反向 import（会形成循环）。
新增导出符号时：实现写进对应子包，并在 `utils.go` 门面补一行再导出。
