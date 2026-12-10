#!/usr/bin/env python3
"""Fold the English text of each section into the Chinese note, collapsed.

For every H3 section of a CN file, the matching H3 section of the EN file is
appended as a `<details>` block (collapsed by default), so Chinese reads as
before and the English wording — the version that earns marks — is one click
away.  Nothing in the Chinese text changes and **no heading is added**, so the
H3/H4 counts of the two files stay identical (an invariant of this repo).

Sub-headings (H4) inside the English excerpt are demoted to bold text for the
same reason.

    python tools/add_en_blocks.py --dry-run      # report what would change
    python tools/add_en_blocks.py                # apply
    python tools/add_en_blocks.py --topics 3,8   # only some topics
"""
from __future__ import annotations
import argparse, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEAD = re.compile(r'^(#{1,6})\s+(.*)$')
NUM = re.compile(r'^(\d+(?:\.\d+)*)\b')


def sections(lines):
    """index of each heading (level, number, text) with its start line."""
    out = []
    for i, l in enumerate(lines):
        m = HEAD.match(l)
        if m:
            num = NUM.match(m.group(2).strip())
            out.append({'i': i, 'lvl': len(m.group(1)), 'num': num.group(1) if num else None,
                        'text': m.group(2).strip()})
    return out


def excerpt(lines, secs, k, max_level=3):
    """body of section k, up to the next heading of level <= max_level."""
    start = secs[k]['i'] + 1
    end = len(lines)
    for s in secs[k + 1:]:
        if s['lvl'] <= max_level:
            end = s['i']; break
    return lines[start:end]


def demote(body):
    """H4/H5/H6 inside an English excerpt must not become headings in the CN file."""
    out = []
    for l in body:
        m = HEAD.match(l)
        if m and len(m.group(1)) >= 4:
            out.append('**%s**' % m.group(2).strip())
        else:
            out.append(l)
    return out


def trim(body):
    while body and not body[0].strip(): body.pop(0)
    while body and not body[-1].strip(): body.pop()
    return body


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--topics')
    a = ap.parse_args()
    topics = json.load(open(os.path.join(ROOT, 'tools', 'topics.json'), encoding='utf-8'))
    want = {int(x) for x in a.topics.split(',')} if a.topics else None

    total = skipped = 0
    for t in topics:
        if want and t['n'] not in want: continue
        cn_path = os.path.join(ROOT, t['cn']); en_path = os.path.join(ROOT, t['en'])
        cn = open(cn_path, encoding='utf-8').read().split('\n')
        en = open(en_path, encoding='utf-8').read().split('\n')
        csec, esec = sections(cn), sections(en)
        en_by_num = {}
        for k, s in enumerate(esec):
            if s['lvl'] == 3 and s['num']:
                en_by_num.setdefault(s['num'], k)
        # 无编号的 H3（如 "Paper 2（选择题）"、"Command words 对照"）按出现顺序配对：
        # 两版的这类小节数量必须一致，否则跳过并报告。
        cn_un = [k for k, s in enumerate(csec) if s['lvl'] == 3 and not s['num']]
        en_un = [k for k, s in enumerate(esec) if s['lvl'] == 3 and not s['num']]
        by_order = dict(zip(cn_un, en_un)) if len(cn_un) == len(en_un) else {}
        if cn_un and not by_order:
            print("  ! %s: 无编号 H3 数量不一致 CN=%d EN=%d，跳过" % (t['cn'], len(cn_un), len(en_un)))

        inserts, added, miss = [], 0, []
        for k, s in enumerate(csec):
            if s['lvl'] != 3:
                continue
            if s['num']:
                if s['num'] not in en_by_num:
                    miss.append(s['num']); continue
                ek = en_by_num[s['num']]
                label = 'English version — %s' % s['num']
            else:
                ek = by_order.get(k)
                if ek is None:
                    continue
                label = 'English version — %s' % esec[ek]['text']
            body = trim(demote(excerpt(en, esec, ek)))
            if not body:
                continue
            nxt = next((x for x in csec[k + 1:] if x['lvl'] <= 3), None)
            anchor = nxt['i'] if nxt else len(cn)
            # 幂等：同一节已有 English 块就跳过（T8 的两节是手工加的）
            already = any(('<summary>%s</summary>' % label) in l for l in cn[max(0, anchor - 200):anchor])
            if already:
                skipped += 1; continue
            block = ['<details markdown="1">',
                     '<summary>%s</summary>' % label,
                     ''] + body + ['', '</details>', '']
            inserts.append((anchor, block)); added += 1
        for anchor, block in sorted(inserts, reverse=True):
            cn[anchor:anchor] = block
        if not a.dry_run:
            open(cn_path, 'w', encoding='utf-8').write('\n'.join(cn))
        print("%-22s +%2d 节%s%s" % (t['cn'], added,
              ("  跳过 %d（已有）" % skipped) if skipped else "",
              ("  未配对 %s" % miss) if miss else ""))
        total += added; skipped = 0
    print("共插入 %d 节%s" % (total, "（dry-run，未写盘）" if a.dry_run else ""))


if __name__ == '__main__':
    sys.exit(main())
