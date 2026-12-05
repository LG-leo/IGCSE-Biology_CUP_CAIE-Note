# 章节重组规范（ALIGN SPEC）

> 适用：`IG_*.md` 全部 Topic 文件（CN / EN 各 21 份）。
> 依据：`syllabus_CAIE_26~28.md`（61 小节索引）+ `syllabus_whole.md`（Core/Supplement 原文）。
> 机器可读骨架：`tools/syllabus_structure.json`（由 `tools/gen_syllabus.py` 生成）。

## 1. 三层骨架（唯一硬规则）

| 层级 | 格式 | 约束 |
|---|---|---|
| H1 | `# IGCSE Biology 0610 – Topic N: <官方 Topic 名>` | 每文件**有且仅有 1 个**；Topic 名与官方一字不差 |
| H2 | `## N.x <官方小节名>` | **只能**是官方 61 小节之一；不缺、不多、不重、顺序与官方一致 |
| H3 | `### N.x.y <自有标题>` | 编号父级必须正确；标题自由 |
| H4 | `#### N.x.y.z <自有标题>` | 同上 |

**核心原则：官方编号只占 H2。仓库自造的细分一律下沉到 H3。**
禁止出现 `## 8.5`、`## 4.2` 这类官方不存在的 H2——这是本次重组的直接动因。

## 2. 标题文本写法

- EN 文件：`## 8.4 Translocation`（纯官方英文）
- CN 文件：`## 8.4 韧皮部运输 (Translocation)`（中文在前，官方英文原文进括号）
  - **英文必须保留**，否则无法与官方逐条机器比对，也无法让考生对回考纲。
- 官方专有名词大小写照抄，例如 `Xylem and phloem` 不要写成 `Xylem and Phloem`。

## 3. Core / Supplement 标注

- 考纲里只有 Supplement 的小节（`8.4 Translocation`、`17.2 Mitosis`、`17.3 Meiosis`），H2 标题后加 `（仅 Supplement）` / `(Supplement only)`。
- H3 若整节只对应 Supplement 条目，标题末尾加 `（Supplement）`；Core 条目为主的不加标注（默认 Core）。
- 不属于考纲但保留的内容，加 `（超纲拓展）` / `(Beyond syllabus)`，**不删除**。

## 4. 本轮不做的事（重要）

1. **不改正文一个字**。只改标题层级、编号、以及必要的段落搬移。
2. **不跨 Topic 搬家**。已发现的归属错误（如 `4.1.1 生物分子中的酶`、`11.8 霍乱`、`9.6 淋巴系统`）本轮**原地保留**，在段首加一行提示：
   `> ⚠ 归属提示：本节内容官方位于 <Topic x.y>，此处待迁移（见 docs/ALIGN_TODO.md）`
3. **不合并 CN/EN**，不删除任何文件。
4. **不动** `old/`、`README.md`、`IG_biology_AO2.md`（本轮范围内）。

## 5. 附录与导语

- 文件顶部导语（`## 🔬 Complete Study Notes ...`）改为 **引用块**（`>` 开头），不留 H2。
- 附录保留，但用固定命名：
  - `## 附录 A 常见考试陷阱` / `## Appendix A Common Exam Traps`
  - `## 附录 B 学习自检清单` / `## Appendix B Revision Checklist`
- 附录不计入考纲骨架校验（checker 会放行 `附录/Appendix/📌/✅` 开头的 H2，并给出 warning）。

## 6. 验收（每次改完必须跑）

```bash
python3 tools/check_structure.py        # 结构合规，目标 0 错误
python3 tools/check_preserved.py        # 正文行零丢失（对比 pre-align 标签）
```

两条都过才算完成。第二条保证「重组」没有变成「重写」。

## 7. 提交粒度

一个 Topic（CN+EN 两份）一次 commit：

```
refactor(topic8): 按官方 8.1-8.4 重排章节骨架
```

commit body 必须写明：`H2: 8 个自造 → 4 个官方；正文行数 +0/-0`。
