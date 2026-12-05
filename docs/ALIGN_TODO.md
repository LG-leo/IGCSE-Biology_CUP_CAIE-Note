# 遗留台账（本轮结构重组**不处理**，另行立项）

> 本轮 = 纯结构重排。以下问题已确认存在，但不在本次改动的范围内，
> 以免把「重排」和「改内容」混在一个 diff 里，导致无法审阅、无法回滚。

## A. 事实错误（优先级最高）

| # | 位置 | 问题 | 依据 |
|---|---|---|---|
| A1 | `IG_Topic1_CN.md` 蕨类对比表 | 「从根茎 (rhizome) 生长出 **tap-root**」——蕨类为不定根/须根系，**无主根** | 植物学通识；官方 1.3 S5 只要求区分 ferns / monocots / dicots |
| A2 | Topic 4 | 表内出现 `Glucoamylase (γ-amylase)` 等 A-Level 酶名，且该行少一个 `|` 导致表格错列 | 官方 4.1 只要求 amylase / protease / lipase 层级 |

## B. 归属错位（跨 Topic，需搬家）

| # | 现位置 | 应在 | 说明 |
|---|---|---|---|
| B1 | `IG_topica11_cn.md` 11.8 霍乱 | **10.1 Supplement** | 官方 Topic 11 无 cholera；10.1 已有同名小节，当前重复 |
| B2 | `IG_topic4_cn.md` 4.1.1「生物分子中的酶」 | **5.1 Enzymes** | 酶全部属 Topic 5 |
| B3 | `IG_topic4_cn.md` 4.7「水」 | **3.1 溶剂 / 7.1 Diet(g)** | 官方 4.1 不含 water |
| B4 | `IG_topic9_cn.md` 9.6 淋巴系统 | 官方无此节 | 保留但标「超纲拓展」，或删除 |

## C. 超纲内容（保留但需标注）

- `IG_topica11_cn.md` 11.7 吸烟对气体交换系统的影响 —— 官方 11.1 无 smoking 条目
- `IG_topic2_*` 2.2.1 光镜 vs 电镜 —— 官方 2.2 只要求放大倍数与 mm/µm 换算
- `IG_topic5_cn.md` 5.1.3 酶为何是蛋白质 —— 已在标题内注明"考试不要求"

## D. 结构性缺口

- **全仓 0 张图**。官方 Core 至少 13 条要求 `Identify in diagrams and images`
  （2.1.3、7.2.1、7.3.3、8.1.2、8.2.1、9.2.1、9.3.3、9.4.2、11.1.2、13.1.3、14.2.2、16.3.1、16.4.1、16.4.2）。
  CAIE 原图有版权，不能直接搬入 CC BY-NC-SA 仓库；需自制或改为"对照考纲原图"提示。

## E. 元数据 / 工程

- `README.md:1` 写 `(2023-2027)`（不存在的考纲窗口）；`:10`、`:96` 写 `2023‑2025`（过期）。
  官方为 **2026、2027 和 2028**。
- `README.md:12` 声称 "All content is written in English"，实际 21 个 CN 文件。
- README 承诺的 `$$ 公式 $$`（全仓 0 处）与 `*** ***` 难点标记（全仓 2 处）**未落地**。
- `license.md` 应改名 `LICENSE` 才能被 GitHub 识别为 CC BY-NC-SA 4.0。
- `.DS_Store` 仍被 git 跟踪；缺 `.gitignore`。
- `Translate from md to word/terminal_run.txt` 写的是 `md2docx.py`，实际文件为 `md2docs.py`；无 `requirements.txt`。
- 文件名不统一：`IG_topica10.cn.md`（点号）、`IG_topica10_2en.md`（`_2en`）、12 个文件含 `topica` 拼写错误。

## F. 重组过程中新发现、已裁定「暂不改」

| # | 位置 | 问题 | 裁定 |
|---|---|---|---|
| F1 | `IG_topica14_cn.md` 附录 D 第 2 条 | 「重点复习 **第二部分 (答题模板)**」指向**从未存在过的目标**：T14 全篇没有"答题模板"内容（`grep 答题模板` 只命中该行自身） | 不改。不新增内容则不臆造目标，待补写 T14 答题模板后再回填 |
| F2 | `IG_topic3_en.md` 3.2.4.2 | 大小写不一致：`Effects on animal cells (a critical comparison)`（sentence case）与同级 `Support in Plants`（Title Case）并存 | 记台账，最终做一次全局标题大小写归一 |
| F3 | 全仓附录命名 | 「教学大纲对照」被编为**附录 A 却排在文首**（T3/T7/T14/T16），语义上它不是附录而是导航表 | 记台账。若后续统一，建议改名为 `## 考纲对照 (Syllabus mapping)` 并把附录字母顺延，避免"附录出现在正文之前" |
| F4 | `IG_topic12_*` 12.1.3 | 官方 12.1 Core 2（酵母温度实验）仓库无内容，已建空壳 + `> ⚠ 待补` | 保留空壳，后续补写实验内容 |
| F5 | Topic 6 节内顺序 | 6.1 内部为「矿质营养 → 限制因素 → 实验 → 昼夜」，未按官方 Core 6/7/8/9 顺序 | 不改。Core 8 与"限制因素"内容重叠，重排收益低于 diff 成本 |
