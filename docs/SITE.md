# 网站构建与部署 / Site build & deploy

在线地址：<https://lg-leo.github.io/IGCSE-Biology_CUP_CAIE-Note/>

本目录的 42 个 `IG_*.md` 是唯一内容源。网站由 `tools/build_site.mjs` 从这些文件生成，
**不手工编辑任何 `.html`**——改内容只改 md，重新构建即可。

## 目录职责

| 路径 | 作用 |
|---|---|
| `tools/build_site.mjs` | 构建脚本：md → 静态站（唯一生成入口） |
| `tools/vendor/marked.min.js` | 随仓库分发的 GFM 解析器（MIT，v14.1.3），让构建**零依赖** |
| `tools/check_site.mjs` | 产物校验：链接/锚点、中英对等、类覆盖率、search.json 一致性 |
| `web/template.html` | 页面骨架（占位符 `{{X}}` 由构建脚本填充） |
| `web/assets/style.css` | 全站样式（明暗双主题、三栏布局、打印样式） |
| `web/assets/app.js` | 主题切换、移动端抽屉、全文搜索、本页目录高亮、阅读进度 |
| `web/data/topics.json` | 21 个 Topic 的清单：编号、中英标题、文件名、官方小节号 |
| `web/assets/img/` | 从正文外链本地化下来的插图（T6 叶片横切面、T7 消化道） |
| `_site/`、`.site-build/` | 构建暂存目录（已 gitignore，不提交） |
| `index.html`、`t01-cn.html`…、`assets/`、`search.json` | **站点产物，待在仓库根目录**（GitHub Pages 走 main / root）；由 `--publish` 生成，禁止手改 |
| `_config.yml` | Jekyll 配置：排除 `tools/ web/ old/` 等源码目录 |

## 本地构建

```bash
node tools/build_site.mjs                 # 输出到 ./_site（预览用）
node tools/build_site.mjs --out /tmp/site # 输出到别处
node tools/build_site.mjs --strict        # 有 warning 即失败（CI 用）
node tools/build_site.mjs --publish       # 构建到 .site-build，再同步到仓库根目录（发布用）
node tools/check_site.mjs --dir _site     # 校验产物，有 ERROR 则退出码 1
```

不需要 `npm install`，不需要联网。Node ≥ 18。

## 部署方式（当前：分支发布，不需要改任何仓库设置）

GitHub Pages 设置为 **Deploy from a branch → `main` / `(root)`**，用的是内置 Jekyll。

- 根目录的 `index.html` 会**盖过** `README.md` 成为站点首页 —— 首页即 21 个 Topic 的直达目录，
  不再是 README 的单页渲染。`index-en.html` 是英文版首页。
- 站点文件由 `node tools/build_site.mjs --publish` 写入仓库根目录：
  `index.html` / `t01-cn.html … t21-en.html` / `about.html` / `syllabus.html` / `404.html` /
  `search.json` / `assets/`。**这些是产物，改内容请改 `IG_*.md` 后重建，不要手改。**
- `.github/workflows/rebuild-site.yml` 会在内容或构建脚本变更时自动执行
  `build --strict → check_site → --publish → 自动提交`，因此正常情况你**不需要**手动重建。
- 根目录**不放** `.nojekyll`：Jekyll 保持开启，旧的 `IG_Topic1_CN.html` 一类链接不会失效。
- `.site-build/` 是暂存目录，`rm` 掉后重建即可，不提交。

## 构建期硬约束（故意的，别绕过）

- **零外部请求**：正文里指向 `github.com/user-attachments/` 的图片由 `IMG_MAP` 重写为本地
  `assets/img/…`；允许的唯一外链是 `<a>` 指向 GitHub / CC / 剑桥官网。
  新增外链图片会在构建时产生 warning。
- **全站相对路径**：不使用 `/` 开头的绝对路径，因此无论部署在
  `lg-leo.github.io/IGCSE-Biology_CUP_CAIE-Note/` 还是自定义域名都能跑。
- **编号断言**：每个 Topic 页面的 H2 编号必须与 `tools/syllabus_structure.json` 的
  61 个官方小节逐一吻合，否则构建报 `H2 与考纲小节不一致`。这条保证"站点结构 = 考纲结构"，
  与 `docs/ALIGN_SPEC.md` 的要求一致。
- **中英对等**：`check_site.mjs` 比对同号中英页面的 H3+H4 数量，不等即报。

## 加内容时要知道的

- 新增小节直接写 `## N.x …`，锚点 id 由编号自动生成（`## 8.4.4` → `#s8-4-4`），不用手工加锚。
- `（Supplement）` / `（Core）` / `（超纲拓展）` 会被渲染成徽章；其他写法（`（补充内容）`、
  `(Extended)` 等）是 `docs/ALIGN_SPEC.md` §5.3 禁止的，校验会报错。
- 以 `>` 开头的引用块会自动按关键词（陷阱/Paper/编号对照…）着色为不同类型的 callout。
- 文件改名必须同步 `web/data/topics.json`，否则构建直接失败（读不到文件）。

## 已知局限

- `about.html` 由 `README.md` 生成，语言标记固定为中文页（内容本身中英混排）。
- 搜索是客户端 substring 匹配：中文不分词、按子串命中；英文按空白分词。索引 `search.json`
  约 940KB，首次聚焦搜索框时才加载。
- PDF 附件 `697203-2026-2028-syllabus.pdf` 未纳入站点。
- 站点 URL 直接挂在仓库根路径下（`…/IGCSE-Biology_CUP_CAIE-Note/t01-cn.html`），
  没有子目录前缀；若日后改用 Actions 发布，可把产物放到独立目录、URL 保持不变。
