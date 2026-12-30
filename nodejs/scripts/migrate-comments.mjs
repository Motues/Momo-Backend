#!/usr/bin/env node
/**
 * Momo 评论数据迁移 CLI（零第三方依赖，仅使用 Node 内置模块）。
 *
 * 支持来源：Twikoo / Valine / Waline / Artalk（JSON、JSONL）、WordPress WXR、Disqus XML。
 * 用法、字段映射与限制说明见 doc/guide/operations/comment-migration.md。
 */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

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
      throw new Error("第 " + (i + 1) + " 行 JSON 解析失败：" + (error && error.message ? error.message : String(error)));
    }
  }
  if (records.length === 0) throw new Error("JSONL 文件中没有记录");
  return records;
}

function parseJsonInput(text, filename) {
  const source = stripBom(String(text ?? "")).trim();
  if (!source) throw new Error("输入内容为空");
  const isJsonl = /\.(jsonl|ndjson)$/i.test(String(filename ?? ""));
  if (isJsonl) return parseJsonLines(source);
  try {
    return JSON.parse(source);
  } catch (error) {
    const lines = source.split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean);
    if (lines.length > 1 && lines.every(function (line) { return line[0] === "{"; })) {
      return parseJsonLines(source);
    }
    throw new Error("JSON 解析失败：" + (error && error.message ? error.message : String(error)));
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
  if (!records) throw new CliError("JSON 结构无法识别：期望顶层数组，或包含 comments / records / data 数组的对象。");
  return records;
}

function detectJsonSource(records) {
  const keys = new Set();
  for (const record of records.slice(0, 100)) {
    if (!isObject(record)) continue;
    for (const key of Object.keys(record)) keys.add(key);
  }
  const has = function (key) { return keys.has(key); };
  if (keys.size === 0) throw new CliError("JSON 中没有可识别的对象记录，无法自动识别来源；请用 --source 指定。");
  if (has("page_key") || has("page_url") || (has("content") && has("nick") && !has("comment"))) return "artalk";
  if (has("objectId")) return has("status") ? "waline" : "valine";
  if (has("_id")) return "twikoo";
  if (has("isNotified") && has("comment")) return "valine";
  if (has("status") && (has("comment") || has("nick") || has("url"))) return "waline";
  if (has("created") && (has("comment") || has("nick"))) return "twikoo";
  if (has("comment") && has("nick")) return "waline";
  throw new CliError("无法自动识别 JSON 来源；请用 --source 指定（" + SUPPORTED_SOURCES.join(" / ") + "）。");
}

function detectXmlSource(text) {
  if (/<wp:(?:wxr_version|comment|post_id)\b/i.test(text)) return "wordpress";
  if (/<disqus\b/i.test(text) || (/<post\b/i.test(text) && /<thread\b/i.test(text) && /<message\b/i.test(text))) return "disqus";
  throw new CliError("无法自动识别 XML 来源；请用 --source wordpress 或 --source disqus 指定。");
}

