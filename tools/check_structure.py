#!/usr/bin/env python3
"""校验仓库 Topic 文件的章节骨架是否符合 CAIE 0610 (2026-2028) 官方结构。

规则（见 docs/ALIGN_SPEC.md）：
  H1  Topic N: <官方 Topic 名>
  H2  N.x <官方小节名>            —— 必须命中白名单、顺序与官方一致、不缺不多
  H3  N.x.y <自由标题>            —— 父编号必须正确
  H4  N.x.y.z <自由标题>
用法: python3 tools/check_structure.py [--quiet]
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKEL = json.loads((ROOT / "tools/syllabus_structure.json").read_text(encoding="utf-8"))["topics"]

def norm_en(title: str) -> str:
    """提取标题中的官方英文名：剥掉编号、CJK、状态标记，再归一化。

    兼容: '2.1 Cell structure' / '2.1 细胞结构 (Cell structure)' / '2.1 细胞结构 (Cell structure)（Supplement）'
    """
    t = re.sub(r"^\d+(?:\.\d+)*\s*", "", title.strip())
    t = re.sub(r"[（(]\s*(?:仅\s*)?Supplement(?:\s*only)?\s*[）)]", " ", t, flags=re.I)
    t = re.sub(r"[（(]\s*(?:超纲拓展|超纲|Beyond syllabus)\s*[）)]", " ", t, flags=re.I)
    t = re.sub(r"[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+", " ", t)
    t = re.sub(r"[^A-Za-z0-9 ,.\-–—:;()/]", " ", t)
    t = re.sub(r"\s+", " ", t).strip(" ,-–—:;")
    while t.startswith("(") and t.endswith(")"):
        t = t[1:-1].strip()
    return t.lower()

def discover():
    """按 H1 里的 Topic 号建立 topic -> {lang: path} 映射。"""
    found = {}
    for p in sorted(ROOT.glob("*.md")):
        if p.name.startswith("syllabus"):
            continue
        head = [l for l in p.read_text(encoding="utf-8").splitlines()[:12] if l.startswith("#")]
        if not head:
            continue
        m = re.search(r"(?:Topic|主题)\s*[:：]?\s*(\d+)", head[0], re.I)
        if not m:
            continue
        lang = "CN" if re.search(r"[_\.]cn\.md$|_CN\.md$", p.name, re.I) else "EN"
        found.setdefault(int(m.group(1)), {})[lang] = p
    return found

def check_file(path, tid):
    errs, warns = [], []
    secs = {s["id"]: s for s in SKEL[str(tid)]["sections"]}
    lines = path.read_text(encoding="utf-8").splitlines()

    h1 = [l for l in lines if re.match(r"^# (?!#)", l)]
    if len(h1) != 1:
        errs.append(f"H1 数量 = {len(h1)}（应为 1）")
    elif f"topic {tid}" not in norm_en(h1[0]) and not re.search(rf"Topic\s*{tid}\b", h1[0], re.I):
        errs.append(f"H1 未标注 Topic {tid}: {h1[0][:60]}")
    if h1 and norm_en(h1[0]).replace(f"topic {tid}", "").strip(" :：-–—") not in norm_en(SKEL[str(tid)]["title"]):
        if norm_en(SKEL[str(tid)]["title"]) not in norm_en(h1[0]):
            errs.append(f"H1 标题与官方不符: {h1[0][:70]}")

    seen_h2, seen_nums, last_pos = [], set(), -1
    order = [s["id"] for s in SKEL[str(tid)]["sections"]]
    for i, line in enumerate(lines, 1):
        m = re.match(r"^(#{2,4})\s+(.*)$", line)
        if not m:
            continue
        level, title = len(m.group(1)), m.group(2)
        num = re.match(r"^(\d+(?:\.\d+)*)", title)
        if level == 2:
            if not num or num.group(1).count(".") != 1:
                if re.match(r"^(附录|Appendix|📌|✅|🔬|🖼|⚠)", title.strip()):
                    warns.append(f"L{i} 非考纲 H2（附录/导语）: {title[:40]}")
                else:
                    errs.append(f"L{i} H2 缺 N.x 编号: {title[:50]}")
                continue
            sid = num.group(1)
            if sid not in secs:
                errs.append(f"L{i} H2 编号 {sid} 不在官方 61 小节内: {title[:50]}")
                continue
            if norm_en(title) != norm_en(secs[sid]["title"]):
                errs.append(f"L{i} H2 {sid} 标题与官方不符\n      官方: {secs[sid]['title']}\n      实际: {title[:60]}")
            if sid in seen_h2:
                errs.append(f"L{i} H2 {sid} 重复出现")
            pos = order.index(sid)
            if pos < last_pos:
                errs.append(f"L{i} H2 {sid} 顺序错乱（官方顺序见 syllabus_structure.json）")
            last_pos = max(last_pos, pos)
            seen_h2.append(sid)
        else:
            if num:
                if num.group(1) in seen_nums:
                    errs.append(f"L{i} 编号重复: {num.group(1)}")
                seen_nums.add(num.group(1))
            if not num:
                warns.append(f"L{i} H{level} 无编号: {title[:50]}")
                continue
            parts = num.group(1).split(".")
            if len(parts) != level:
                errs.append(f"L{i} H{level} 编号层级不符: {num.group(1)}")
            if not num.group(1).startswith(str(tid) + "."):
                errs.append(f"L{i} H{level} 编号主题错: {num.group(1)}（应为 {tid}.x）")

    missing = [s for s in order if s not in seen_h2]
    if missing:
        errs.append(f"缺少官方小节: {', '.join(missing)}")

    text = path.read_text(encoding="utf-8")
    if "[reference:" in text:
        errs.append(f"残留 [reference:N] {text.count('[reference:')} 处")
    prev = None
    in_fence = False
    for i, l in enumerate(lines, 1):
        s = l.strip()
        # 跳过 ``` 围栏内的内容：ASCII 示意图里的 | 会被误判成表格行
        if s.startswith("```"):
            in_fence = not in_fence
            prev = None
            continue
        if in_fence:
            continue
        if s.startswith("|") and s.endswith("|"):
            n = s.count("|") - 1
            if prev is not None and n != prev:
                errs.append(f"L{i} 表格列数 {prev}->{n}")
            prev = n
        else:
            prev = None
    if in_fence:
        errs.append("代码围栏 ``` 未闭合")
    return errs, warns

def main():
    quiet = "--quiet" in sys.argv
    found = discover()
    total_err = 0
    for tid in sorted(SKEL):
        langs = found.get(int(tid), {})
        for lang in ("CN", "EN"):
            if lang not in langs:
                print(f"[MISS] Topic {tid} {lang}: 未找到文件")
                total_err += 1
                continue
            p = langs[lang]
            errs, warns = check_file(p, tid)
            status = "OK  " if not errs else "FAIL"
            print(f"[{status}] T{tid:<2} {lang} {p.name}" + (f"  ({len(errs)} 错)" if errs else ""))
            for e in errs:
                print(f"        ✗ {e}")
            if not quiet:
                for w in warns:
                    print(f"        ! {w}")
            total_err += len(errs)
    print(f"\n总计 {total_err} 处错误")
    return 1 if total_err else 0

if __name__ == "__main__":
    sys.exit(main())
