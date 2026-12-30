# Comment Data Migration

> For deployed users: migrate exported third-party comment files into Momo. Importing directly in the admin dashboard is recommended; you can also use the command-line tool to preview, export or import directly.
> For the import API field contract, see [Data Export and Import](../../api/admin-data.md); for comment field semantics, see [Database Design](../../data_table.md).

## Import via the Admin Dashboard (Recommended)

1. Log in to the admin dashboard and open “Settings → Data Management”.
2. Under “Import comments from other comment systems”, choose the source format (default “Auto-detect”) and select the exported file.
3. The dashboard converts the file locally in the browser and previews the importable, skipped and failed counts with details; “Skip duplicate comments” is checked by default, skipping comments that duplicate existing comments or other comments in the file.
4. Click “Start import”: the dashboard first reads existing comments for parent comment ID remapping, then imports through the unified import API.

- Supported files: JSON and JSONL (`.json` / `.jsonl` / `.ndjson`) from Twikoo / Valine / Waline / Artalk, WordPress WXR and Disqus XML.
- The dashboard does not overwrite existing comments; the file size limit is 10 MB.
- Node.js / Go / Worker share the same import flow.

## Migrate Existing Comments After a Post Identifier Change

Existing comments do not follow automatically when a post identifier (`post_slug`) changes. In the admin dashboard, open “Comments” and click “Migrate post comments”, then enter the old and new post identifiers and confirm:

- All comments under the old identifier (including pending, rejected and deleted ones) are migrated to the new identifier in one operation; comment IDs, likes and reply relationships stay unchanged, and comments already under the new identifier are merged.
- Only comment data is migrated; `VerifyRecord` authentication records and `EmailVerification` email verification records are not modified.
- For API usage, see `PUT /admin/comments/post-slug` in the [Comment Management API](../../api/admin-comments.md).

## Supported Sources

| `--source` | Input | Key notes |
| --- | --- | --- |
| `twikoo` | JSON array or wrapper object | `isSpam` becomes pending; `created` accepts milliseconds or seconds |
| `valine` | LeanCloud export JSON (array or `{ results: [...] }`) | `createdAt` accepts ISO and `{ iso }` date objects |
| `waline` | JSON array / wrapper object / JSONL | Statuses `approved` / `waiting` / `spam`; `deleted` entries are skipped |
| `artalk` | JSON array / wrapper object | `is_pending` becomes pending; `is_deleted` entries are skipped |
| `wordpress` | WXR XML (`<wp:comment>`) | Linked by post; HTML body is converted to Markdown |
| `disqus` | Disqus XML (`<post>` / `<thread>`) | Uses the thread link as the post slug; HTML body is converted to Markdown |

`--source` defaults to `auto`, which detects the format from the file contents; specify it explicitly when detection fails or formats are mixed.

## Command-Line Tool

Run in the repository's `nodejs/` directory (requires Node.js >= 22):

```bash
# Preview only: do not write files or send requests
node scripts/migrate-comments.mjs ~/twikoo.json --dry-run

# Export as Momo comments JSON, then import it from the admin dashboard
node scripts/migrate-comments.mjs ~/valine.json --out momo-comments.json

# Import directly into the server (the script reads existing comments for deduplication/existing-parent mapping, then POSTs the import and reads idMap)
MOMO_TOKEN=your-admin-token node scripts/migrate-comments.mjs ~/wordpress.xml \
  --url http://localhost:3000 --skip-duplicates

# Custom field mapping (repeat --map as needed)
node scripts/migrate-comments.mjs ~/artalk.json --dry-run \
  --map slug=custom.path --map author=user.name --map email=user.mail
```

- The input file can be `-` to read from standard input: `cat twikoo.json | node scripts/migrate-comments.mjs - --dry-run`.
- `--url` is the backend root URL (do not include `/admin`, query strings or fragments); the token can be passed with `--token` or the `MOMO_TOKEN` / `MOMO_ADMIN_TOKEN` environment variables. The import response `idMap` is used to validate temporary key mappings and emit hints.
- `--dry-run` takes precedence over `--out` and `--url`; `--url` and `--existing-export` are mutually exclusive.