function normalizeSourceOption(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text || text === "auto") return "auto";
  const mapped = SOURCE_ALIASES.get(text);
  if (!mapped) {
    throw new CliError("不支持的来源 " + value + "；可用：" + ["auto"].concat(SUPPORTED_SOURCES).join(" / "));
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
        throw new CliError("--map 参数应为 目标=源字段路径，例如 --map author=custom.authorName");
      }
      const rawTarget = text.slice(0, eq).trim();
      const pathText = text.slice(eq + 1).trim();
      if (!rawTarget || !pathText) {
        throw new CliError("--map 参数应为 目标=源字段路径，例如 --map author=custom.authorName");
      }
      const target = canonicalMapTarget(rawTarget);
      if (!target) throw new CliError("未知的 --map 目标 " + rawTarget + "；可用目标：" + MAP_TARGET_HELP);
      result[target] = pathText;
    }
    return result;
  }
  if (isObject(specs)) {
    for (const key of Object.keys(specs)) {
      const target = canonicalMapTarget(key);
      if (!target) throw new CliError("未知的 --map 目标 " + key + "；可用目标：" + MAP_TARGET_HELP);
      const pathText = String(specs[key] ?? "").trim();
      if (!pathText) throw new CliError("--map 目标 " + key + " 的源字段路径不能为空");
      result[target] = pathText;
    }
    return result;
  }
  throw new CliError("--map 参数格式无效");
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
  if (!stripped.trim()) throw new CliError("输入内容为空。");
  const trimmed = stripped.trimStart();
  const startsXml = trimmed.startsWith("<");
  let source = normalizedSource;
  let autoDetected = false;
  let rawRecords;
  if (source !== "auto" && XML_SOURCES.has(source)) {
    if (!startsXml) throw new CliError("--source " + source + " 需要 XML 导出文件，但输入内容不是 XML。");
    rawRecords = source === "wordpress" ? parseWordPressWXR(rawText) : parseDisqusXML(rawText);
  } else if (source !== "auto") {
    if (startsXml) throw new CliError("输入内容是 XML；请使用 --source wordpress / disqus（或 --source auto）。");
    let parsedJson;
    try {
      parsedJson = parseJsonInput(rawText, options.filename);
    } catch (error) {
      throw new CliError("输入内容解析失败：" + (error && error.message ? error.message : String(error)));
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
        throw new CliError("输入内容解析失败：" + (error && error.message ? error.message : String(error)));
      }
      rawRecords = extractJsonRecordsOrThrow(parsedJson);
      if (rawRecords.length === 0) {
        throw new CliError("输入文件中没有评论记录，无法自动识别来源；请检查文件或使用 --source 指定来源。");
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
        draft.skipReason = "已删除";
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
        draft.skipReason = "已删除";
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
        draft.skipReason = "已删除";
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
        draft.skipReason = "已删除";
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
        draft.skipReason = "非评论类型（pingback / trackback）";
      } else if (isDeletedStatusValue(record.comment_approved) || isDeletedStatusValue(record.status)) {
        draft.skip = true;
        draft.skipReason = "已删除";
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
        draft.skipReason = "已删除";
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
  if (!candidate.postSlug) problems.push("缺少文章标识 postSlug（可用 --map slug=源字段 映射）");
  if (!candidate.author) problems.push("缺少作者 author（可用 --fallback-author 指定）");
  if (!candidate.email) problems.push("缺少邮箱 email（可用 --fallback-email 指定）");
  if (!candidate.contentText) problems.push("缺少正文 contentText");
  if (candidate.timeMs === null) problems.push("缺少或无法解析时间 pubDate");
  if (candidate.postSlug && candidate.postSlug.length > LIMITS.postSlug) {
    problems.push("postSlug 超出长度限制（最大 " + LIMITS.postSlug + "）");
  }
  if (candidate.author && candidate.author.length > LIMITS.author) {
    problems.push("author 超出长度限制（最大 " + LIMITS.author + "）");
  }
  if (candidate.email && candidate.email.length > LIMITS.email) {
    problems.push("email 超出长度限制（最大 " + LIMITS.email + "）");
  }
  if (candidate.contentText && candidate.contentText.length > LIMITS.contentText) {
    problems.push("contentText 超出长度限制（最大 " + LIMITS.contentText + "）");
  }
  if (candidate.url && candidate.url.length > LIMITS.url) {
    problems.push("url 超出长度限制（最大 " + LIMITS.url + "）");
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
      skipped.push({ sourceIndex: adapted.sourceIndex, sourceId: adapted.sourceId, reason: adapted.skipReason || "已跳过" });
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
  const payload = JSON.stringify([email, content, slug, time]);
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function normalizeExistingCommentList(records, label) {
  if (!Array.isArray(records)) throw new CliError(label + "数据不是数组");
  const result = [];
  for (let i = 0; i < records.length; i++) {
    const item = records[i];
    if (!isObject(item)) throw new CliError(label + "第 " + (i + 1) + " 条不是对象");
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
      throw new CliError(label + "第 " + (i + 1) + " 条缺少或无效字段：" + missing.join("、"));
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
    throw new CliError("已有评论文件解析失败：" + (error && error.message ? error.message : String(error)));
  }
  const records = extractJsonRecords(parsed);
  if (!records) throw new CliError("已有评论文件格式无法识别：期望数组或包含 comments 数组的对象。");
  return normalizeExistingCommentList(records, "已有评论文件");
}

function codePointLength(text) {
  return Array.from(String(text ?? "")).length;
}

function fitClientKey(base, suffix) {
  const suffixText = suffix > 1 ? "#" + suffix : "";
  const maxBaseLength = 200 - Array.from(suffixText).length;
  const chars = Array.from(base);
  const clipped = chars.length > maxBaseLength ? chars.slice(0, Math.max(0, maxBaseLength)).join("") : base;
  return clipped + suffixText;
}

function allocateClientKey(candidate, usedKeys) {
  const sourceId = String(candidate.sourceId || "").trim();
  const fallbackBase = "comment-" + candidate.sourceIndex;
  const base = sourceId && codePointLength(sourceId) <= 200 ? sourceId : fallbackBase;
  let suffix = 1;
  let key = fitClientKey(base, suffix);
  while (usedKeys.has(key)) {
    suffix++;
    key = fitClientKey(base, suffix);
  }
  usedKeys.add(key);
  return key;
}

function toMomoComment(candidate, clientKey) {
  const comment = {
    postSlug: candidate.postSlug,
    author: candidate.author,
    email: candidate.email,
    contentText: candidate.contentText,
    pubDate: new Date(candidate.timeMs).toISOString(),
    status: candidate.status,
  };
  if (clientKey) comment.clientKey = clientKey;
  if (candidate.url) comment.url = candidate.url;
  if (candidate.ip) comment.ipAddress = candidate.ip;
  if (candidate.os) comment.os = candidate.os;
  if (candidate.browser) comment.browser = candidate.browser;
  if (candidate.userAgent) comment.user_agent = candidate.userAgent;
  return comment;
}

export function prepareComments(conversion, options = {}) {
  const sourceComments = conversion && Array.isArray(conversion.comments) ? conversion.comments : [];
  const errors = Array.isArray(conversion && conversion.errors) ? conversion.errors.map(function (item) { return { ...item }; }) : [];
  const warnings = Array.isArray(conversion && conversion.warnings) ? conversion.warnings.map(function (item) { return { ...item }; }) : [];
  const skipped = Array.isArray(conversion && conversion.skipped) ? conversion.skipped.slice() : [];
  const existingComments = Array.isArray(options.existingComments) ? options.existingComments : [];
  const skipDuplicates = Boolean(options.skipDuplicates);
  const existingBySignature = new Map();
  if (skipDuplicates) {
    for (const existing of existingComments) {
      const signature = commentSignature(existing);
      if (!existingBySignature.has(signature)) existingBySignature.set(signature, existing);
    }
  }
  const batchBySignature = new Map();
  // 源 ID → 目标：命中已有评论时为真实目标 ID；命中本批保留评论时为临时 clientKey。
  const sourceIdToTarget = new Map();
  const usedClientKeys = new Set();
  const duplicates = [];
  const kept = [];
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
        if (candidate.sourceId && validExistingId && !sourceIdToTarget.has(candidate.sourceId)) {
          sourceIdToTarget.set(candidate.sourceId, { existingId });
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
          targetClientKey: seen.clientKey,
        });
        if (candidate.sourceId && !sourceIdToTarget.has(candidate.sourceId)) {
          sourceIdToTarget.set(candidate.sourceId, { clientKey: seen.clientKey });
        }
        continue;
      }
    }
    const clientKey = allocateClientKey(candidate, usedClientKeys);
    if (skipDuplicates) batchBySignature.set(signature, { clientKey });
    if (candidate.sourceId) {
      const existingMapping = sourceIdToTarget.get(candidate.sourceId);
      if (existingMapping) {
        if (existingMapping.clientKey !== clientKey) {
          warnings.push({
            sourceIndex: candidate.sourceIndex,
            sourceId: candidate.sourceId,
            message: "源 ID 重复出现，父评论引用按第一条处理",
          });
        }
      } else {
        sourceIdToTarget.set(candidate.sourceId, { clientKey });
      }
    }
    kept.push({ candidate, signature, clientKey });
  }
  const items = [];
  for (const entry of kept) {
    const candidate = entry.candidate;
    const comment = toMomoComment(candidate, entry.clientKey);
    let parentKey;
    let parentId;
    if (candidate.parentSourceId) {
      const mapping = sourceIdToTarget.get(candidate.parentSourceId);
      if (!mapping) {
        warnings.push({
          sourceIndex: candidate.sourceIndex,
          sourceId: candidate.sourceId || "",
          message: "父评论（源 ID " + candidate.parentSourceId + "）未找到，已作为顶级评论导入",
        });
      } else if (mapping.clientKey) {
        if (mapping.clientKey === entry.clientKey) {
          warnings.push({
            sourceIndex: candidate.sourceIndex,
            sourceId: candidate.sourceId || "",
            message: "父评论指向自身，已作为顶级评论导入",
          });
        } else {
          parentKey = mapping.clientKey;
        }
      } else if (mapping.existingId !== undefined) {
        parentId = mapping.existingId;
      }
    }
    if (parentKey !== undefined) comment.parentKey = parentKey;
    if (parentId !== undefined) comment.parentId = parentId;
    items.push({
      comment,
      sourceIndex: candidate.sourceIndex,
      sourceId: candidate.sourceId || "",
      signature: entry.signature,
      clientKey: entry.clientKey,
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
  };
}

const HELP_TEXT = [
  "Momo 评论数据迁移 CLI（仅使用 Node 内置模块；来源文件在本地解析）",
  "",
  "用法：",
  "  node scripts/migrate-comments.mjs <输入文件> [选项]",
  "  node scripts/migrate-comments.mjs - [选项]    # 从标准输入读取",
  "",
  "模式（至少指定一种；--dry-run 优先，不写入文件也不发送导入请求）：",
  "  --out, --output <文件>   转换并写入 Momo comments JSON（可在管理面板导入）",
  "  --url <服务地址>         直接 POST 到 /admin/data/import/comments（需要管理员 token；读取响应 idMap 校验）",
  "  --dry-run                只预览转换结果与统计，不写入、不导入",
  "",
  "转换结果：每条评论生成临时 clientKey，parentKey 引用同批父评论；",
  "服务端按 clientKey/parentKey 原子导入并返回 idMap，不再预测目标库 ID。",
  "",
  "选项：",
  "  --source <auto|twikoo|valine|waline|artalk|wordpress|disqus>  来源格式，默认 auto",
  "  --map <目标=源字段路径>  可重复；覆盖默认字段映射，例如 --map author=user.nick",
  "                           源字段路径支持 a.b 与 arr[0]；目标：" + MAP_TARGET_HELP,
  "  --skip-duplicates        按归一化 邮箱+正文+文章 slug+时间 的签名跳过已有/文件内重复",
  "  --existing-export <文件> 离线去重并识别已有父评论真实 parentId 的 Momo 评论导出文件（与 --url 互斥）",
  "  --content-format <auto|md|html|text>  默认 auto（WordPress/Disqus 自动把 HTML 转为 Markdown）",
  "  --slug-mode <path|raw>   默认 path：完整 URL 取 pathname(+query) 并去掉末尾斜杠",
  "  --fallback-email <邮箱>  缺少邮箱时使用；不提供则该条失败",
  "  --fallback-author <昵称> 缺少作者时使用；不提供则该条失败",
  "  --preview <条数>         dry-run 预览条数，默认 10，0 表示不打印",
  "  --token <token>          管理员 token；也可用环境变量 MOMO_TOKEN 或 MOMO_ADMIN_TOKEN",
  "  -h, --help               显示本帮助",
  "",
  "环境变量：",
  "  MOMO_TOKEN / MOMO_ADMIN_TOKEN  管理员 token（推荐，避免出现在命令历史中）",
  "",
  "退出码：",
  "  0 成功；1 参数/文件/网络等服务错误；2 存在记录校验失败或导入失败（其余有效记录已处理）",
].join("\n");

function defaultCliOptions() {
  return {
    help: false,
    input: "",
    source: "auto",
    out: "",
    url: "",
    token: "",
    dryRun: false,
    skipDuplicates: false,
    existingExport: "",
    map: {},
    contentFormat: "auto",
    slugMode: "path",
    fallbackEmail: "",
    fallbackAuthor: "",
    preview: 10,
  };
}

function normalizeContentFormatOption(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text || text === "auto") return "auto";
  if (text === "markdown") return "md";
  if (text === "md" || text === "html" || text === "text") return text;
  throw new CliError("--content-format 仅支持 auto / md / html / text");
}

