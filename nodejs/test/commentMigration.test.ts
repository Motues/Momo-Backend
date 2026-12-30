import { describe, it, expect } from "vitest";
// 迁移脚本是无类型声明的 .mjs，这里直接导入其导出函数做纯逻辑与注入依赖测试。
import {
  EXIT_ERROR,
  EXIT_OK,
  EXIT_PARTIAL,
  decodeXmlText,
  htmlToMarkdown,
  parseWordPressWXR,
  parseDisqusXML,
  convertComments,
  prepareComments,
  commentSignature,
  normalizeTimestamp,
  normalizeStatus,
  normalizePostSlug,
  parseFieldMap,
  parseCliArgs,
  parseExistingCommentsText,
  runMigrationCli,
  importCommentsToServer,
} from "../scripts/migrate-comments.mjs";

function capture() {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

function fakeResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 401 ? "Unauthorized" : "OK",
    text: async () => JSON.stringify(body),
  };
}

const TWIKOO = [
  {
    _id: "t1",
    url: "https://site.example/posts/a/",
    nick: "甲",
    mail: "a@x.com",
    link: "https://a.example",
    comment: "root",
    created: 1700000000000,
    pid: "",
    isSpam: false,
  },
  {
    _id: "t2",
    url: "https://site.example/posts/a/",
    nick: "乙",
    mail: "b@x.com",
    comment: "reply",
    created: 1700000001,
    pid: "t1",
    isSpam: true,
  },
];

const WP_XML = `<?xml version="1.0"?>
<rss><channel>
  <item>
    <title>Hello</title>
    <link>https://blog.example/posts/hello/</link>
    <wp:post_id>10</wp:post_id>
    <wp:post_name>hello</wp:post_name>
    <wp:post_type>post</wp:post_type>
    <wp:comment>
      <wp:comment_id>101</wp:comment_id>
      <wp:comment_author>Alice &amp; Co</wp:comment_author>
      <wp:comment_author_email>Alice@Example.com</wp:comment_author_email>
      <wp:comment_content><![CDATA[<p>Hello <strong>world</strong><br>line2</p>]]></wp:comment_content>
      <wp:comment_date_gmt>2024-01-02 03:04:05</wp:comment_date_gmt>
      <wp:comment_approved>1</wp:comment_approved>
      <wp:comment_parent>0</wp:comment_parent>
      <wp:comment_post_id>10</wp:comment_post_id>
    </wp:comment>
    <wp:comment>
      <wp:comment_id>102</wp:comment_id>
      <wp:comment_author>Bob</wp:comment_author>
      <wp:comment_author_email>bob@example.com</wp:comment_author_email>
      <wp:comment_content>&lt;p&gt;Reply &amp;amp; more&lt;/p&gt;</wp:comment_content>
      <wp:comment_date_gmt>2024-01-02 03:05:05</wp:comment_date_gmt>
      <wp:comment_approved>0</wp:comment_approved>
      <wp:comment_parent>101</wp:comment_parent>
      <wp:comment_post_id>10</wp:comment_post_id>
    </wp:comment>
    <wp:comment>
      <wp:comment_id>103</wp:comment_id>
      <wp:comment_author>Spam</wp:comment_author>
      <wp:comment_author_email>spam@example.com</wp:comment_author_email>
      <wp:comment_content><p>buy</p></wp:comment_content>
      <wp:comment_date_gmt>2024-01-02 03:06:05</wp:comment_date_gmt>
      <wp:comment_approved>spam</wp:comment_approved>
      <wp:comment_parent>0</wp:comment_parent>
      <wp:comment_post_id>10</wp:comment_post_id>
    </wp:comment>
    <wp:comment>
      <wp:comment_id>104</wp:comment_id>
      <wp:comment_author>Trash</wp:comment_author>
      <wp:comment_author_email>trash@example.com</wp:comment_author_email>
      <wp:comment_content>x</wp:comment_content>
      <wp:comment_date_gmt>2024-01-02 03:07:05</wp:comment_date_gmt>
      <wp:comment_approved>trash</wp:comment_approved>
      <wp:comment_parent>0</wp:comment_parent>
      <wp:comment_post_id>10</wp:comment_post_id>
    </wp:comment>
    <wp:comment>
      <wp:comment_id>105</wp:comment_id>
      <wp:comment_author>Ping</wp:comment_author>
      <wp:comment_author_email>ping@example.com</wp:comment_author_email>
      <wp:comment_content>y</wp:comment_content>
      <wp:comment_date_gmt>2024-01-02 03:08:05</wp:comment_date_gmt>
      <wp:comment_approved>1</wp:comment_approved>
      <wp:comment_parent>0</wp:comment_parent>
      <wp:comment_type>pingback</wp:comment_type>
      <wp:comment_post_id>10</wp:comment_post_id>
    </wp:comment>
    <wp:comment>
      <wp:comment_id>106</wp:comment_id>
      <wp:comment_author>MissingPost</wp:comment_author>
      <wp:comment_author_email>mp@example.com</wp:comment_author_email>
      <wp:comment_content>z</wp:comment_content>
      <wp:comment_date_gmt>2024-01-02 03:09:05</wp:comment_date_gmt>
      <wp:comment_approved>1</wp:comment_approved>
      <wp:comment_parent>0</wp:comment_parent>
      <wp:comment_post_id>999</wp:comment_post_id>
    </wp:comment>
  </item>
</channel></rss>`;

