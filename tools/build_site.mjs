#!/usr/bin/env node
/**
 * build_site.mjs — turn the 42 markdown topic files into a static website.
 *
 *   node tools/build_site.mjs                # -> ./_site
 *   node tools/build_site.mjs --out docs     # -> ./docs  (GitHub Pages: main /docs)
 *   node tools/build_site.mjs --out _site --strict   # exit 1 on any warning
 *   node tools/build_site.mjs --publish              # build, then copy into the repo root
 *                                                    # (GitHub Pages serves main / root)
 *
 * No dependencies: the GFM parser is vendored in tools/vendor/marked.min.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const { marked } = require(path.join(HERE, 'vendor', 'marked.min.js'));

// ---------------------------------------------------------------- cli
const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
};
const STRICT = argv.includes('--strict');
const PUBLISH = argv.includes('--publish');
const OUT = PUBLISH ? path.join(ROOT, '.site-build') : path.resolve(ROOT, opt('out', '_site'));
if (OUT === ROOT) throw new Error('拒绝把站点直接构建到仓库根目录（会删掉仓库）：请用 --publish');
const warnings = [];
const warn = (m) => { warnings.push(m); console.warn('  ! ' + m); };

// ---------------------------------------------------------------- data
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/data/topics.json'), 'utf8'));
const TOPICS = data.topics;
const byN = new Map(TOPICS.map((t) => [t.n, t]));
const SLUG = (t, lang) => `${t.slug}-${lang}.html`;
const SITE = 'IGCSE Biology 0610 学习手册';

// Diagrams that live on github.com in the markdown are served locally, so the site
// makes zero external requests (matters for readers in mainland China).
const IMG_MAP = {
  'https://github.com/user-attachments/assets/5e34b029-c766-44c7-95db-069fe8e92397':
    { file: 'assets/img/t06-leaf-diagram.jpg', cn: '叶片横切面示意图', en: 'Leaf cross-section diagram' },
  'https://github.com/user-attachments/assets/74929f5a-2af0-48e6-a11f-1175bc57b47c':
    { file: 'assets/img/t07-digestive.png', cn: '人类消化道示意图', en: 'Human digestive system diagram' },
};

const UI = {
  cn: {
    htmlLang: 'zh-CN', langLabel: '中文',
    searchPh: '搜索知识点、术语…（按 / 键）', searchEmpty: '没有找到匹配内容', searchCount: (n) => `${n} 条结果`,
    toc: '本页目录', sidebar: '章节目录', theme: '切换明暗主题', toTop: '回到顶部',
    pager: '翻页', about: '关于本手册', prev: '上一章', next: '下一章',
    home: '首页', topics: '全部章节', other: 'English',
    foot: '本笔记为个人学习整理，非剑桥官方出版物；知识点以 CAIE 0610（2026–2028）考纲为准。',
    kicker: (n, s) => `Topic ${n} · ${s} 个小节`, sections: '小节',
    heroTitle: 'IGCSE Biology 0610', heroSub: '2026–2028 考纲 · 中英双语 · 21 个 Topic 全覆盖',
    heroLead: '按考纲编号组织的中英双语学习手册：Core 与 Supplement 分级标注、考场陷阱、Paper 2 / Paper 4 答题模板与术语表。',
    ctaStart: '从 Topic 1 开始', ctaSearch: '搜索知识点',
    cardMore: '中 / EN', gridTitle: '21 个 Topic', gridNote: '点击进入，每章含 Core 与 Supplement 分级标注',
    syllabusNav: '考纲对照', noPage: '页面不存在', backHome: '返回首页',
  },
  en: {
    htmlLang: 'en', langLabel: 'English',
    searchPh: 'Search topics, terms…  (press /)', searchEmpty: 'No matches', searchCount: (n) => `${n} result${n === 1 ? '' : 's'}`,
    toc: 'On this page', sidebar: 'Topics', theme: 'Toggle theme', toTop: 'Back to top',
    pager: 'Pagination', about: 'About', prev: 'Previous', next: 'Next',
    home: 'Home', topics: 'All topics', other: '中文',
    foot: 'Personal study notes, not an official Cambridge publication. Content follows the CAIE 0610 syllabus (2026–2028).',
    kicker: (n, s) => `Topic ${n} · ${s} sections`, sections: 'sections',
    heroTitle: 'IGCSE Biology 0610', heroSub: '2026–2028 syllabus · bilingual · all 21 topics',
    heroLead: 'Bilingual study notes organised by syllabus numbering: Core/Supplement tagging, exam traps, Paper 2 / Paper 4 answer templates and glossaries.',
    ctaStart: 'Start with Topic 1', ctaSearch: 'Search the notes',
    cardMore: '中 / EN', gridTitle: 'All 21 topics', gridNote: 'Open a topic — every chapter is tagged Core / Supplement',
    syllabusNav: 'Syllabus map', noPage: 'Page not found', backHome: 'Back to home',
  },
};

// ---------------------------------------------------------------- markdown helpers
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stripTags = (s) => s.replace(/<[^>]+>/g, '');
const decodeEntities = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const plainText = (html) => decodeEntities(stripTags(html));

function slugifyId(text, used) {
  const num = /^(\d+(?:\.\d+)*)/.exec(text.replace(/^<[^>]+>/g, '').trim());
  let base = num ? 's' + num[1].replace(/\./g, '-') : '';
  if (!base) {
    base = text.toLowerCase().replace(/[^\w\u4e00-\u9fff]+/g, '-').replace(/^-+|-+$/g, '');
    if (!base) base = 'sec';
  }
  let id = base, i = 1;
  while (used.has(id)) id = `${base}-${++i}`;
  used.add(id);
  return id;
}

const CREDIT_RE = /^[-*]\s+(这份笔记由 LG-leo|我的其他课程笔记|This note is maintained by|My other notes)/;

function markdownToHtml(md, lang = 'cn') {
  md = md.split('\n').filter((l) => !CREDIT_RE.test(l)).join('\n');
  marked.setOptions({ gfm: true, breaks: false, pedantic: false });
  let html = marked.parse(md);

  // headings: stable ids + self link
  const used = new Set();
  const headings = [];
  html = html.replace(/<h([1-4])>([\s\S]*?)<\/h\1>/g, (_m, lvl, inner) => {
    const text = plainText(inner).replace(/\s+/g, ' ').trim();
    const id = lvl === '1' ? 'top' : slugifyId(text, used);
    headings.push({ lvl: +lvl, id, text });
    const body = inner.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$2');
    return `<h${lvl} id="${id}">${body}<a class="hlink" href="#${id}" aria-label="链接到此标题">#</a></h${lvl}>`;
  });

  // tables get a scroll container
  html = html.replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, '</table></div>');

  // blockquotes become typed callouts
  html = html.replace(/<blockquote>/g, (m, off, whole) => {
    const peek = whole.slice(off, off + 400);
    let kind = 'note';
    if (/陷阱|Trap|Common error|易错/i.test(peek)) kind = 'warn';
    else if (/Paper\s*[24]|考试|Exam|答题|Mark ?Scheme|高分/i.test(peek)) kind = 'exam';
    else if (/编号对照|Numbering|口径|Scope note|本文档|完整|Complete|🔬/i.test(peek)) kind = 'meta';
    return `<blockquote class="callout callout--${kind}">`;
  });

  // verbatim code must never be rewritten: stash it, restore after the label pass
  const stash = [];
  html = html.replace(/<(pre|code)\b[\s\S]*?<\/\1>/g, (m) => {
    stash.push(m);
    return `\u0000${stash.length - 1}\u0000`;
  });

  // syllabus labels -> badges
  html = html
    .replace(/(（Supplement）|\(Supplement\))/g, '<span class="b b--sup">Supplement</span>')
    .replace(/(（Core）|\(Core\))/g, '<span class="b b--core">Core</span>')
    .replace(/(（超纲拓展）|\(Beyond syllabus\))/g, '<span class="b b--out">超纲</span>')
    // statement-indexed form used by some files: (Syllabus Core 5) / (Syllabus Supplement 7)
    .replace(/[（(]Syllabus\s+(Core|Supplement)\s+([0-9][0-9a-z ,–\-]*(?:\([a-z]\))?)[)）]/g,
      (_m, kind, num) => `<span class="b b--${kind === 'Core' ? 'core' : 'sup'}">${kind} ${num.trim()}</span>`)
    // statement + gloss form: （Core 6：diet 与 exercise 的作用）
    .replace(/[（(](Core|Supplement)\s+(\d+(?:\.\d+)*[a-z]?(?:\([a-z]\))?)\s*[：:]\s*([^）)]{1,120})[)）]/g,
      (_m, kind, num, txt) => `<span class="b b--${kind === 'Core' ? 'core' : 'sup'}">${kind} ${num}</span>（${txt.trim()}）`)
    // "Supplement only" / "仅 Supplement" — whole-section supplements (8.4, 17.2/17.3)
    .replace(/[（(](Supplement only|仅\s?Supplement)[)）]/g,
      (_m, label) => `<span class="b b--sup">${label}</span>`)
    // bold-only label inside syllabus-mapping tables: **Core**（8.1 C1）
    // Only when it reads as a label (followed by a bracket/colon/separator/end of cell),
    // otherwise it is ordinary emphasis: "the **Core** statements …" must stay prose.
    .replace(/<strong>(Core|Supplement)<\/strong>(?=\s*[（()）：:，,、<]|\s*$)/g,
      (_m, kind) => `<span class="b b--${kind === 'Core' ? 'core' : 'sup'}">${kind}</span>`);

  html = html.replace(/\u0000(\d+)\u0000/g, (_m, i) => stash[+i]);

  // local diagrams: rewrite markdown images to bundled files, add alt/lazy/class
  html = html.replace(/<img\b([^>]*)>/g, (m, attrs) => {
    const src = (/src="([^"]*)"/.exec(attrs) || [])[1] || '';
    if (/^https?:\/\/mirrors\.creativecommons\.org\//.test(src)) return ''; // decorative licence icons
    const hit = IMG_MAP[src];
    if (!hit) return m;
    return `<img class="doc-img" src="${hit.file}" alt="${esc(hit[lang] || hit.en)}" loading="lazy" decoding="async">`;
  });

  html = html.replace(/^\s*<hr>\s*/, '');

  // the rail TOC must show exactly what the article shows (badges included),
  // so it is collected from the transformed HTML, not from the raw heading text
  const tocItems = [];
  html.replace(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g, (_m, lvl, id, inner) => {
    tocItems.push({ lvl: +lvl, id, html: inner.replace(/<a class="hlink"[\s\S]*?<\/a>/, '').trim() });
    return '';
  });
  return { html, headings, tocItems };
}