function normalizeSlugModeOption(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text || text === "path") return "path";
  if (text === "raw") return "raw";
  throw new CliError("--slug-mode 仅支持 path / raw");
}

function normalizeBaseUrl(raw) {
  const text = String(raw ?? "").trim();
  if (!text) throw new CliError("--url 不能为空");
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    throw new CliError("--url 不是有效的地址：" + text);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new CliError("--url 必须以 http:// 或 https:// 开头");
  }
  if (parsed.username || parsed.password) throw new CliError("--url 不应包含用户名或密码");
  if (parsed.search || parsed.hash) throw new CliError("--url 不能包含查询参数或锚点");
  const pathname = parsed.pathname.replace(/[/]+$/, "");
  return parsed.origin + pathname;
}

export function parseCliArgs(argv) {
  const args = Array.isArray(argv) ? argv.slice() : [];
  const result = defaultCliOptions();
  if (args.includes("--help") || args.includes("-h")) {
    result.help = true;
    return result;
  }
  const valueOptions = new Set([
    "--source", "--out", "--output", "--url", "--token", "--existing-export",
    "--map", "--content-format", "--slug-mode", "--fallback-email", "--fallback-author", "--preview",
  ]);
  const booleanOptions = new Set(["--dry-run", "--skip-duplicates"]);
  const mapSpecs = [];
  let index = 0;
  while (index < args.length) {
    const arg = args[index];
    if (arg === "-") {
      if (result.input) throw new CliError("只能指定一个输入文件");
      result.input = "-";
      index++;
      continue;
    }
    if (!arg.startsWith("-")) {
      if (result.input) throw new CliError("只能指定一个输入文件（多余参数：" + arg + "）");
      result.input = arg;
      index++;
      continue;
    }
    let name = arg;
    let inlineValue;
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        name = arg.slice(0, eq);
        inlineValue = arg.slice(eq + 1);
      }
    }
    if (booleanOptions.has(name)) {
      if (inlineValue !== undefined) throw new CliError("参数 " + name + " 不接受值");
      if (name === "--dry-run") result.dryRun = true;
      else result.skipDuplicates = true;
      index++;
      continue;
    }
    if (!valueOptions.has(name)) throw new CliError("未知参数：" + arg);
    let value;
    if (inlineValue !== undefined) {
      value = inlineValue;
      index++;
    } else {
      const next = args[index + 1];
      if (next === undefined || (next.startsWith("--") && next.length > 2)) {
        throw new CliError("参数 " + name + " 需要一个值");
      }
      value = next;
      index += 2;
    }
    switch (name) {
      case "--source":
        result.source = normalizeSourceOption(value);
        break;
      case "--out":
      case "--output":
        if (!String(value).trim()) throw new CliError("参数 " + name + " 不能为空");
        result.out = value;
        break;
      case "--url":
        result.url = normalizeBaseUrl(value);
        break;
      case "--token":
        result.token = String(value).trim();
        break;
      case "--existing-export":
        if (!String(value).trim()) throw new CliError("--existing-export 不能为空");
        result.existingExport = value;
        break;
      case "--map":
        mapSpecs.push(value);
        break;
      case "--content-format":
        result.contentFormat = normalizeContentFormatOption(value);
        break;
      case "--slug-mode":
        result.slugMode = normalizeSlugModeOption(value);
        break;
      case "--fallback-email":
        result.fallbackEmail = String(value).trim();
        break;
      case "--fallback-author":
        result.fallbackAuthor = String(value).trim();
        break;
      case "--preview": {
        const parsed = Number(value);
        if (!Number.isInteger(parsed) || parsed < 0) throw new CliError("--preview 需要非负整数");
        result.preview = parsed;
        break;
      }
      default:
        break;
    }
  }
  result.map = parseFieldMap(mapSpecs);
  if (result.existingExport && result.url) {
    throw new CliError("--existing-export 与 --url 不能同时使用（连接服务端时会自动读取已有评论）。");
  }
  return result;
}

