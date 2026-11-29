# 源码同步记录

- 网站：秘典工坊 · 西幻排版（塔泽里亚大陆）
- 类型：独立网页应用，TypeScript / React；包含正文排版、人物与生物资料、长图导出。
- 本次同步：Sites 第24版。
- 原始源码提交：`a6afdc91ade71b6a25cbb127f9560610c00ffc79`。
- 保留 GitHub 原有 Pages 工作流、静态入口、相对资源路径，以及全部原图、字体和授权说明。

本次更新：背景每张纸页只绘制一组，连续长图也只绘制一组；提供 HSL 调色与18种预设色；预览仅绘制当前页并复用文字布局和纸张纹理，高清输出仍在导出时生成。资料栏目、正文编辑器和长图编码器分块加载。第23版的15张无损纹样蒙版、按需加载与重试继续保留。详见 PERFORMANCE.md。

## 本地运行与静态构建

使用 Node.js >=22.13.0 和项目声明的 pnpm 11.25.0。

```sh
pnpm install --frozen-lockfile
pnpm build:pages
```

静态构建输出为 `out/`，main 更新后由原有 GitHub Pages 工作流部署。Sites Worker 构建入口与 `.openai/hosting.json` 同时保留。

验证：41项测试、TypeScript、Worker 构建、Pages 构建通过。浏览器验证了 HSL／克莱因蓝、多页翻页、1520×2150分页PNG及1520×12702连续长图；后者背景仅一组。未进行大陆各运营商与真实手机设备的网络速度测量。

## 2026-11-29 · 假面（Sites 第29版）

Sites source: `b24ad7d0c770326089985caffd542d81411296a3`.

同步假面完整源码、D1 迁移、主题固定假面、全屏、艾特、引用、主题隐藏/删除恢复及管理员后台。Log 仅限后台导出，提供时间和群内 ID 显示选项，默认显示时间、仅匿名。运行时成员资料、聊天记录、管理员邮箱配置和凭证不在仓库中。

保留原有 Pages workflow、静态入口、build:pages 命令及相对资源路径修复。Pages 提供排版工坊；“假面”导航打开 Sites 实时后台。实时 API 需要 Worker 与 D1，静态 Pages 本身不运行这些 API。

验证：Sites 和合并后的 GitHub 源码各 51 项测试通过、TypeScript、Worker 及 Pages 构建通过。