const DISQUS_XML = `<?xml version="1.0"?>
<disqus xmlns="http://disqus.com/">
  <thread dsq:id="t1"><link>https://blog.example/posts/disqus-post/</link></thread>
  <post dsq:id="p1">
    <message><![CDATA[<p>Root &amp; okay</p>]]></message>
    <createdAt>2024-02-03T04:05:06Z</createdAt>
    <isDeleted>false</isDeleted>
    <isSpam>false</isSpam>
    <isApproved>true</isApproved>
    <author><name>Ann</name><email>ann@example.com</email></author>
    <thread dsq:id="t1"/>
    <ipAddress>1.2.3.4</ipAddress>
  </post>
  <post dsq:id="p2">
    <message>reply</message>
    <createdAt>2024-02-03T04:06:06Z</createdAt>
    <isApproved>false</isApproved>
    <author><name>Ben</name><email>ben@example.com</email></author>
    <thread dsq:id="t1"/>
    <parent dsq:id="p1"/>
  </post>
  <post dsq:id="p3">
    <message>gone</message>
    <createdAt>2024-02-03T04:07:06Z</createdAt>
    <isDeleted>true</isDeleted>
    <isApproved>true</isApproved>
    <author><name>Cat</name><email>cat@example.com</email></author>
    <thread dsq:id="t1"/>
  </post>
  <post dsq:id="p4">
    <message>spammy</message>
    <createdAt>2024-02-03T04:08:06Z</createdAt>
    <isSpam>true</isSpam>
    <isApproved>true</isApproved>
    <author><name>Dan</name><email>dan@example.com</email></author>
    <thread dsq:id="t1"/>
  </post>
</disqus>`;

describe("XML 与 HTML 轻量解析", () => {
  it("decodeXmlText 处理 CDATA、预定义实体与数字实体", () => {
    expect(decodeXmlText("<![CDATA[<p>A & B</p>]]>")).toBe("<p>A & B</p>");
    expect(decodeXmlText("Tom &amp; Jerry &#x1F600; &#39;x&#39;")).toBe("Tom & Jerry 😀 'x'");
    expect(decodeXmlText("&lt;p&gt;Hi&lt;/p&gt;")).toBe("<p>Hi</p>");
    expect(decodeXmlText("<![CDATA[a]]><![CDATA[b]]>")).toBe("ab");
  });

  it("htmlToMarkdown 转换常见的 WordPress / Disqus HTML 片段", () => {
    const html = `<p>Hello <strong>world</strong><br>line2</p><ul><li>one</li><li>two</li></ul><a href="https://example.com/a?x=1&amp;y=2">link</a><img src="https://example.com/i.png" alt="pic">`;
    const markdown = htmlToMarkdown(html);
    expect(markdown).not.toContain("<p>");
    expect(markdown).toContain("Hello **world**");
    expect(markdown).toContain("- one");
    expect(markdown).toContain("[link](https://example.com/a?x=1&y=2)");
    expect(markdown).toContain("![pic](https://example.com/i.png)");
  });

  it("WordPress WXR 解析评论、文章映射、状态与父评论", () => {
    const records = parseWordPressWXR(WP_XML);
    expect(records).toHaveLength(6);
    expect(records[0].comment_author).toBe("Alice & Co");
    expect(records[0].comment_content).toContain("<strong>world</strong>");
    expect(records[0].postSlug).toContain("/posts/hello");

    const conversion = convertComments(WP_XML, {});
    expect(conversion.source).toBe("wordpress");
    expect(conversion.total).toBe(6);
    expect(conversion.comments).toHaveLength(3);
    expect(conversion.comments[0]).toMatchObject({
      sourceId: "101",
      postSlug: "/posts/hello",
      author: "Alice & Co",
      email: "Alice@Example.com",
      status: "approved",
      timeMs: Date.UTC(2024, 0, 2, 3, 4, 5),
    });
    expect(conversion.comments[0].contentText).toContain("Hello **world**");
    expect(conversion.comments[0].contentText).toContain("line2");
    expect(conversion.comments[1]).toMatchObject({
      sourceId: "102",
      parentSourceId: "101",
      status: "pending",
      contentText: "Reply & more",
    });
    expect(conversion.comments[2]).toMatchObject({ sourceId: "103", status: "pending" });
    expect(conversion.skipped.map((item: any) => item.sourceId)).toEqual(["104", "105"]);
    expect(conversion.errors).toHaveLength(1);
    expect(conversion.errors[0].sourceId).toBe("106");
    expect(conversion.errors[0].message).toContain("postSlug");

    const prepared = prepareComments(conversion);
    expect(prepared.comments.map((item: any) => item.clientKey)).toEqual(["101", "102", "103"]);
    expect(prepared.comments[1].parentKey).toBe("101");
    expect(prepared.comments[0].parentKey).toBeUndefined();
    expect(prepared.stats).toMatchObject({ total: 6, valid: 3, failed: 1, skipped: 2, ready: 3 });
  });

  it("Disqus XML 解析 thread、parent 与删除/垃圾状态", () => {
    const records = parseDisqusXML(DISQUS_XML);
    expect(records).toHaveLength(4);
    expect(records[0]).toMatchObject({
      id: "p1",
      thread: "t1",
      postSlug: "https://blog.example/posts/disqus-post/",
      authorName: "Ann",
      authorEmail: "ann@example.com",
    });
    expect(records[1].parent).toBe("p1");
    expect(records[2].isDeleted).toBe("true");
    expect(records[3].isSpam).toBe("true");

    const conversion = convertComments(DISQUS_XML, {});
    expect(conversion.source).toBe("disqus");
    expect(conversion.total).toBe(4);
    expect(conversion.comments).toHaveLength(3);
    expect(conversion.skipped.map((item: any) => item.sourceId)).toEqual(["p3"]);
    expect(conversion.comments[0]).toMatchObject({
      postSlug: "/posts/disqus-post",
      author: "Ann",
      contentText: "Root & okay",
      status: "approved",
      ip: "1.2.3.4",
    });
    expect(conversion.comments[1]).toMatchObject({ sourceId: "p2", parentSourceId: "p1", status: "pending" });
    expect(conversion.comments[2]).toMatchObject({ sourceId: "p4", status: "pending" });

    const prepared = prepareComments(conversion);
    expect(prepared.comments[1].clientKey).toBe("p2");
    expect(prepared.comments[1].parentKey).toBe("p1");
  });
});

