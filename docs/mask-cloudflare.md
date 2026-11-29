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
6. 在 Cloudflare 中确认 `tazeliyawiki.com` 区域可以绑定 Worker 自定义域名。GitHub 工作流首次切换时使用该区域的 **Zone Read** 和 **DNS Write** 权限，精确匹配 `mask.tazeliyawiki.com` 指向旧平台的 CNAME。若绑定失败，工作流检查最终状态并在原记录已移除时恢复它。
7. 将 `CLOUDFLARE_MASK_ATTACH_DOMAIN` 设为 `true`，重新构建并部署。部署会绑定 `mask.tazeliyawiki.com` 并关闭临时地址。验证正式地址的页面、发言和大陆网络访问后，再停用旧站绑定。

示例命令（不要把真实 Secret 写入仓库或命令历史）：

```bash
export CLOUDFLARE_D1_DATABASE_ID='替换为数据库 UUID'
CLOUDFLARE_MASK_ATTACH_DOMAIN=false pnpm build
pnpm exec wrangler d1 migrations apply DB --remote --config dist/server/wrangler.json
pnpm exec wrangler deploy --config dist/server/wrangler.json
pnpm exec wrangler secret put MASK_ADMIN_PASSWORD --config dist/server/wrangler.json
pnpm exec wrangler secret put MASK_ADMIN_SECRET --config dist/server/wrangler.json
```

使用 GitHub Actions 时，将 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 存入仓库的 Actions Secrets，然后运行 **Deploy Mask Worker**。工作流会创建或复用 `tazeliya-mask` 数据库并应用结构迁移。已有数据库可在 Actions Variables 中设置 `CLOUDFLARE_D1_DATABASE_ID` 以核对目标。旧站数据的导入是单独的步骤。完成首次上线验证后，将 `CLOUDFLARE_MASK_ATTACH_DOMAIN=true` 存入 Actions Variables，再运行部署工作流。正式切换后的后续部署沿用这个变量。

首次启动可以将自选的 `MASK_ADMIN_PASSWORD` 存入 Actions Secrets。工作流会将其写入新 Worker，并生成独立的会话签名密钥。首次切换也可以在运行工作流时启用 `attach_domain`。切换之前，工作流会核对 Worker 的管理员密码和签名密钥是否已经配置。

### 通过 GitHub Actions 授权导入私有数据

首次预部署完成后，生成一对临时 RSA 密钥，私钥与 SQL 文件保存在私有环境中。运行 **Import Mask D1 data** 的 `prepare` 操作，传入 SQL 的 MD5 和 Base64 编码的 PEM 公钥。工作流日志会返回 `MASK_D1_UPLOAD_TICKET`，只复制等号后的密文。将密文通过标准输入交给 `node scripts/mask-d1-upload.mjs <私钥文件> <SQL 文件>`。脚本会直接上传到 Cloudflare，并输出文件名和 MD5。把这两项填到工作流的 `apply` 操作，完成后核对行数。GitHub 工作流日志或工作项只使用加密上传凭证和文件元数据。

## 请求额度优化

- 打开对话时约每 2 秒同步。
- 连续没有新消息时，自动降到 5、10、20 秒。
- 页面进入后台后暂停请求，回到前台立即同步。
- 房间与审核列表从 15 秒逐步降到 30、60 秒，有变化时恢复快速检查。

消息长度不会直接增加 Worker 请求次数；每次发送是一条写请求。长消息会增加少量网络流量
和 D1 存储，但免费额度的主要压力来自请求次数与读取行数，因此自适应同步比限制字符更有效。
