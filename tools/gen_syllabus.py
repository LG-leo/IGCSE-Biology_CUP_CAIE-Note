#!/usr/bin/env python3
"""从 syllabus_CAIE_26~28.md 生成 tools/syllabus_structure.json（官方 61 小节骨架）。"""
import json, re, pathlib

SRC = pathlib.Path("syllabus_CAIE_26~28.md")
OUT = pathlib.Path("tools/syllabus_structure.json")

topics, cur = {}, None
for line in SRC.read_text(encoding="utf-8").splitlines():
    m = re.match(r"^## (\d+) (.+?)\s*\(p\.", line)
    if m:
        cur = m.group(1)
        topics[cur] = {"topic": int(cur), "title": m.group(2).strip(), "sections": []}
        continue
    m = re.match(r"^- (\d+\.\d+) (.+?)\s*\(p\.[^)]*\)\s*(C\d+ S\d+)?", line)
    if m and cur:
        topics[cur]["sections"].append({"id": m.group(1), "title": m.group(2).strip()})

assert len(topics) == 21, f"expected 21 topics, got {len(topics)}"
n = sum(len(t["sections"]) for t in topics.values())
assert n == 61, f"expected 61 sections, got {n}"
OUT.write_text(json.dumps({"topics": topics}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"OK: {len(topics)} topics / {n} sections -> {OUT}")