describe("JSON 来源识别、字段归一化与转换", () => {
  it("自动识别 Twikoo，归一化时间、slug、状态与父评论，并输出 link 为 url", () => {
    const conversion = convertComments(JSON.stringify(TWIKOO), {});
    expect(conversion.source).toBe("twikoo");
    expect(conversion.comments).toHaveLength(2);
    expect(conversion.comments[0]).toMatchObject({
      sourceId: "t1",
      postSlug: "/posts/a",
      status: "approved",
      timeMs: 1700000000000,
      url: "https://a.example",
    });
    expect(conversion.comments[1]).toMatchObject({
      sourceId: "t2",
      status: "pending",
      timeMs: 1700000001000,
      parentSourceId: "t1",
    });
    const prepared = prepareComments(conversion);
    expect(prepared.comments[1].clientKey).toBe("t2");
    expect(prepared.comments[1].parentKey).toBe("t1");
  });

  it("自动识别 Valine（LeanCloud 日期对象与删除标记）", () => {
    const valine = [
      { objectId: "v1", url: "/posts/v", nick: "V", mail: "v@x.com", comment: "root", createdAt: { __type: "Date", iso: "2024-03-04T05:06:07.000Z" }, pid: "", rid: "", isSpam: false },
      { objectId: "v2", url: "/posts/v", nick: "V2", mail: "v2@x.com", comment: "child", createdAt: "2024-03-04T05:07:07.000Z", pid: "v1", rid: "v1", isSpam: false },
      { objectId: "v3", url: "/posts/v", nick: "Gone", mail: "g@x.com", comment: "gone", createdAt: "2024-03-04T05:08:07.000Z", isDeleted: true },
    ];
    const conversion = convertComments(JSON.stringify(valine), {});
    expect(conversion.source).toBe("valine");
    expect(conversion.stats).toMatchObject({ total: 3, valid: 2, failed: 0, skipped: 1 });
    expect(conversion.comments[0].timeMs).toBe(Date.parse("2024-03-04T05:06:07.000Z"));
    expect(conversion.comments[1].parentSourceId).toBe("v1");
  });

  it("自动识别 Waline JSONL 与状态映射（waiting/spam 转 pending，deleted 跳过）", () => {
    const lines = [
      { id: 1, comment: "root", nick: "W", mail: "w@x.com", url: "/posts/w", pid: 0, createdAt: "2024-04-01T00:00:00Z", status: "approved" },
      { id: 2, comment: "wait", nick: "W2", mail: "w2@x.com", url: "/posts/w", pid: 1, createdAt: "2024-04-01T00:01:00Z", status: "waiting" },
      { id: 3, comment: "spam", nick: "W3", mail: "w3@x.com", url: "/posts/w", pid: 1, createdAt: "2024-04-01T00:02:00Z", status: "spam" },
      { id: 4, comment: "del", nick: "W4", mail: "w4@x.com", url: "/posts/w", pid: 0, createdAt: "2024-04-01T00:03:00Z", status: "deleted" },
    ].map((item) => JSON.stringify(item)).join(String.fromCharCode(10));
    const conversion = convertComments(lines, { filename: "waline.jsonl" });
    expect(conversion.source).toBe("waline");
    expect(conversion.stats).toMatchObject({ total: 4, valid: 3, skipped: 1 });
    expect(conversion.comments.map((item: any) => item.status)).toEqual(["approved", "pending", "pending"]);
    expect(conversion.comments[1].parentSourceId).toBe("1");
  });

  it("自动识别 Artalk，映射 page_url/rid/is_pending/is_deleted", () => {
    const artalk = [
      { id: 1, content: "root", nick: "A", email: "a@x.com", page_url: "https://site/posts/art/", rid: 0, created_at: 1700000000, is_pending: false, is_deleted: false },
      { id: 2, content: "child", nick: "B", email: "b@x.com", page_url: "https://site/posts/art/", rid: 1, created_at: 1700000100, is_pending: true, is_deleted: false },
      { id: 3, content: "gone", nick: "C", email: "c@x.com", page_url: "https://site/posts/art/", rid: 0, created_at: 1700000200, is_pending: false, is_deleted: true },
    ];
    const conversion = convertComments(JSON.stringify(artalk), {});
    expect(conversion.source).toBe("artalk");
    expect(conversion.stats).toMatchObject({ total: 3, valid: 2, skipped: 1 });
    expect(conversion.comments[0]).toMatchObject({ postSlug: "/posts/art", status: "approved", timeMs: 1700000000000 });
    expect(conversion.comments[1]).toMatchObject({ parentSourceId: "1", status: "pending", timeMs: 1700000100000 });
  });

  it("缺少 author/email 时失败并给出提示，可用 fallback 参数补齐", () => {
    const records = [{ _id: "m", url: "/p", comment: "hi", created: 1700000000000 }];
    const withoutFallback = convertComments(JSON.stringify(records), {});
    expect(withoutFallback.comments).toHaveLength(0);
    expect(withoutFallback.errors).toHaveLength(1);
    expect(withoutFallback.errors[0].message).toContain("author");
    expect(withoutFallback.errors[0].message).toContain("email");
    const withFallback = convertComments(JSON.stringify(records), { fallbackAuthor: "匿名", fallbackEmail: "fallback@example.com" });
    expect(withFallback.comments[0]).toMatchObject({ author: "匿名", email: "fallback@example.com" });
  });

  it("无法识别 JSON 来源时给出明确的错误", () => {
    expect(() => convertComments(JSON.stringify([{ foo: "bar" }]), {})).toThrow(/无法自动识别 JSON 来源/);
  });
});