// ---------------------------------------------------------------- page chrome
function sidebarHtml(activeN, lang) {
  const t = UI[lang];
  return TOPICS.map((x) => {
    const title = x[lang].title;
    const on = x.n === activeN ? ' aria-current="page"' : '';
    return `<a class="topic-link${x.n === activeN ? ' is-active' : ''}" href="${SLUG(x, lang)}"${on}>` +
      `<span class="topic-no">${x.n}</span><span class="topic-title">${esc(title)}</span>` +
      `<span class="topic-flag" title="CN / EN">${lang === 'cn' ? '中' : 'EN'}</span></a>`;
  }).join('\n');
}

function pagerHtml(topic, lang) {
  const t = UI[lang];
  const prev = byN.get(topic.n - 1), next = byN.get(topic.n + 1);
  const a = (x, cls, lbl) => x
    ? `<a class="pg ${cls}" href="${SLUG(x, lang)}"><span class="pg-lbl">${lbl}</span><span class="pg-title">${esc(x[lang].title)}</span></a>`
    : '<span class="pg pg--empty"></span>';
  return a(prev, 'pg--prev', '← ' + t.prev) + a(next, 'pg--next', t.next + ' →');
}

function tocHtml(items) {
  if (!items || !items.length) return '';
  const out = [];
  let open = false;
  for (const h of items) {
    if (h.lvl === 2) {
      if (open) out.push('</ul></li>');
      out.push(`<li class="toc-h2"><a href="#${h.id}">${h.html}</a><ul>`);
      open = true;
    } else out.push(`<li class="toc-h3"><a href="#${h.id}">${h.html}</a></li>`);
  }
  if (open) out.push('</ul></li>');
  return `<ul>${out.join('')}</ul>`;
}

