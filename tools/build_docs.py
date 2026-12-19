#!/usr/bin/env python3
"""Stage the root note files into ``docs/`` for the MkDocs build.

The notes live at the repository root (``IG_sup_Topic1_CN.md`` … ``IG_sup_topica21_en.md``) so that
GitHub renders them directly.  MkDocs needs a single ``docs_dir``; this script

  1. copies every topic into ``docs/{cn,en}/topic<N>.md`` with unique front matter,
  2. checks that each file's ``## N.x`` headings match the official syllabus sections
     (``tools/syllabus_structure.json``) — the repo's structural invariant,
  3. rewrites the two diagrams that live on github.com to local copies,
  4. regenerates ``docs/index.md`` (the 21-topic landing page), and
  5. rewrites the ``nav:`` block of ``mkdocs.yml`` so the sidebar can never drift.

Run from the repository root:

    python tools/build_docs.py
    python tools/build_docs.py --check     # validate only, write nothing
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
MKDOCS = ROOT / "mkdocs.yml"
CHECK_ONLY = "--check" in sys.argv

TOPICS = json.loads((ROOT / "tools" / "topics.json").read_text(encoding="utf-8"))
SYLLABUS = json.loads((ROOT / "tools" / "syllabus_structure.json").read_text(encoding="utf-8"))["topics"]

H1_RE = re.compile(r"^#\s+(?P<text>.+?)\s*$")
H2_RE = re.compile(r"^##\s+(?P<num>\d+\.\d+)\s+(?P<rest>.*)$")
PREFIX_RE = re.compile(r"^IGCSE Biology 0610\s*[–-]\s*Topic\s*\d+\s*:\s*")
CREDIT_RE = re.compile(r"^[-*]\s+(这份笔记由 LG-leo|我的其他课程笔记|This note is maintained by|My other notes)")

# two diagrams are hosted on github.com in the markdown; serve them locally instead
IMG_MAP = {
    "https://github.com/user-attachments/assets/5e34b029-c766-44c7-95db-069fe8e92397":
        "../assets/images/t06-leaf-diagram.jpg",
    "https://github.com/user-attachments/assets/74929f5a-2af0-48e6-a11f-1175bc57b47c":
        "../assets/images/t07-digestive.png",
}

# 站点额外收录的"非 21 章正文"资料：源文件 → docs/extra/ 下的文件名。
# 只收对考生有用的；docs/ALIGN_*.md、docs/SITE.md（仓库维护）与
# IGCSE Biology Note_BETA.md（2023–2025 旧版、仅覆盖 T1–T2）刻意不发布。
EXTRA = [
    ("syllabus_CAIE_26~28.md",
     "syllabus.md", "考纲结构索引 · 61 小节 (Syllabus map)",
     "CAIE 0610（2026–2028）21 个 Topic / 61 个小节的编号、标题、页码与条目数量；只列结构，不复制官方条文原文。"),
    ("IGCSE_Biology_0610_P2_vs_P4_Question_Types.md",
     "question-types-p2-p4.md", "Paper 2 / Paper 4 题型清单（21 章）",
     "按章列出 Paper 2（选择题）怎么问、Paper 4（结构化）要写出什么；据 2026–2028 考纲逐条推导，非真题转录。"),
    ("IGCSE_Biology_Topics_8_14-20_Questions_with_Mark_Scheme.md",
     "questions-t8-t14-t20.md", "例题 + 评分标准 · Topic 8 / 14–20",
     "12 道结构化例题（47 小问、118 分），逐条给出评分点；自撰 CAIE 风格题目，非官方真题。"),
    ("bio1.md",
     "questions-t8-t14-t20-short.md", "例题 + 评分标准 · 精简版",
     "同一范围的另一套练习（20 题 / 70 分），含常见误判纠正与考试技巧。"),
    ("IGCSE Biology (0610) Extended Frequently Asked Question Types, Topics 8 and 14-2.md",
     "question-types-t8-t14-t20.md", "常见题型速查 · Topic 8 / 14–20",
     "八个 Topic 的 P2/P4 题型速查表；已标注其中的超纲条目（OUT OF SYLLABUS）。"),
    ("IG_biology_AO2.md",
     "ao2-cross-topic.md", "AO2 考点与跨章组合",
     "单点考点按 Topic 汇总 + 60 组跨章组合（哪两章/三章常被一起考、长什么样）。"),
    ("docs/QP_FREQUENCY.md",
     "qp-frequency.md", "Paper 4 主题出现率实测（36 卷）",
     "2020–2025 共 36 份 Paper 4 的真题统计：每章出现率、AO2 跨章比例与高频组合。方法与局限写在文内。"),
]

MAX_DESCRIPTION = 160
MD_NOISE = re.compile(r"[*_`>#\[\]]")


def clean(text: str) -> str:
    text = re.sub(r"<br\s*/?>", " ", MD_NOISE.sub("", text))
    return re.sub(r"\s+", " ", text).strip()


def read_topic(path: Path) -> dict:
    """Parse one note: titles, section numbers, a one-line summary, and the body."""
    lines = path.read_text(encoding="utf-8").splitlines()
    h1 = ""
    h1_at = 0
    sections: list[str] = []
    cn_sections: list[str] = []
    for i, line in enumerate(lines):
        m = H1_RE.match(line)
        if m and not h1:
            h1, h1_at = m.group("text"), i
            continue
        m2 = H2_RE.match(line)
        if m2:
            sections.append(m2.group("num"))
            rest = re.sub(r"\s*\([^()]*\)\s*$", "", m2.group("rest")).strip()
            if rest and not rest.startswith(("附录", "Appendix")):
                cn_sections.append(rest)
    title = PREFIX_RE.sub("", h1).strip()
    # Chinese files carry an English gloss in brackets: "生物的特征与分类 (Characteristics …)"
    title = re.sub(r"\s*\([^()]*\)\s*$", "", title).strip() or path.stem
    body = [ln for ln in lines[h1_at + 1:] if not CREDIT_RE.match(ln)]
    return {"title": title, "sections": sections, "cn_sections": cn_sections,
            "body": "\n".join(body).strip() + "\n"}


def validate(path: Path, parsed: dict, n: int) -> list[str]:
    want = [s["id"] for s in SYLLABUS[str(n)]["sections"]]
    got = parsed["sections"]
    missing = [s for s in want if s not in got]
    extra = [s for s in got if s not in want]
    if missing or extra:
        return ["%s: H2 与考纲小节不一致 缺[%s] 多[%s]" % (path.name, ", ".join(missing) or "-", ", ".join(extra) or "-")]
    return []


def summary_of(parsed: dict, lang: str, limit: int = 4) -> str:
    if lang == "cn":
        items = parsed["cn_sections"]
        joiner = "、"
    else:
        items = []
        items = [it for it in parsed.get("en_sections", [])]
        joiner = ", "
    if not items:
        return ""
    head = items[:limit]
    text = joiner.join(head)
    if len(items) > limit:
        text += "…" if lang == "cn" else " …"
    return text


def stage(target: Path, title: str, description: str, body: str) -> None:
    for url, local in IMG_MAP.items():
        body = body.replace(url, local)
    # Source notes link to images/ at the repo root; staged pages live one level below docs/.
    body = body.replace("](images/", "](../assets/images/")
    fm = '---\ntitle: "%s"\ndescription: "%s"\n---\n\n' % (
        title.replace('"', "'"), description.replace('"', "'").replace("\n", " "))
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(fm + body, encoding="utf-8")


def stage_extras() -> list:
    """把 EXTRA 里的资料搬进 docs/extra/，注入 front matter。

    返回**真正生成**的条目列表 —— nav 与首页只应引用这个列表：
    源文件缺失时（例如未入库的文件在 CI 里不存在）绝不留下死链接，
    否则 mkdocs --strict 会直接失败。
    """
    done = []
    for src, rel, title, desc in EXTRA:
        path = ROOT / src
        if not path.exists():
            print("  ! 缺少资料文件 %s" % src, file=sys.stderr)
            continue
        body = [ln for ln in path.read_text(encoding="utf-8").split("\n") if not CREDIT_RE.match(ln)]
        target = DOCS / "extra" / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        fm = '---\ntitle: "%s"\ndescription: "%s"\n---\n\n' % (
            title.replace('"', "'"), desc.replace('"', "'"))
        target.write_text(fm + "\n".join(body).strip() + "\n", encoding="utf-8")
        print("  staged %-52s -> docs/extra/%s" % (src[:52], rel))
        done.append((rel, title))
    return done


def main() -> int:
    problems: list[str] = []
    pages = {}   # (lang, n) -> (title, summary)

    for entry in TOPICS:
        n = entry["n"]
        for lang in ("cn", "en"):
            src = ROOT / entry[lang]
            if not src.exists():
                problems.append("缺少源文件 %s" % entry[lang])
                continue
            parsed = read_topic(src)
            problems += validate(src, parsed, n)
            pages[(lang, n)] = parsed

    # English summaries come from the official syllabus section titles
    for entry in TOPICS:
        n = entry["n"]
        if ("en", n) in pages:
            pages[("en", n)]["en_sections"] = [s["title"] for s in SYLLABUS[str(n)]["sections"]]

    if problems:
        print("结构校验失败：", file=sys.stderr)
        for p in problems:
            print("  ! " + p, file=sys.stderr)
        return 1

    print("结构校验通过：21 个 Topic × 2 语言，H2 与考纲 61 个小节逐一吻合")

    if CHECK_ONLY:
        return 0

    for sub in ("cn", "en"):
        if (DOCS / sub).exists():
            shutil.rmtree(DOCS / sub)

    for entry in TOPICS:
        n = entry["n"]
        for lang in ("cn", "en"):
            parsed = pages[(lang, n)]
            desc = summary_of(parsed, lang)
            title = "%s · Topic %d" % (parsed["title"], n)
            rel = Path(lang) / ("topic%d.md" % n)
            stage(DOCS / rel, title, desc or parsed["title"], parsed["body"])
            print("  staged %-22s -> docs/%s" % (entry[lang], rel.as_posix()))

    extras = stage_extras()
    write_index(pages, extras)
    write_nav(pages, extras)

    src_images = ROOT / "images"
    if src_images.is_dir():
        dst = DOCS / "assets" / "images"
        if dst.exists():
            shutil.rmtree(dst)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(src_images, dst, ignore=shutil.ignore_patterns(".DS_Store"))
        print("  copied images/ -> docs/assets/images/")

    print("Done: 42 pages staged, index.md and mkdocs.yml nav regenerated")
    return 0


# --------------------------------------------------------------------------- index
def write_index(pages: dict, extras: list) -> None:
    SITE = "IGCSE Biology 0610"
    cn_cards, en_cards = [], []
    for entry in TOPICS:
        n = entry["n"]
        cn = pages[("cn", n)]
        en = pages[("en", n)]
        cn_cards.append(
            "-   __Topic %d · %s__\n\n    ---\n\n    %s\n\n    [中文笔记](cn/topic%d.md){ .md-button } · [English](en/topic%d.md)\n"
            % (n, cn["title"], summary_of(cn, "cn") or "—", n, n))
        en_cards.append(
            "-   __Topic %d · %s__\n\n    ---\n\n    %s\n\n    [English notes](en/topic%d.md){ .md-button } · [中文](cn/topic%d.md)\n"
            % (n, en["title"], summary_of(en, "en") or "—", n, n))

    CARD_DESC = {
        "syllabus.md": "21 个 Topic / 61 个小节的编号与标题，正文所有 `N.x` 都以它为准。",
        "question-types-p2-p4.md": "每章一张表：选择题怎么问、结构题要写出什么。",
        "qp-frequency.md": "2020–2025 真题统计：哪章常考、哪几章常一起考。",
        "ao2-cross-topic.md": "单点考点按 Topic 汇总 + 60 组跨章组合。",
        "questions-t8-t14-t20.md": "12 道结构化例题、118 分，逐条给评分点。",
        "questions-t8-t14-t20-short.md": "同一范围的另一套练习：20 题 / 70 分。",
        "question-types-t8-t14-t20.md": "八个 Topic 的 P2/P4 题型速查，已标注超纲条目。",
    }
    extra_cards = "\n".join(
        "-   __%s__\n\n    ---\n\n    %s\n\n    [打开](extra/%s){{ .md-button }}\n"
        % (title, CARD_DESC.get(rel, "补充资料。"), rel)
        for rel, title in extras)
    body = f"""---