describe("时间、状态与 slug 归一化", () => {
  it("normalizeTimestamp 支持毫秒、秒、ISO、无时区时间与 LeanCloud 日期对象", () => {
    expect(normalizeTimestamp(1700000000000)).toBe(1700000000000);
    expect(normalizeTimestamp(1700000000)).toBe(1700000000000);
    expect(normalizeTimestamp("1700000000000")).toBe(1700000000000);
    expect(normalizeTimestamp("2024-01-02T03:04:05Z")).toBe(Date.UTC(2024, 0, 2, 3, 4, 5));
    expect(normalizeTimestamp("2024-01-02 03:04:05")).toBe(Date.UTC(2024, 0, 2, 3, 4, 5));
    expect(normalizeTimestamp({ __type: "Date", iso: "2024-03-04T05:06:07.000Z" })).toBe(Date.UTC(2024, 2, 4, 5, 6, 7));
    expect(normalizeTimestamp(new Date("2024-01-02T03:04:05Z"))).toBe(Date.UTC(2024, 0, 2, 3, 4, 5));
    expect(normalizeTimestamp("not-a-date")).toBeNull();
    expect(normalizeTimestamp(0)).toBeNull();
    expect(normalizeTimestamp(null)).toBeNull();
  });

  it("normalizeStatus 映射 approved / rejected / pending（spam、waiting 等归为 pending）", () => {
    for (const value of ["approved", "approve", "1", "true", true]) {
      expect(normalizeStatus(value)).toBe("approved");
    }
    expect(normalizeStatus("rejected")).toBe("rejected");
    for (const value of ["pending", "waiting", "spam", "hold", "0", "false", false, "unknown", "", null]) {
      expect(normalizeStatus(value)).toBe("pending");
    }
  });

  it("normalizePostSlug 处理完整 URL、末尾斜杠、查询串与 raw 模式", () => {
    expect(normalizePostSlug("https://blog.example/posts/hello/?utm=1#c")).toBe("/posts/hello?utm=1");
    expect(normalizePostSlug("/posts/hello/")).toBe("/posts/hello");
    expect(normalizePostSlug("/")).toBe("/");
    expect(normalizePostSlug("https://example.com/?p=123")).toBe("/?p=123");
    expect(normalizePostSlug("//blog.example/a/")).toBe("/a");
    expect(normalizePostSlug("custom-slug")).toBe("custom-slug");
    expect(normalizePostSlug("https://blog.example/posts/hello/", "raw")).toBe("https://blog.example/posts/hello/");
    expect(normalizePostSlug("")).toBe("");
  });
});

describe("字段映射与嵌套回复", () => {
  it("parseFieldMap 归一化目标别名并拒绝非法参数", () => {
    expect(parseFieldMap([
      "postSlug=custom.slug",
      "author=custom.name",
      "contentText=body",
      "pubDate=meta.time",
      "parentId=reply.to",
      "id=uid",
    ])).toEqual({
      slug: "custom.slug",
      author: "custom.name",
      content: "body",
      time: "meta.time",
      parent: "reply.to",
      sourceId: "uid",
    });
    expect(parseFieldMap({ author: "user.name" })).toEqual({ author: "user.name" });
    expect(() => parseFieldMap(["bogus=x"])).toThrow(/未知的 --map 目标/);
    expect(() => parseFieldMap(["author"])).toThrow(/目标=源字段路径/);
    expect(() => parseFieldMap(["author="])).toThrow(/目标=源字段路径/);
  });

  it("--map 支持点路径与数组下标", () => {
    const records = [
      {
        _id: "m1",
        meta: { links: [{ path: "/posts/arr/" }], email: "arr@example.com" },
        user: { name: "Arr" },
        payload: { blocks: [{ text: "hello" }] },
        ts: 1700000000000,
      },
    ];
    const map = parseFieldMap([
      "slug=meta.links[0].path",
      "author=user.name",
      "email=meta.email",
      "content=payload.blocks[0].text",
      "time=ts",
    ]);
    const conversion = convertComments(JSON.stringify(records), { source: "twikoo", map });
    expect(conversion.errors).toHaveLength(0);
    expect(conversion.comments[0]).toMatchObject({
      postSlug: "/posts/arr",
      author: "Arr",
      email: "arr@example.com",
      contentText: "hello",
    });
  });

  it("嵌套 children 展平后继承父级 slug 与父评论引用", () => {
    const records = [
      {
        _id: "root",
        url: "/ignored",
        nick: "ignored",
        mail: "ignored@example.com",
        comment: "ignored",
        created: 1700000000000,
        custom: {
          slug: "/mapped/post",
          authorName: "Mapped",
          mail: "m@example.com",
          body: "parent",
          when: 1700000000000,
          state: "approved",
        },
        children: [
          {
            _id: "child",
            custom: {
              authorName: "Child",
              mail: "c@example.com",
              body: "child",
              when: 1700000001000,
              state: "pending",
            },
          },
        ],
      },
    ];
    const map = parseFieldMap([
      "slug=custom.slug",
      "author=custom.authorName",
      "email=custom.mail",
      "content=custom.body",
      "time=custom.when",
      "status=custom.state",
    ]);
    const conversion = convertComments(JSON.stringify(records), { source: "twikoo", map });
    expect(conversion.errors).toHaveLength(0);
    expect(conversion.comments).toHaveLength(2);
    expect(conversion.comments[0]).toMatchObject({
      sourceId: "root",
      postSlug: "/mapped/post",
      author: "Mapped",
      email: "m@example.com",
      contentText: "parent",
      status: "approved",
    });
    expect(conversion.comments[1]).toMatchObject({
      sourceId: "child",
      postSlug: "/mapped/post",
      author: "Child",
      email: "c@example.com",
      contentText: "child",
      status: "pending",
      parentSourceId: "root",
    });
    const prepared = prepareComments(conversion);
    expect(prepared.comments[1].clientKey).toBe("child");
    expect(prepared.comments[1].parentKey).toBe("root");
  });
});