function resolveToken(args, env) {
  const candidates = [args.token, env && env.MOMO_TOKEN, env && env.MOMO_ADMIN_TOKEN];
  for (const value of candidates) {
    const token = typeof value === "string" ? value.trim() : "";
    if (token) return token;
  }
  return "";
}

function describeFsError(error) {
  if (!error) return "未知错误";
  const names = {
    ENOENT: "文件不存在",
    EACCES: "没有访问权限",
    EPERM: "操作不被允许",
    EISDIR: "目标是目录",
    ENOTDIR: "路径中有非目录项",
    ENOSPC: "磁盘空间不足",
    EROFS: "只读文件系统",
  };
  const code = error.code || "";
  const base = names[code] || (error.message ? error.message : String(error));
  return code ? base + "（" + code + "）" : base;
}

function joinEndpoint(baseUrl, endpoint) {
  return String(baseUrl).replace(/[/]+$/, "") + endpoint;
}

async function requestJson(params) {
  const method = params.method || "GET";
  const endpoint = params.endpoint;
  const token = params.token || "";
  const timeoutMs = Number.isFinite(params.timeoutMs) ? params.timeoutMs : 30000;
  const fetchImpl = params.fetchImpl;
  if (typeof fetchImpl !== "function") {
    throw new CliError("当前运行环境不支持 fetch，请使用 Node 22 或更高版本。");
  }
  const url = joinEndpoint(params.baseUrl, endpoint);
  const headers = { Accept: "application/json", Authorization: "Bearer " + token };
  const init = { method, headers };
  if (params.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(params.body);
  }
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    try {
      init.signal = AbortSignal.timeout(timeoutMs);
    } catch {
      // 忽略超时信号创建失败
    }
  }
  let response;
  try {
    response = await fetchImpl(url, init);
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new CliError(redactToken(method + " " + endpoint + " 请求超时（" + timeoutMs + "ms）", token));
    }
    const cause = error && error.cause && (error.cause.code || error.cause.message) ? "（" + (error.cause.code || error.cause.message) + "）" : "";
    throw new CliError(redactToken(method + " " + endpoint + " 请求失败：" + (error && error.message ? error.message : String(error)) + cause, token));
  }
  let text = "";
  try {
    text = await response.text();
  } catch (error) {
    throw new CliError(redactToken(method + " " + endpoint + " 读取响应失败：" + (error && error.message ? error.message : String(error)), token));
  }
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  const status = typeof response.status === "number" ? response.status : 0;
  if (response.ok === false || (status !== 0 && (status < 200 || status >= 300))) {
    const serverMessage = parsed && isObject(parsed) && typeof parsed.message === "string" ? parsed.message : "";
    const detail = serverMessage || (text ? text.trim().slice(0, 200) : "") || response.statusText || "";
    const hint = status === 401 ? "（请检查 --token 或 MOMO_TOKEN 是否有效）" : "";
    throw new CliError(redactToken(method + " " + endpoint + " 返回 HTTP " + status + (detail ? "：" + detail : "") + hint, token));
  }
  if (parsed === null || !isObject(parsed)) {
    throw new CliError(redactToken(method + " " + endpoint + " 返回的不是有效 JSON", token));
  }
  if (parsed.code !== undefined && parsed.code !== 200) {
    const detail = typeof parsed.message === "string" && parsed.message ? parsed.message : "code=" + parsed.code;
    throw new CliError(redactToken(method + " " + endpoint + " 返回错误：" + detail, token));
  }
  return parsed;
}

