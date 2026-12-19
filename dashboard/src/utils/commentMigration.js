/**
 * 第三方评论区数据转换（浏览器端，无 Node 依赖）。
 *
 * 与 nodejs/scripts/migrate-comments.mjs 的核心转换规则保持一致：
 * 支持 Twikoo / Valine / Waline / Artalk（JSON、JSONL）、WordPress WXR、Disqus XML，
 * 自动识别来源并转换成本站 /admin/data/import/comments 接受的结构。
 * 面板在浏览器本地完成转换与预览，再走三端统一的导入接口落库。
 */

import { t } from "../i18n";

export const SUPPORTED_SOURCES = ["twikoo", "valine", "waline", "artalk", "wordpress", "disqus"];
export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_PARTIAL = 2;

const SOURCE_ALIASES = new Map([
  ["twikoo", "twikoo"],
  ["valine", "valine"],
  ["waline", "waline"],
  ["artalk", "artalk"],
  ["wordpress", "wordpress"],
  ["wp", "wordpress"],
  ["wxr", "wordpress"],
  ["disqus", "disqus"],
]);

const XML_SOURCES = new Set(["wordpress", "disqus"]);

const LIMITS = {
  postSlug: 200,
  author: 100,
  email: 254,
  contentText: 2000,
  url: 500,
};

export class CliError extends Error {
  constructor(message) {
    super(message);
    this.name = "CliError";
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function stripBom(text) {
  return String(text ?? "").replace(/^\uFEFF/, "");
}

function isSpaceChar(char) {
  return char === " " || char === "\t" || char === "\n" || char === "\r" || char === "\f" || char === "\v";
}

function scalarString(value) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "bigint") return String(value);
  return "";
}

function normalizeTextValue(value) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return String(value);
  return "";
}

function pickField(record, keys) {
  if (!isObject(record)) return undefined;
  for (const key of keys) {
    if (!hasOwn(record, key)) continue;
    const value = record[key];
    if (value === undefined || value === null || value === "") continue;
    return value;
  }
  return undefined;
}

function isTruthyFlag(value) {
  if (value === true) return true;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
  }
  return false;
}

function isFalseFlag(value) {
  if (value === false) return true;
  if (typeof value === "number") return value === 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "false" || normalized === "0" || normalized === "no" || normalized === "off";
  }
  return false;
}

function isDeletedStatusValue(value) {
  const normalized = scalarString(value).toLowerCase();
  return normalized === "deleted" || normalized === "trash" || normalized === "removed" || normalized === "post-trashed";
}

function redactToken(message, token) {
  let text = String(message ?? "");
  if (token && token.length >= 3) {
    text = text.split(token).join("***");
  }
  return text;
}


const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\u0022", apos: "\u0027" };
const HTML_ENTITIES = {
  ...XML_ENTITIES,
  nbsp: "\u00a0",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  times: "×",
  divide: "÷",
  bull: "•",
  deg: "°",
  euro: "€",
  pound: "£",
  yen: "¥",
  cent: "¢",
  sect: "§",
  para: "¶",
  shy: "\u00ad",
  ensp: "\u2002",
  emsp: "\u2003",
  thinsp: "\u2009",
  zwj: "\u200d",
  zwnj: "\u200c",
};

function decodeEntity(body, entities) {
  if (body[0] === "#") {
    const isHex = body[1] === "x" || body[1] === "X";
    const code = isHex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    if (Number.isFinite(code) && code >= 0 && code <= 0x10ffff) {
      try {
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    }
    return "&" + body + ";";
  }
  if (hasOwn(entities, body)) return entities[body];
  const lower = body.toLowerCase();
  if (hasOwn(entities, lower)) return entities[lower];
  return "&" + body + ";";
}

function decodeEntitiesWith(text, entities) {
  return String(text ?? "").replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, function (_match, body) {
    return decodeEntity(body, entities);
  });
}

export function decodeXmlText(value) {
  const text = String(value ?? "");
  let out = "";
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf("<![CDATA[", index);
    if (start === -1) {
      out += decodeEntitiesWith(text.slice(index), XML_ENTITIES);
      break;
    }
    out += decodeEntitiesWith(text.slice(index, start), XML_ENTITIES);
    const end = text.indexOf("]]>", start + 9);
    if (end === -1) {
      out += text.slice(start + 9);
      break;
    }
    out += text.slice(start + 9, end);
    index = end + 3;
  }
  return out;
}

function decodeHtmlText(value) {
  return decodeEntitiesWith(value, HTML_ENTITIES);
}

function scanAttribute(source, name) {
  const text = String(source ?? "");
  const lower = text.toLowerCase();
  const needle = String(name ?? "").toLowerCase();
  if (!needle) return "";
  let search = 0;
  while (search < text.length) {
    const idx = lower.indexOf(needle, search);
    if (idx === -1) return "";
    if (idx > 0 && !isSpaceChar(lower[idx - 1])) {
      search = idx + needle.length;
      continue;
    }
    let pos = idx + needle.length;
    while (pos < text.length && isSpaceChar(text[pos])) pos++;
    if (text[pos] !== "=") {
      search = idx + needle.length;
      continue;
    }
    pos++;
    while (pos < text.length && isSpaceChar(text[pos])) pos++;
    if (pos >= text.length || text[pos] === ">") return "";
    const quote = text[pos];
    if (quote === String.fromCharCode(34) || quote === String.fromCharCode(39)) {
      const end = text.indexOf(quote, pos + 1);
      return end === -1 ? text.slice(pos + 1).trim() : text.slice(pos + 1, end).trim();
    }
    let end = pos;
    while (end < text.length && !isSpaceChar(text[end]) && text[end] !== ">" && text[end] !== "/") end++;
    return text.slice(pos, end).trim();
  }
  return "";
}

function getHtmlAttr(tag, name) {
  return scanAttribute(tag, name);
}

function getXmlAttribute(attributes, name) {
  return decodeXmlText(scanAttribute(attributes, name)).trim();
}

function stripHtmlTags(value) {
  return String(value ?? "").replace(/<[^>]*>/g, "");
}

function htmlInlineText(value) {
  return decodeHtmlText(stripHtmlTags(value)).replace(/\s+/g, " ").trim();
}