const BASE_TIME = Date.parse("2024-01-01T00:00:00.000Z");
const DEDUPE_RECORDS = [
  { _id: "s1", url: "/posts/a", nick: "A", mail: "a@x.com", comment: "root", created: BASE_TIME, isSpam: false },
  { _id: "s2", url: "/posts/a", nick: "B", mail: "b@x.com", comment: "reply", created: BASE_TIME + 86400000, pid: "s1", isSpam: false },
  { _id: "s3", url: "/posts/a", nick: "B", mail: "b@x.com", comment: "reply", created: BASE_TIME + 86400000, pid: "s1", isSpam: false },
  { _id: "s4", url: "/posts/a", nick: "D", mail: "d@x.com", comment: "reply2", created: BASE_TIME + 2 * 86400000, pid: "s3", isSpam: false },
  { _id: "s5", url: "/posts/a", nick: "E", mail: "e@x.com", comment: "orphan", created: BASE_TIME + 3 * 86400000, pid: "missing", isSpam: false },
  { _id: "s6", url: "/posts/a", nick: "F", mail: "f@x.com", comment: "self", created: BASE_TIME + 4 * 86400000, pid: "s6", isSpam: false },
];
const EXISTING_ROOT = {
  id: 10,
  postSlug: "/posts/a",
  email: "a@x.com",
  contentText: "root",
  pubDate: new Date(BASE_TIME).toISOString(),
};