export async function fetchExistingComments(options = {}) {
  const body = await requestJson({
    method: "GET",
    endpoint: "/admin/data/export/comments",
    baseUrl: options.baseUrl,
    token: options.token,
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });
  const data = body && isObject(body.data) ? body.data : body;
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && Array.isArray(data.comments)) list = data.comments;
  if (!list) throw new CliError("服务端导出的评论数据格式无法识别：缺少 comments 数组。");
  return normalizeExistingCommentList(list, "服务端已有评论");
}

export async function importCommentsToServer(options = {}) {
  if (!Array.isArray(options.comments)) throw new CliError("导入评论数据必须是数组。");
  const body = await requestJson({
    method: "POST",
    endpoint: "/admin/data/import/comments",
    baseUrl: options.baseUrl,
    token: options.token,
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
    body: { comments: options.comments },
  });
  const data = body && isObject(body.data) ? body.data : {};
  if (typeof data.imported !== "number" || !Number.isFinite(data.imported)) {
    throw new CliError("服务端导入响应缺少 imported 字段。");
  }
  const errors = Array.isArray(data.errors) ? data.errors.map(function (item) { return String(item); }) : [];
  let idMap = null;
  if (data.idMap !== undefined && data.idMap !== null) {
    if (!isObject(data.idMap)) throw new CliError("服务端导入响应 idMap 格式无效。");
    idMap = {};
    for (const [key, value] of Object.entries(data.idMap)) {
      const id = Number(value);
      if (!Number.isInteger(id) || id <= 0) {
        throw new CliError("服务端导入响应 idMap 含无效 id：" + key);
      }
      idMap[key] = id;
    }
  }
  return {
    imported: data.imported,
    errors,
    message: typeof body.message === "string" ? body.message : "",
    idMap,
  };
}

