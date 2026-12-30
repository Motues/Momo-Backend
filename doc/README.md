# 参考文档

> 本页是文档站的参考文档索引，汇总 API、功能口径与数据/升级说明。快速开始、部署、更新、迁移等面向使用者的指南见 [用户指南](./guide/index.md)。

## API 参考

- [API 索引与通用约定](./api.md)：响应格式、鉴权、状态码与接口总览

### 公开接口

- [健康检查](./api/health.md)：探活接口
- [评论与点赞](./api/public-comments.md)：提交、列表、计数、点赞与回复通知退订
- [邮箱与人机验证](./api/public-verify.md)：邮箱验证、无感验证 v2
- [链接安全](./api/public-links.md)：链接同步确认、休眠提醒与自助更新

### 管理接口

- [认证与会话](./api/admin-auth.md)：登录、修改凭据、会话与登出
- [评论管理](./api/admin-comments.md)：审核、编辑、回复、关闭文章评论与列表
- [数据导出与导入](./api/admin-data.md)：评论与系统设置的导出 / 导入
- [统计与用户](./api/admin-insights.md)：统计概览、认证记录与用户列表
- [维护](./api/admin-maintenance.md)：休眠链接确认、邮件管理、Webhook 投递日志与用户黑名单
- [系统设置](./api/admin-settings.md)：设置读写、测试邮件 / Webhook、限流与通知配置

## 功能参考

| 文档 | 内容 |
| --- | --- |
| [comment_features.md](./comment_features.md) | 评论点赞、排序、登录有效期与管理面板（深色模式、界面语言） |
| [link_security.md](./link_security.md) | 休眠链接、历史链接批量更新与提醒邮件 |
| [emoji.md](./emoji.md) | 表情来源（OwO 格式，最多 5 个） |
| [avatar.md](./avatar.md) | 评论头像来源与开关 |
| [admin_emails.md](./admin_emails.md) | 多管理员邮箱与通知收件人 |
| [mail.md](./mail.md) | 通知邮件正文渲染 |
| [notifications.md](./notifications.md) | 通知事件、Webhook、投递日志与测试发送、退订与失败重试 |

## 数据与升级

| 文档 | 内容 |
| --- | --- |
| [data_table.md](./data_table.md) | 表结构、字段口径、索引与设置键 |
| [changelog.md](./changelog.md) | 各版本数据库/设置键变化与需要手工执行的 SQL |
| [migrations/README.md](https://github.com/Motues/Momo-Backend/blob/main/doc/migrations/README.md) | 一次性迁移脚本说明（旧库升级用） |
| [vectors/README.md](https://github.com/Motues/Momo-Backend/blob/main/doc/vectors/README.md) | 跨语言固定向量清单与复算方式 |

## 用户指南（`doc/guide/`）

> 旧的用户指南已迁到 `doc/guide/`：需要部署、更新、子路径部署或迁移数据时，请从 [用户指南](./guide/index.md) 进入。

- [升级指南](./guide/operations/update.md)
- [一键更新脚本](./guide/operations/update-script.md)
- [子路径部署管理面板](./guide/operations/subpath-deploy.md)
- [接入示例与生态](./guide/operations/integrations.md)
- [评论数据迁移](./guide/operations/comment-migration.md)

## 写作约定

- 开头一句话说明范围；只写「读它才能知道的事」，不复述代码或 README 已有内容。
- 单份文档控制在约 500 行以内，超过按主题拆分，并在本索引登记。
- 口径变更同一提交完成：文档 + 向量 + 三端实现与测试。
- 版本引起的数据库 / 设置键变化只登记到 [changelog.md](./changelog.md)；升级步骤写在 [更新指南](./guide/operations/update.md)。
- 新增文档先判断分类并更新本索引。
