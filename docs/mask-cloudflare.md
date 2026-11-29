# 假面：Cloudflare Worker + D1 部署

“假面”独立运行在 Cloudflare Worker，公开地址保持为
`https://mask.tazeliyawiki.com/mask`。主站仍由 GitHub Pages 发布，不需要迁移。

## 首次部署与域名切换

1. 在 Cloudflare 创建一个名为 `tazeliya-mask` 的 D1 数据库。
2. 记录数据库 ID，并在构建环境设置 `CLOUDFLARE_D1_DATABASE_ID`。
3. 按顺序把 `drizzle/` 中的 SQL 应用到新 D1。导入旧站的 `mask_*` 表并核对行数。通过私有环境传输数据，保留旧库作为回滚来源。
4. 首次部署使用 `workers.dev` 地址。部署后在 Cloudflare 为 Worker 设置两个 Secret。
   - `MASK_ADMIN_PASSWORD` 至少 12 位，建议由密码管理器生成 20 位以上的口令。
   - `MASK_ADMIN_SECRET` 使用至少 32 位的独立随机值。
5. 在 `workers.dev` 地址验证 `/mask`、管理员登录以及 D1 读写。切换前核对旧站是否有新增记录，并同步最新数据。
6. 在 Cloudflare 中确认 `tazeliyawiki.com` 区域可以绑定 Worker 自定义域名，记录 `mask` 的现有 DNS 值用于回滚。现有 CNAME 若与自定义域名冲突，在切换窗口内处理该条记录。
7. 将 `CLOUDFLARE_MASK_ATTACH_DOMAIN` 设为 `true`，重新构建并部署。部署会绑定 `mask.tazeliyawiki.com` 并关闭临时地址。验证正式地址的页面、发言和大陆网络访问后，再停用旧站绑定。

示例命令（不要把真实 Secret 写入仓库或命令历史）：

```bash
export CLOUDFLARE_D1_DATABASE_ID='替换为数据库 UUID'
CLOUDFLARE_MASK_ATTACH_DOMAIN=false pnpm build
pnpm exec wrangler d1 execute DB --remote --config dist/server/wrangler.json --file drizzle/0000_real_surge.sql
pnpm exec wrangler d1 execute DB --remote --config dist/server/wrangler.json --file drizzle/0001_wandering_drax.sql
pnpm exec wrangler d1 execute DB --remote --config dist/server/wrangler.json --file drizzle/0002_young_spirit.sql
pnpm exec wrangler deploy --config dist/server/wrangler.json
pnpm exec wrangler secret put MASK_ADMIN_PASSWORD --config dist/server/wrangler.json
pnpm exec wrangler secret put MASK_ADMIN_SECRET --config dist/server/wrangler.json
```

使用 GitHub Actions 时，将 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 存入仓库的 Actions Secrets，数据库 UUID 存入 Actions Variables 的 `CLOUDFLARE_D1_DATABASE_ID`。完成首次上线验证后，将 `CLOUDFLARE_MASK_ATTACH_DOMAIN=true` 存入 Actions Variables，再运行部署工作流。正式切换后的后续部署沿用这个变量。

## 请求额度优化

- 打开对话时约每 2 秒同步。
- 连续没有新消息时，自动降到 5、10、20 秒。
- 页面进入后台后暂停请求，回到前台立即同步。
- 房间与审核列表从 15 秒逐步降到 30、60 秒，有变化时恢复快速检查。

消息长度不会直接增加 Worker 请求次数；每次发送是一条写请求。长消息会增加少量网络流量
和 D1 存储，但免费额度的主要压力来自请求次数与读取行数，因此自适应同步比限制字符更有效。
