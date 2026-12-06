#!/usr/bin/env python3
"""对比基线标签，确认改动过程没有意外丢正文。

基线默认 base-clean（重组前）；内容修复阶段请改用最新验收标签：
    IG_BASELINE=v2.0-audited python3 tools/check_preserved.py
注意：本脚本把「替换一行」记为「丢失 1 + 新增 1」，因此只适合查"意外整段删除"。

判定口径：非标题、非空行的内容行，按「去首尾空白 + 压缩内部空白」后做多重集比较。
标题行、纯分隔线不计入（重组本来就要改它们）。
用法: python3 tools/check_preserved.py [--verbose]
"""
import subprocess, sys, pathlib, re, collections

import os
# 基线标签可用环境变量覆盖：IG_BASELINE=v2.0-audited python3 tools/check_preserved.py
BASE = os.environ.get("IG_BASELINE", "base-clean")
ROOT = pathlib.Path(__file__).resolve().parent.parent

def body_lines(text):
    out = collections.Counter()
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or re.fullmatch(r"[-=_*]{3,}", s):
            continue
        out[re.sub(r"\s+", " ", s)] += 1
    return out

def from_git(ref, path):
    r = subprocess.run(["git", "show", f"{ref}:{path}"], cwd=ROOT,
                       capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else None

def main():
    files = sorted(p.name for p in ROOT.glob("IG_*.md"))
    verbose = "--verbose" in sys.argv
    bad = 0
    for f in files:
        old = from_git(BASE, f)
        if old is None:
            continue
        new = (ROOT / f).read_text(encoding="utf-8")
        a, b = body_lines(old), body_lines(new)
        lost, added = a - b, b - a
        n_lost, n_added = sum(lost.values()), sum(added.values())
        if n_lost or n_added:
            bad += 1
            print(f"[DIFF] {f}  丢失 {n_lost} 行 / 新增 {n_added} 行")
            if verbose:
                for l, c in list(lost.items())[:5]:
                    print(f"   - ({c}) {l[:100]}")
                for l, c in list(added.items())[:5]:
                    print(f"   + ({c}) {l[:100]}")
        elif verbose:
            print(f"[SAME] {f}")
    print(f"\n{len(files)} 个文件，{bad} 个存在正文差异")
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main())
