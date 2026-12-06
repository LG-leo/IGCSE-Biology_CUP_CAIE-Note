#!/usr/bin/env node
/**
 * check_site.mjs — 零依赖的静态站产物验证器（site-qa）。
 *
 *   node tools/check_site.mjs                 # 默认检查 ./_site
 *   node tools/check_site.mjs --dir /tmp/qa-site
 *   node tools/check_site.mjs --dir _site --strict   # warning 也算失败
 *
 * 输出格式: `ERROR|WARN file:line — 说明`，末行 `N pages, E errors, W warnings`。
 * 约定：assets/style.css 与 assets/app.js 由别的 agent 并发产出，缺失只报 WARN。
 */
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (n, d) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const DIR = path.resolve(opt('dir', '_site'));
const STRICT = argv.includes('--strict');

const findings = [];
const err = (file, line, msg) => findings.push({ lv: 'ERROR', file, line, msg });
const warn = (file, line, msg) => findings.push({ lv: 'WARN', file, line, msg });

if (!fs.existsSync(DIR) || !fs.statSync(DIR).isDirectory()) {
  console.error(`ERROR ${DIR}:0 — 目录不存在（先跑 node tools/build_site.mjs --out <dir>）`);
  process.exit(1);
}

const files = fs.readdirSync(DIR).sort();
const html = files.filter((f) => f.endsWith('.html'));
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const has = (f) => files.includes(f);                     // 仅顶层条目
const exists = (rel) => fs.existsSync(path.join(DIR, rel)); // 支持 assets/xxx 嵌套路径
const T = new Map(html.map((f) => [f, read(f)]));
const lineOf = (s, i) => s.slice(0, i).split('\n').length;
const firstLine = (s, re) => { const m = re.exec(s); return m ? lineOf(s, m.index) : 1; };
const tagsOf = (s, name) => s.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) || [];
const attr = (tag, a) => { const m = new RegExp(`\\b${a}\\s*=\\s*"([^"]*)"`, 'i').exec(tag); return m ? m[1] : null; };
const idsOf = (s) => new Set((s.match(/\sid="([^"]+)"/g) || []).map((x) => x.slice(5, -1)));

// ─────────────────────────────────────────────── A 结构与残留
const PH = [
  ['{{', /\{\{/g], ['}}', /\}\}/g], ['<undefined>', /<undefined>/g],
  ['[object Object]', /\[object Object\]/g], ['NaN', /(?<![A-Za-z])NaN(?![A-Za-z0-9])/g],
];
for (const f of [...html, ...(has('search.json') ? ['search.json'] : [])]) {
  const s = f === 'search.json' ? read(f) : T.get(f);
  const hits = PH.map(([n, re]) => [n, (s.match(re) || []).length]).filter(([, c]) => c > 0);
  if (hits.length) err(f, firstLine(s, /\{\{|<undefined>|\[object Object\]|(?<![A-Za-z])NaN(?![A-Za-z0-9])/),
    `未替换占位符 ${hits.map(([n, c]) => `${n} ×${c}`).join(', ')}`);
}

// 双重转义：TOC/标题文本已被 marked 转义过一次，再 esc() 会产出 &amp;amp; 之类，用户会看到 "&amp;"
const DBL = /&amp;(?:amp|lt|gt|quot|(#39)|nbsp);/g;
for (const f of html) {
  const s = T.get(f);
  const hits = [...s.matchAll(DBL)];
  if (hits.length) err(f, lineOf(s, hits[0].index), `双重转义实体 ×${hits.length}（如 ${s.slice(hits[0].index, hits[0].index + 24).split('\n')[0]}，浏览器会原样显示实体名）`);
}

const EXP = [];
for (let n = 1; n <= 21; n++) for (const g of ['cn', 'en']) EXP.push(`t${String(n).padStart(2, '0')}-${g}.html`);
const gotTopic = files.filter((f) => /^t\d\d-/.test(f));
for (const m of EXP) if (!has(m)) err(m, 0, '缺少页面（21 号 × 2 语言应齐全）');
for (const f of gotTopic) if (!EXP.includes(f)) err(f, 0, '多余的 /^t\\d\\d-/ 产物');
if (gotTopic.length !== 42) err(`t*-*.html`, 0, `topic 页数量 = ${gotTopic.length}（应为 42）`);

// `.nojekyll` is only required for Jekyll-less output; the repo-root publish keeps Jekyll
// on (so old IG_*.html links survive) and ships _config.yml instead.
const jekyllMode = exists('_config.yml');
const required = ['index.html', 'index-en.html', 'about.html', 'syllabus.html', '404.html', 'search.json']
  .concat(jekyllMode ? [] : ['.nojekyll']);
for (const req of required) {
  if (!exists(req)) {
    const hint = req === 'index-en.html' && has('index.html') && /<html[^>]+lang="en"/i.test(T.get('index.html'))
      ? '；index.html 内容为 lang="en" 且卡片指向 tNN-en.html → build 的 indexPage() 两语言都写 index.html，CN 首页被覆盖'
      : '';
    err(req, 0, `缺少必需产物${hint}`);
  }
}

for (const f of html) {
  const s = T.get(f);
  if (!/<html[^>]+\blang="[^"]+"/i.test(s)) err(f, 1, '缺 <html lang>');
  if (!/<meta[^>]+name="viewport"/i.test(s)) err(f, 1, '缺 viewport meta');
  const ti = /<title>([\s\S]*?)<\/title>/i.exec(s);
  if (!ti || !ti[1].trim()) err(f, 1, '<title> 为空或缺失');
  const h1 = s.match(/<h1\b/gi) || [];
  if (h1.length !== 1) err(f, firstLine(s, /<h1\b/i), `h1 数量 = ${h1.length}（应为 1）`);
}

// 正文长度：landing / 错误页按设计就短，只查内容页（topic + about + syllabus）
const SHORT_OK = new Set(['index.html', 'index-en.html', '404.html']);
for (const f of html) {
  if (SHORT_OK.has(f)) continue;
  const m = /<article[^>]*id="doc"[^>]*>([\s\S]*?)<\/article>/i.exec(T.get(f));
  const len = (m ? m[1] : '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().length;
  if (len < 3000) err(f, m ? lineOf(T.get(f), m.index) : 1, `正文仅 ${len} 字符（<3000，疑似内容丢失）`);
}

for (const f of html) {
  const s = T.get(f), seen = new Map();
  for (const id of (s.match(/\sid="([^"]+)"/g) || []).map((x) => x.slice(5, -1))) seen.set(id, (seen.get(id) || 0) + 1);
  const dup = [...seen].filter(([, c]) => c > 1);
  if (dup.length) err(f, firstLine(s, new RegExp(`\\sid="${dup[0][0]}"`)), `id 重复: ${dup.map(([k, c]) => `${k}(×${c})`).join(', ')}`);
}

// ─────────────────────────────────────────────── B 链接与锚点
const MISSING_OK = new Set(['assets/style.css', 'assets/app.js']); // 并发产出中：缺失降级为 WARN
const idsCache = new Map();
const idsFor = (f) => { if (!idsCache.has(f)) idsCache.set(f, has(f) ? idsOf(T.get(f) || read(f)) : new Set()); return idsCache.get(f); };
for (const f of html) {
  const s = T.get(f);
  for (const m of s.matchAll(/(?:href|src)="([^"]*)"/g)) {
    const v = m[1], ln = lineOf(s, m.index);
    if (!v || v.startsWith('#') || /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(v)) continue;
    if (v.startsWith('/')) { err(f, ln, `绝对路径链接 href/src="${v}"（站点须可任意前缀部署）`); continue; }
    const [target, frag] = v.split('#');
    if (!target) continue;
    if (!exists(target)) {
      if (MISSING_OK.has(target)) warn(f, ln, `目标缺失（允许，并发产出中）: ${target}`);
      else err(f, ln, `相对链接目标不存在: ${target}`);
      continue;
    }
    if (frag && !idsFor(target).has(decodeURIComponent(frag))) err(f, ln, `锚点 #${frag} 在 ${target} 中不存在`);
  }
  // 外部资源：<link>/<script>/<img> 不得加载外站（<a href> 指向 GitHub/CC 允许）
  for (const m of s.matchAll(/<(link|script|img)\b[^>]*>/gi)) {
    const ln = lineOf(s, m.index);
    for (const a of ['src', 'href']) {
      const v = attr(m[0], a);
      if (v && /^https?:\/\//i.test(v)) err(f, ln, `外部资源 <${m[1].toLowerCase()}> ${a}="${v.slice(0, 72)}"`);
    }
  }
}

for (const f of html) {
  const s = T.get(f), anchors = tagsOf(s, 'a').map((tg) => ({ tg, cls: attr(tg, 'class') || '', href: attr(tg, 'href') || '', cur: attr(tg, 'aria-current') }));
  const links = anchors.filter((x) => /(^|\s)topic-link(\s|$)/.test(x.cls));
  if (links.length !== 21) err(f, firstLine(s, /class="topic-link/), `侧栏 .topic-link = ${links.length}（应为 21）`);
  const active = links.filter((x) => /(^|\s)is-active(\s|$)/.test(x.cls) || x.cur === 'page');
  if (/^t\d\d-(cn|en)\.html$/.test(f)) {
    if (active.length !== 1) err(f, firstLine(s, /class="topic-link/), `当前页 .is-active/aria-current 数量 = ${active.length}（应为 1）`);
    else if (active[0].href !== f) err(f, lineOf(s, s.indexOf(active[0].tg)), `.is-active 指向 ${active[0].href} 而非本页 ${f}`);
  } else if (active.length) err(f, firstLine(s, /is-active/), `非 topic 页不应有激活项（${active.length} 个）`);
}

// ─────────────────────────────────────────────── C 中英对等
const h34 = (s) => (s.match(/<h[34]\b/gi) || []).length;
const tocLinks = (s) => { const m = /<nav[^>]*id="pageToc"[^>]*>([\s\S]*?)<\/nav>/i.exec(s); return m ? (m[1].match(/href="#/g) || []).length : 0; };
for (let n = 1; n <= 21; n++) {
  const nn = String(n).padStart(2, '0'), cn = `t${nn}-cn.html`, en = `t${nn}-en.html`;
  if (!has(cn) || !has(en)) continue;
  const [a, b] = [h34(T.get(cn)), h34(T.get(en))];
  if (a !== b) err(cn, firstLine(T.get(cn), /<h[34]\b/i), `h3+h4 数量 CN=${a} vs EN=${b}（${en}）不一致`);
  const [ta, tb] = [tocLinks(T.get(cn)), tocLinks(T.get(en))];
  if (Math.abs(ta - tb) > 2) err(cn, 1, `#pageToc 链接数 CN=${ta} vs EN=${tb}（差 ${Math.abs(ta - tb)} > 2）`);
}

// ─────────────────────────────────────────────── D search.json
if (has('search.json')) {
  let sj = null;
  try { sj = JSON.parse(read('search.json')); } catch (e) { err('search.json', 1, `JSON 解析失败: ${e.message}`); }
  if (sj) {
    if (!Array.isArray(sj)) err('search.json', 1, '顶层不是数组');
    else {
      if (sj.length !== 42) err('search.json', 1, `条目数 = ${sj.length}（应为 42）`);
      let chunks = 0, empty = 0;
      for (const e of sj) {
        const u = e && e.u;
        chunks += Array.isArray(e.s) ? e.s.length : 0;
        if (!u || !exists(u)) { err('search.json', 1, `u="${u}" 对应文件不存在`); continue; }
        const want = `t${String(e.n).padStart(2, '0')}-${e.g}.html`;
        if (u !== want) err('search.json', 1, `n/g 与文件名不符: u=${u} 但 n=${e.n} g=${e.g}`);
        const ids = idsFor(u);
        for (const c of e.s || []) {
          if (!c || typeof c.x !== 'string' || !c.x.trim()) { empty++; continue; }
          if (!ids.has(c.id)) err('search.json', 1, `${u}: 检索片段 id="${c.id}" 在页面中不存在`);
        }
      }
      if (chunks <= 600) err('search.json', 1, `chunk 总数 = ${chunks}（应 > 600，疑似正文被删/切片退化）`);
      if (empty) err('search.json', 1, `${empty} 个 chunk 的 x 为空`);
    }
  }
}

// ─────────────────────────────────────────────── E 资源
const cssPath = 'assets/style.css', jsPath = 'assets/app.js';
let css = null, cssNC = null;
if (!exists(cssPath)) warn(cssPath, 0, '缺失（并发产出中，不算 ERROR）');
else {
  css = read(cssPath);
  cssNC = css.replace(/\/\*[\s\S]*?\*\//g, ''); // 去注释后再判，避免「注释里提到 @import」误报
  const open = (cssNC.match(/\{/g) || []).length, close = (cssNC.match(/\}/g) || []).length;
  if (open !== close) err(cssPath, 1, `花括号不平衡: { ×${open} vs } ×${close}`);
  if (/@import\b/i.test(cssNC)) err(cssPath, firstLine(cssNC, /@import/i), '含 @import（会触发外部请求）');
  if (/url\(\s*['"]?https?:/i.test(cssNC)) err(cssPath, firstLine(cssNC, /url\(\s*['"]?https?:/i), '含 url(http…) 外部资源');
}
let js = null;
if (!exists(jsPath)) warn(jsPath, 0, '缺失（并发产出中，不算 ERROR）');
else {
  js = read(jsPath);
  const stripped = js.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
    .map((l) => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
  if (/(?:https?:\/\/)/i.test(stripped)) err(jsPath, firstLine(stripped, /https?:\/\//i), '注释外出现 http(s):// 字面量');
  if (/document\.write\s*\(/.test(stripped)) err(jsPath, firstLine(stripped, /document\.write/), '使用了 document.write');
}

// 类覆盖率（CSS 缺失则跳过，避免 40+ 条误报）
const IGNORE = new Set(['sr-item', 'sr-head', 'sr-crumb', 'sr-snip', 'sr-count', 'sr-empty',
  'is-open', 'is-active', 'nav-open', 'search-unavailable']);
if (js) for (const m of js.matchAll(/classList\.(?:add|remove|toggle)\(\s*['"]([^'"]+)['"]/g)) m[1].split(/\s+/).forEach((c) => IGNORE.add(c));
if (!css) warn(cssPath, 0, 'CSS 缺失 → 跳过类覆盖率检查（E15）');
else {
  const usedIn = new Map();
  for (const f of html) {
    const s = T.get(f);
    for (const m of s.matchAll(/class="([^"]*)"/g)) for (const c of m[1].trim().split(/\s+/).filter(Boolean)) {
      if (!usedIn.has(c)) usedIn.set(c, [f, lineOf(s, m.index)]);
    }
  }
  const defined = new Set();
  const cssCode = cssNC.replace(/url\([^)]*\)/gi, ' ').replace(/"[^"]*"|'[^']*'/g, ' ');
  for (const m of cssCode.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) defined.add(m[1]);
  for (const [c, [f, ln]] of usedIn) {
    if (!defined.has(c) && !IGNORE.has(c)) warn(f, ln, `HTML 用了但 CSS 未定义类: .${c}`);
  }
  const unused = [...defined].filter((c) => !usedIn.has(c) && !IGNORE.has(c));
  if (unused.length) warn(cssPath, 0, `CSS 定义了但从未使用: ${unused.length} 个: ${unused.slice(0, 12).join(' ')}${unused.length > 12 ? ' …' : ''}`);
}

if (!exists('assets/favicon.svg')) err('assets/favicon.svg', 0, '缺失');
else {
  const svg = read('assets/favicon.svg');
  if (!/^\s*(?:<\?xml[^>]*>\s*)?<svg/i.test(svg)) err('assets/favicon.svg', 1, '不是以 <svg 开头的 SVG');
}

// ─────────────────────────────────────────────── F 内容合理性
for (const f of html.filter((x) => /^t\d\d-/.test(x))) {
  const s = T.get(f);
  const cnt = (cls) => (s.match(new RegExp(`class="[^"]*\\b${cls}\\b`, 'g')) || []).length;
  if (!cnt('b--sup')) warn(f, 1, '无 b--sup（Supplement）徽章');
  if (!cnt('b--core')) warn(f, 1, '无 b--core（Core）徽章');
}
const BANNED = ['（补充内容）', '补充：', '(Extended)', '(A-Level)'];
for (const f of html) {
  const s = T.get(f);
  for (const p of BANNED) {
    const n = s.split(p).length - 1;
    if (n) err(f, firstLine(s, new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))), `禁用标签形态 "${p}" ×${n}`);
  }
}
// 徽章误伤代码块：ASCII 树里的 (Supplement) 被替换成 <span class="b">，会撑破等宽对齐
for (const f of html) {
  const s = T.get(f);
  for (const m of s.matchAll(/<(pre|code)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const n = (m[2].match(/class="b b--/g) || []).length;
    if (n) warn(f, lineOf(s, m.index), `<${m[1].toLowerCase()}> 内被塞入 ${n} 个徽章（应保留纯文本）`);
  }
}

for (const f of html) {
  const s = T.get(f);
  const tb = (s.match(/<table\b/gi) || []).length, tw = (s.match(/class="tw"/g) || []).length;
  if (tb !== tw) err(f, firstLine(s, /<table\b/i), `<table> = ${tb} 但 div.tw = ${tw}（表格未全部套滚动容器）`);
}

// ─────────────────────────────────────────────── 输出
findings.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1));
for (const x of findings) console.log(`${x.lv} ${x.file}:${x.line} — ${x.msg}`);
const E = findings.filter((x) => x.lv === 'ERROR').length;
const W = findings.length - E;
console.log(`\n${html.length} pages, ${E} errors, ${W} warnings`);
process.exit(E || (STRICT && W) ? 1 : 0);
