# 文档导航

> 本目录按 **契约 / 功能 / 数据与测试 / 运维** 四类组织。原则：每份文档只管一个主题、尽量短；
> 跨端一致性的口径以「文档 + `doc/vectors/` 向量」为唯一事实来源，代码注释只引用不复述。

## 契约（改接口、字段、默认值前必读）

| 文档 | 内容 | 何时读 |
| --- | --- | --- |
| [api.md](api.md) | API 索引 + 通用约定（响应格式、鉴权、状态码、文档地图） | 查任意接口前先看这里 |
| [api/](api/) | 按分类拆分的接口正文（公开 4 份、管理 6 份，单份 ≤ 450 行） | 只读要改的那个接口所在文件 |
| [data_table.md](data_table.md) | 表结构、字段口径、迁移 id | 改库、加字段、查字段语义 |
| [comment_features.md](comment_features.md) | 评论点赞 / 排序 / 登录有效期 / 面板深色模式 | 改这四个功能 |
| [link_security.md](link_security.md) | 链接安全审查（休眠链接、历史链接批量更新） | 改链接相关逻辑 |
| [emoji.md](emoji.md) | 表情多来源（OwO 格式，最多 5 个） | 改表情 |
| [avatar.md](avatar.md) | 评论头像来源与开关 | 改头像 |
| [admin_emails.md](admin_emails.md) | 多管理员邮箱与通知收件人 | 改权限/通知 |
| [mail.md](mail.md) | 通知邮件的内容渲染（图片 / 表情 / 链接） | 改邮件正文 |

## 数据与测试

| 路径 | 内容 |
| --- | --- |
| [vectors/README.md](vectors/README.md) | 跨语言固定向量（emoji / avatar / admin-emails / link-security / origin / sanitize / spam / settings-export / stats / verify）的清单与复算方式 |
| [vectors/](vectors/) | 向量文件本体：三端测试直接读取，改协议必须同步 |
| [migrations/README.md](migrations/README.md) | 迁移脚本说明（旧版 Node 库升级用） |

## 运维与升级

| 文档 | 内容 |
| --- | --- |
| [update.md](update.md) | 版本升级与数据兼容说明 |
| [update-script.md](update-script.md) | 一键更新脚本的使用与实现 |

## 写作约定

- 开头一句话说明范围；只写「读它才能知道的事」，不复述代码里已能看出的内容
- 单份文档控制在约 400 行以内，超过就按主题/资源拆分，并在本索引登记「何时读」
- 口径变更必须同一提交内完成：文档 + 向量 + 三端实现与测试
- 新增文档：先想清楚它属于上面哪一类，再更新本索引
