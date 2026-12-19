# 文档导航

> `doc/` 是跨端契约的唯一事实来源。本文件是唯一入口：先按「要做什么」定位文档，再只读那一份。
> 原则：一份文档只讲一个主题；口径变更必须同一提交内完成「文档 + 向量 + 三端实现与测试」。

## 快速查找

| 我要做什么 | 先读 | 再读 |
| --- | --- | --- |
| 查接口、请求 / 响应格式 | [api.md](api.md) | `api/` 下对应资源的那一份 |
| 加字段、改表、查字段语义 | [data_table.md](data_table.md) | [changelog.md](changelog.md)（升级影响） |
| 加 / 改设置键 | [api/admin-settings.md](api/admin-settings.md) | 根 `AGENTS.md`（Sync rules 的五处注册点） |
| 改评论点赞 / 排序 / 登录有效期 | [comment_features.md](comment_features.md) | [api/public-comments.md](api/public-comments.md) |
| 改链接安全、休眠链接 | [link_security.md](link_security.md) | [api/public-links.md](api/public-links.md) |
| 改表情 / 头像来源 | [emoji.md](emoji.md) / [avatar.md](avatar.md) | — |
| 改邮件正文 / 收件人 | [mail.md](mail.md) / [admin_emails.md](admin_emails.md) | — |
| 改通知事件 / Webhook / 退订 / 重试 | [notifications.md](notifications.md) | — |
| 升级已部署站点 | [update.md](update.md) | [changelog.md](changelog.md)、[update-script.md](update-script.md) |
| 子路径部署管理面板 | [subpath-deploy.md](subpath-deploy.md) | — |
| 接入 Hugo / Hexo / Astro / Next.js | [integrations.md](integrations.md) | `examples/integration/` |
| 从 Twikoo / Valine / Waline / Artalk / WordPress / Disqus 迁移评论 | [comment-migration.md](comment-migration.md) | [api/admin-data.md](api/admin-data.md) |
| 核对跨端固定值 | [vectors/README.md](vectors/README.md) | `vectors/*.json` |
| 执行一次性迁移 SQL | [migrations/README.md](migrations/README.md) | 对应 `.sql` |

## 契约（改接口、字段、默认值前必读）

| 文档 | 内容 | 何时读 |
| --- | --- | --- |
| [api.md](api.md) | API 索引 + 通用约定（响应格式、鉴权、状态码） | 查任意接口前先看这里 |
| [api/](api/) | 按资源拆分的接口正文（公开 4 份、管理 6 份，单份 ≤ 500 行） | 只读要改的那一份 |
| [data_table.md](data_table.md) | 表结构、字段口径、迁移 id | 改库、加字段、查字段语义 |
| [comment_features.md](comment_features.md) | 评论点赞 / 排序 / 登录有效期 / 面板深色模式 | 改这四个功能 |
| [link_security.md](link_security.md) | 链接安全审查（休眠链接、历史链接批量更新） | 改链接相关逻辑 |
| [emoji.md](emoji.md) | 表情多来源（OwO 格式，最多 5 个） | 改表情 |
| [avatar.md](avatar.md) | 评论头像来源与开关 | 改头像 |
| [admin_emails.md](admin_emails.md) | 多管理员邮箱与通知收件人 | 改权限 / 通知 |
| [mail.md](mail.md) | 通知邮件的内容渲染（图片 / 表情 / 链接） | 改邮件正文 |

## 数据与测试

| 路径 | 内容 |
| --- | --- |
| [vectors/README.md](vectors/README.md) | 跨语言固定向量（emoji / avatar / admin-emails / link-security / origin / sanitize / spam / settings-export / stats / verify）的清单与复算方式 |
| [vectors/](vectors/) | 向量文件本体：三端测试直接读取，改协议必须同步 |
| [migrations/README.md](migrations/README.md) | 一次性迁移脚本说明（旧库升级用） |

## 运维与升级

| 文档 | 内容 |
| --- | --- |
| [update.md](update.md) | 升级步骤：更新脚本、面板提示、Node.js / Go / Worker / Docker 各自要替换哪些文件 |
| [changelog.md](changelog.md) | 各版本的数据库与设置键变化、需要手工执行的 SQL；与面板的更新提示同源 |
| [update-script.md](update-script.md) | 一键更新脚本的使用与实现 |
| [comment-migration.md](comment-migration.md) | 评论数据迁移：面板导入流程、来源、字段映射、去重、失败明细与限制 |

## 写作约定

- 开头一句话说明范围；只写「读它才能知道的事」，不复述代码或 README 里已能看出的内容
- 单份文档控制在约 500 行以内，超过就按主题 / 资源拆分，并在本索引登记「何时读」；
  被代码按「第 N 节」引用的文档（如 `comment_features.md`）拆分前先评估引用成本
- 口径变更必须同一提交内完成：文档 + 向量 + 三端实现与测试
- 版本引起的库 / 设置键变化只登记到 `changelog.md`；`update.md` 只写升级步骤，不复制变更内容
- 新增文档：先判断属于上面哪一类，再更新本索引的「快速查找」与分类表
