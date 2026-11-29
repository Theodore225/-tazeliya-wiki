# 假面：Cloudflare Worker + D1 部署

“假面”独立运行在 Cloudflare Worker，公开地址保持为
`https://mask.tazeliyawiki.com/mask`。主站仍由 GitHub Pages 发布，不需要迁移。

## 一次性准备

1. 在 Cloudflare 创建一个名为 `tazeliya-mask` 的 D1 数据库。
2. 记录数据库 ID，并在构建环境设置 `CLOUDFLARE_D1_DATABASE_ID`。
3. 第一次部署前，按顺序把 `drizzle/` 中的 SQL 应用到新 D1。
4. 把旧站的六张 `mask_*` 表迁移到新 D1。迁移后核对每张表的行数。
5. 为 Worker 设置两个 Secret：
   - `MASK_ADMIN_PASSWORD`：至少 12 位，建议使用密码管理器生成 20 位以上口令。
   - `MASK_ADMIN_SECRET`：至少 32 位的独立随机值，不能与管理员口令相同。
6. 构建并部署。设置了 `CLOUDFLARE_D1_DATABASE_ID` 时，构建产物会使用
   Worker 名称 `tazeliya-mask`，并声明 `mask.tazeliyawiki.com` 自定义域名。

示例命令（不要把真实 Secret 写入仓库或命令历史）：

```bash
CLOUDFLARE_D1_DATABASE_ID=<database-id> pnpm build
pnpm exec wrangler d1 execute DB --remote --config dist/server/wrangler.json --file drizzle/0000_real_surge.sql
pnpm exec wrangler d1 execute DB --remote --config dist/server/wrangler.json --file drizzle/0001_wandering_drax.sql
pnpm exec wrangler d1 execute DB --remote --config dist/server/wrangler.json --file drizzle/0002_young_spirit.sql
pnpm exec wrangler deploy --config dist/server/wrangler.json
pnpm exec wrangler secret put MASK_ADMIN_PASSWORD --config dist/server/wrangler.json
pnpm exec wrangler secret put MASK_ADMIN_SECRET --config dist/server/wrangler.json
```

迁移与验证完成前，不要删除 ChatGPT Sites 中的旧数据库。切换自定义域名后，先验证
成员申请、后台审核、主题、发言、引用、导出和移动网络访问，再停用旧站绑定。

## 请求额度优化

- 打开对话时约每 2 秒同步。
- 连续没有新消息时，自动降到 5、10、20 秒。
- 页面进入后台后暂停请求，回到前台立即同步。
- 房间与审核列表从 15 秒逐步降到 30、60 秒，有变化时恢复快速检查。

消息长度不会直接增加 Worker 请求次数；每次发送是一条写请求。长消息会增加少量网络流量
和 D1 存储，但免费额度的主要压力来自请求次数与读取行数，因此自适应同步比限制字符更有效。
