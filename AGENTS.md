# AGENTS.md

Momo Backend is the backend of a self-hosted blog comment system: **three interchangeable
implementations of one HTTP contract** (Node.js, Go, Cloudflare Workers) plus a Vue 3 admin dashboard
and a Svelte 5 widget published as `@motues/momo-comment`. Any widget build can talk to any backend, so
routes, payloads, error strings, defaults and rate limits are one shared contract.

## Mental model

1. **One contract, three backends.** An endpoint / setting / default / error-text change is not done
   until Node, Go and Worker behave identically (unless the user explicitly scopes one backend).
2. **Docs + fixtures are the spec.** Feature rules live in `doc/*.md`; byte-level parity lives in
   `doc/vectors/*.json`. Backend tests read those fixtures, so drift fails a test.
3. **Settings are strings.** The `Settings` table is key/value TEXT; each key defines its own
   normalization and whether it fails open or closed on dirty values.
4. **Admin is token-only.** `Authorization: Bearer <token>`; tokens are server-side sessions (memory on
   Node/Go, KV on Worker), so a restart or credential change logs everyone out.

## Layout

```
nodejs/    Hono 4 + Drizzle + better-sqlite3 reference backend: src/api (handlers), src/orm
           (schema, migrations, services), src/utils (core/security/settings/comment/mail/verify),
           test (vitest, reads doc/vectors)
go/        Gin + sqlx + modernc sqlite: internal/handler/http, internal/pkg/utils
           (core/security/settings/comment/mail/verify + 兼容门面 utils.go),
           internal/repository/sqlite (DDL, migrations, queries)
worker/    Hono + D1 + KV (MOMO_AUTH_KV): src/api, src/db/migrations, src/utils
           (core/security/settings/comment/mail/verify), schemas/comment.sql
dashboard/ Vue 3.5 + Vue Router 5 + Tailwind 4 + Vite; no UI library, all components hand-built
frontend/  Svelte 5 widget: src/comment, src/emoji, src/verify, src/i18n, src/utils,
           src/style/main.css (--momo-* tokens)
doc/       contracts, feature reference and fixtures; start at doc/README.md
doc/guide/ user-facing Chinese guides: quick start, deployment and operations
doc/en/    English guide and reference mirror
doc/web/   VitePress docs site config/home/theme; builds doc/guide + doc reference markdown
```

Each sub-repo has its own `AGENTS.md` (`nodejs/`、`go/`、`worker/`、`dashboard/`、`frontend/`)
with that module's directory map, commands, test setup and sync points. This file keeps the
cross-backend contract only; load the sub-repo file before editing that module.

## Stack

Node: TypeScript, Hono 4, Drizzle ORM (better-sqlite3), nodemailer, ua-parser-js, ts-node, vitest.
Go: Gin, sqlx, modernc.org/sqlite, YAML config. Worker: TypeScript, Hono 4, D1, KV, Wrangler,
vitest-pool-workers. Dashboard: Vue 3.5, Axios, Tailwind 4, Vite 8. Widget: Svelte 5, Tailwind 4, Vite 7.

## Sync rules

- Handlers: `nodejs/src/api/`, `go/internal/handler/http/`, `worker/src/api/`.
- Migrations: `nodejs/src/orm/migrations.ts` (0001–0013), `go/internal/repository/sqlite/migrate.go`
  (0001–0013), `worker/src/db/migrations.ts` (0001–0014). Append ids, never renumber.
- A field change touches three schemas/migrations, three response builders, the dashboard, the widget
  if public, `doc/data_table.md` and the relevant `doc/api/*.md`.
