#!/usr/bin/env python3
"""Measure how often each 0610 topic actually appears in Paper 4.

Method (see docs/QP_FREQUENCY.md for the full write-up):
  1. extract text from each QP / MS (pypdf),
  2. split a paper into its questions by question number (validated: every paper
     must add up to 80 marks),
  3. score each question against each of the 21 topics with TF-IDF cosine
     similarity — the topic corpora are the official syllabus statements for that
     topic (syllabus_whole.md) plus that topic's English note headings,
     with rare (topic-specific) terms up-weighted and a small keyword boost list,
  4. aggregate: a topic "appears" in a paper if it is the top match, or the
     runner-up with >= 60% of the top score (that second case is also what we
     count as a cross-topic / AO2 question).

Usage:
    python tools/qp_frequency.py --dir /tmp/qp          # analyse local PDFs
    python tools/qp_frequency.py --dir /tmp/qp --json out.json
    python tools/qp_frequency.py --download /tmp/qp    # fetch 2020-2025 0610/4x

Requires: pypdf.  PDFs are NOT committed (copyright) — fetch them with --download.
"""
from __future__ import annotations
import argparse, collections, glob, json, math, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIRROR = "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload"
STOP = set("""the a an of and or in on to from by with for as is are was were be been being that this these those it its their them they we you i
which what when where how why not no also can could may might must should would will shall do does did done has have had than then there here
figure fig shows show shown table tables state describe explain suggest give name calculate compare outline identify predict sketch define
one two three four five six seven eight nine ten each other more most less least about into out up down over under between during after before
use used using make makes made get gets got take taken such same different first second third part parts marks mark answer question
student students people person per cent percentage cm mm dm kg mg kj min seconds hours hour day days year years time times include including
limited only any both within without""".split())

BOOST = [("alimentary",7),("villus",7),("villi",7),("bile",7),("duodenum",7),("ileum",7),("peristalsis",7),("digestive system",7),
 ("haemoglobin",9),("red blood cell",9),("blood plasma",9),("platelet",9),("phagocyte",9),("lymphocyte",9),
 ("aerobic",12),("anaerobic",12),("lactic acid",12),("oxygen debt",12),("use of energy",12),("uses of energy",12),
 ("herbicide",20),("pesticide",20),("fertiliser",20),("fertilizer",20),("deforestation",20),("eutrophication",20),("global warming",20),("greenhouse",20),("plastic",20),
 ("base pairing",4),("double helix",4),("dna molecule",4),("diagram of dna",4),("benedict",4),("biuret",4),("dcpip",4),
 ("food chain",19),("food web",19),("pyramid",19),("trophic",19),("carbon cycle",19),("nitrogen cycle",19),
 ("xylem",8),("phloem",8),("transpiration",8),("translocation",8),("potometer",8),
 ("alveol",11),("gas exchange",11),("diaphragm",11),("intercostal",11),("trachea",11),("bronch",11),
 ("photosynthesis",6),("chlorophyll",6),("limiting factor",6),("stomata",6),("guard cell",6),("leaf",6),
 ("kidney",13),("nephron",13),("urea",13),("urine",13),("bladder",13),
 ("reflex",14),("synapse",14),("neurone",14),("hormone",14),("insulin",14),("homeostasis",14),("auxin",14),("nerve",14),
 ("antibod",10),("pathogen",10),("vaccin",10),("immune",10),("antigen",10),
 ("gamete",16),("pollination",16),("placenta",16),("amniotic",16),("menstrual",16),("germination",16),
 ("genotype",17),("phenotype",17),("allele",17),("punnett",17),("pedigree",17),("dominant",17),("recessive",17),("chromosome",17),
 ("natural selection",18),("selective breeding",18),("adaptation",18),("adaptive feature",18),("variation",18),("xerophyte",18),("hydrophyte",18),
 ("genetic engineering",21),("genetic modification",21),("plasmid",21),("fermenter",21),("washing powder",21),("pectinase",21),("lactase",21),("penicillin",21),
 ("enzyme",5),("active site",5),("denatur",5),("substrate",5),("amylase",5),("catalase",5),("optimum",5),
 ("osmosis",3),("diffusion",3),("active transport",3),("water potential",3),("turgid",3),("plasmolys",3),("dialysis tubing",3),
 ("dichotomous",1),("classif",1),("kingdom",1),("vertebrate",1),("arthropod",1),("species",1),
 ("magnification",2),("organelle",2),("mitochondri",2),("chloroplast",2),("cell wall",2),
 ("antibiotic",15),("drug",15),("dna",4),("base",4)]

HDR = re.compile(r'(?m)^\s*(?:0610/\d\d/[A-Z]/[A-Z]/\d\d\s*© UCLES \d{4}.*|\[Turn over.*|© UCLES \d{4}.*)\s*$')
PAGENO = re.compile(r'(?m)^\s*\d{1,2}\s*$')
AXIS = re.compile(r'(?m)^\s*[\d\s]{6,}$')


def toks(t):
    t = re.sub(r'[^a-z0-9 ]', ' ', t.lower())
    return [w for w in t.split() if len(w) > 2 and w not in STOP and not w.isdigit()]


def clean(txt):
    return re.sub(r'-\n', '', PAGENO.sub('', AXIS.sub('', HDR.sub('', txt))))