function buildOutputPayload(source, comments, timestamp) {
  const date = timestamp instanceof Date ? timestamp : new Date();
  return {
    type: "comments",
    source,
    exportedAt: date.toISOString(),
    total: comments.length,
    comments,
  };
}

function buildSummaryText(sourceLabel, prepared, args) {
  const stats = prepared.stats;
  const lines = [];
  lines.push("来源：" + sourceLabel);
  lines.push("源记录：" + stats.total + " 条；可导入：" + stats.ready + " 条；跳过：" + stats.skipped + " 条；失败：" + stats.failed + " 条");
  if (args.skipDuplicates) {
    lines.push("重复跳过：" + stats.duplicates + " 条（已有：" + stats.duplicatesExisting + "，文件内：" + stats.duplicatesInFile + "）");
  }
  return lines.join("\n") + "\n";
}

function writeErrorDetails(write, errors) {
  if (!errors || errors.length === 0) return;
  write("失败明细（" + errors.length + " 条）：\n");
  for (const item of errors) {
    const idPart = item.sourceId ? "（源 ID " + item.sourceId + "）" : "";
    write("- 第 " + item.sourceIndex + " 条" + idPart + "：" + item.message + "\n");
  }
}

function writeWarningDetails(write, warnings) {
  if (!warnings || warnings.length === 0) return;
  write("警告（" + warnings.length + " 条）：\n");
  for (const item of warnings) {
    const idPart = item.sourceId ? "（源 ID " + item.sourceId + "）" : "";
    write("- 第 " + item.sourceIndex + " 条" + idPart + "：" + item.message + "\n");
  }
}