- Settings keys need five registration points per backend: write whitelist, settings group, write
  validation + normalization, import whitelist, export defaults (plus Go's whitelist test).

## Contract map

| Topic | Spec | Fixtures |
| --- | --- | --- |
| API index and conventions | `doc/api.md` → `doc/api/*.md` | — |
| DB schema and field semantics | `doc/data_table.md` | — |
| Likes / sort / login TTL | `doc/comment_features.md` | defaults pinned by `settings-export-v1.json` |
| Emoji sources | `doc/emoji.md` | `emoji-v2.json`, `emoji-v3.json` |
| Avatar sources | `doc/avatar.md` | `avatar-v1.json` |
| Admin emails | `doc/admin_emails.md` | `admin-emails-v1.json` |
| Link security | `doc/link_security.md` | `link-security-v1.json` |
| Mail rendering | `doc/mail.md` | — |
| Spam / auto-approve rules | `doc/api/admin-settings.md` | `spam-v1.json` |
| Server-side origin check | `doc/api/public-comments.md` | `origin-v1.json` |
| Human verification v2 | `doc/api/public-verify.md` | `verify-v2.json`, `instrumentation-v2.json` |
| HTML sanitizing | — | `sanitize-v2.json` |
| Per-version DB / settings changes + manual SQL | `doc/changelog.md` | — |

## Database

Tables (quoted PascalCase, singular except `Settings`): `Comment`, `CommentLike`, `Settings`,
`EmailVerification`, `LinkSyncRequest`, `TrustedLink`, `DormantNotice`, `MailLog`, `WebhookLog`,
`ClosedPost`, `VerifyRecord`, `SchemaMigration`. Drizzle/ORM identifiers may be plural (`comments`,
`settings`); SQL always uses the table name.
`comments.pub_date` and `CommentLike.created_at` are Unix **milliseconds**; most other timestamps are
ISO 8601 strings. `CommentLike` is unique on `(comment_id, visitor_hash)` with
`visitor_hash = sha256(raw client IP)`; like/unlike is idempotent and only `approved` comments count.

## API conventions

- Response: `{ "code": 200, "message": "...", "data": ... }`; 401 bad token, 403 blocked origin/IP,
  429 rate limit.
- Login returns a token whose lifetime is `admin_token_ttl_minutes` (default 60, clamp 1–43200).
- Rate limits: submit 1 / 60 s / IP (`admin_email` exempt), public list 120 / min / IP,
  like 30 / 60 s / IP.
- `GET /api/comments` takes `sort=oldest|newest|hottest` (missing/invalid falls back to the setting;
  replies always ascending; `hottest` behaves like `newest` when likes are off). `comment_sort_options`
  only affects the widget UI, not which values the API accepts. `likeCount` / `liked` are only emitted
  when `comment_likes_enabled=true`.
- `comment_likes_enabled` fails closed; `comment_sort_switchable` fails open; `admin_token_ttl_minutes`
  falls back to 60 on dirty values and clamps out-of-range values.
- Write endpoints check the declared `Origin` / `Referer` / `post_url` against `allow_origin` and
  return 403 when the source is missing, unparsable or not allowlisted.

## Security invariants

- Sanitize user HTML; never concatenate SQL; never log or store secrets in plaintext.
- Admin credentials are bcrypt hashes in `Settings`; default `momo` / `momo` changes on first login.
- Login failures are rate-limited per IP; repeated failures ban the IP.
- Email features (verification, link sync, dormant notices) never reveal whether an address exists,
  and public payloads never expose `email`.
- `comment_verify_domain_enabled` is fail-closed: an empty or `*` allowlist denies. It guards browser
  abuse, not cryptography.

## Commands

```bash
cd nodejs    && pnpm install && pnpm dev     # ts-node; pnpm build / pnpm start / pnpm db:push
cd go        && go run main.go               # go build; YAML config
cd worker    && pnpm dev                     # wrangler; pnpm deploy / pnpm cf-typegen
cd dashboard && pnpm dev                     # vite; pnpm build
cd frontend  && pnpm build                   # vite; npm publish only when asked
```

## Testing

Run the suite of each module you touched; tests must stay offline (SMTP is faked locally).

```bash
cd nodejs && pnpm test       # vitest, real sqlite + fake SMTP (~200 s)
cd go     && go test ./...   # sqlite in temp dirs (~3 min)
cd worker && pnpm test       # vitest-pool-workers, Miniflare D1/KV
cd dashboard && pnpm test    # vitest + happy-dom
cd frontend  && pnpm test    # vitest + happy-dom
```

## Comments widget parity

`frontend/src/**` mirrors `../Momo/src/components/comment/**`: class names, design tokens and the HTML
contract must match line for line so styles can be copied; only import paths, the `apiUrl` prop and
repo-only code may differ. Use `--momo-*` tokens (`--momo-radius-sm` 6 px), `--text-color-70` for
secondary text, `data-reveal="rise"` (never `data-aos`) and the 776 px breakpoint.

## Docs map

`doc/README.md` is the reference index (API / features / data & upgrades). API docs are
`doc/api.md` (index + conventions) plus `doc/api/*.md` (one file per resource group) — read only the file
you need. User-facing guides live in `doc/guide/` (English mirror in `doc/en/guide/`); upgrade steps live in
`doc/guide/operations/update.md`; per-version database and settings changes (including the SQL to run by
hand) live in `doc/changelog.md`. `doc/vectors/README.md` lists every fixture and how each backend
recomputes it. Root `CHANGELOG.md` is the user-facing bilingual release changelog (see "Changelog"
below). `doc/web/` is the VitePress documentation site (see `doc/web/README.md`); it builds the
Chinese and English guides and reference pages and is deployed to GitHub Pages by
`.github/workflows/docs.yml`.

## Commits and releases

- Conventional commits with a Chinese subject (e.g. `feat: 评论组件支持点赞`), then a bullet body.
- One topic per commit; docs and fixtures go with the code that uses them.
- Do not bump versions, create tags or publish to npm/Cloudflare unless the user asks.

## Changelog

Root `CHANGELOG.md` records every release in reverse chronological order, Chinese first and English
right after within the same version entry. `doc/changelog.md` remains the database / settings-key
and manual-SQL reference.

- Version headings: `## [版本号] - YYYY-MM-DD`; SemVer, matching the `version` in each sub-project
  `package.json`, dates `YYYY-MM-DD`. Put work not yet released under `## Unreleased Change`.
- Chinese sections: `### 新增功能`, `### 体验优化`, `### 问题修复`, `### 其他变更`. The English part
  is `### English` with fixed `#### Added`, `#### Improved`, `#### Fixed`, `#### Other changes`
  in the same order. Omit a section in both languages when the release has no entries for it.
- Entry shape: `- 一句话描述做了什么。@GitHub 用户名（可选的一句话补充）`. Author and parenthetical
  are optional; add `@用户名` when taking over someone else's change. Describe what changed for
  users rather than which file changed, and put user-facing behavior changes first.
- `其他变更` / `Other changes` covers docs, build and dependency changes.
- Attribute entries only for contributors other than the repository owner; the owner's own entries
  omit the handle by default.

## Working agreement

Read the relevant spec and fixtures before coding; keep diffs minimal and consistent with local style.
When an API or schema changes, update all three backends, the dashboard/widget as needed, and the docs in
the same change. Ask before adding dependencies, breaking compatibility or choosing between designs.