export function htmlToMarkdown(html) {
  let text = String(html ?? "").replace(/\r\n?/g, "\n");
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  text = text.replace(/<pre\b[^>]*>\s*<code\b[^>]*>([\s\S]*?)<\/code>\s*<\/pre\s*>/gi, function (_match, code) {
    return "\n\n```\n" + stripHtmlTags(code) + "\n```\n\n";
  });
  text = text.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre\s*>/gi, function (_match, code) {
    return "\n\n```\n" + stripHtmlTags(code) + "\n```\n\n";
  });
  text = text.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, function (_match, level, inner) {
    return "\n\n" + "#".repeat(Number(level)) + " " + htmlInlineText(inner) + "\n\n";
  });
  text = text.replace(
    /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|\x27([^\x27]*)\x27|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi,
    function (_match, dq, sq, bare, inner) {
      const href = (dq ?? sq ?? bare ?? "").trim();
      const label = htmlInlineText(inner) || href;
      if (!href) return label;
      return "[" + label + "](" + href.replace(/\)/g, "%29") + ")";
    }
  );
  text = text.replace(/<img\b[^>]*>/gi, function (tag) {
    const src = getHtmlAttr(tag, "src");
    const alt = getHtmlAttr(tag, "alt");
    if (!src) return "";
    return "![" + alt.replace(/\]/g, "\\]") + "](" + src.replace(/\)/g, "%29") + ")";
  });
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/?(?:p|div|section|article|header|footer|aside|figure|figcaption|table|thead|tbody|tfoot|tr|ul|ol|dl|dt|dd)\b[^>]*>/gi, "\n\n");
  text = text.replace(/<blockquote\b[^>]*>/gi, "\n\n");
  text = text.replace(/<\/blockquote\s*>/gi, "\n\n");
  text = text.replace(/<li\b[^>]*>/gi, "\n- ");
  text = text.replace(/<\/li\s*>/gi, "\n");
  text = text.replace(/<(?:strong|b)\b[^>]*>/gi, "**");
  text = text.replace(/<\/(?:strong|b)\s*>/gi, "**");
  text = text.replace(/<(?:em|i)\b[^>]*>/gi, "*");
  text = text.replace(/<\/(?:em|i)\s*>/gi, "*");
  text = text.replace(/<(?:del|s|strike)\b[^>]*>/gi, "~~");
  text = text.replace(/<\/(?:del|s|strike)\s*>/gi, "~~");
  text = text.replace(/<code\b[^>]*>/gi, "`");
  text = text.replace(/<\/code\s*>/gi, "`");
  text = text.replace(/<hr\b[^>]*>/gi, "\n\n---\n\n");
  text = text.replace(/<[^>]+>/g, "");
  text = decodeHtmlText(text);
  text = text.replace(/\r\n?/g, "\n");
  text = text.replace(/[ \t]+\n/g, "\n");
  text = text.replace(/\n{3,}/g, "\n\n");
  return text.trim();
}

function htmlToPlainText(html) {
  let text = String(html ?? "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/?(?:p|div|li|tr|blockquote|h[1-6])\b[^>]*>/gi, "\n");
  text = text.replace(/<[^>]+>/g, "");
  text = decodeHtmlText(text).replace(/\r\n?/g, "\n");
  text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return text.trim();
}

function findElementBlocks(source, tag) {
  const text = String(source ?? "");
  const lower = text.toLowerCase();
  const openName = String(tag).toLowerCase();
  const closeName = "</" + openName;
  const blocks = [];
  let index = 0;
  while (index < text.length) {
    const openStart = lower.indexOf("<" + openName, index);
    if (openStart === -1) break;
    const afterName = lower[openStart + 1 + openName.length];
    if (afterName !== ">" && afterName !== "/" && afterName !== undefined && !isSpaceChar(afterName)) {
      index = openStart + 1 + openName.length;
      continue;
    }
    const openEnd = text.indexOf(">", openStart + 1 + openName.length);
    if (openEnd === -1) break;
    const attrs = text.slice(openStart + 1 + openName.length, openEnd);
    if (text[openEnd - 1] === "/") {
      blocks.push({ attrs, body: "", selfClosing: true, start: openStart, end: openEnd + 1 });
      index = openEnd + 1;
      continue;
    }
    let closeStartFinal = -1;
    let closeEnd = -1;
    let closeSearch = openEnd + 1;
    while (closeSearch < text.length) {
      const closeStart = lower.indexOf(closeName, closeSearch);
      if (closeStart === -1) break;
      let pos = closeStart + closeName.length;
      if (!(text[pos] === ">" || isSpaceChar(text[pos] ?? ""))) {
        closeSearch = closeStart + 1;
        continue;
      }
      while (pos < text.length && isSpaceChar(text[pos])) pos++;
      if (text[pos] !== ">") {
        closeSearch = closeStart + 1;
        continue;
      }
      closeStartFinal = closeStart;
      closeEnd = pos;
      break;
    }
    if (closeStartFinal === -1) break;
    blocks.push({ attrs, body: text.slice(openEnd + 1, closeStartFinal), selfClosing: false, start: openStart, end: closeEnd + 1 });
    index = closeEnd + 1;
  }
  return blocks;
}

function findTagRaw(fragment, tag) {
  const blocks = findElementBlocks(fragment, tag);
  if (blocks.length === 0) return null;
  return blocks[0].selfClosing ? "" : blocks[0].body;
}

function readTagText(fragment, tag) {
  const raw = findTagRaw(fragment, tag);
  return raw === null ? undefined : decodeXmlText(raw).trim();
}

function getTagText(fragment, tag) {
  return readTagText(fragment, tag) ?? "";
}

function readWpTagText(fragment, localName) {
  const prefixed = findTagRaw(fragment, "wp:" + localName);
  const raw = prefixed !== null ? prefixed : findTagRaw(fragment, localName);
  return raw === null ? undefined : decodeXmlText(raw).trim();
}

function getWpTagText(fragment, localName) {
  return readWpTagText(fragment, localName) ?? "";
}


export function parseWordPressWXR(xml) {
  const text = stripBom(String(xml ?? ""));
  const postSlugs = new Map();
  for (const item of findElementBlocks(text, "item")) {
    const postId = getWpTagText(item.body, "post_id");
    if (!postId) continue;
    const link = getWpTagText(item.body, "link");
    const postName = getWpTagText(item.body, "post_name");
    let slug = link;
    if (!slug && postName) slug = "/" + postName.replace(/^[/]+/, "");
    if (slug) postSlugs.set(postId, slug);
  }
  const comments = [];
  for (const block of findElementBlocks(text, "wp:comment")) {
    const body = block.body;
    const postId = getWpTagText(body, "comment_post_id");
    const postSlug = postId ? (postSlugs.get(postId) ?? "") : "";
    comments.push({
      comment_id: getWpTagText(body, "comment_id"),
      comment_author: getWpTagText(body, "comment_author"),
      comment_author_email: getWpTagText(body, "comment_author_email"),
      comment_author_url: getWpTagText(body, "comment_author_url"),
      comment_author_ip: getWpTagText(body, "comment_author_ip"),
      comment_agent: getWpTagText(body, "comment_agent"),
      comment_date: getWpTagText(body, "comment_date"),
      comment_date_gmt: getWpTagText(body, "comment_date_gmt"),
      comment_content: getWpTagText(body, "comment_content"),
      comment_approved: getWpTagText(body, "comment_approved"),
      comment_parent: getWpTagText(body, "comment_parent"),
      comment_post_id: postId,
      comment_type: getWpTagText(body, "comment_type"),
      postSlug,
    });
  }
  return comments;
}

export function parseDisqusXML(xml) {
  const text = stripBom(String(xml ?? ""));
  const threads = new Map();
  for (const block of findElementBlocks(text, "thread")) {
    if (block.selfClosing) continue;
    const dsqId = getXmlAttribute(block.attrs, "dsq:id");
    const plainId = getXmlAttribute(block.attrs, "id");
    if (!dsqId && !plainId) continue;
    const link = getTagText(block.body, "link");
    if (dsqId) threads.set(dsqId, link || "");
    if (plainId) threads.set(plainId, link || "");
  }
  const posts = [];
  for (const block of findElementBlocks(text, "post")) {
    if (block.selfClosing) continue;
    const body = block.body;
    const postId = getXmlAttribute(block.attrs, "dsq:id") || getXmlAttribute(block.attrs, "id");
    const threadBlocks = findElementBlocks(body, "thread");
    const parentBlocks = findElementBlocks(body, "parent");
    let threadRef = getXmlAttribute(block.attrs, "thread");
    if (threadBlocks.length > 0) {
      threadRef = getXmlAttribute(threadBlocks[0].attrs, "dsq:id") || getXmlAttribute(threadBlocks[0].attrs, "id") || threadRef;
    }
    let parentRef = getXmlAttribute(block.attrs, "parent");
    if (parentBlocks.length > 0) {
      parentRef = getXmlAttribute(parentBlocks[0].attrs, "dsq:id") || getXmlAttribute(parentBlocks[0].attrs, "id") || parentRef;
    }
    const authorRaw = findTagRaw(body, "author") ?? "";
    const authorName = getTagText(authorRaw, "name");
    const authorEmail = getTagText(authorRaw, "email");
    const authorUsername = getTagText(authorRaw, "username");
    const threadLink = threadRef && threads.has(threadRef) ? threads.get(threadRef) : "";
    posts.push({
      id: postId,
      thread: threadRef || "",
      threadLink,
      postSlug: threadLink || "",
      parent: parentRef || "",
      authorName,
      authorEmail,
      authorUsername,
      message: getTagText(body, "message"),
      createdAt: getTagText(body, "createdAt"),
      isDeleted: getTagText(body, "isDeleted"),
      isSpam: getTagText(body, "isSpam"),
      isApproved: getTagText(body, "isApproved"),
      ipAddress: getTagText(body, "ipAddress"),
    });
  }
  return posts;
}

function parseJsonLines(source) {
  const lines = String(source ?? "").split(/\r?\n/);
  const records = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      records.push(JSON.parse(line));
    } catch (error) {
      throw new Error(t("settingsAdvanced.commentMigration.jsonlLineParseFailed", {
        line: i + 1,
        message: error && error.message ? error.message : String(error),
      }));
    }
  }
  if (records.length === 0) throw new Error(t("settingsAdvanced.commentMigration.jsonlNoRecords"));
  return records;
}

