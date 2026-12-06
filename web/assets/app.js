/* IGCSE Biology 0610 — site behaviour (one IIFE, no globals, no deps).
   1 helpers · 2 i18n · 3 theme · 4 drawer · 5 search · 6 scroll · 7 copy · 8 boot */
(function () {
  'use strict';

  var doc = document;
  var body = doc.body;
  var root = doc.documentElement;
  var THEME_KEY = 'igb-theme';

  /* -- 1. helpers ---------------------------------------------------------- */
  function byId(id) { return doc.getElementById(id); }
  function all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function on(el, type, fn, opts) { if (el) el.addEventListener(type, fn, opts || false); }
  function mk(tag, cls, text) {
    var el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function rafThrottle(fn) {
    var queued = false;
    var schedule = window.requestAnimationFrame
      ? function (f) { window.requestAnimationFrame(f); }
      : function (f) { window.setTimeout(f, 16); };
    return function () {
      if (queued) return;
      queued = true;
      schedule(function () { queued = false; fn(); });
    };
  }

  function storeGet(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function storeSet(key, val) { try { window.localStorage.setItem(key, val); } catch (e) {} }

  /* -- 2. i18n from the inline JSON block, with a fallback if it is absent -- */
  var LANG = (root.getAttribute('data-lang') || body.getAttribute('data-lang')) === 'en' ? 'en' : 'cn';
  var FALLBACK = {
    cn: { searchEmpty: '没有找到匹配内容', searchCount: '{n} 条结果', toc: '本页目录', copied: '链接已复制' },
    en: { searchEmpty: 'No matches', searchCount: '{n} results', toc: 'On this page', copied: 'Link copied' }
  };
  var NO_SEARCH = {
    cn: '搜索不可用：请用本地服务器（或在线版本）打开本页',
    en: 'Search unavailable — open this page from a server'
  };

  var T = (function () {
    var base = FALLBACK[LANG];
    var el = byId('i18n');
    var parsed = null;
    if (el) { try { parsed = JSON.parse(el.textContent || '{}'); } catch (e) { parsed = null; } }
    if (!parsed || typeof parsed !== 'object') return base;
    var out = {};
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) {
        out[k] = typeof parsed[k] === 'string' && parsed[k] ? parsed[k] : base[k];
      }
    }
    return out;
  })();

  /* The build emits searchCount already stripped of its number: handle "{n}",
     a leading digit, or a bare suffix like "条结果" / "results". */
  function countText(n) {
    var s = String(T.searchCount || '');
    if (!s) return String(n);
    if (s.indexOf('{n}') !== -1) return s.replace(/\{n\}/g, String(n));
    if (/^\d/.test(s)) return s.replace(/^\d+/, String(n));
    return n + ' ' + s;
  }

  /* -- 3. theme toggle (same key/attribute the inline head script uses) ----- */
  function initTheme() {
    var btn = byId('themeToggle');
    if (!btn) return;
    var baseLabel = btn.getAttribute('aria-label') || '';

    function resolved() {
      var set = root.getAttribute('data-theme') || storeGet(THEME_KEY);
      if (set === 'light' || set === 'dark') return set;
      try {
        return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      } catch (e) { return 'light'; }
    }

    function paint(theme) {
      var dark = theme === 'dark';
      root.setAttribute('data-theme', theme);
      btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      btn.setAttribute('aria-label', baseLabel + (LANG === 'en' ? (dark ? ' · dark' : ' · light') : (dark ? ' · 深色' : ' · 浅色')));
    }

    paint(resolved());
    on(btn, 'click', function () {
      var next = resolved() === 'dark' ? 'light' : 'dark';
      paint(next);
      storeSet(THEME_KEY, next);
    });
  }

  /* -- 4. mobile drawer ---------------------------------------------------- */
  function initDrawer() {
    var toggle = byId('navToggle');
    var mask = byId('drawerMask');
    var sidebar = byId('sidebar');
    if (!toggle) return;

    function setOpen(open) {
      if (open) body.classList.add('nav-open'); else body.classList.remove('nav-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (mask) mask.hidden = !open;
    }
    function isOpen() { return body.classList.contains('nav-open'); }

    on(toggle, 'click', function () { setOpen(!isOpen()); });
    on(mask, 'click', function () { setOpen(false); });
    on(sidebar, 'click', function (ev) {              /* close, never block nav */
      var t = ev.target;
      if (t && t.closest && t.closest('a.topic-link')) setOpen(false);
    });
    on(doc, 'keydown', function (ev) {
      if (ev.key === 'Escape' && isOpen()) setOpen(false);
    });

    on(window, 'resize', rafThrottle(function () {              /* crossing to desktop */
      if (window.innerWidth >= 980) setOpen(false);
    }));
    setOpen(false);
  }

  /* -- 5. client-side search ----------------------------------------------- */
  function initSearch() {
    var input = byId('searchInput');
    var box = byId('searchResults');
    if (!input || !box) return;

    var ENTRIES = null;            /* flattened index: {u,id,crumb,h,x,lh,lt,lx} */
    var state = 'idle';            /* idle | loading | ready | failed */
    var waiters = [];
    var activeIdx = -1;
    var inputTimer = 0;

    var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    function decodeEntities(s) {
      if (s.indexOf('&') === -1) return s;
      return s.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-fA-F]+);/g, function (m, name) {
        if (ENT[name]) return ENT[name];
        var hex = name.charAt(1) === 'x' || name.charAt(1) === 'X';
        var code = hex ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return isFinite(code) ? String.fromCharCode(code) : m;
      });
    }

    /* the build leaves the anchor's trailing "#" and HTML entities in headings */
    function cleanHeading(h) {
      return decodeEntities(String(h || '').replace(/\s*#+\s*$/, '')).replace(/\s+/g, ' ').trim();
    }

    function flatten(data) {
      var out = [];
      for (var i = 0; i < data.length; i++) {
        var page = data[i];
        if (!page || !page.s) continue;
        var title = cleanHeading(page.title);
        var crumb = page.n ? 'T' + (page.n < 10 ? '0' + page.n : page.n) + ' · ' + title : title;
        for (var j = 0; j < page.s.length; j++) {
          var sec = page.s[j];
          if (!sec || !sec.id) continue;
          var h = cleanHeading(sec.h) || title;
          var x = decodeEntities(String(sec.x || ''));
          out.push({ u: page.u, id: sec.id, crumb: crumb, h: h, x: x,
            lh: h.toLowerCase(), lt: title.toLowerCase(), lx: x.toLowerCase() });
        }
      }
      return out;
    }

    function settle(ok) {
      state = ok ? 'ready' : 'failed';
      var list = waiters;
      waiters = [];
      for (var i = 0; i < list.length; i++) list[i]();
    }

    function load(cb) {
      if (state === 'ready' || state === 'failed') { if (cb) cb(); return; }
      if (cb) waiters.push(cb);
      if (state === 'loading') return;
      state = 'loading';
      var done = function (data) {
        try {
          if (Array.isArray(data)) { ENTRIES = flatten(data); settle(true); }
          else { ENTRIES = []; settle(false); }
        } catch (e) { ENTRIES = []; settle(false); }
      };
      try {
        if (!window.fetch) { settle(false); return; }
        window.fetch('search.json', { credentials: 'same-origin' }).then(function (res) {
          if (!res || !res.ok) throw new Error('bad status');
          return res.json();
        }).then(done, function () { done(null); });
      } catch (e) { settle(false); }
    }

    /* panel: hidden + .is-open are both maintained, CSS owns the visuals */
    function isOpen() { return !box.hidden; }
    function open() { box.hidden = false; box.classList.add('is-open'); }   /* CSS owns visuals */
    function close() {
      box.hidden = true;
      box.classList.remove('is-open');
      activeIdx = -1;
      input.removeAttribute('aria-activedescendant');
    }
    function clearBox() { while (box.firstChild) box.removeChild(box.firstChild); }
    function items() { return all('.sr-item', box); }

    function setActive(idx) {
      var list = items();
      if (!list.length) { activeIdx = -1; input.removeAttribute('aria-activedescendant'); return; }
      if (idx < 0) idx = list.length - 1;
      if (idx >= list.length) idx = 0;
      activeIdx = idx;
      for (var i = 0; i < list.length; i++) {
        var sel = i === idx;
        list[i].classList[sel ? 'add' : 'remove']('is-active');
        list[i].setAttribute('aria-selected', sel ? 'true' : 'false');
      }
      input.setAttribute('aria-activedescendant', list[idx].id);
      try { list[idx].scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }

    function snippetFor(entry, tokens) {
      var text = entry.x || '';
      var idx = -1;
      for (var i = 0; i < tokens.length; i++) {
        var p = entry.lx.indexOf(tokens[i]);
        if (p !== -1 && (idx === -1 || p < idx)) idx = p;
      }
      if (idx === -1) idx = 0;
      var TOTAL = 90;
      var start = Math.max(0, idx - 40);
      var end = Math.min(text.length, start + TOTAL);
      if (end - start < TOTAL) start = Math.max(0, end - TOTAL);
      return { text: text.slice(start, end), head: start > 0, tail: end < text.length };
    }

    /* DOM-built snippet: text nodes + <mark>, never innerHTML */
    function snippetNode(sn, tokens) {
      var frag = doc.createDocumentFragment();
      if (sn.head) frag.appendChild(doc.createTextNode('…'));
      var low = sn.text.toLowerCase();
      var ranges = [];
      for (var i = 0; i < tokens.length && ranges.length < 8; i++) {
        var from = 0;
        var at;
        while (ranges.length < 8 && (at = low.indexOf(tokens[i], from)) !== -1) {
          ranges.push([at, at + tokens[i].length]);
          from = at + tokens[i].length;
        }
      }
      ranges.sort(function (a, b) { return a[0] - b[0]; });
      var pos = 0;
      for (var j = 0; j < ranges.length; j++) {
        if (ranges[j][0] < pos) continue;                 /* overlapping token */
        if (ranges[j][0] > pos) frag.appendChild(doc.createTextNode(sn.text.slice(pos, ranges[j][0])));
        frag.appendChild(mk('mark', null, sn.text.slice(ranges[j][0], ranges[j][1])));
        pos = ranges[j][1];
      }
      if (pos < sn.text.length) frag.appendChild(doc.createTextNode(sn.text.slice(pos)));
      if (sn.tail) frag.appendChild(doc.createTextNode('…'));
      return frag;
    }

    function messageNode(text) { return mk('div', 'sr-empty', text); }

    function renderHits(hits, tokens) {
      clearBox();
      if (!hits.length) { box.appendChild(messageNode(T.searchEmpty)); open(); return; }

      box.appendChild(mk('div', 'sr-count', countText(hits.length)));

      for (var i = 0; i < hits.length; i++) {
        var e = hits[i].e;                        /* hits: {e,s,o} */
        var a = doc.createElement('a');
        a.className = 'sr-item';
        a.id = 'sr-opt-' + i;
        a.href = e.u + '#' + e.id;
        a.setAttribute('role', 'option');
        a.setAttribute('aria-selected', 'false');

        var snip = mk('div', 'sr-snip');
        snip.appendChild(snippetNode(snippetFor(e, tokens), tokens));
        a.appendChild(mk('div', 'sr-head', e.h));
        a.appendChild(mk('div', 'sr-crumb', e.crumb));
        a.appendChild(snip);
        box.appendChild(a);
      }
      activeIdx = -1;
      input.removeAttribute('aria-activedescendant');
      open();
    }

    function search(raw) {
      var q = String(raw || '').trim();
      if (!q) { clearBox(); close(); return; }
      if (state === 'failed') { clearBox(); box.appendChild(messageNode(NO_SEARCH[LANG])); open(); return; }
      if (state !== 'ready') { clearBox(); load(function () { search(raw); }); return; }

      var tokens = q.toLowerCase().split(/\s+/).filter(function (t) { return t.length > 0; });
      if (!tokens.length) { clearBox(); close(); return; }

      var hits = [];
      for (var i = 0; i < ENTRIES.length; i++) {
        var e = ENTRIES[i];
        var score = 0;
        var ok = true;
        for (var j = 0; j < tokens.length; j++) {
          var t = tokens[j];
          var s = 0;
          if (e.lh.indexOf(t) !== -1) s += 4;            /* heading hit */
          if (e.lt.indexOf(t) !== -1) s += 2;            /* topic title hit */
          if (e.lx.indexOf(t) !== -1) s += 1;            /* body hit */
          if (s === 0) { ok = false; break; }            /* every token must match */
          score += s;
        }
        if (ok) hits.push({ e: e, s: score, o: i });
      }
      hits.sort(function (a, b) { return b.s - a.s || a.o - b.o; });
      renderHits(hits.length > 12 ? hits.slice(0, 12) : hits, tokens);
      activeIdx = -1;
    }

    function scheduleSearch() {
      if (inputTimer) window.clearTimeout(inputTimer);
      inputTimer = window.setTimeout(function () { inputTimer = 0; search(input.value); }, 90);
    }

    on(input, 'focus', function () { load(); });          /* lazy fetch on focus */
    on(input, 'input', scheduleSearch);
    on(input, 'keydown', function (ev) {
      var list = items();
      if (ev.key === 'ArrowDown') {
        if (!isOpen() || !list.length) { if (input.value.trim()) search(input.value); return; }
        ev.preventDefault();
        setActive(activeIdx + 1);
      } else if (ev.key === 'ArrowUp') {
        if (!isOpen() || !list.length) return;
        ev.preventDefault();
        setActive(activeIdx - 1);
      } else if (ev.key === 'Enter') {
        if (!isOpen()) return;
        var pick = list[activeIdx >= 0 ? activeIdx : 0];
        if (pick) { ev.preventDefault(); window.location.assign(pick.href); }
      } else if (ev.key === 'Escape') {
        if (inputTimer) { window.clearTimeout(inputTimer); inputTimer = 0; }
        input.value = '';
        clearBox();
        close();
      }
    });

    on(doc, 'keydown', function (ev) {                    /* "/" focuses the box */
      if (ev.key !== '/' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var t = ev.target;
      var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
      ev.preventDefault();
      load();
      input.focus();
    });

    on(doc, 'click', function (ev) {
      if (!isOpen()) return;
      if (box.contains(ev.target) || ev.target === input) return;
      close();
    });
  }

  /* -- 6. scroll: TOC highlight, reading progress, back-to-top -------------- */
  function initScroll() {
    var tocNav = byId('pageToc');
    var heads = [];
    var links = {};

    if (tocNav) {
      all('a[href^="#"]', tocNav).forEach(function (a) {
        var id = a.getAttribute('href').slice(1);
        if (id) links[id] = a;
      });
      all('#doc h2[id], #doc h3[id]').forEach(function (h) {
        if (links[h.id]) heads.push(h);
      });
    }

    var activeLink = null;

    function keepVisible(link) {
      var scroller = link.parentNode;
      while (scroller && scroller !== doc.body && scroller.scrollHeight <= scroller.clientHeight + 4) {
        scroller = scroller.parentNode;
      }
      if (!scroller || scroller === doc.body) return;      /* rail not scrollable */
      try { link.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }

    function updateToc() {
      if (!heads.length) return;
      var found = null;
      for (var i = 0; i < heads.length; i++) {
        if (heads[i].getBoundingClientRect().top <= 120) found = heads[i];
        else break;                                        /* last heading above 120px */
      }
      if (window.innerHeight + window.pageYOffset >= doc.documentElement.scrollHeight - 4) {
        found = heads[heads.length - 1];
      }
      var link = found ? links[found.id] : null;
      if (link === activeLink) return;
      if (activeLink) {
        activeLink.classList.remove('is-active');
        activeLink.removeAttribute('aria-current');
      }
      activeLink = link || null;
      if (activeLink) {
        activeLink.classList.add('is-active');
        activeLink.setAttribute('aria-current', 'location');
        keepVisible(activeLink);
      }
    }

    var bar = byId('progress');
    function updateProgress() {
      if (!bar) return;
      var h = doc.documentElement.scrollHeight - window.innerHeight;
      var pct = h > 0 ? (window.pageYOffset / h) * 100 : 0;
      bar.style.width = Math.min(100, Math.max(0, pct)) + '%';
    }

    var toTop = byId('toTop');
    function updateToTop() { if (toTop) toTop.hidden = !(window.pageYOffset > 600); }

    var tick = rafThrottle(function () {
      updateProgress();
      updateToTop();
      updateToc();
    });

    on(window, 'scroll', tick, { passive: true });
    on(window, 'resize', tick);
    on(window, 'load', tick);

    on(toTop, 'click', function () {
      var reduce = false;
      try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
      try { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); }
      catch (e) { window.scrollTo(0, 0); }
    });

    tick();
  }

  /* -- 7. heading anchor copy + transient live-region toast ---------------- */
  function initCopyLinks() {
    var article = byId('doc');
    if (!article) return;
    var el = null;
    var timer = 0;

    function toast(text) {
      if (!el) {
        el = doc.createElement('div');
        el.className = 'toast';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);padding:8px 14px;' +
          'border-radius:8px;background:rgba(15,23,32,.92);color:#fff;font-size:14px;line-height:1.4;' +
          'z-index:9999;pointer-events:none;opacity:0;transition:opacity .18s ease;';
        body.appendChild(el);
      }
      el.textContent = text;
      el.classList.add('is-visible');
      el.style.opacity = '1';
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        timer = 0;
        el.classList.remove('is-visible');
        el.style.opacity = '0';
      }, 1800);
    }

    on(article, 'click', function (ev) {
      var t = ev.target;
      var link = t && t.closest ? t.closest('a.hlink') : null;
      if (!link) return;
      /* no preventDefault: the in-page jump must still happen */
      if (!navigator.clipboard || !navigator.clipboard.writeText) return;
      try {
        navigator.clipboard.writeText(link.href).then(function () { toast(T.copied); }, function () {});
      } catch (e) {}
    });
  }

  /* -- 8. boot ------------------------------------------------------------- */
  function boot() {
    initTheme();
    initDrawer();
    initSearch();
    initScroll();
    initCopyLinks();
  }

  if (doc.readyState === 'loading') on(doc, 'DOMContentLoaded', boot);
  else boot();
})();
