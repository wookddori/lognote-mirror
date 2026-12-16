/* 업권 탭 · 상태 필터 · 검색을 브라우저에서 처리한다. 외부 호출은 같은 출처의 search-index.json 하나뿐이다.
 * URL 동기화: 업권은 경로(/finance), 상태는 ?s=notice|ing, 검색은 ?q= */
/* 다크 모드 전환: 선택값은 이 브라우저에만 저장한다(localStorage, 쓸 수 없으면 저장하지 않음). 선택이 없으면 기기 설정을 따른다. */
(function () {
  'use strict';
  var KEY = 'theme', root = document.documentElement;
  function stored() { try { var v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch (e) { return null; } }
  function system() { return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
  function current() { return root.getAttribute('data-theme') || system(); }
  var saved = stored();
  if (saved) root.setAttribute('data-theme', saved);
  function paint(btn) {
    var dark = current() === 'dark';
    btn.textContent = dark ? '라이트 모드' : '다크 모드';
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute('aria-label', dark ? '라이트 모드로 전환' : '다크 모드로 전환');
  }
  function init() {
    var btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    btn.hidden = false;
    paint(btn);
    btn.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* 저장 실패는 무시 */ }
      paint(btn);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

(function () {
  'use strict';
  if (document.body.getAttribute('data-page') !== 'list') return;

  var STATES = { notice: 'data-notice', ing: 'data-ing' };
  // 모바일 필터 시트: 상태 칩은 데스크톱 드롭다운의 칩을 복제하고(건수·눌림 표시가 함께 갱신된다), 정렬 선택지는 여기서 만든다.
  var sheetEl = document.getElementById('sheet');
  var sheetState = document.getElementById('sheet-state');
  var sheetSort = document.getElementById('sheet-sort');
  var SORTS = [['', '최신순'], ['old', '오래된순'], ['scale', '규모 큰 순']];
  var sortBtns = [];
  if (sheetEl && sheetState && sheetSort) {
    Array.prototype.forEach.call(document.querySelectorAll('#state-panel .chip'), function (c) {
      var k = c.cloneNode(true);
      k.classList.add('sheet-opt');
      sheetState.appendChild(k);
    });
    SORTS.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sheet-opt';
      b.setAttribute('data-sort', o[0]);
      b.textContent = o[1];
      sheetSort.appendChild(b);
      sortBtns.push(b);
    });
  }
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var chips = Array.prototype.slice.call(document.querySelectorAll('.chip'));
  var rows = Array.prototype.slice.call(document.querySelectorAll('.row'));
  var groups = Array.prototype.slice.call(document.querySelectorAll('.month'));
  var input = document.getElementById('q');
  var emptyEl = document.getElementById('empty');
  var statusEl = document.getElementById('result-status');
  var countEl = document.getElementById('visible-count');
  var briefEl = document.getElementById('brief');
  var clearBtn = document.getElementById('clear-btn');
  var listEl = document.getElementById('list');
  var stateBtn = document.getElementById('state-btn');
  var moreBtn = document.getElementById('more-btn');
  var morePanel = document.getElementById('more-panel');
  var statePanel = document.getElementById('state-panel');
  var stateLabel = document.getElementById('state-label');

  var pathToSector = {};
  tabs.forEach(function (t) {
    pathToSector[new URL(t.href, location.href).pathname.replace(/\.html$/, '')] = t.getAttribute('data-sector');
  });

  var PAGE_SIZES = [10, 20, 50, 100]; // 한 쪽에 보여 줄 개수 선택지(자바스크립트가 꺼져 있으면 전체가 보인다)
  var DEFAULT_SIZE = 20;
  var state = { sector: 'all', s: '', q: '', o: '', page: 1, size: DEFAULT_SIZE };
  var mq = window.matchMedia ? window.matchMedia('(max-width: 699px)') : { matches: false };
  var pagerEl = document.getElementById('pager');
  var index = null; // slug -> 정규화된 검색 문자열

  function norm(str) {
    return String(str || '').toLowerCase().replace(/[\s·.\-_,()]+/g, '');
  }

  function readUrl() {
    var path = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/');
    state.sector = pathToSector[path] || document.body.getAttribute('data-sector') || 'all';
    var params = new URLSearchParams(location.search);
    var s = params.get('s');
    state.s = STATES[s] ? s : '';
    state.q = (params.get('q') || '').slice(0, 100);
    var o = params.get('o');
    state.o = o === 'old' || o === 'scale' ? o : '';
    var n = parseInt(params.get('n') || '', 10);
    state.size = PAGE_SIZES.indexOf(n) !== -1 ? n : DEFAULT_SIZE;
    var p = parseInt(params.get('p') || '', 10);
    state.page = p > 0 && p < 100000 ? p : 1;
  }

  function buildUrl() {
    var tab = tabs.filter(function (t) { return t.getAttribute('data-sector') === state.sector; })[0];
    var base = tab ? new URL(tab.href, location.href).pathname : '/';
    var params = new URLSearchParams();
    if (state.s) params.set('s', state.s);
    if (state.q) params.set('q', state.q);
    if (state.o) params.set('o', state.o);
    if (state.size !== DEFAULT_SIZE) params.set('n', String(state.size));
    if (state.page > 1) params.set('p', String(state.page));
    var qs = params.toString();
    return base + (qs ? '?' + qs : '');
  }

  function haystack(row) {
    var slug = row.getAttribute('data-slug');
    if (index && index[slug] !== undefined) return index[slug];
    return norm(row.textContent);
  }

  function matchQ(row, terms) {
    if (!terms.length) return true;
    var h = haystack(row);
    return terms.every(function (t) { return h.indexOf(t) !== -1; });
  }
  function matchS(row, s) {
    return !s || row.getAttribute(STATES[s]) === '1';
  }
  function matchSector(row, sector) {
    return sector === 'all' || row.getAttribute('data-sector') === sector;
  }

  // 날짜 머리글(모바일): 보이는 행 앞에 '12월 15일 (화)'를 넣는다. 행은 CSS order 로 같은 순서에 놓이므로 월별 구획과 상관없이 이어진다.
  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  function dayLabel(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    var y = +m[1], mo = +m[2], d = +m[3];
    var w = DAYS[new Date(y, mo - 1, d).getDay()];
    return (y === new Date().getFullYear() ? '' : y + '년 ') + mo + '월 ' + d + '일 (' + w + ')';
  }
  function paintDays(pageRows, withHeads) {
    Array.prototype.forEach.call(listEl.querySelectorAll('.dayhead'), function (h) { h.parentNode.removeChild(h); });
    var prev = '';
    pageRows.forEach(function (row, i) {
      row.style.order = String(10 + i * 2 + 1);
      var dt = row.getAttribute('data-date');
      if (!withHeads || dt === prev) return;
      prev = dt;
      var h = document.createElement('h3');   // textContent 만 쓴다(HTML 해석 없음)
      h.className = 'dayhead';
      h.textContent = dayLabel(dt);
      h.style.order = String(10 + i * 2);
      listEl.appendChild(h);
    });
  }
  // 규모 캐러셀 '1 / N' 표시(가로 스냅 스크롤 위치를 따른다)
  var briefGrid = briefEl ? briefEl.querySelector('.brief-grid') : null;
  function briefIdx() {
    var idx = document.getElementById('brief-idx');
    if (!idx || !briefGrid) return;
    var cards = briefGrid.children, n = cards.length;
    if (!n) { idx.textContent = ''; return; }
    var step = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : briefGrid.clientWidth;
    var i = step > 0 ? Math.round(briefGrid.scrollLeft / step) : 0;
    idx.textContent = Math.min(n, Math.max(0, i) + 1) + ' / ' + n;
  }
  if (briefGrid) {
    var ticking = false;
    briefGrid.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; briefIdx(); });
    }, { passive: true });
  }
  if (mq.addEventListener) mq.addEventListener('change', function () { render(); });

  // 필터 시트(모바일): 열리면 포커스를 시트 안으로 옮기고 Esc·바깥 누름으로 닫는다. 닫으면 열었던 버튼으로 돌아간다.
  var filterBtn = document.getElementById('filter-btn');
  function setSheet(open) {
    if (!sheetEl || !filterBtn) return;
    sheetEl.hidden = !open;
    filterBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.documentElement.classList.toggle('sheet-open', open);
    if (open) { var f = sheetEl.querySelector('.sheet-opt[aria-pressed="true"]') || sheetEl.querySelector('button'); if (f) f.focus(); }
    else filterBtn.focus();
  }
  if (sheetEl && filterBtn) {
    filterBtn.hidden = false;
    filterBtn.addEventListener('click', function () { setSheet(true); });
    Array.prototype.forEach.call(sheetEl.querySelectorAll('[data-sheet-close]'), function (b) { b.addEventListener('click', function () { setSheet(false); }); });
    sheetEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { setSheet(false); return; }
      if (ev.key !== 'Tab') return;   // 포커스를 시트 안에 가둔다
      var f = Array.prototype.filter.call(sheetEl.querySelectorAll('button'), function (b) { return !b.disabled && b.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    });
    sortBtns.forEach(function (b) {
      b.addEventListener('click', function () { state.o = b.getAttribute('data-sort') || ''; state.page = 1; push(false); render(); });
    });
    var rst = document.getElementById('sheet-reset');
    if (rst) rst.addEventListener('click', function () { state.s = ''; state.o = ''; state.page = 1; push(false); render(); });
  }

  function render() {
    var terms = state.q.split(/\s+/).map(norm).filter(Boolean);
    var matchedRows = [];   // 조건에 맞는 행(최신순, 화면 순서)
    var tabCounts = { all: 0 };
    var chipCounts = { all: 0, notice: 0, ing: 0 };

    rows.forEach(function (row) {
      var q = matchQ(row, terms);
      var sec = row.getAttribute('data-sector');
      // 탭 건수: 현재 상태 필터와 검색을 적용한 업권별 건수
      if (q && matchS(row, state.s)) {
        tabCounts.all += 1;
        tabCounts[sec] = (tabCounts[sec] || 0) + 1;
      }
      // 상태 건수: 현재 업권과 검색을 적용한 상태별 건수
      if (q && matchSector(row, state.sector)) {
        chipCounts.all += 1;
        if (row.getAttribute('data-notice') === '1') chipCounts.notice += 1;
        if (row.getAttribute('data-ing') === '1') chipCounts.ing += 1;
      }
      var visible = q && matchSector(row, state.sector) && matchS(row, state.s);
      row.setAttribute('data-match', visible ? '1' : '0');
      if (visible) matchedRows.push(row);
      row.hidden = true;
    });

    // 모바일에서만 정렬을 적용한다(데스크톱은 월별 목록 순서 그대로). 같은 값이면 화면 순서(최신순)를 유지한다.
    var sortKey = mq.matches ? state.o : '';
    if (sortKey) {
      var pos = rows.indexOf.bind(rows);
      matchedRows = matchedRows.map(function (r) { return [r, pos(r)]; }).sort(function (a, b) {
        if (sortKey === 'old') return b[1] - a[1];
        var d = parseInt(b[0].getAttribute('data-tier'), 10) - parseInt(a[0].getAttribute('data-tier'), 10);
        return d || a[1] - b[1];
      }).map(function (x) { return x[0]; });
    }
    // 쪽 나누기: 범위를 벗어난 쪽 번호는 마지막 쪽으로 맞춘다
    var matched = matchedRows.length;
    var pages = Math.max(1, Math.ceil(matched / state.size));
    if (state.page > pages) state.page = pages;
    var from = (state.page - 1) * state.size;
    var pageRows = matchedRows.slice(from, from + state.size);
    pageRows.forEach(function (row) { row.hidden = false; });
    var shown = pageRows.length;
    paintDays(pageRows, mq.matches && sortKey !== 'scale');

    groups.forEach(function (g) {
      var n = g.querySelectorAll('.row:not([hidden])').length;
      g.hidden = n === 0;
      var c = g.querySelector('[data-month-count]');
      if (c) c.textContent = g.querySelectorAll('.row[data-match="1"]').length;
    });
    renderPager(matched, pages);

    tabs.forEach(function (t) {
      var key = t.getAttribute('data-sector');
      var sel = key === state.sector;
      t.setAttribute('aria-selected', sel ? 'true' : 'false');
      t.setAttribute('tabindex', sel ? '0' : '-1');
      var c = t.querySelector('[data-count-for]');
      if (c) c.textContent = tabCounts[key] || 0;
      if (sel && listEl) listEl.setAttribute('aria-labelledby', t.id);
    });
    if (moreBtn && morePanel) {
      moreBtn.classList.toggle('on', tabs.some(function (t) { return morePanel.contains(t) && t.getAttribute('data-sector') === state.sector; }));
    }
    chips.forEach(function (ch) {
      var key = ch.getAttribute('data-state');
      var pressed = key === 'all' ? !state.s : state.s === key;
      ch.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      var c = ch.querySelector('[data-count-state]');
      if (c) c.textContent = chipCounts[key] || 0;
    });

    if (stateLabel) {
      var cur = chips.filter(function (ch) { return ch.getAttribute('aria-pressed') === 'true'; })[0];
      stateLabel.textContent = cur ? (cur.getAttribute('data-label') || '') : '';
      if (stateBtn) stateBtn.classList.toggle('on', !!state.s);
    }
    sortBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-sort') === state.o ? 'true' : 'false'); });
    var active = (state.s ? 1 : 0) + (state.o ? 1 : 0);
    var fn = document.getElementById('filter-n');
    var fbtn = document.getElementById('filter-btn');
    if (fn) { fn.hidden = !active; fn.textContent = active; }
    if (fbtn) fbtn.classList.toggle('on', active > 0);
    var sc = document.getElementById('sheet-count');
    if (sc) sc.textContent = matched;
    var idx = document.getElementById('brief-idx');
    if (idx && briefEl && !briefEl.hidden) briefIdx();
    if (emptyEl) emptyEl.hidden = matched !== 0;
    if (clearBtn) clearBtn.hidden = !(state.q || state.s || state.o);
    if (countEl) countEl.textContent = matched;
    // 상단 '규모가 확인된 최근 사고'는 처음 화면(조건 없음)에서만 보인다
    if (briefEl) briefEl.hidden = !!(state.q || state.s || state.sector !== 'all' || state.page > 1);
    if (statusEl) statusEl.textContent = matched + '건 중 ' + shown + '건 표시 (' + state.page + '/' + pages + '쪽)';
  }

  // 쪽 이동 막대: 이전 · 번호(앞뒤 2쪽과 처음·끝) · 다음, 그리고 보기 개수 선택. 링크는 실제 주소를 가져 새 탭으로도 열 수 있다.
  function pageLink(label, page, size, current) {
    var save = { page: state.page, size: state.size };
    state.page = page;
    state.size = size;
    var href = buildUrl();
    state.page = save.page;
    state.size = save.size;
    if (current) {
      var b = document.createElement('strong');
      b.textContent = label;
      b.setAttribute('aria-current', 'page');
      return b;
    }
    var a = document.createElement('a');
    a.href = href;
    a.textContent = label;
    a.setAttribute('data-page', String(page));
    a.setAttribute('data-size', String(size));
    return a;
  }

  function renderPager(matched, pages) {
    if (!pagerEl) return;
    pagerEl.textContent = '';
    if (matched <= PAGE_SIZES[0]) { pagerEl.hidden = true; return; }
    pagerEl.hidden = false;
    var info = document.createElement('span');
    info.textContent = '총 ' + matched + '건 · ' + state.page + '/' + pages + '쪽';
    pagerEl.appendChild(info);
    if (state.page > 1) pagerEl.appendChild(pageLink('이전', state.page - 1, state.size, false));
    var prev = 0;
    for (var n = 1; n <= pages; n++) {
      if (n !== 1 && n !== pages && Math.abs(n - state.page) > 2) continue;
      if (n - prev > 1) {
        var gap = document.createElement('span');
        gap.textContent = '…';
        pagerEl.appendChild(gap);
      }
      pagerEl.appendChild(pageLink(String(n), n, state.size, n === state.page));
      prev = n;
    }
    if (state.page < pages) pagerEl.appendChild(pageLink('다음', state.page + 1, state.size, false));
    var sizes = document.createElement('span');
    sizes.className = 'sizes';
    sizes.appendChild(document.createTextNode('보기: '));
    PAGE_SIZES.forEach(function (sz) {
      sizes.appendChild(pageLink(String(sz), 1, sz, sz === state.size));
    });
    sizes.appendChild(document.createTextNode('개씩'));
    pagerEl.appendChild(sizes);
  }

  function push(replace) {
    var url = buildUrl();
    if (url === location.pathname + location.search) return;
    try {
      if (replace) history.replaceState(null, '', url);
      else history.pushState(null, '', url);
    } catch (e) { /* 파일 미리보기 등에서는 URL 동기화를 건너뛴다 */ }
  }

  function setMore(open) {
    if (!moreBtn || !morePanel) return;
    morePanel.hidden = !open;
    moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    var lab = moreBtn.querySelector('.more-label'); var arr = moreBtn.querySelector('.more-arrow');
    if (lab) lab.textContent = open ? '접기' : '더보기';
    if (arr) arr.textContent = open ? '▴' : '▾';
  }
  if (moreBtn && morePanel) {
    moreBtn.addEventListener('click', function () { setMore(morePanel.hidden); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !morePanel.hidden) { setMore(false); moreBtn.focus(); }
    });
  }

  function selectSector(key, focus) {
    setMore(false);
    state.sector = key;
    state.page = 1;
    push(false);
    render();
    if (focus) {
      tabs.forEach(function (t) { if (t.getAttribute('data-sector') === key) t.focus(); });
    }
  }

  tabs.forEach(function (t, i) {
    t.addEventListener('click', function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
      ev.preventDefault();
      selectSector(t.getAttribute('data-sector'), false);
    });
    t.addEventListener('keydown', function (ev) {
      var next = -1;
      if (ev.key === 'ArrowRight') next = (i + 1) % tabs.length;
      else if (ev.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = tabs.length - 1;
      if (next < 0) return;
      ev.preventDefault();
      selectSector(tabs[next].getAttribute('data-sector'), true);
    });
  });

  chips.forEach(function (ch) {
    ch.addEventListener('click', function () {
      var key = ch.getAttribute('data-state');
      state.s = key === 'all' || state.s === key ? '' : key;
      state.page = 1;
      push(false);
      render();
      if (ch.classList.contains('sheet-opt')) return;   // 시트 안: 열어 둔 채 결과 건수만 갱신
      setPanel(false);
      if (stateBtn) stateBtn.focus();
    });
  });

  function setPanel(open) {
    if (!stateBtn || !statePanel) return;
    statePanel.hidden = !open;
    stateBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (stateBtn && statePanel) {
    stateBtn.addEventListener('click', function () { setPanel(statePanel.hidden); });
    document.addEventListener('click', function (ev) {
      if (!statePanel.hidden && !statePanel.contains(ev.target) && !stateBtn.contains(ev.target)) setPanel(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !statePanel.hidden) { setPanel(false); stateBtn.focus(); }
    });
  }

  var loading = false;
  function loadIndex() {
    if (index || loading || !window.fetch) return;
    loading = true;
    fetch('/data/search-index.json', { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (data) {
        var items = Array.isArray(data) ? data : (data.items || []);
        var map = {};
        items.forEach(function (it) {
          map[it.slug] = norm([it.org_name, it.title].concat(it.keywords || []).join(' '));
        });
        index = map;
        render();
      })
      .catch(function () { /* 인덱스 실패 시 목록 텍스트로 검색한다 */ });
  }

  // 빠른 검색 태그: 누르면 검색창에 채워 바로 검색한다
  Array.prototype.forEach.call(document.querySelectorAll('.qtag'), function (b) {
    b.addEventListener('click', function () {
      input.value = b.getAttribute('data-q') || '';
      loadIndex();
      state.q = input.value.slice(0, 100);
      state.page = 1;
      push(false);
      render();
      input.focus();
    });
  });

  // 대응 경과: 처음 열 때 같은 출처의 사고별 JSON 에서 전문을 불러온다(메인 HTML 용량을 줄이기 위해)
  Array.prototype.forEach.call(document.querySelectorAll('details.resp'), function (d) {
    d.addEventListener('toggle', function () {
      if (!d.open || d.getAttribute('data-loaded') || !window.fetch) return;
      d.setAttribute('data-loaded', '1');
      var slug = d.getAttribute('data-slug');
      var p = d.querySelector('.resp-text');
      if (!slug || !p) return;
      fetch('/data/incidents/' + encodeURIComponent(slug) + '.json', { credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (inc) {
          var t = String(inc.response_text || '').replace(/\s*\(기사 기재\)/g, '').trim();
          if (!t || t === '미공개') return;
          p.textContent = t;
        })
        .catch(function () { d.removeAttribute('data-loaded'); });
    });
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      state.q = ''; state.s = ''; state.o = ''; state.page = 1; input.value = '';
      push(false); render(); input.focus();
    });
  }

  input.addEventListener('focus', loadIndex);
  input.addEventListener('input', function () {
    loadIndex();
    state.q = input.value.slice(0, 100);
    state.page = 1;
    push(true);
    render();
  });

  if (pagerEl) {
    pagerEl.addEventListener('click', function (ev) {
      var a = ev.target.closest ? ev.target.closest('a[data-page]') : null;
      if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;   // 새 탭으로 열기는 그대로 둔다
      ev.preventDefault();
      state.page = parseInt(a.getAttribute('data-page'), 10) || 1;
      state.size = parseInt(a.getAttribute('data-size'), 10) || DEFAULT_SIZE;
      push(false);
      render();
      if (listEl && listEl.scrollIntoView) listEl.scrollIntoView({ block: 'start' });
    });
  }

  window.addEventListener('popstate', function () {
    readUrl();
    input.value = state.q;
    render();
  });

  // 수집 지연 배지: 마지막 확인 후 기준 시간이 지났으면 보인다(빌드 시점 값은 시간이 지나면 낡으므로 브라우저에서 다시 판단)
  var fresh = document.getElementById('freshness');
  var badge = document.getElementById('stale-badge');
  if (fresh && badge) {
    var last = Date.parse(fresh.getAttribute('data-last-checked') || '');
    var limit = parseInt(fresh.getAttribute('data-stale-minutes') || '360', 10);
    if (!isNaN(last)) badge.hidden = (Date.now() - last) / 60000 <= limit;
  }

  readUrl();
  input.value = state.q;
  if (state.q) loadIndex();
  render();
})();
