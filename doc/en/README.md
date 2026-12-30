# Reference Docs

> This page is the documentation site's reference index, covering the API, feature contracts, and data/upgrade notes. For user-facing guides such as quick start, deployment, updates, and migration, see the [User Guide](./guide/index.md).

## API Reference

- [API Index and Common Conventions](./api.md): response format, authentication, status codes, and endpoint overview

### Public API

- [Health Check](./api/health.md): liveness probe
- [Comments and Likes](./api/public-comments.md): submission, listing, counts, likes, and reply-notification unsubscribe
- [Email and Human Verification](./api/public-verify.md): email verification and invisible verification v2
- [Link Security](./api/public-links.md): link sync confirmation, dormant-link notices, and self-service updates

### Admin API

- [Authentication and Sessions](./api/admin-auth.md): login, credential updates, sessions, and logout
- [Comment Management](./api/admin-comments.md): moderation, editing, replies, closing post comments, and listing
- [Data Export and Import](./api/admin-data.md): export / import of comments and system settings
- [Stats and Users](./api/admin-insights.md): stats overview, verification records, and user lists
- [Maintenance](./api/admin-maintenance.md): dormant-link confirmation, mail management, Webhook delivery log, and user blacklist
- [System Settings](./api/admin-settings.md): settings read/write, test email / Webhook, rate-limit and notification configuration

## Feature Reference

| Document | Contents |
| --- | --- |
| [comment_features.md](./comment_features.md) | Comment likes, sorting, login lifetime, and admin dashboard (dark mode, interface language) |
| [link_security.md](./link_security.md) | Dormant links, bulk historical-link updates, and reminder emails |
| [emoji.md](./emoji.md) | Emoji sources (OwO format, at most 5) |
| [avatar.md](./avatar.md) | Comment avatar sources and switch |
| [admin_emails.md](./admin_emails.md) | Multiple administrator emails and notification recipients |
| [mail.md](./mail.md) | Notification email body rendering |
| [notifications.md](./notifications.md) | Notification events, Webhook, delivery log and test send, unsubscribe, and failed-email retries |

## Data and Upgrades

| Document | Contents |
| --- | --- |
| [data_table.md](./data_table.md) | Table structure, field semantics, indexes, and settings keys |
| [changelog.md](./changelog.md) | Database/settings-key changes per version and SQL to run manually |
| [migrations/README.md](https://github.com/Motues/Momo-Backend/blob/main/doc/migrations/README.md) | One-off migration scripts (for old databases) |
| [vectors/README.md](https://github.com/Motues/Momo-Backend/blob/main/doc/vectors/README.md) | Cross-language fixed-vector list and recomputation methods |

## User Guide (`doc/en/guide/`)

> The legacy user guides have moved to `doc/en/guide/`: for deployment, updates, subpath deployment, or data migration, start from the [User Guide](./guide/index.md).

- [Upgrade Guide](./guide/operations/update.md)
- [One-Click Update Script](./guide/operations/update-script.md)
- [Subpath Deployment for the Admin Dashboard](./guide/operations/subpath-deploy.md)
- [Integrations and Ecosystem](./guide/operations/integrations.md)
- [Comment Data Migration](./guide/operations/comment-migration.md)

## Writing Conventions

- Start with a one-sentence scope; include only what readers cannot learn elsewhere, without restating code or content already in a README.
- Keep each document under about 500 lines; split by topic when longer, and register the split in this index.
- Complete contract changes in the same commit: docs + vectors + all three backend implementations and tests.
- Record version-specific database / settings-key changes only in [changelog.md](./changelog.md); put upgrade steps in the [Upgrade Guide](./guide/operations/update.md).
- Classify new documents first and update this index.