export async function runMigrationCli(argv, deps = {}) {
  const env = deps.env ?? process.env;
  const writeOut = deps.stdout ?? function (text) { process.stdout.write(text); };
  const writeErr = deps.stderr ?? function (text) { process.stderr.write(text); };
  const readTextFile = deps.readTextFile ?? function (filePath) { return fs.readFile(filePath, "utf8"); };
  const writeTextFile = deps.writeTextFile ?? async function (filePath, content) {
    const resolved = path.resolve(filePath);
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, content, "utf8");
  };
  const readStdin = deps.readStdin ?? function () {
    return new Promise(function (resolve, reject) {
      let data = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", function (chunk) { data += chunk; });
      process.stdin.on("end", function () { resolve(data); });
      process.stdin.on("error", reject);
    });
  };
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const now = deps.now ?? function () { return new Date(); };
  let args;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    writeErr("错误：" + (error && error.message ? error.message : String(error)) + "\n使用 --help 查看用法。\n");
    return EXIT_ERROR;
  }
  if (args.help) {
    writeOut(HELP_TEXT + "\n");
    return EXIT_OK;
  }
  let token = "";
  try {
    token = resolveToken(args, env);
    if (!args.out && !args.url && !args.dryRun) {
      throw new CliError("未指定输出方式：请使用 --out <文件> 导出 Momo JSON、--url <服务地址> 直接导入，或 --dry-run 仅预览。");
    }
    if (args.url && !args.dryRun && !token) {
      throw new CliError("缺少管理员 token：请使用 --token 或环境变量 MOMO_TOKEN / MOMO_ADMIN_TOKEN。");
    }
    if (!args.input) {
      throw new CliError("缺少输入文件（用法：node scripts/migrate-comments.mjs <输入文件> [选项]）。");
    }
    let inputText;
    if (args.input === "-") {
      try {
        inputText = await readStdin();
      } catch (error) {
        throw new CliError("无法读取标准输入：" + (error && error.message ? error.message : String(error)));
      }
    } else {
      try {
        inputText = await readTextFile(args.input);
      } catch (error) {
        throw new CliError("无法读取输入文件 " + args.input + "：" + describeFsError(error));
      }
    }
    const filename = args.input === "-" ? "" : path.basename(args.input);
    const conversion = convertComments(inputText, {
      source: args.source,
      filename,
      map: args.map,
      contentFormat: args.contentFormat,
      slugMode: args.slugMode,
      fallbackEmail: args.fallbackEmail,
      fallbackAuthor: args.fallbackAuthor,
    });
    if (conversion.total === 0) {
      throw new CliError("未在输入文件中找到任何评论记录，请检查 --source 与文件格式。");
    }
    let existingComments = [];
    let baselineLoaded = false;
    if (args.existingExport) {
      let existingText;
      try {
        existingText = await readTextFile(args.existingExport);
      } catch (error) {
        throw new CliError("无法读取已有评论文件 " + args.existingExport + "：" + describeFsError(error));
      }
      existingComments = parseExistingCommentsText(existingText);
      baselineLoaded = true;
    } else if (args.url && token) {
      existingComments = await fetchExistingComments({ baseUrl: args.url, token, fetchImpl });
      baselineLoaded = true;
    }
    if (args.skipDuplicates && !baselineLoaded) {
      writeErr("提示：未加载已有评论（未提供 --existing-export，且未连接服务端），--skip-duplicates 仅跳过本次文件内部的重复评论。\n");
    }
    const prepared = prepareComments(conversion, { existingComments, skipDuplicates: args.skipDuplicates });
    const sourceLabel = args.source === "auto" ? conversion.source + "（自动识别）" : conversion.source;
    writeOut(buildSummaryText(sourceLabel, prepared, args));
    writeErrorDetails(writeErr, prepared.errors);
    writeWarningDetails(writeErr, prepared.warnings);
    if (args.dryRun) {
      writeOut("dry-run：仅预览，未写入文件也未发送导入请求。\n");
      if (!baselineLoaded) writeOut("提示：父评论关系使用临时 clientKey/parentKey 传递，不再预测目标库 ID；连接服务端或提供 --existing-export 可用于去重并把命中已有评论的父评论写成真实 parentId。\n");
      if (args.preview > 0) {
        const preview = prepared.comments.slice(0, args.preview);
        writeOut("预览（前 " + preview.length + " 条，共 " + prepared.comments.length + " 条）：\n");
        writeOut(JSON.stringify(preview, null, 2) + "\n");
      }
      return prepared.errors.length > 0 ? EXIT_PARTIAL : EXIT_OK;
    }
    if (args.out) {
      const payload = buildOutputPayload(conversion.source, prepared.comments, now());
      try {
        await writeTextFile(args.out, JSON.stringify(payload, null, 2) + "\n");
      } catch (error) {
        throw new CliError("无法写入输出文件 " + args.out + "：" + describeFsError(error));
      }
      writeOut("已写入 " + prepared.comments.length + " 条评论到 " + args.out + "\n");
    }
    let importedFailures = 0;
    if (args.url) {
      if (prepared.comments.length === 0) {
        writeOut("没有需要导入的评论，已跳过服务端导入请求。\n");
      } else {
        const result = await importCommentsToServer({ baseUrl: args.url, token, comments: prepared.comments, fetchImpl });
        const sentCount = prepared.comments.length;
        importedFailures = Math.max(result.errors.length, Math.max(0, sentCount - result.imported));
        writeOut("服务端导入完成：成功 " + result.imported + " 条" + (result.errors.length > 0 ? "，失败 " + result.errors.length + " 条" : "") + "\n");
        if (result.errors.length > 0) {
          writeErr("服务端失败明细：\n");
          for (const message of result.errors) {
            const match = /^第\s*(\d+)\s*条/.exec(message);
            const item = match ? prepared.items[Number(match[1]) - 1] : undefined;
            if (item) {
              const idPart = item.sourceId ? "（源 ID " + item.sourceId + "）" : "";
              writeErr("- 源记录第 " + item.sourceIndex + " 条" + idPart + "：" + message + "\n");
            } else {
              writeErr("- " + message + "\n");
            }
          }
        }
        if (result.imported !== sentCount) {
          writeErr("警告：发送 " + sentCount + " 条，服务端仅成功 " + result.imported + " 条；失败条目及其依赖的子评论未导入，请查看失败明细并在面板核对。\n");
        }
        const failedServerIndexes = new Set();
        for (const message of result.errors) {
          const match = /^第\s*(\d+)\s*条/.exec(message);
          if (match) failedServerIndexes.add(Number(match[1]));
        }
        const expectedItems = prepared.items.filter(function (_item, index) {
          return !failedServerIndexes.has(index + 1);
        });
        const expectedKeys = expectedItems.map(function (item) { return item.clientKey; }).filter(Boolean);
        if (result.idMap === null) {
          if (expectedKeys.length > 0 && result.imported > 0) {
            writeErr("警告：服务端未返回 idMap，无法校验 " + expectedKeys.length + " 个临时 key 的导入结果。\n");
          }
        } else {
          const missingKeys = expectedKeys.filter(function (key) {
            return !Object.prototype.hasOwnProperty.call(result.idMap, key);
          });
          if (missingKeys.length > 0) {
            const sample = missingKeys.slice(0, 5).join("、") + (missingKeys.length > 5 ? " 等" : "");
            writeErr("警告：服务端响应 idMap 缺少 " + missingKeys.length + " 个临时 key（" + sample + "），请核对导入结果与父子关系。\n");
          }
        }
      }
    }
    return prepared.errors.length > 0 || importedFailures > 0 ? EXIT_PARTIAL : EXIT_OK;
  } catch (error) {
    const message = redactToken(error && error.message ? error.message : String(error), token);
    writeErr("错误：" + message + "\n");
    return EXIT_ERROR;
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runMigrationCli(process.argv.slice(2)).then(function (code) {
    process.exitCode = code;
  }).catch(function (error) {
    process.stderr.write("错误：" + (error && error.message ? error.message : String(error)) + "\n");
    process.exitCode = EXIT_ERROR;
  });
}