def questions(pdf):
    from pypdf import PdfReader
    txt = clean("\n".join((p.extract_text() or '') for p in PdfReader(pdf).pages))
    pat = re.compile(r'(?m)^\s*(\d{1,2})\s+(?=\(a\)|[A-Z(])')
    cands = [(m.start(), int(m.group(1))) for m in pat.finditer(txt)]
    starts, cursor = [], 0
    for n in range(1, 10):
        for pos, k in cands:
            if k == n and pos >= cursor:
                starts.append(pos); cursor = pos + 1; break
        if len(starts) < n: break
    out = []
    for i, s in enumerate(starts):
        e = starts[i + 1] if i + 1 < len(starts) else len(txt)
        q = txt[s:e]
        out.append({'q': i + 1, 'text': q,
                    'marks': sum(int(x) for x in re.findall(r'\[(\d{1,2})\]', q))})
    return out


def build_vectors():
    lines = open(os.path.join(ROOT, 'syllabus_whole.md'), encoding='utf-8').read().split('\n')
    docs, topic = collections.defaultdict(list), None
    for l in lines:
        m = re.match(r'^## Topic (\d+) ', l)
        if m: topic = int(m.group(1)); continue
        if topic: docs[topic].append(l)
    T = json.load(open(os.path.join(ROOT, 'tools', 'topics.json'), encoding='utf-8'))
    for t in T:
        txt = open(os.path.join(ROOT, t['en']), encoding='utf-8').read()
        docs[t['n']].append(" ".join(re.findall(r'(?m)^#{2,4}\s+(.*)$', txt)))
    D = {k: collections.Counter(toks(' '.join(v))) for k, v in docs.items()}
    df = collections.Counter(); tdf = collections.Counter()
    for c in D.values():
        for w in c: df[w] += 1; tdf[w] += 1
    idf = {w: math.log((len(D) + 1) / (1 + d)) for w, d in df.items()}

    def vec(c):
        v = {w: (1 + math.log(n)) * idf.get(w, 0) * (1.0 if tdf[w] <= 4 else 0.15)
             for w, n in c.items() if w in idf}
        n = math.sqrt(sum(x * x for x in v.values())) or 1.0
        return {w: x / n for w, x in v.items()}
    return {k: vec(c) for k, c in D.items()}, vec


def score(text, DV, vec):
    t = text.lower(); qv = vec(collections.Counter(toks(text)))
    sims = {k: sum(qv.get(w, 0) * x for w, x in dv.items()) for k, dv in DV.items()}
    for kw, tp in BOOST:
        if kw in t: sims[tp] += 0.06
    return sorted(sims.items(), key=lambda x: -x[1])


def download(dest):
    os.makedirs(dest, exist_ok=True)
    for y in ('20', '21', '22', '23', '24', '25'):
        for s in ('s', 'w'):
            for v in ('41', '42', '43'):
                for kind in ('qp', 'ms'):
                    name = "0610_%s%s_%s_%s.pdf" % (s, y, kind, v)
                    path = os.path.join(dest, name)
                    if os.path.exists(path): continue
                    subprocess.run(["curl", "-sSL", "-m", "40", "-o", path,
                                    "%s/%s" % (MIRROR, name)], check=False)
                    if os.path.getsize(path) < 50000: os.remove(path)
    print("downloaded into", dest)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dir', default='/tmp/qp')
    ap.add_argument('--download')
    ap.add_argument('--json')
    ap.add_argument('--ratio', type=float, default=0.6)
    a = ap.parse_args()
    if a.download: download(a.download); return 0

    DV, vec = build_vectors()
    rows = []
    for f in sorted(glob.glob(os.path.join(a.dir, '*_qp_*.pdf'))):
        for q in questions(f):
            q['file'] = os.path.basename(f)
            q['sims'] = score(q['text'], DV, vec)
            rows.append(q)
    bad = collections.defaultdict(int)
    for q in rows: bad[q['file']] += q['marks']
    assert all(v == 80 for v in bad.values()), {k: v for k, v in bad.items() if v != 80}

    papers = sorted({q['file'] for q in rows})
    appear = collections.defaultdict(set); t1m = collections.Counter(); multi = 0
    for p in papers:
        seen = set()
        for q in [x for x in rows if x['file'] == p]:
            (t1, s1), (t2, s2) = q['sims'][0], q['sims'][1]
            seen.add(t1); t1m[t1] += q['marks']
            if s1 > 0 and s2 / s1 >= a.ratio:
                multi += 1; seen.add(t2)
        for t in seen: appear[t].add(p)
    tot = sum(q['marks'] for q in rows)
    order = sorted(range(1, 22), key=lambda t: -len(appear[t]))
    print("%d papers, %d questions, %d marks, cross-topic %.1f%%" %
          (len(papers), len(rows), tot, 100 * multi / len(rows)))
    print("T\t出现率\t分值占比")
    for t in order:
        print("T%d\t%.1f%%\t%.1f%%" % (t, 100 * len(appear[t]) / len(papers), 100 * t1m[t] / tot))
    if a.json:
        json.dump([{'file': q['file'], 'q': q['q'], 'marks': q['marks'],
                    'sims': q['sims'], 'head': re.sub(r'\s+', ' ', q['text'])[:90]} for q in rows],
                  open(a.json, 'w'), ensure_ascii=False)
    return 0


if __name__ == '__main__':
    sys.exit(main())