### Common Parameters

| Parameter | Description |
| --- | --- |
| `--source <source>` | `auto` (default) or `twikoo` / `valine` / `waline` / `artalk` / `wordpress` / `disqus` |
| `--out <file>` / `--output <file>` | Export as Momo comments JSON |
| `--url <url>` | Import directly via the backend `POST /admin/data/import/comments` |
| `--token <token>` | Admin token; `MOMO_TOKEN` is recommended |
| `--dry-run` | Only preview counts and details; `--preview <count>` controls the number of previewed entries (default 10; `0` prints none) |
| `--skip-duplicates` | Deduplicate by normalized email + content + post slug + publish time to the exact millisecond |
| `--existing-export <file>` | Momo comment export file used for offline deduplication (and resolving existing parents to their real parentId) |
| `--map target=source.field.path` | Override the default mapping; repeatable; targets include `slug`, `author`, `email`, `contentText`, `pubDate`, `parentId`, `status` and more |
| `--slug-mode <path\|raw>` | Default `path`: full URLs use pathname (keeping query, dropping hash and trailing slash); `raw` leaves the value untouched |
| `--content-format <auto\|md\|html\|text>` | Default `auto`: WordPress / Disqus treat HTML and convert to Markdown; others treat content as Markdown |
| `--fallback-author` / `--fallback-email` | Fallback values for missing author / email; without them those records fail |

`--skip-duplicates` skips existing comments when connected to the server (`--url` + token) or when `--existing-export` is provided; without either, it only skips duplicates within the current file. The deduplication signature does not compare author or status.

## Normalization and Limitations

- Time: accepts numeric milliseconds, numbers below `1e11` as seconds, ISO strings, `YYYY-MM-DD HH:mm:ss` and LeanCloud `{ iso }`; timestamps without a time zone are parsed as UTC, and unparsable ones fail the record.
- Status: `approved` / `publish` / `published` / `normal` and similar map to approved; `rejected` maps to rejected; `pending` / `waiting` / `spam` / unknown or empty values map to pending. Deleted or non-comment entries in the source are skipped; spam comments are not discarded and become pending.
- Field limits: `postSlug` 200, `author` 100, `email` 254, `contentText` 2000, `url` 500; overlong values or missing required fields fail local validation.
- Only comments are migrated: posts, likes, settings, verification records and similar data are not migrated; after import the server re-renders and sanitizes the content.
- Parent relationships are carried through temporary `clientKey` / `parentKey`: the script generates a unique temporary key for every comment (preferring the source ID; when it is missing or duplicated it generates a stable unique key), and `parentKey` points to the parent's key. It no longer predicts `parentId` from the target database's maximum ID. When a parent matches an existing comment (during deduplication), its real target `parentId` is used; a missing parent is still reported as a warning and imported as a top-level comment. The server resolves parent/child relations by those same-request keys and returns `idMap`; valid rows are written atomically as one batch, so concurrent writes or gaps in target IDs cannot misalign replies.
- Valid rows in the import API are written atomically as one batch (database transaction / D1 batch): any write failure rolls back the whole batch and returns `500 导入失败`; Node/Go serialization only holds within a single process, while in multi-instance deployments the database transaction guarantees per-request atomicity; Worker relies on D1 batch plus conflict retries.
- HTML-to-Markdown conversion for WordPress / Disqus and XML parsing are lightweight conversions, so complex structures may degrade; spot-check with `--dry-run` before a real import.
- All converted records are sent in a single POST; large datasets may hit proxy request body size limits, so split the source or export with `--out` and import in batches.
- Exit codes: `0` success; `1` service errors such as invalid arguments, file, network or authentication; `2` record validation or server-side import failures (the remaining valid records are still processed).
