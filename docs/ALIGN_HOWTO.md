# 重排操作手册（HOWTO）

## 0. 先看清目标

```bash
python3 -c "import json;d=json.load(open('tools/syllabus_structure.json'))['topics']['8'];print(d['title']);[print(' ',s['id'],s['title']) for s in d['sections']]"
```

官方 Core/Supplement 原文见 `syllabus_whole.md` 对应小节，用它判断某个 H3 该不该标 `（Supplement）`。

## 1. 盘点现状

```bash
grep -n '^#' IG_sup_topic8_cn.md
```
把每一行标题抄成一张两列表：`现有标题 -> 目标标题`。

## 2. 三级归类

- 现有标题**已经是**官方 N.x 且标题一致 → 保留
- 现有标题是官方 N.x 但措辞不同 → 改措辞为官方（编号不动）
- 现有标题是**自造**的 N.x（官方没有）→ 降为 H3，挂到语义最接近的官方小节下
- 现有正文讲的是另一个 Topic 的内容 → **不搬家**，加 `> ⚠ 归属提示：官方位于 <Topic x.y>`（见 ALIGN_SPEC §4）
- 官方有但仓库没有的小节 → 建空壳 H2 并写 `> ⚠ 待补：本小节暂无内容`，**不要编内容**

## 3. 搬块（唯一需要动正文顺序的操作）

用 python 按行切片，别手工重排。模板：

```python
import re, pathlib
p = pathlib.Path("IG_sup_topic8_cn.md"); L = p.read_text(encoding="utf-8").splitlines()
def find(pre):
    return next(i for i, l in enumerate(L) if l.startswith(pre))
i_a, i_b = find("## 8.3"), find("## 8.4")
block = L[i_a:i_b]           # 取块
block[0] = "### 8.3.1 蒸腾作用"  # 改块首标题（只改标题行！）
...
p.write_text("\n".join(out).rstrip() + "\n", encoding="utf-8")
```

切片时用 `clean()` 去掉块尾的空行和 `---`，重组时再统一补 `---`，避免出现连续 3 个分隔线。

## 4. 双语同步

CN 与 EN **必须同构**：H2 序列完全相同、H3 数量与语义一一对应。
先做 EN（标题以官方英文为准），再照它的骨架做 CN，CN 标题写 `中文 (Official English)`。

## 5. 验收（不过不许提交）

```bash
python3 tools/check_structure.py | grep -A5 'T8 '
python3 tools/check_preserved.py --verbose | grep -A8 'topic8'
```

- `check_structure`：目标 `[OK]`。剩下的只能是 `附录/Appendix/📌/✅` 开头的 warning。
- `check_preserved`：允许的差异**只有**两类——① 附录表格里的交叉编号同步；② 文件顶部导语 H2 改引用块（+1 行）。
  出现其它任何 `- 丢失` 行，说明你删或改了正文，必须回退。

## 6. 提交

```bash
git add IG_sup_topic8_cn.md IG_sup_topic8_en.md
git commit -m "refactor(topic8): 按官方 8.1-8.4 重排章节骨架" -m "H2: 8 个自造 -> 4 个官方；正文行 +0/-0"
```

## 7. 参考实现

`git show 24dc09a` 是 Topic 2 的完整改动，可直接抄结构。