describe("去重签名与父评论目标 ID 规划", () => {
  it("commentSignature 归一化邮箱、正文空白、slug 与时间", () => {
    const a = {
      postSlug: "/posts/x/",
      email: "User@Example.com",
      contentText: "Hello   world",
      pubDate: "2024-01-01T00:00:00.000Z",
    };
    const b = {
      postSlug: "/posts/x",
      email: "user@example.com",
      contentText: ["Hello", "world"].join(String.fromCharCode(10)),
      timeMs: Date.parse("2024-01-01T00:00:00.000Z"),
    };
    expect(commentSignature(a)).toBe(commentSignature(b));
    expect(commentSignature({ ...a, email: "other@example.com" })).not.toBe(commentSignature(b));
    expect(commentSignature({ ...a, contentText: "Hello world!" })).not.toBe(commentSignature(b));
    expect(commentSignature({ ...a, postSlug: "/posts/y" })).not.toBe(commentSignature(b));
    expect(commentSignature({ ...a, pubDate: "2024-01-01T00:00:01.000Z" })).not.toBe(commentSignature(b));
  });

  it("parseExistingCommentsText 支持数组与 data.comments 包装", () => {
    const item = {
      id: 7,
      postSlug: "/posts/a/",
      email: "a@x.com",
      contentText: " root ",
      pubDate: "2024-01-01T00:00:00Z",
    };
    const direct = parseExistingCommentsText(JSON.stringify([item]));
    const wrapped = parseExistingCommentsText(JSON.stringify({ data: { comments: [item] } }));
    expect(direct).toHaveLength(1);
    expect(direct[0]).toMatchObject({ id: 7, postSlug: "/posts/a", contentText: "root" });
    expect(wrapped).toHaveLength(1);
    expect(() => parseExistingCommentsText(JSON.stringify({ data: { comments: [{ postSlug: "/x" }] } }))).toThrow(/缺少或无效字段/);
  });

  it("--skip-duplicates 同时跳过已有与文件内重复，并传递父评论临时 key / 已有 parentId", () => {
    const conversion = convertComments(JSON.stringify(DEDUPE_RECORDS), {});
    const prepared = prepareComments(conversion, { existingComments: [EXISTING_ROOT], skipDuplicates: true });
    expect(prepared.stats).toMatchObject({
      total: 6,
      valid: 6,
      failed: 0,
      skipped: 0,
      duplicates: 2,
      duplicatesExisting: 1,
      duplicatesInFile: 1,
      ready: 4,
    });
    expect(prepared.items.map((item: any) => [item.sourceId, item.clientKey])).toEqual([
      ["s2", "s2"],
      ["s4", "s4"],
      ["s5", "s5"],
      ["s6", "s6"],
    ]);
    expect(prepared.comments.map((item: any) => item.author)).toEqual(["B", "D", "E", "F"]);
    expect(prepared.comments[0].clientKey).toBe("s2");
    expect(prepared.comments[0].parentKey).toBeUndefined();
    expect(prepared.comments[0].parentId).toBe(10);
    expect(prepared.comments[1].clientKey).toBe("s4");
    expect(prepared.comments[1].parentKey).toBe("s2");
    expect(prepared.comments[1].parentId).toBeUndefined();
    expect(prepared.comments[2].parentKey).toBeUndefined();
    expect(prepared.comments[2].parentId).toBeUndefined();
    expect(prepared.comments[3].parentKey).toBeUndefined();
    expect(prepared.comments[3].parentId).toBeUndefined();
    expect(prepared.warnings).toHaveLength(2);
    expect(prepared.duplicates.map((item: any) => item.reason).sort()).toEqual(["existing", "in-file"]);
  });

  it("不跳过重复时用临时 key 表达父子关系（不预测目标库 ID）", () => {
    const conversion = convertComments(JSON.stringify(DEDUPE_RECORDS), {});
    const prepared = prepareComments(conversion, { existingComments: [EXISTING_ROOT], skipDuplicates: false });
    expect(prepared.stats).toMatchObject({ duplicates: 0, duplicatesExisting: 0, duplicatesInFile: 0, ready: 6 });
    expect(prepared.items.map((item: any) => item.clientKey)).toEqual(["s1", "s2", "s3", "s4", "s5", "s6"]);
    expect(prepared.comments[0].parentKey).toBeUndefined();
    expect(prepared.comments[1].parentKey).toBe("s1");
    expect(prepared.comments[2].parentKey).toBe("s1");
    expect(prepared.comments[3].parentKey).toBe("s3");
    expect(prepared.comments[4].parentKey).toBeUndefined();
    expect(prepared.comments[5].parentKey).toBeUndefined();
    expect(prepared.items.every((item: any) => item.targetId === undefined)).toBe(true);
  });

  it("源 ID 缺失或重复时生成稳定唯一的 clientKey", () => {
    const records = [
      { url: "/posts/k", nick: "A", mail: "a@x.com", comment: "root", created: BASE_TIME + 1 },
      { url: "/posts/k", nick: "B", mail: "b@x.com", comment: "dup-id-1", created: BASE_TIME + 2, id: "same" },
      { url: "/posts/k", nick: "C", mail: "c@x.com", comment: "dup-id-2", created: BASE_TIME + 3, id: "same" },
      { url: "/posts/k", nick: "D", mail: "d@x.com", comment: "child", created: BASE_TIME + 4, pid: "same" },
    ];
    const conversion = convertComments(JSON.stringify(records), { source: "twikoo" });
    const prepared = prepareComments(conversion);
    const keys = prepared.comments.map((item: any) => item.clientKey);
    expect(keys).toHaveLength(4);
    expect(new Set(keys).size).toBe(4);
    expect(keys[0]).toBe("comment-1");
    expect(keys[1]).toBe("same");
    expect(keys[2]).toBe("same#2");
    expect(prepared.comments[3].parentKey).toBe("same");
    expect(prepared.warnings.some((item: any) => item.message.includes("源 ID 重复出现"))).toBe(true);
  });
});

