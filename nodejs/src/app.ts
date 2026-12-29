import "dotenv/config";
import { serve } from "@hono/node-server";

import { createApp } from "./appFactory";
import LogService from "./utils/core/log";
import { initTrustProxy } from "./utils/security/ip";
import { pruneVerifyRecords } from "./orm/verifyRecordService";

const app = createApp();

const port = Number(process.env.PORT || 3000);

// 先把「是否信任代理头」的页面设置读入缓存，再开始监听，
// 避免最初的几个请求按默认值（不信任）处理
initTrustProxy()
  .catch((e) => LogService.error("读取 trust_proxy 设置失败", e))
  .finally(() => {
    // 启动时清一次过期的认证记录（后续由写入路径按小时惰性清理）
    pruneVerifyRecords().catch((e) => LogService.warn("清理认证记录失败", e));
    serve({ fetch: app.fetch, port });
    console.log(`Server running on http://localhost:${port}`);
  });