title: "{SITE} 笔记 · 21 个 Topic 直达"
description: "CAIE IGCSE Biology 0610 (2026–2028) 笔记：21 个 Topic，中英双语 42 份文档，按考纲编号组织，点开即读。"
hide:
  - navigation
  - toc
---

# IGCSE Biology 0610 笔记

**21 个 Topic · 42 份文档 · 中英双语 · 覆盖 2026–2028 考纲 Core 与 Supplement**

[中文版起点 :material-arrow-right:](cn/topic1.md){{ .md-button .md-button--primary }}
[English start](en/topic1.md){{ .md-button }}

## 中文笔记 · 选一个 Topic 开始

<div class="grid cards" markdown>

{chr(10).join(cn_cards)}
</div>

## English notes · pick a topic

<div class="grid cards" markdown>

{chr(10).join(en_cards)}
</div>

## 考纲与资料

<div class="grid cards" markdown>

{extra_cards}
</div>

## 这套笔记怎么组织

- **标题即考纲**：每份文档的二级标题就是官方小节号（`1.1` … `21.4`），21 个 Topic 共 61 个小节，
  与 CAIE 0610（2026–2028）逐条对应——构建时会自动校验，编号漂了会直接报错。
- **Core / Supplement 分级**：正文按考纲层级标注，`（Supplement）` 段落是 Paper 4 的常考区。
- **考场视角**：每章带「考场陷阱」「Paper 2 / Paper 4 答题模板」和可背诵的标准定义。
- **附录**：每个 Topic 末尾有「附录 A 考纲对照」把正文小节逐条映射回考纲条文号，
  部分章节另有「附录 B 词汇表」。