describe("CLI 参数解析与集成（注入依赖，不访问网络与真实文件）", () => {
  it("parseCliArgs 解析全部选项与重复 --map", () => {
    const parsed = parseCliArgs([
      "input.json",
      "--dry-run",
      "--skip-duplicates",
      "--map", "author=user.nick",
      "--map=contentText=payload.blocks[0].text",
      "--source", "wp",
      "--out", "momo.json",
      "--content-format", "markdown",
      "--slug-mode", "raw",
      "--preview", "3",
      "--fallback-email", "fallback@example.com",
      "--fallback-author", "匿名",
      "--token", "t",
    ]);
    expect(parsed).toMatchObject({
      input: "input.json",
      source: "wordpress",
      out: "momo.json",
      dryRun: true,
      skipDuplicates: true,
      contentFormat: "md",
      slugMode: "raw",
      preview: 3,
      fallbackEmail: "fallback@example.com",
      fallbackAuthor: "匿名",
      token: "t",
    });
    expect(parsed.map).toEqual({ author: "user.nick", content: "payload.blocks[0].text" });
    expect(parseCliArgs(["--help"]).help).toBe(true);
  });

  it("parseCliArgs 对非法参数给出明确错误", () => {
    expect(() => parseCliArgs(["a.json", "--map"])).toThrow(/需要一个值/);
    expect(() => parseCliArgs(["a.json", "--map", "bogus=x"])).toThrow(/未知的 --map 目标/);
    expect(() => parseCliArgs(["a.json", "--url", "ftp://example.test"])).toThrow(/http/);
    expect(() => parseCliArgs(["a.json", "--existing-export", "e.json", "--url", "http://example.test"])).toThrow(/不能同时使用/);
    expect(() => parseCliArgs(["a.json", "--preview", "-1"])).toThrow(/非负整数/);
    expect(() => parseCliArgs(["a.json", "--unknown"])).toThrow(/未知参数/);
    expect(() => parseCliArgs(["a.json", "b.json"])).toThrow(/只能指定一个输入文件/);
    expect(() => parseCliArgs(["a.json", "--dry-run=1"])).toThrow(/不接受值/);
  });

  it("--help 输出用法并以 0 退出", async () => {
    const io = capture();
    const code = await runMigrationCli(["--help"], {
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
    });
    expect(code).toBe(EXIT_OK);
    expect(io.out()).toContain("用法：");
    expect(io.out()).toContain("--dry-run");
    expect(io.err()).toBe("");
  });

  it("--dry-run 只预览，不写文件也不发请求", async () => {
    const io = capture();
    let fetchCalled = false;
    let writeCalled = false;
    const code = await runMigrationCli(["--dry-run", "twikoo.json"], {
      env: {},
      readTextFile: async (filePath: string) => {
        expect(filePath).toBe("twikoo.json");
        return JSON.stringify(TWIKOO);
      },
      writeTextFile: async () => { writeCalled = true; },
      fetchImpl: async () => { fetchCalled = true; throw new Error("should not fetch"); },
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
    });
    expect(code).toBe(EXIT_OK);
    expect(io.out()).toContain("来源：twikoo（自动识别）");
    expect(io.out()).toContain("预览（前 2 条，共 2 条）");
    expect(io.out()).toContain("clientKey");
    expect(io.out()).toContain("parentKey");
    expect(io.out()).toContain("不再预测目标库 ID");
    expect(io.out()).toContain("dry-run：仅预览，未写入文件也未发送导入请求");
    expect(fetchCalled).toBe(false);
    expect(writeCalled).toBe(false);
  });

  it("--out 导出 Momo comments JSON，并按已有评论去重", async () => {
    const io = capture();
    let written: { path: string; content: string } | undefined;
    const existingExport = JSON.stringify({
      data: {
        comments: [{
          id: 5,
          postSlug: "/posts/a",
          email: "a@x.com",
          contentText: "root",
          pubDate: new Date(1700000000000).toISOString(),
        }],
      },
    });
    const code = await runMigrationCli([
      "twikoo.json",
      "--out", "out.json",
      "--existing-export", "existing.json",
      "--skip-duplicates",
    ], {
      env: {},
      readTextFile: async (filePath: string) => {
        if (filePath === "twikoo.json") return JSON.stringify(TWIKOO);
        if (filePath === "existing.json") return existingExport;
        throw Object.assign(new Error("missing"), { code: "ENOENT" });
      },
      writeTextFile: async (filePath: string, content: string) => { written = { path: filePath, content }; },
      fetchImpl: async () => { throw new Error("should not fetch"); },
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
      now: () => new Date("2024-06-01T00:00:00.000Z"),
    });
    expect(code).toBe(EXIT_OK);
    expect(written?.path).toBe("out.json");
    const payload = JSON.parse(written!.content);
    expect(payload).toMatchObject({
      type: "comments",
      source: "twikoo",
      exportedAt: "2024-06-01T00:00:00.000Z",
      total: 1,
    });
    expect(payload.comments).toHaveLength(1);
    expect(payload.comments[0]).toMatchObject({ author: "乙", clientKey: "t2", parentId: 5 });
    expect(io.out()).toContain("重复跳过：1 条");
    expect(io.out()).toContain("已写入 1 条评论到 out.json");
  });

  it("--url 直连导入：先读取已有评论再 POST，且不输出 token", async () => {
    const io = capture();
    const calls: any[] = [];
    const fetchImpl = async (url: string, init: any) => {
      calls.push({ url, method: init.method, auth: init.headers.Authorization, body: init.body });
      if (init.method === "GET") return fakeResponse(200, { code: 200, data: { comments: [] } });
      return fakeResponse(200, { code: 200, message: "导入完成", data: { imported: 2, idMap: { t1: 1, t2: 2 } } });
    };
    const code = await runMigrationCli([
      "twikoo.json",
      "--url", "http://example.test/",
      "--token", "secret-token-123",
    ], {
      env: {},
      readTextFile: async () => JSON.stringify(TWIKOO),
      fetchImpl,
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
    });
    expect(code).toBe(EXIT_OK);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe("http://example.test/admin/data/export/comments");
    expect(calls[0].method).toBe("GET");
    expect(calls[0].auth).toBe("Bearer secret-token-123");
    expect(calls[1].url).toBe("http://example.test/admin/data/import/comments");
    expect(calls[1].method).toBe("POST");
    expect(calls[1].auth).toBe("Bearer secret-token-123");
    const body = JSON.parse(calls[1].body);
    expect(body.comments).toHaveLength(2);
    expect(body.comments[0].clientKey).toBe("t1");
    expect(body.comments[1].clientKey).toBe("t2");
    expect(body.comments[1].parentKey).toBe("t1");
    expect(body.comments[1].parentId).toBeUndefined();
    expect(io.out()).toContain("服务端导入完成：成功 2 条");
    expect(io.err()).toBe("");
    expect(io.out() + io.err()).not.toContain("secret-token-123");
  });

  it("服务端部分失败时返回 2 并映射到源记录，失败明细可读", async () => {
    const io = capture();
    const fetchImpl = async (_url: string, init: any) => {
      if (init.method === "GET") return fakeResponse(200, { code: 200, data: { comments: [] } });
      return fakeResponse(200, { code: 200, data: { imported: 1, errors: ["第 2 条缺少 author"], idMap: { t1: 1 } } });
    };
    const code = await runMigrationCli([
      "twikoo.json",
      "--url", "http://example.test",
    ], {
      env: { MOMO_TOKEN: "secret-token-123" },
      readTextFile: async () => JSON.stringify(TWIKOO),
      fetchImpl,
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
    });
    expect(code).toBe(EXIT_PARTIAL);
    expect(io.err()).toContain("服务端失败明细");
    expect(io.err()).toContain("源记录第 2 条（源 ID t2）");
    expect(io.err()).toContain("失败条目及其依赖的子评论未导入");
    expect(io.err()).not.toContain("idMap 缺少");
    expect(io.out() + io.err()).not.toContain("secret-token-123");
  });

  it("--url 读取响应 idMap，缺少临时 key 时给出提示", async () => {
    const io = capture();
    const fetchImpl = async (_url: string, init: any) => {
      if (init.method === "GET") return fakeResponse(200, { code: 200, data: { comments: [] } });
      return fakeResponse(200, { code: 200, data: { imported: 2, idMap: { t1: 1 } } });
    };
    const code = await runMigrationCli([
      "twikoo.json",
      "--url", "http://example.test",
      "--token", "secret-token-123",
    ], {
      env: {},
      readTextFile: async () => JSON.stringify(TWIKOO),
      fetchImpl,
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
    });
    expect(code).toBe(EXIT_OK);
    expect(io.err()).toContain("服务端响应 idMap 缺少 1 个临时 key（t2）");
    expect(io.out() + io.err()).not.toContain("secret-token-123");
  });

  it("401 与网络异常错误可读且不泄漏 token", async () => {
    const io = capture();
    const fetch401 = async () => fakeResponse(401, { code: 401, message: "Invalid token" });
    let code = await runMigrationCli([
      "twikoo.json",
      "--url", "http://example.test",
      "--token", "secret-token-123",
      "--dry-run",
    ], {
      env: {},
      readTextFile: async () => JSON.stringify(TWIKOO),
      fetchImpl: fetch401,
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
    });
    expect(code).toBe(EXIT_ERROR);
    expect(io.err()).toContain("HTTP 401");
    expect(io.err()).toContain("Invalid token");
    expect(io.err()).not.toContain("secret-token-123");

    const io2 = capture();
    const fetchThrow = async () => { throw new Error("network broke secret-token-123"); };
    code = await runMigrationCli([
      "twikoo.json",
      "--url", "http://example.test",
      "--token", "secret-token-123",
    ], {
      env: {},
      readTextFile: async () => JSON.stringify(TWIKOO),
      fetchImpl: fetchThrow,
      stdout: (text: string) => io2.stdout.push(text),
      stderr: (text: string) => io2.stderr.push(text),
    });
    expect(code).toBe(EXIT_ERROR);
    expect(io2.err()).toContain("请求失败");
    expect(io2.err()).toContain("***");
    expect(io2.err()).not.toContain("secret-token-123");
  });

  it("读文件/写文件失败与未指定输出方式给出可读错误", async () => {
    const io = capture();
    let code = await runMigrationCli(["missing.json", "--dry-run"], {
      env: {},
      readTextFile: async () => { throw Object.assign(new Error("missing"), { code: "ENOENT" }); },
      stdout: (text: string) => io.stdout.push(text),
      stderr: (text: string) => io.stderr.push(text),
    });
    expect(code).toBe(EXIT_ERROR);
    expect(io.err()).toContain("文件不存在（ENOENT）");

    const io2 = capture();
    let readCalled = false;
    code = await runMigrationCli(["twikoo.json"], {
      env: {},
      readTextFile: async () => { readCalled = true; return JSON.stringify(TWIKOO); },
      stdout: (text: string) => io2.stdout.push(text),
      stderr: (text: string) => io2.stderr.push(text),
    });
    expect(code).toBe(EXIT_ERROR);
    expect(io2.err()).toContain("未指定输出方式");
    expect(readCalled).toBe(false);

    const io3 = capture();
    code = await runMigrationCli(["twikoo.json", "--url", "http://example.test"], {
      env: {},
      readTextFile: async () => JSON.stringify(TWIKOO),
      stdout: (text: string) => io3.stdout.push(text),
      stderr: (text: string) => io3.stderr.push(text),
    });
    expect(code).toBe(EXIT_ERROR);
    expect(io3.err()).toContain("缺少管理员 token");

    const io4 = capture();
    code = await runMigrationCli(["twikoo.json", "--out", "out.json"], {
      env: {},
      readTextFile: async () => JSON.stringify(TWIKOO),
      writeTextFile: async () => { throw Object.assign(new Error("denied"), { code: "EACCES" }); },
      stdout: (text: string) => io4.stdout.push(text),
      stderr: (text: string) => io4.stderr.push(text),
    });
    expect(code).toBe(EXIT_ERROR);
    expect(io4.err()).toContain("无法写入输出文件 out.json");
    expect(io4.err()).toContain("没有访问权限");
  });

  it("importCommentsToServer 抛出的错误同样脱敏 token", async () => {
    let message = "";
    try {
      await importCommentsToServer({
        baseUrl: "http://example.test",
        token: "secret-token-123",
        comments: [],
        fetchImpl: async () => fakeResponse(401, { code: 401, message: "Invalid token" }),
      });
    } catch (error: any) {
      message = error.message;
    }
    expect(message).toContain("HTTP 401");
    expect(message).not.toContain("secret-token-123");
  });
});