function parseJsonInput(text, filename) {
  const source = stripBom(String(text ?? "")).trim();
  if (!source) throw new Error(t("settingsAdvanced.commentMigration.emptyInput"));
  const isJsonl = /\.(jsonl|ndjson)$/i.test(String(filename ?? ""));
  if (isJsonl) return parseJsonLines(source);
  try {
    return JSON.parse(source);
  } catch (error) {
    const lines = source.split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean);
    if (lines.length > 1 && lines.every(function (line) { return line[0] === "{"; })) {
      return parseJsonLines(source);
    }
    throw new Error(t("settingsAdvanced.commentMigration.jsonParseFailed", {
      message: error && error.message ? error.message : String(error),
    }));
  }
}

function extractJsonRecords(value, depth = 0) {
  if (Array.isArray(value)) return value;
  if (!isObject(value) || depth > 3) return null;
  const keys = ["comments", "records", "items", "results", "list", "rows"];
  for (const key of keys) {
    if (Array.isArray(value[key])) return value[key];
  }
  const wrappers = ["data", "result", "payload"];
  for (const key of wrappers) {
    if (hasOwn(value, key)) {
      const found = extractJsonRecords(value[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function extractJsonRecordsOrThrow(value) {
  const records = extractJsonRecords(value);
  if (!records) throw new CliError(t("settingsAdvanced.commentMigration.jsonStructureUnrecognized"));
  return records;
}

function detectJsonSource(records) {
  const keys = new Set();
  for (const record of records.slice(0, 100)) {
    if (!isObject(record)) continue;
    for (const key of Object.keys(record)) keys.add(key);
  }
  const has = function (key) { return keys.has(key); };
  if (keys.size === 0) throw new CliError(t("settingsAdvanced.commentMigration.jsonAutoDetectNoRecords"));
  if (has("page_key") || has("page_url") || (has("content") && has("nick") && !has("comment"))) return "artalk";
  if (has("objectId")) return has("status") ? "waline" : "valine";
  if (has("_id")) return "twikoo";
  if (has("isNotified") && has("comment")) return "valine";
  if (has("status") && (has("comment") || has("nick") || has("url"))) return "waline";
  if (has("created") && (has("comment") || has("nick"))) return "twikoo";
  if (has("comment") && has("nick")) return "waline";
  throw new CliError(t("settingsAdvanced.commentMigration.jsonAutoDetectFailed", {
    sources: SUPPORTED_SOURCES.join(" / "),
  }));
}

function detectXmlSource(text) {
  if (/<wp:(?:wxr_version|comment|post_id)\b/i.test(text)) return "wordpress";
  if (/<disqus\b/i.test(text) || (/<post\b/i.test(text) && /<thread\b/i.test(text) && /<message\b/i.test(text))) return "disqus";
  throw new CliError(t("settingsAdvanced.commentMigration.xmlAutoDetectFailed"));
}

function normalizeSourceOption(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text || text === "auto") return "auto";
  const mapped = SOURCE_ALIASES.get(text);
  if (!mapped) {
    throw new CliError(t("settingsAdvanced.commentMigration.unsupportedSource", {
      source: value,
      sources: ["auto"].concat(SUPPORTED_SOURCES).join(" / "),
    }));
  }
  return mapped;
}

function tokenizePath(pathText) {
  const tokens = [];
  const pattern = /\[(\d+)\]|([^.[\]]+)/g;
  let match;
  while ((match = pattern.exec(String(pathText))) !== null) {
    if (match[1] !== undefined) tokens.push({ type: "index", value: Number(match[1]) });
    else tokens.push({ type: "key", value: match[2] });
  }
  return tokens;
}

function getPath(root, pathText) {
  if (root === null || root === undefined) return undefined;
  if (pathText === null || pathText === undefined) return undefined;
  const pathString = String(pathText);
  if (!pathString) return undefined;
  if ((isObject(root) || Array.isArray(root)) && hasOwn(root, pathString)) return root[pathString];
  const tokens = tokenizePath(pathString);
  if (tokens.length === 0) return undefined;
  let current = root;
  for (const token of tokens) {
    if (current === null || current === undefined) return undefined;
    if (token.type === "index") {
      if (!Array.isArray(current)) return undefined;
      current = current[token.value];
    } else {
      if (!isObject(current) && !Array.isArray(current)) return undefined;
      if (!hasOwn(current, token.value)) return undefined;
      current = current[token.value];
    }
  }
  return current;
}

const MAP_TARGET_ALIASES = new Map([
  ["postslug", "slug"],
  ["post_slug", "slug"],
  ["slug", "slug"],
  ["author", "author"],
  ["email", "email"],
  ["mail", "email"],
  ["contenttext", "content"],
  ["content_text", "content"],
  ["content", "content"],
  ["pubdate", "time"],
  ["pub_date", "time"],
  ["time", "time"],
  ["date", "time"],
  ["status", "status"],
  ["parentid", "parent"],
  ["parent_id", "parent"],
  ["parent", "parent"],
  ["url", "url"],
  ["link", "url"],
  ["ip", "ip"],
  ["ipaddress", "ip"],
  ["ip_address", "ip"],
  ["ua", "userAgent"],
  ["useragent", "userAgent"],
  ["user_agent", "userAgent"],
  ["os", "os"],
  ["browser", "browser"],
  ["id", "sourceId"],
  ["sourceid", "sourceId"],
  ["source_id", "sourceId"],
]);

const MAP_TARGET_HELP = "postSlug, author, email, contentText, pubDate, status, parent, url, ip, ua, os, browser, id";

function canonicalMapTarget(target) {
  return MAP_TARGET_ALIASES.get(String(target ?? "").trim().toLowerCase()) || "";
}

export function parseFieldMap(specs) {
  if (specs === undefined || specs === null) return {};
  const result = {};
  if (Array.isArray(specs)) {
    for (const spec of specs) {
      const text = String(spec ?? "");
      const eq = text.indexOf("=");
      if (eq <= 0 || eq === text.length - 1) {
        throw new CliError(t("settingsAdvanced.commentMigration.mapParamFormat"));
      }
      const rawTarget = text.slice(0, eq).trim();
      const pathText = text.slice(eq + 1).trim();
      if (!rawTarget || !pathText) {
        throw new CliError(t("settingsAdvanced.commentMigration.mapParamFormat"));
      }
      const target = canonicalMapTarget(rawTarget);
      if (!target) {
        throw new CliError(t("settingsAdvanced.commentMigration.unknownMapTarget", {
          target: rawTarget,
          targets: MAP_TARGET_HELP,
        }));
      }
      result[target] = pathText;
    }
    return result;
  }
  if (isObject(specs)) {
    for (const key of Object.keys(specs)) {
      const target = canonicalMapTarget(key);
      if (!target) {
        throw new CliError(t("settingsAdvanced.commentMigration.unknownMapTarget", {
          target: key,
          targets: MAP_TARGET_HELP,
        }));
      }
      const pathText = String(specs[key] ?? "").trim();
      if (!pathText) {
        throw new CliError(t("settingsAdvanced.commentMigration.mapTargetPathEmpty", { target: key }));
      }
      result[target] = pathText;
    }
    return result;
  }
  throw new CliError(t("settingsAdvanced.commentMigration.mapParamInvalid"));
}

function resolveEntrySourceId(raw, source, map) {
  if (!isObject(raw)) return "";
  if (map && map.sourceId) return scalarString(getPath(raw, map.sourceId));
  return scalarString(defaultSourceIdValue(raw, source));
}

function defaultSourceIdValue(raw, source) {
  const record = isObject(raw) ? raw : {};
  switch (source) {
    case "twikoo": return pickField(record, ["_id", "id"]);
    case "valine": return pickField(record, ["objectId", "id", "_id"]);
    case "waline": return pickField(record, ["id", "objectId", "_id"]);
    case "artalk": return pickField(record, ["id", "_id"]);
    case "wordpress": return pickField(record, ["comment_id", "commentId"]);
    case "disqus": return pickField(record, ["id"]);
    default: return pickField(record, ["id", "_id", "objectId"]);
  }
}

const NESTED_CHILD_KEYS = ["children", "replies"];

function flattenRecords(records, source, map) {
  const entries = [];
  const walk = function (raw, context) {
    const index = entries.length;
    const ownSourceId = resolveEntrySourceId(raw, source, map);
    let hasNestedChildren = false;
    if (isObject(raw)) {
      for (const key of NESTED_CHILD_KEYS) {
        if (Array.isArray(raw[key]) && raw[key].length > 0) hasNestedChildren = true;
      }
    }
    const sourceIdHint = ownSourceId || (hasNestedChildren ? "__nested_" + (index + 1) : "");
    const entry = {
      raw,
      index,
      sourceIdHint,
      parentSourceId: context && context.parentSourceId ? context.parentSourceId : "",
      parentIndex: context && context.parentIndex !== undefined ? context.parentIndex : null,
    };
    entries.push(entry);
    if (isObject(raw)) {
      for (const key of NESTED_CHILD_KEYS) {
        const list = raw[key];
        if (!Array.isArray(list)) continue;
        for (const child of list) {
          walk(child, { parentSourceId: sourceIdHint, parentIndex: index });
        }
      }
    }
  };
  for (const record of records) walk(record, {});
  return entries;
}

export function parseSourceText(text, options = {}) {
  const sourceOption = options.source === undefined || options.source === null ? "auto" : String(options.source);
  const normalizedSource = sourceOption.toLowerCase() === "auto" ? "auto" : normalizeSourceOption(sourceOption);
  const fieldMap = parseFieldMap(options.map ?? {});
  const rawText = String(text ?? "");
  const stripped = stripBom(rawText);
  if (!stripped.trim()) throw new CliError(t("settingsAdvanced.commentMigration.emptyInputPeriod"));
  const trimmed = stripped.trimStart();
  const startsXml = trimmed.startsWith("<");
  let source = normalizedSource;
  let autoDetected = false;
  let rawRecords;
  if (source !== "auto" && XML_SOURCES.has(source)) {
    if (!startsXml) {
      throw new CliError(t("settingsAdvanced.commentMigration.sourceNeedsXml", { source }));
    }
    rawRecords = source === "wordpress" ? parseWordPressWXR(rawText) : parseDisqusXML(rawText);
  } else if (source !== "auto") {
    if (startsXml) throw new CliError(t("settingsAdvanced.commentMigration.inputIsXml"));
    let parsedJson;
    try {
      parsedJson = parseJsonInput(rawText, options.filename);
    } catch (error) {
      throw new CliError(t("settingsAdvanced.commentMigration.inputParseFailed", {
        message: error && error.message ? error.message : String(error),
      }));
    }
    rawRecords = extractJsonRecordsOrThrow(parsedJson);
  } else {
    if (startsXml) {
      source = detectXmlSource(trimmed);
      rawRecords = source === "wordpress" ? parseWordPressWXR(rawText) : parseDisqusXML(rawText);
    } else {
      let parsedJson;
      try {
        parsedJson = parseJsonInput(rawText, options.filename);
      } catch (error) {
        throw new CliError(t("settingsAdvanced.commentMigration.inputParseFailed", {
          message: error && error.message ? error.message : String(error),
        }));
      }
      rawRecords = extractJsonRecordsOrThrow(parsedJson);
      if (rawRecords.length === 0) {
        throw new CliError(t("settingsAdvanced.commentMigration.noCommentRecords"));
      }
      source = detectJsonSource(rawRecords);
    }
    autoDetected = true;
  }
  const entries = flattenRecords(rawRecords, source, fieldMap);
  return { source, autoDetected, entries, rawCount: rawRecords.length };
}

function resolveContentFormat(value, source) {
  const normalized = String(value ?? "auto").trim().toLowerCase();
  if (!normalized || normalized === "auto") return XML_SOURCES.has(source) ? "html" : "md";
  if (normalized === "markdown") return "md";
  return normalized;
}

function normalizeContent(value, format) {
  let text = "";
  if (typeof value === "string") text = value;
  else if (typeof value === "number" && Number.isFinite(value)) text = String(value);
  if (!text) return "";
  text = text.replace(/\r\n?/g, "\n");
  if (format === "html") text = htmlToMarkdown(text);
  else if (format === "text") text = htmlToPlainText(text);
  return text.trim();
}

function hasUrlScheme(text) {
  const match = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.exec(text);
  return Boolean(match) && text.slice(match[0].length).startsWith("//");
}

function normalizeSlugPath(value) {
  const text = String(value ?? "");
  const hashIndex = text.indexOf("#");
  const withoutHash = hashIndex === -1 ? text : text.slice(0, hashIndex);
  const queryIndex = withoutHash.indexOf("?");
  const pathPart = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const query = queryIndex === -1 ? "" : withoutHash.slice(queryIndex);
  let trimmedPath = pathPart.replace(/[/]+$/, "");
  if (!trimmedPath && pathPart.startsWith("/")) trimmedPath = "/";
  return trimmedPath + query;
}

export function normalizePostSlug(value, mode = "path") {
  const raw = scalarString(value);
  if (!raw) return "";
  if (mode === "raw") return raw;
  if (raw.startsWith("//") || hasUrlScheme(raw)) {
    try {
      const url = new URL(raw.startsWith("//") ? "https:" + raw : raw);
      return normalizeSlugPath((url.pathname || "/") + (url.search || ""));
    } catch {
      return normalizeSlugPath(raw);
    }
  }
  return normalizeSlugPath(raw);
}

export function normalizeTimestamp(value) {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) && ms > 0 ? Math.round(ms) : null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.round(value < 1e11 ? value * 1000 : value);
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    if (/^\d+(?:\.\d+)?$/.test(text)) {
      const n = Number(text);
      if (!Number.isFinite(n) || n <= 0) return null;
      return Math.round(n < 1e11 ? n * 1000 : n);
    }
    let candidate = text;
    if (/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(text)) {
      candidate = text.replace(" ", "T");
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) candidate = candidate + "T00:00:00Z";
      else candidate = candidate + "Z";
    }
    const parsed = Date.parse(candidate);
    return Number.isNaN(parsed) || parsed <= 0 ? null : parsed;
  }
  if (isObject(value)) {
    if (typeof value.iso === "string") return normalizeTimestamp(value.iso);
    if (value.$date !== undefined) return normalizeTimestamp(value.$date);
  }
  return null;
}

const APPROVED_STATUSES = new Set(["approved", "approve", "publish", "published", "public", "1", "true", "yes", "ok", "normal", "active"]);
const REJECTED_STATUSES = new Set(["rejected", "reject", "refused", "refuse", "2"]);

export function normalizeStatus(value) {
  if (value === true) return "approved";
  if (value === false) return "pending";
  if (value === undefined || value === null) return "pending";
  const normalized = String(value).trim().toLowerCase();
  if (APPROVED_STATUSES.has(normalized)) return "approved";
  if (REJECTED_STATUSES.has(normalized)) return "rejected";
  return "pending";
}

function normalizeParentRef(value) {
  const text = scalarString(value);
  if (!text) return "";
  const lower = text.toLowerCase();
  if (text === "0" || lower === "null" || lower === "undefined" || lower === "false" || lower === "none") return "";
  return text;
}

function buildDraft(raw, source, entry) {
  const record = isObject(raw) ? raw : {};
  const draft = {
    sourceId: entry.sourceIdHint || "",
    slug: undefined,
    author: undefined,
    email: undefined,
    content: undefined,
    time: undefined,
    status: undefined,
    parent: undefined,
    url: undefined,
    ip: undefined,
    userAgent: undefined,
    os: undefined,
    browser: undefined,
    skip: false,
    skipReason: "",
  };
  switch (source) {
    case "twikoo": {
      draft.slug = pickField(record, ["postSlug", "post_slug", "slug", "url"]);
      draft.author = pickField(record, ["nick", "author", "name"]);
      draft.email = pickField(record, ["mail", "email"]);
      draft.content = pickField(record, ["comment", "contentText", "content_text", "content"]);
      draft.time = pickField(record, ["created", "createdAt", "pubDate", "pub_date", "time"]);
      draft.parent = pickField(record, ["pid", "rid", "parentId", "parent_id", "parent"]);
      draft.url = pickField(record, ["link"]);
      draft.ip = pickField(record, ["ip", "ipAddress", "ip_address"]);
      draft.userAgent = pickField(record, ["ua", "userAgent", "user_agent"]);
      draft.os = pickField(record, ["os"]);
      draft.browser = pickField(record, ["browser"]);
      if (isTruthyFlag(record.deleted) || isTruthyFlag(record.isDeleted)) {
        draft.skip = true;
        draft.skipReason = t("settingsAdvanced.commentMigration.skipDeleted");
      } else if (isTruthyFlag(record.isSpam)) {
        draft.status = "spam";
      } else if (record.status !== undefined && record.status !== null && record.status !== "") {
        draft.status = record.status;
      } else {
        draft.status = "approved";
      }
      break;
    }
    case "valine": {
      draft.slug = pickField(record, ["postSlug", "post_slug", "slug", "url"]);
      draft.author = pickField(record, ["nick", "author", "name"]);
      draft.email = pickField(record, ["mail", "email"]);
      draft.content = pickField(record, ["comment", "contentText", "content_text", "content"]);
      draft.time = pickField(record, ["createdAt", "created", "pubDate", "pub_date", "time"]);
      draft.parent = pickField(record, ["pid", "rid", "parentId", "parent_id", "parent"]);
      draft.url = pickField(record, ["link"]);
      draft.ip = pickField(record, ["ip", "ipAddress", "ip_address"]);
      draft.userAgent = pickField(record, ["ua", "userAgent", "user_agent"]);
      if (isTruthyFlag(record.isDeleted) || isTruthyFlag(record.deleted)) {
        draft.skip = true;
        draft.skipReason = t("settingsAdvanced.commentMigration.skipDeleted");
      } else if (isTruthyFlag(record.isSpam)) {
        draft.status = "spam";
      } else if (record.status !== undefined && record.status !== null && record.status !== "") {
        draft.status = record.status;
      } else {
        draft.status = "approved";
      }
      break;
    }
    case "waline": {
      draft.slug = pickField(record, ["postSlug", "post_slug", "slug", "url"]);
      draft.author = pickField(record, ["nick", "author", "name"]);
      draft.email = pickField(record, ["mail", "email"]);
      draft.content = pickField(record, ["comment", "contentText", "content_text", "content"]);
      draft.time = pickField(record, ["createdAt", "created", "time", "pubDate", "pub_date"]);
      draft.parent = pickField(record, ["pid", "rid", "parentId", "parent_id", "parent"]);
      draft.url = pickField(record, ["link"]);
      draft.ip = pickField(record, ["ip", "ipAddress", "ip_address"]);
      draft.userAgent = pickField(record, ["ua", "userAgent", "user_agent"]);
      draft.os = pickField(record, ["os"]);
      draft.browser = pickField(record, ["browser"]);
      if (isTruthyFlag(record.isDeleted) || isTruthyFlag(record.deleted) || isDeletedStatusValue(record.status)) {
        draft.skip = true;
        draft.skipReason = t("settingsAdvanced.commentMigration.skipDeleted");
      } else if (isTruthyFlag(record.isSpam)) {
        draft.status = "spam";
      } else if (record.status !== undefined && record.status !== null && record.status !== "") {
        draft.status = record.status;
      } else {
        draft.status = "approved";
      }
      break;
    }
    case "artalk": {
      draft.slug = pickField(record, ["postSlug", "post_slug", "slug", "page_url", "url", "page_key"]);
      draft.author = pickField(record, ["nick", "name", "author"]);
      draft.email = pickField(record, ["email", "mail"]);
      draft.content = pickField(record, ["content", "comment", "contentText", "content_text"]);
      draft.time = pickField(record, ["created_at", "createdAt", "time", "created", "pubDate"]);
      draft.parent = pickField(record, ["rid", "parent_id", "parentId", "pid", "parent"]);
      draft.url = pickField(record, ["link"]);
      draft.ip = pickField(record, ["ip", "ipAddress", "ip_address"]);
      draft.userAgent = pickField(record, ["ua", "userAgent", "user_agent"]);
      if (isTruthyFlag(record.is_deleted) || isTruthyFlag(record.isDeleted) || isDeletedStatusValue(record.status)) {
        draft.skip = true;
        draft.skipReason = t("settingsAdvanced.commentMigration.skipDeleted");
      } else if (isTruthyFlag(record.is_pending) || isTruthyFlag(record.isPending)) {
        draft.status = "pending";
      } else if (record.status !== undefined && record.status !== null && record.status !== "") {
        draft.status = record.status;
      } else {
        draft.status = "approved";
      }
      break;
    }
    case "wordpress": {
      draft.slug = pickField(record, ["postSlug", "post_slug", "post_url"]);
      draft.author = pickField(record, ["comment_author", "author"]);
      draft.email = pickField(record, ["comment_author_email", "email"]);
      draft.content = pickField(record, ["comment_content", "content"]);
      draft.time = pickField(record, ["comment_date_gmt", "comment_date", "createdAt", "time"]);
      draft.parent = pickField(record, ["comment_parent", "parent"]);
      draft.url = pickField(record, ["comment_author_url", "url"]);
      draft.ip = pickField(record, ["comment_author_ip", "ip"]);
      draft.userAgent = pickField(record, ["comment_agent", "user_agent", "ua"]);
      const commentType = scalarString(pickField(record, ["comment_type", "type"])).toLowerCase();
      if (commentType === "pingback" || commentType === "trackback") {
        draft.skip = true;
        draft.skipReason = t("settingsAdvanced.commentMigration.skipNonComment");
      } else if (isDeletedStatusValue(record.comment_approved) || isDeletedStatusValue(record.status)) {
        draft.skip = true;
        draft.skipReason = t("settingsAdvanced.commentMigration.skipDeleted");
      } else {
        const rawStatus = record.comment_approved !== undefined && record.comment_approved !== null && record.comment_approved !== "" ? record.comment_approved : record.status;
        draft.status = rawStatus === undefined || rawStatus === null || rawStatus === "" ? "pending" : rawStatus;
      }
      break;
    }
    case "disqus": {
      draft.slug = pickField(record, ["postSlug", "post_slug", "threadLink", "thread"]);
      draft.author = pickField(record, ["authorName", "authorUsername", "author", "name"]);
      draft.email = pickField(record, ["authorEmail", "email"]);
      draft.content = pickField(record, ["message", "content", "contentText"]);
      draft.time = pickField(record, ["createdAt", "created", "time", "pubDate"]);
      draft.parent = pickField(record, ["parent", "parentId", "parent_id"]);
      draft.url = pickField(record, ["authorUrl", "url"]);
      draft.ip = pickField(record, ["ipAddress", "ip", "ip_address"]);
      if (isTruthyFlag(record.isDeleted) || isTruthyFlag(record.deleted)) {
        draft.skip = true;
        draft.skipReason = t("settingsAdvanced.commentMigration.skipDeleted");
      } else if (isTruthyFlag(record.isSpam)) {
        draft.status = "spam";
      } else if (isTruthyFlag(record.isApproved)) {
        draft.status = "approved";
      } else if (isFalseFlag(record.isApproved)) {
        draft.status = "pending";
      } else if (record.isApproved !== undefined && record.isApproved !== null && record.isApproved !== "") {
        draft.status = record.isApproved;
      } else {
        draft.status = "approved";
      }
      break;
    }
    default:
      break;
  }
  return draft;
}

function adaptEntry(entry, source, map, options) {
  const draft = buildDraft(entry.raw, source, entry);
  if (map) {
    for (const target of Object.keys(map)) {
      if (target === "sourceId") continue;
      draft[target] = getPath(entry.raw, map[target]);
    }
  }
  const format = resolveContentFormat(options.contentFormat, source);
  const slug = normalizePostSlug(draft.slug, options.slugMode);
  let author = normalizeTextValue(draft.author);
  if (!author && options.fallbackAuthor) author = options.fallbackAuthor;
  let email = normalizeTextValue(draft.email);
  if (!email && options.fallbackEmail) email = options.fallbackEmail;
  const contentText = normalizeContent(draft.content, format);
  const timeMs = normalizeTimestamp(draft.time);
  const status = normalizeStatus(draft.status);
  const parentSourceId = normalizeParentRef(draft.parent) || normalizeParentRef(entry.parentSourceId);
  return {
    sourceIndex: entry.index + 1,
    sourceId: scalarString(draft.sourceId),
    parentSourceId,
    postSlug: slug,
    author,
    email,
    contentText,
    timeMs,
    status,
    url: normalizeTextValue(draft.url),
    ip: normalizeTextValue(draft.ip),
    userAgent: normalizeTextValue(draft.userAgent),
    os: normalizeTextValue(draft.os),
    browser: normalizeTextValue(draft.browser),
    skip: Boolean(draft.skip),
    skipReason: draft.skipReason || "",
  };
}

function validateCandidate(candidate) {
  const problems = [];
  if (!candidate.postSlug) problems.push(t("settingsAdvanced.commentMigration.missingPostSlug"));
  if (!candidate.author) problems.push(t("settingsAdvanced.commentMigration.missingAuthor"));
  if (!candidate.email) problems.push(t("settingsAdvanced.commentMigration.missingEmail"));
  if (!candidate.contentText) problems.push(t("settingsAdvanced.commentMigration.missingContent"));
  if (candidate.timeMs === null) problems.push(t("settingsAdvanced.commentMigration.missingPubDate"));
  if (candidate.postSlug && candidate.postSlug.length > LIMITS.postSlug) {
    problems.push(t("settingsAdvanced.commentMigration.postSlugTooLong", { max: LIMITS.postSlug }));
  }
  if (candidate.author && candidate.author.length > LIMITS.author) {
    problems.push(t("settingsAdvanced.commentMigration.authorTooLong", { max: LIMITS.author }));
  }
  if (candidate.email && candidate.email.length > LIMITS.email) {
    problems.push(t("settingsAdvanced.commentMigration.emailTooLong", { max: LIMITS.email }));
  }
  if (candidate.contentText && candidate.contentText.length > LIMITS.contentText) {
    problems.push(t("settingsAdvanced.commentMigration.contentTooLong", { max: LIMITS.contentText }));
  }
  if (candidate.url && candidate.url.length > LIMITS.url) {
    problems.push(t("settingsAdvanced.commentMigration.urlTooLong", { max: LIMITS.url }));
  }
  return problems;
}

export function convertComments(text, options = {}) {
  const fieldMap = parseFieldMap(options.map ?? {});
  const parsed = parseSourceText(text, {
    source: options.source ?? "auto",
    filename: options.filename,
    map: fieldMap,
  });
  const adaptOptions = {
    contentFormat: options.contentFormat ?? "auto",
    slugMode: options.slugMode ?? "path",
    fallbackAuthor: normalizeTextValue(options.fallbackAuthor),
    fallbackEmail: normalizeTextValue(options.fallbackEmail),
  };
  const adaptedList = [];
  const comments = [];
  const errors = [];
  const warnings = [];
  const skipped = [];
  for (const entry of parsed.entries) {
    const adapted = adaptEntry(entry, parsed.source, fieldMap, adaptOptions);
    if (entry.parentIndex !== null && !adapted.postSlug) {
      const parent = adaptedList[entry.parentIndex];
      if (parent && parent.postSlug) adapted.postSlug = parent.postSlug;
    }
    adaptedList[entry.index] = adapted;
    if (adapted.skip) {
      skipped.push({
        sourceIndex: adapted.sourceIndex,
        sourceId: adapted.sourceId,
        reason: adapted.skipReason || t("settingsAdvanced.commentMigration.skipFallback"),
      });
      continue;
    }
    const problems = validateCandidate(adapted);
    if (problems.length > 0) {
      errors.push({ sourceIndex: adapted.sourceIndex, sourceId: adapted.sourceId, message: problems.join("；") });
      continue;
    }
    comments.push({
      sourceIndex: adapted.sourceIndex,
      sourceId: adapted.sourceId,
      parentSourceId: adapted.parentSourceId,
      postSlug: adapted.postSlug,
      author: adapted.author,
      email: adapted.email,
      contentText: adapted.contentText,
      timeMs: adapted.timeMs,
      status: adapted.status,
      url: adapted.url,
      ip: adapted.ip,
      userAgent: adapted.userAgent,
      os: adapted.os,
      browser: adapted.browser,
    });
  }
  const total = parsed.entries.length;
  return {
    source: parsed.source,
    autoDetected: parsed.autoDetected,
    total,
    comments,
    errors,
    warnings,
    skipped,
    stats: {
      total,
      valid: comments.length,
      failed: errors.length,
      skipped: skipped.length,
    },
  };
}

function normalizeSignatureText(value) {
  return String(value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
}

function signatureTime(comment) {
  if (Number.isFinite(comment.timeMs)) return comment.timeMs;
  return normalizeTimestamp(comment.pubDate ?? comment.pub_date ?? comment.time ?? comment.createdAt);
}

export function commentSignature(comment) {
  const record = isObject(comment) ? comment : {};
  const email = normalizeSignatureText(record.email).toLowerCase();
  const content = normalizeSignatureText(record.contentText ?? record.content_text ?? record.content ?? "");
  const slug = normalizePostSlug(record.postSlug ?? record.post_slug ?? record.slug ?? "", "path");
  const time = signatureTime(record);
  // 面板只在单次导入内做去重签名，使用稳定字符串键即可（不依赖 Node crypto）。
  return JSON.stringify([email, content, slug, time]);
}

function normalizeExistingCommentList(records, label) {
  if (!Array.isArray(records)) {
    throw new CliError(t("settingsAdvanced.commentMigration.existingNotArray", { label }));
  }
  const result = [];
  for (let i = 0; i < records.length; i++) {
    const item = records[i];
    if (!isObject(item)) {
      throw new CliError(t("settingsAdvanced.commentMigration.existingItemNotObject", { label, index: i + 1 }));
    }
    const postSlug = normalizePostSlug(item.postSlug ?? item.post_slug ?? item.slug ?? "", "path");
    const email = normalizeTextValue(item.email ?? item.mail);
    const contentText = normalizeTextValue(item.contentText ?? item.content_text ?? item.content);
    const timeMs = normalizeTimestamp(item.pubDate ?? item.pub_date ?? item.time ?? item.createdAt);
    const missing = [];
    if (!postSlug) missing.push("postSlug");
    if (!email) missing.push("email");
    if (!contentText) missing.push("contentText");
    if (timeMs === null) missing.push("pubDate");
    if (missing.length > 0) {
      throw new CliError(t("settingsAdvanced.commentMigration.existingItemMissingFields", {
        label,
        index: i + 1,
        fields: missing.join("、"),
      }));
    }
    const normalized = { ...item, postSlug, email, contentText, pubDate: new Date(timeMs).toISOString() };
    delete normalized.timeMs;
    const idNumber = Number(item.id);
    if (item.id !== undefined && item.id !== null && Number.isInteger(idNumber) && idNumber > 0) normalized.id = idNumber;
    result.push(normalized);
  }
  return result;
}

export function parseExistingCommentsText(text) {
  let parsed;
  try {
    parsed = parseJsonInput(text, "");
  } catch (error) {
    throw new CliError(t("settingsAdvanced.commentMigration.existingParseFailed", {
      message: error && error.message ? error.message : String(error),
    }));
  }
  const records = extractJsonRecords(parsed);
  if (!records) throw new CliError(t("settingsAdvanced.commentMigration.existingFormatUnrecognized"));
  return normalizeExistingCommentList(records, t("settingsAdvanced.commentMigration.existingLabel"));
}

function toMomoComment(candidate, parentId) {
  const comment = {
    postSlug: candidate.postSlug,
    author: candidate.author,
    email: candidate.email,
    contentText: candidate.contentText,
    pubDate: new Date(candidate.timeMs).toISOString(),
    status: candidate.status,
  };
  if (candidate.url) comment.url = candidate.url;
  if (candidate.ip) comment.ipAddress = candidate.ip;
  if (candidate.os) comment.os = candidate.os;
  if (candidate.browser) comment.browser = candidate.browser;
  if (candidate.userAgent) comment.user_agent = candidate.userAgent;
  if (parentId !== undefined) comment.parentId = parentId;
  return comment;
}

export function prepareComments(conversion, options = {}) {
  const sourceComments = conversion && Array.isArray(conversion.comments) ? conversion.comments : [];
  const errors = Array.isArray(conversion && conversion.errors) ? conversion.errors.map(function (item) { return { ...item }; }) : [];
  const warnings = Array.isArray(conversion && conversion.warnings) ? conversion.warnings.map(function (item) { return { ...item }; }) : [];
  const skipped = Array.isArray(conversion && conversion.skipped) ? conversion.skipped.slice() : [];
  const existingComments = Array.isArray(options.existingComments) ? options.existingComments : [];
  const skipDuplicates = Boolean(options.skipDuplicates);
  let startId = 1;
  for (const existing of existingComments) {
    const id = Number(existing && existing.id);
    if (Number.isInteger(id) && id >= startId) startId = id + 1;
  }
  const existingBySignature = new Map();
  if (skipDuplicates) {
    for (const existing of existingComments) {
      const signature = commentSignature(existing);
      if (!existingBySignature.has(signature)) existingBySignature.set(signature, existing);
    }
  }
  const batchBySignature = new Map();
  const sourceIdToTargetId = new Map();
  const duplicates = [];
  const kept = [];
  let nextId = startId;
  let duplicatesExisting = 0;
  let duplicatesInFile = 0;
  for (const candidate of sourceComments) {
    const signature = commentSignature(candidate);
    if (skipDuplicates) {
      const existing = existingBySignature.get(signature);
      if (existing) {
        duplicatesExisting++;
        const existingId = Number(existing.id);
        const validExistingId = Number.isInteger(existingId) && existingId > 0;
        duplicates.push({
          sourceIndex: candidate.sourceIndex,
          sourceId: candidate.sourceId || "",
          reason: "existing",
          targetId: validExistingId ? existingId : undefined,
        });
        if (candidate.sourceId && validExistingId && !sourceIdToTargetId.has(candidate.sourceId)) {
          sourceIdToTargetId.set(candidate.sourceId, existingId);
        }
        continue;
      }
      const seen = batchBySignature.get(signature);
      if (seen) {
        duplicatesInFile++;
        duplicates.push({
          sourceIndex: candidate.sourceIndex,
          sourceId: candidate.sourceId || "",
          reason: "in-file",
          targetId: seen.targetId,
        });
        if (candidate.sourceId && !sourceIdToTargetId.has(candidate.sourceId)) {
          sourceIdToTargetId.set(candidate.sourceId, seen.targetId);
        }
        continue;
      }
    }
    const targetId = nextId;
    nextId++;
    if (skipDuplicates) batchBySignature.set(signature, { targetId });
    if (candidate.sourceId) {
      if (sourceIdToTargetId.has(candidate.sourceId) && sourceIdToTargetId.get(candidate.sourceId) !== targetId) {
        warnings.push({
          sourceIndex: candidate.sourceIndex,
          sourceId: candidate.sourceId,
          message: t("settingsAdvanced.commentMigration.duplicateSourceIdWarning"),
        });
      } else {
        sourceIdToTargetId.set(candidate.sourceId, targetId);
      }
    }
    kept.push({ candidate, signature, targetId });
  }
  const items = [];
  for (const entry of kept) {
    const candidate = entry.candidate;
    let parentId;
    if (candidate.parentSourceId) {
      const mapped = sourceIdToTargetId.get(candidate.parentSourceId);
      if (!mapped) {
        warnings.push({
          sourceIndex: candidate.sourceIndex,
          sourceId: candidate.sourceId || "",
          message: t("settingsAdvanced.commentMigration.parentNotFoundWarning", {
            parentId: candidate.parentSourceId,
          }),
        });
      } else if (mapped === entry.targetId) {
        warnings.push({
          sourceIndex: candidate.sourceIndex,
          sourceId: candidate.sourceId || "",
          message: t("settingsAdvanced.commentMigration.parentSelfWarning"),
        });
      } else {
        parentId = mapped;
      }
    }
    const comment = toMomoComment(candidate, parentId);
    items.push({
      comment,
      sourceIndex: candidate.sourceIndex,
      sourceId: candidate.sourceId || "",
      signature: entry.signature,
      targetId: entry.targetId,
    });
  }
  const stats = {
    total: conversion && Number.isFinite(conversion.total) ? conversion.total : sourceComments.length + errors.length + skipped.length,
    valid: sourceComments.length,
    failed: errors.length,
    skipped: skipped.length,
    duplicates: duplicates.length,
    duplicatesExisting,
    duplicatesInFile,
    ready: items.length,
  };
  return {
    comments: items.map(function (item) { return item.comment; }),
    items,
    errors,
    warnings,
    duplicates,
    skipped,
    stats,
    startId,
    nextId,
  };
}