## 中文版和 English 版的关系

| 你要什么 | 看哪一版 |
| --- | --- |
| 快速理解概念、背定义（母语） | 中文版，术语后附英文原词，考场上直接写英文 |
| 习惯英文作答 / 练 Paper 4 表述 | English 版，措辞贴近 mark scheme |
| 中英对照查漏 | 同一 Topic 两版内容一一对应，可以并排看 |

两版同源同结构，不是翻译稿与草稿的关系：小节编号、附录、结论一致。

## 边界声明

- 本笔记为个人整理，**非 CAIE 官方教材**；考纲条目与层级一律以官方 syllabus 为准。
- 超出考纲但保留作参考的内容一律标注 `（超纲拓展）` / `(Beyond syllabus)`。
- 源码与考纲 PDF：[GitHub 仓库](https://github.com/LG-leo/IGCSE-Biology_CUP_CAIE-Note)。
"""
    (DOCS / "index.md").write_text(body, encoding="utf-8")
    print("  wrote docs/index.md (%d + %d cards)" % (len(cn_cards), len(en_cards)))


# --------------------------------------------------------------------------- nav
def write_nav(pages: dict, extras: list) -> None:
    lines = ["nav:", "  - 首页 / Home: index.md"]
    for lang, label in (("cn", "中文笔记 (Chinese)"), ("en", "English Notes")):
        lines.append("  - %s:" % label)
        for entry in TOPICS:
            n = entry["n"]
            title = pages[(lang, n)]["title"]
            lines.append('      - "Topic %d · %s": %s/topic%d.md' % (n, title, lang, n))
    if extras:
        lines.append("  - 考纲与资料 / Syllabus & Resources:")
        for rel, title in extras:
            lines.append('      - "%s": extra/%s' % (title, rel))
    nav_block = "\n".join(lines) + "\n"

    text = MKDOCS.read_text(encoding="utf-8")
    if ">>> nav (auto-generated" not in text:
        raise SystemExit("ERROR: mkdocs.yml is missing the auto-generated nav markers")
    head, rest = text.split(">>> nav (auto-generated", 1)
    tail = rest.split("<<< nav", 1)[1]
    MKDOCS.write_text(head + ">>> nav (auto-generated by tools/build_docs.py)\n" + nav_block + "# <<< nav" + tail,
                      encoding="utf-8")
    print("  rewrote nav in mkdocs.yml (%d entries)" % (2 * len(TOPICS)))


if __name__ == "__main__":
    raise SystemExit(main())