function crumbsHtml(parts) {
  return parts.map((p, i) => p.href
    ? `<a href="${p.href}">${esc(p.label)}</a>`
    : `<span aria-current="page">${esc(p.label)}</span>`).join('<span class="crumb-sep" aria-hidden="true">/</span>');
}

const TPL = fs.readFileSync(path.join(ROOT, 'web/template.html'), 'utf8');
function render(vars) {
  return TPL.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
}

function writePage(file, html) {
  const p = path.join(OUT, file);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, html);
}

// ---------------------------------------------------------------- pages
function topicPage(topic, lang) {
  const t = UI[lang], other = lang === 'cn' ? 'en' : 'cn';
  const src = fs.readFileSync(path.join(ROOT, topic[lang].file), 'utf8');
  const lines = src.split('\n');
  const h1i = lines.findIndex((l) => /^#\s/.test(l));
  const h1 = lines[h1i].replace(/^#\s*/, '').trim();
  const body = lines.slice(h1i + 1).join('\n');
  const { html, headings, tocItems } = markdownToHtml(body, lang);

  const kicker = `<div class="doc-kicker"><span class="kicker-num">T${String(topic.n).padStart(2, '0')}</span><span>${esc(t.kicker(topic.n, topic.sections.length))}</span></div>`;
  const title = h1.replace(/^IGCSE Biology 0610\s*[–-]\s*/, '').replace(/^Topic\s+\d+\s*:\s*/, '');
  const h1html = `<h1 class="doc-title" id="top">${esc(title)}<a class="hlink" href="#top" aria-label="链接到此标题">#</a></h1>`;

  const vars = {
    HTML_LANG: t.htmlLang, LANG: lang, TITLE: `${title} · ${SITE}`,
    DESC: `${topic[lang].title} — ${t.kicker(topic.n, topic.sections.length)}. IGCSE Biology 0610 双语学习手册.`,
    SEARCH_PH: t.searchPh, THEME_LABEL: t.theme, TOTOP_LABEL: t.toTop,
    SIDEBAR_LABEL: t.sidebar, TOC_LABEL: t.toc, PAGER_LABEL: t.pager, ABOUT_LABEL: t.about, SYLLABUS_LABEL: t.syllabusNav,
    OTHER_LANG: other, OTHER_LANG_HREF: SLUG(topic, other), OTHER_LANG_LABEL: t.other,
    OTHER_LANG_TITLE: other === 'cn' ? '切换到中文' : 'Switch to English',
    FOOT_NOTE: t.foot, TOPIC_NO: topic.n,
    CRUMBS: crumbsHtml([{ label: t.home, href: 'index.html' }, { label: `Topic ${topic.n}` }]),
    SIDEBAR: sidebarHtml(topic.n, lang), TOC: tocHtml(tocItems),
    PAGER: pagerHtml(topic, lang), BODY: kicker + h1html + html,
    I18N: JSON.stringify({ searchEmpty: t.searchEmpty, searchCount: t.searchCount(0).replace(/^0\s*/, ''), toc: t.toc, copied: lang === 'cn' ? '链接已复制' : 'Link copied' }).replace(/</g, '\\u003c'),
  };
  const extImg = /<img\b[^>]*src="https?:\/\//.exec(html);
  if (extImg) warn(`${topic[lang].file}: 仍有外链图片 ${extImg[0].slice(0, 90)}`);
  writePage(SLUG(topic, lang), render(vars));

  // syllabus check: H2 numbers must equal the official sections of this topic
  const h2 = headings.filter((h) => h.lvl === 2).map((h) => (/^(\d+\.\d+)/.exec(h.text) || [])[1]).filter(Boolean);
  const want = topic.sections.map((s) => s.id);
  const missing = want.filter((w) => !h2.includes(w));
  const extra = h2.filter((h) => !want.includes(h));
  if (missing.length || extra.length) warn(`${topic[lang].file}: H2 与考纲小节不一致 缺[${missing}] 多[${extra}]`);

  // search chunks
  const chunks = [];
  const parts = html.split(/(?=<h[23] id=)/);
  let cur = { id: 'top', h: title, x: '' };
  for (const part of parts) {
    const m = /^<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/.exec(part);
    if (m) {
      if (cur.x.trim()) chunks.push(cur);
      const headTxt = plainText(m[3].replace(/<a class="hlink"[\s\S]*?<\/a>/, '')).replace(/\s+/g, ' ').trim();
      cur = { id: m[2], h: headTxt, x: stripTags(part.slice(m[0].length)) };
    } else cur.x += ' ' + stripTags(part);
  }
  if (cur.x.trim()) chunks.push(cur);
  for (const c of chunks) c.x = plainText(c.x).replace(/\s+/g, ' ').trim().slice(0, 1400);
  return { u: SLUG(topic, lang), n: topic.n, g: lang, title: topic[lang].title, s: chunks.filter((c) => c.x) };
}

function indexPage(lang) {
  const t = UI[lang], other = lang === 'cn' ? 'en' : 'cn';
  const cards = TOPICS.map((x) => `
    <li class="card">
      <a class="card-main" href="${SLUG(x, lang)}">
        <span class="card-no">${String(x.n).padStart(2, '0')}</span>
        <span class="card-body"><span class="card-title">${esc(x[lang].title)}</span>
        <span class="card-sub">${esc(x[other].title)}</span></span>
        <span class="card-meta">${x.sections.length} ${t.sections}</span>
      </a>
      <a class="card-alt" href="${SLUG(x, other)}" hreflang="${other}" title="${t.other}">${other === 'cn' ? '中文' : 'EN'}</a>
    </li>`).join('');
  const body = `
<section class="hero">
  <p class="hero-kicker">Cambridge IGCSE · 0610 (9-1 0970)</p>
  <h1 class="hero-title">${t.heroTitle}</h1>
  <p class="hero-sub">${t.heroSub}</p>
  <p class="hero-lead">${t.heroLead}</p>
  <p class="hero-cta"><a class="btn btn--primary" href="${SLUG(TOPICS[0], lang)}">${t.ctaStart}</a>
     <a class="btn" href="syllabus.html">${t.syllabusNav}</a>
     <a class="btn" href="${lang === 'cn' ? 't01-en.html' : 't01-cn.html'}" hreflang="${other}">${t.other}</a></p>
</section>
<section class="grid-wrap">
  <h2 class="grid-title">${t.gridTitle}</h2>
  <p class="grid-note">${t.gridNote}</p>
  <ul class="card-grid">${cards}</ul>
</section>`;
  writePage(lang === 'cn' ? 'index.html' : 'index-en.html', render({
    HTML_LANG: t.htmlLang, LANG: lang, TITLE: `${t.heroTitle} · ${t.heroSub}`, DESC: t.heroLead,
    SEARCH_PH: t.searchPh, THEME_LABEL: t.theme, TOTOP_LABEL: t.toTop, SIDEBAR_LABEL: t.sidebar,
    TOC_LABEL: t.toc, PAGER_LABEL: t.pager, ABOUT_LABEL: t.about, SYLLABUS_LABEL: t.syllabusNav, FOOT_NOTE: t.foot, TOPIC_NO: 0,
    OTHER_LANG: other, OTHER_LANG_HREF: other === 'cn' ? 'index.html' : 'index-en.html', OTHER_LANG_LABEL: t.other,
    OTHER_LANG_TITLE: other === 'cn' ? '切换到中文' : 'Switch to English',
    CRUMBS: crumbsHtml([{ label: t.home }]), SIDEBAR: sidebarHtml(0, lang), TOC: '',
    PAGER: '', BODY: body,
    I18N: JSON.stringify({ searchEmpty: t.searchEmpty, copied: lang === 'cn' ? '链接已复制' : 'Link copied' }),
  }));
}

function docPage(srcFile, outFile, title, crumbLabel, lang) {
  const t = UI[lang], other = lang === 'cn' ? 'en' : 'cn';
  const src = fs.readFileSync(path.join(ROOT, srcFile), 'utf8');
  const { html, headings, tocItems } = markdownToHtml(src, lang);
  writePage(outFile, render({
    HTML_LANG: t.htmlLang, LANG: lang, TITLE: `${title} · ${SITE}`, DESC: title,
    SEARCH_PH: t.searchPh, THEME_LABEL: t.theme, TOTOP_LABEL: t.toTop, SIDEBAR_LABEL: t.sidebar,
    TOC_LABEL: t.toc, PAGER_LABEL: t.pager, ABOUT_LABEL: t.about, SYLLABUS_LABEL: t.syllabusNav, FOOT_NOTE: t.foot, TOPIC_NO: 0,
    OTHER_LANG: other, OTHER_LANG_HREF: outFile, OTHER_LANG_LABEL: t.other, OTHER_LANG_TITLE: t.other,
    CRUMBS: crumbsHtml([{ label: t.home, href: 'index.html' }, { label: crumbLabel }]),
    SIDEBAR: sidebarHtml(0, lang), TOC: tocHtml(tocItems), PAGER: '', BODY: html,
    I18N: JSON.stringify({ searchEmpty: t.searchEmpty }),
  }));
  return headings;
}

// ---------------------------------------------------------------- run
console.log(`building site -> ${OUT}`);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const index = [];
for (const topic of TOPICS) for (const lang of ['cn', 'en']) {
  index.push(topicPage(topic, lang));
  const f = topic[lang].file;
  const bytes = fs.statSync(path.join(ROOT, f)).size;
  if (bytes < 2000) warn(`${f}: 文件异常小 (${bytes}B)`);
}
indexPage('cn'); indexPage('en');
docPage('README.md', 'about.html', UI.cn.about, UI.cn.about, 'cn');
docPage('syllabus_CAIE_26~28.md', 'syllabus.html', '考纲对照 / Syllabus map', '考纲对照 / Syllabus map', 'cn');

fs.writeFileSync(path.join(OUT, 'search.json'), JSON.stringify(index));

// 404
writePage('404.html', render({
  HTML_LANG: 'zh-CN', LANG: 'cn', TITLE: `404 · ${SITE}`, DESC: UI.cn.noPage,
  SEARCH_PH: UI.cn.searchPh, THEME_LABEL: UI.cn.theme, TOTOP_LABEL: UI.cn.toTop,
  SIDEBAR_LABEL: UI.cn.sidebar, TOC_LABEL: UI.cn.toc, PAGER_LABEL: UI.cn.pager,
  ABOUT_LABEL: UI.cn.about, SYLLABUS_LABEL: UI.cn.syllabusNav, FOOT_NOTE: UI.cn.foot, TOPIC_NO: 0,
  OTHER_LANG: 'en', OTHER_LANG_HREF: '404.html', OTHER_LANG_LABEL: 'English', OTHER_LANG_TITLE: 'English',
  CRUMBS: '', SIDEBAR: sidebarHtml(0, 'cn'), TOC: '', PAGER: '',
  BODY: `<h1 class="doc-title">404</h1><p>${UI.cn.noPage}。 <a href="index.html">${UI.cn.backHome}</a></p><p>${UI.en.noPage}. <a href="index.html">${UI.en.backHome}</a></p>`,
  I18N: JSON.stringify({ searchEmpty: UI.cn.searchEmpty }),
}));

// assets
fs.cpSync(path.join(ROOT, 'web/assets'), path.join(OUT, 'assets'), { recursive: true });
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

if (PUBLISH) publishToRoot();

function publishToRoot() {
  // GitHub Pages for this repo is "Deploy from a branch: main / (root)". Generating the
  // site straight into the root would nuke the repo, so we build in .site-build and copy
  // the produced files over the top. Only files this build produces are touched.
  if (OUT === ROOT) throw new Error('refuse to publish into the repo root');
  const produced = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else produced.push(path.relative(OUT, p));
    }
  })(OUT);

  const skip = new Set(['.nojekyll']); // keep Jekyll enabled at the repo root (old IG_*.html URLs keep working)
  const keep = produced.filter((f) => !skip.has(path.basename(f)));
  const keepSet = new Set(keep);

  let removed = 0;
  for (const f of fs.readdirSync(ROOT)) {
    if (/^t\d\d-(cn|en)\.html$/.test(f) && !keepSet.has(f)) { fs.rmSync(path.join(ROOT, f)); removed++; }
  }
  for (const f of keep) {
    const dest = path.join(ROOT, f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(OUT, f), dest);
  }
  console.log(`published ${keep.length} files into the repo root${removed ? `, removed ${removed} stale page(s)` : ''}`);
}

const pages = fs.readdirSync(OUT).filter((f) => f.endsWith('.html')).length;
const kb = (p) => Math.round(fs.statSync(p).size / 1024);
console.log(`done: ${pages} html pages, search.json ${Math.round(fs.statSync(path.join(OUT, 'search.json')).size / 1024)}KB, ${warnings.length} warning(s)`);
if (STRICT && warnings.length) process.exit(1);
