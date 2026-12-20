# 网站构建与部署 / Site build & deploy

在线地址：<https://lg-leo.github.io/IGCSE-Biology_CUP_CAIE-Note/>

站点用 **MkDocs Material** 生成，与姊妹仓库 `IGCSE-PHYSICS-NOTE` 同一套做法。
根目录的 84 个 `IG_{sup,core}_*.md`（21 Topic × 中英 × 2 个版本）是唯一内容源，`docs/` 下的网页由脚本生成，**不要手改**。

## 目录职责

| 路径 | 作用 |
|---|---|
| `mkdocs.yml` | 站点配置：Material 主题、导航（`# >>> nav` 标记间自动生成）、搜索、hook |
| `tools/build_docs.py` | 唯一生成入口：把根目录笔记搬进 `docs/{cn,en}/topicN.md`（sup 完整版）与 `docs/{cn,en}/core/topicN.md`（Core 版），注入 front matter，重写首页与导航 |
| `tools/topics.json` | 21 个 Topic → 中英 × sup/core 四个文件名的映射（`cn`/`en` = sup，`core_cn`/`core_en` = core；文件名不规则，必须显式维护） |
| `tools/syllabus_structure.json` | 官方 61 个小节编号与标题，用于校验 |
| `hooks/hreflang.py` | 给中英同号同版本页面互发 `hreflang` 声明（`cn/topicN` ↔ `en/topicN`，`cn/core/topicN` ↔ `en/core/topicN`） |
| `overrides/main.html` | 在 `<head>` 补 keywords / og 标签 |
| `images/` | 笔记里的插图与 favicon（构建时复制到 `docs/assets/images/`） |
| `docs/index.md` | 首页（Hero → 版本选择卡 → 中英合并的 21 行 Topic 表 → 资料链接），由脚本生成 |
| `docs/stylesheets/extra.css` | 首页专用样式（`extra_css` 引入；全部用 Material CSS 变量，亮/暗色主题自适应） |
| `docs/cn/`、`docs/en/`（含 `core/` 子目录）、`docs/assets/` | 生成产物，已 gitignore |
| `site/` | `mkdocs build` 输出，已 gitignore |
| `docs/ALIGN_*.md` | 仓库维护文档，`exclude_docs` 排除，不会进入站点 |

## 本地构建

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python tools/build_docs.py          # 生成 docs/cn docs/en（含 core/）docs/index.md + 重写 nav
mkdocs build --strict               # 产出 site/
mkdocs serve                        # 本地预览 http://127.0.0.1:8000
```

`python tools/build_docs.py --check` 只做校验、不写文件。

## 部署

`.github/workflows/build-deploy.yml`：push 到 `main` → 装依赖 → `build_docs.py` →
`mkdocs build --strict` → `peaceiris/actions-gh-pages` 推到 **`gh-pages`** 分支
（`force_orphan`，不污染主分支历史）。

**GitHub Pages 设置为：Deploy from a branch → `gh-pages` / `(root)`。** 改一次即长期有效，
之后每次 push 自动重建。

## 构建期硬约束

- **编号即考纲**：`build_docs.py` 会逐文件比对 `## N.x` 与 `tools/syllabus_structure.json`
  的 61 个官方小节，缺/多都直接失败——保证站点结构等于考纲结构（见 `docs/ALIGN_SPEC.md`）。
- **`mkdocs build --strict`**：任何断链、缺文件、未纳入 nav 的页面都会让 CI 失败。
- **零外部资源**：正文里指向 `github.com/user-attachments/` 的两张图由 `IMG_MAP` 重写为
  本地 `assets/images/`；除 GitHub / CC 这类 `<a>` 外链外，页面不请求任何外部域名。
  Material 主题自带的字体走系统字体栈，不拉 Google Fonts。

## 已知局限

- 中英文正文里的 `（Supplement）` / `（Core）` / `（超纲拓展）` 是**纯文本标签**，
  Material 不会渲染成彩色徽章（上一版自建站点有，已随自建站点移除）。
  T2 中英两页用表格里的 ✅/❌ 列表示层级，没有括号标签。
- 搜索索引约 2.6MB（`site/search/search_index.json`），中文由 jieba 分词，首次搜索时加载。
- PDF 附件 `697203-2026-2028-syllabus.pdf` 未纳入站点。

## 导航与 URL 结构（2026-12 起：Core + Supplement 两个版本）

| 导航项 | 页面路径 | 线上 URL | 内容 |
|---|---|---|---|
| 中文笔记 → Core 核心版 · 仅 Core（Paper 1 / 3） | `docs/cn/core/topicN.md` | `/cn/core/topicN/` | 仅考纲 Core |
| 中文笔记 → Extended 完整版 · Core + Supplement（Paper 2 / 4） | `docs/cn/topicN.md` | `/cn/topicN/` | Core + Supplement 全收 |
| English Notes → Core Edition · Core only (Paper 1 & 3) | `docs/en/core/topicN.md` | `/en/core/topicN/` | Core only |
| English Notes → Extended Edition · Core + Supplement (Paper 2 & 4) | `docs/en/topicN.md` | `/en/topicN/` | Core + Supplement |

- sup 版 URL 与改造前完全一致（`/cn/topicN/`、`/en/topicN/`），旧链接不失效；core 版新增在 `/core/` 子路径下。
- **结构校验**：sup 版必须命中官方 61 个小节（缺一即失败）；core 版允许缺 `CORE_MISSING_OK = {8.4, 17.2, 17.3}`（官方仅列为 Supplement 的小节），其余小节缺一即失败。
- 两版同源：core 版由 sup 版裁剪而来，小节编号与附录结构一致。
- `docs/cn/core/` 比 `docs/cn/` 深一层，`stage()` 会按页面实际深度把 `images/` 链接重写为 `../assets/images/` 或 `../../assets/images/`。
