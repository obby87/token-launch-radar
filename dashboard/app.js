// Token Launch Radar: a static board over window.RADAR, the sealed snapshot's
// ranked board, live-token set and sector comps. No network: every number on
// the page is already in data.js, and every row is scored by the one function
// below, the same arithmetic the board was built with.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) {
    if (app) app.textContent = 'The radar data did not load. The page reads data.js beside this folder.';
    return;
  }

  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  var M = DATA.model;
  var FLOOR = DATA.floor_usd;
  var MAX_IMPLIED = Math.max.apply(null, DATA.rows.map(function (r) { return r.implied_value_usd; }).concat([1]));

  /* ---------- formatting ---------- */
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function fmt4(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (Math.round(n * 1e4) / 1e4).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }
  /* ---------- the model, run again in the page ---------- */
  // Recomputes a row from its snapshot figures and the model constants, so the
  // detail view can show its work and check it against the board's number.
  function recompute(row) {
    var raw = (row.change_7d === null || row.change_7d === undefined) ? 0 : row.change_7d;
    var growthPct = Math.min(M.growth_cap, Math.max(M.growth_floor, raw));
    var growthMult = 1 + (growthPct / 100) * M.growth_weight;
    var age = (row.age_days === null || row.age_days === undefined) ? M.unknown_age_days : row.age_days;
    var maturityMult = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * M.maturity_range;
    var nChains = row.chains ? row.chains.length : 0;
    var chainMult = Math.min(1 + M.chain_step * Math.max(0, nChains - 1), M.chain_cap);
    var implied = Math.max(1, Math.round(row.tvl_usd * row.multiple * growthMult * maturityMult * chainMult));
    return { growthPct: growthPct, rawGrowth: raw, growthMult: growthMult, age: age, ageKnown: row.age_days !== null && row.age_days !== undefined, maturityMult: maturityMult, nChains: nChains, chainMult: chainMult, implied: implied };
  }

  /* ---------- tiny DOM helper ---------- */
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(x); });
      else if (typeof c === 'string') node.appendChild(document.createTextNode(c));
      else node.appendChild(c);
    }
    return node;
  }

  /* ---------- URL hash state: #q, #p (tab), #category, #r (open row) ---------- */
  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    if (!raw) return;
    var p = new URLSearchParams(raw);
    if (p.get('q') !== null) state.q = p.get('q');
    if (p.get('p') === 'live' || p.get('p') === 'pre-token') state.tab = p.get('p');
    if (p.get('category')) {
      var c = p.get('category');
      state.category = (c === 'all' || categories().indexOf(c) >= 0) ? c : 'all';
    }
    if (p.get('r')) state.selected = p.get('r');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.tab !== 'pre-token') p.set('p', state.tab);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.selected) p.set('r', state.selected);
    var next = p.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  /* ---------- filtering and sorting ---------- */
  function matches(row) {
    if (state.category !== 'all' && (row.category || 'Other') !== state.category) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    var hay = [row.name, row.slug, row.category, (row.chains || []).join(' ')].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function sorted(list) {
    var key = state.sort, dir = state.dir;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = (a.change_7d === null || a.change_7d === undefined) ? -Infinity : a.change_7d; bv = (b.change_7d === null || b.change_7d === undefined) ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = (a.age_days === null || a.age_days === undefined) ? Infinity : a.age_days; bv = (b.age_days === null || b.age_days === undefined) ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { seen[r.category || 'Other'] = true; });
    return Object.keys(seen).sort();
  }
  function chainsText(row, n) {
    if (!row.chains || !row.chains.length) return 'an unnamed chain';
    var list = row.chains.slice(0, n || 2);
    var s = list.join(', ');
    if (row.chains.length > list.length) s += ' +' + (row.chains.length - list.length);
    return s;
  }

  /* ---------- header and lede ---------- */
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'mark', 'aria-hidden': 'true' }),
        el('span', { class: 'brand-name', text: 'Token Launch Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { class: 'meta-chip', text: 'Snapshot ' + DATA.as_of }),
        el('span', { class: 'meta-chip', text: 'DefiLlama protocol index' }),
        el('span', { class: 'meta-chip', text: 'Model ' + DATA.model_version })));
  }
  function lede() {
    var floorM = '$' + Math.round(FLOOR / 1e6) + 'M';
    return el('section', { class: 'lede' },
      el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
      el('p', { class: 'lede-text', text: 'The watchlist is the floor: every protocol with at least ' + floorM + ' of TVL that records no token. The early radar adds pre-token protocols below that floor that pass the same rules, and live-token protocols are set aside with the market\u2019s own values. Implied value is this entry\u2019s own estimate \u2014 not a prediction of whether or when a token is issued.' }),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))));
  }

  /* ---------- controls ---------- */
  function controls() {
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, slug, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories().map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); }));
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', class: 'tab', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', class: 'tab', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var shown = state.tab === 'pre-token' ? DATA.rows.filter(matches).length : DATA.live.filter(matches).length;
    var total = state.tab === 'pre-token' ? DATA.board_size : DATA.live_size;
    var countText = state.tab === 'pre-token'
      ? 'Showing ' + shown + ' of ' + total + ' rows'
      : 'Showing ' + shown + ' of ' + total + ' live-token protocols';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Token status' }), el('div', { class: 'tabs', role: 'group', 'aria-label': 'Token status' }, pre, live)),
      el('span', { class: 'count', text: countText }));
  }

  /* ---------- tables ---------- */
  function sortTh(key, label, numeric) {
    var btn = el('button', { type: 'button', onclick: function () {
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
      render();
    } }, label, state.sort === key ? el('span', { class: 'arrow', 'aria-hidden': 'true', text: state.dir < 0 ? ' \u2193' : ' \u2191' }) : null);
    return el('th', { scope: 'col', class: numeric ? 'num' : null, 'aria-sort': state.sort === key ? (state.dir < 0 ? 'descending' : 'ascending') : null }, btn);
  }
  function emptyState() {
    return el('div', { class: 'panel' }, el('div', { class: 'empty' },
      el('h2', { text: 'No protocol matches that filter' }),
      el('p', { text: 'Try a shorter search, or pick another category \u2014 the board is still here underneath.' }),
      el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })));
  }
  function growthCell(row) {
    var v = row.change_7d;
    var cls = 'num ' + (v === null || v === undefined ? '' : v >= 0 ? 'pos' : 'neg');
    return el('td', { class: cls, text: fmtPct(v) });
  }
  function boardTable() {
    var list = sorted(DATA.rows.filter(matches));
    if (!list.length) return emptyState();
    var tbody = el('tbody');
    list.forEach(function (r) {
      var pct = Math.max(3, Math.round((r.implied_value_usd / MAX_IMPLIED) * 100));
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num rank', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' \u00b7 ' + chainsText(r) }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        growthCell(r),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + pct + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }))),
        el('td', null, el('span', { class: 'status no-token', text: 'no token' })));
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
        el('thead', null, el('tr', null,
          sortTh('implied', 'Rank', true),
          sortTh('name', 'Protocol'),
          sortTh('tvl', 'TVL', true),
          sortTh('growth', '7d', true),
          sortTh('age', 'Age', true),
          sortTh('implied', 'Implied value', true),
          el('th', { scope: 'col', text: 'Token' }))),
        tbody)));
  }
  function liveTable() {
    var list = DATA.live.filter(matches);
    if (!list.length) return emptyState();
    var tbody = el('tbody');
    list.forEach(function (r, i) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num rank', text: String(i + 1) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' \u00b7 ' + chainsText(r) }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        growthCell(r),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sub', text: 'Protocols whose token already trades, by market cap. Their market cap is a fact, not a model \u2014 they are set aside from the pre-token ranking.' }),
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', class: 'num', text: '#' }),
          el('th', { scope: 'col', text: 'Protocol' }),
          el('th', { scope: 'col', class: 'num', text: 'TVL' }),
          el('th', { scope: 'col', class: 'num', text: '7d' }),
          el('th', { scope: 'col', class: 'num', text: 'Market cap' }),
          el('th', { scope: 'col', text: 'Token' }))),
        tbody)));
  }

  /* ---------- model panel ---------- */
  function modelPanel() {
    var rows = DATA.comps.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: fmt4(c.multiple) }),
        el('td', { text: c.source === 'sector' ? 'sector' : 'market median' }),
        el('td', { class: 'num', text: String(c.comps) }),
        el('td', { class: 'num', text: c.median_ratio === null ? '\u2014' : fmt4(c.median_ratio) }));
    });
    return el('section', { class: 'panel model', 'aria-labelledby': 'model-title' },
      el('h2', { id: 'model-title', text: 'How implied value is computed' }),
      el('p', { text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. The implied value is this entry\u2019s own estimate of what a token launch could be worth at today\u2019s sector prices \u2014 not a prediction of whether or when a token is issued.' }),
      el('div', { class: 'formula' },
        'implied  = max(1, round(tvl_usd \u00d7 multiple \u00d7 growth \u00d7 maturity \u00d7 chains))\n' +
        'multiple = sector median mcap/TVL, winsorized [' + M.winsor_low + ', ' + M.winsor_high + '];\n' +
        '           at least ' + M.min_comps + ' live comps, else the market median ' + DATA.market_multiple.toFixed(3) + ';\n' +
        '           capped [' + M.multiple_floor + ', ' + M.multiple_cap + ']\n' +
        'growth   = 1 + clamp(change_7d, ' + M.growth_floor + ', ' + M.growth_cap + ') / 100 \u00d7 ' + M.growth_weight + '\n' +
        'maturity = ' + M.maturity_floor + ' + min(age_days, ' + M.maturity_days + ') / ' + M.maturity_days + ' \u00d7 ' + M.maturity_range + '   (unknown age: ' + M.unknown_age_days + ' days)\n' +
        'chains   = min(1 + ' + M.chain_step + ' \u00d7 (chains \u2212 1), ' + M.chain_cap + ')'),
      el('p', { class: 'sub', text: 'A sector\u2019s own median is used only when it rests on at least ' + M.min_comps + ' live-token protocols; a thinner sector falls back to the market median, so one legacy token can never set a sector on its own. Age is the time since the protocol was first listed \u2014 the best record of how long it has run with no token on record.' }),
      el('h3', { text: 'Sector comps' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('caption', { class: 'sub', text: 'Every category\u2019s multiple, read out of the same snapshot: the median mcap/TVL of its live-token protocols.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }),
            el('th', { scope: 'col', class: 'num', text: 'Multiple' }),
            el('th', { scope: 'col', text: 'Source' }),
            el('th', { scope: 'col', class: 'num', text: 'Comps used' }),
            el('th', { scope: 'col', class: 'num', text: 'Median ratio' }))),
          el('tbody', null, rows))));
  }

  function footer() {
    return el('footer', { class: 'foot' },
      el('p', { text: 'Source: DefiLlama protocol index \u2014 snapshot ' + DATA.as_of + ', floor $' + Math.round(FLOOR / 1e6) + 'M. Built from the sealed snapshot; the page makes no network requests. Implied values are estimates, not predictions.' }));
  }

  /* ---------- detail drawer ---------- */
  var dialog = el('dialog', { class: 'drawer', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });
  dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDrawer(); });
  // Close the drawer and clear the open row, even where the dialog element
  // is only partly supported and close() is missing.
  function closeDrawer() {
    if (typeof dialog.close === 'function') dialog.close();
    else { dialog.removeAttribute('open'); state.selected = null; writeHash(); }
  }

  function parseStep(s) {
    var m = /^(.*) Cost: (.*)\. Time: (.*)\.$/.exec(s);
    if (!m) return { action: s, cost: '', time: '' };
    return { action: m[1], cost: m[2], time: m[3] };
  }
  function eqRow(label, value, note) {
    return el('div', { class: 'eq-row' },
      el('div', null, el('span', { class: 'eq-label', text: label }), note ? el('span', { class: 'eq-note', text: note }) : null),
      el('b', { class: 'num', text: value }));
  }
  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    var rec = recompute(row);
    var diff = rec.implied - row.implied_value_usd;
    var checkText = diff === 0
      ? 'The page recomputed this row from the snapshot figures and got ' + fmtUsd(rec.implied) + '. Recomputed \u2713 matches the board\u2019s number.'
      : 'The page recomputed this row from the snapshot figures and got ' + fmtUsd(rec.implied) + ', which differs from the board\u2019s ' + fmtUsd(row.implied_value_usd) + ' by ' + fmtUsd(Math.abs(diff)) + '.';
    var multipleNote = row.multiple_source === 'sector'
      ? 'Sector median mcap/TVL \u00b7 ' + row.comps_used + ' live comps'
      : 'Market median \u00b7 this sector has ' + row.comps_used + ' live comps, below the ' + M.min_comps + '-comp minimum';
    var growthNote = '7d change ' + fmtPct(row.change_7d) + ' \u2192 clamped to ' + fmtPct(rec.growthPct);
    if (row.change_7d === null || row.change_7d === undefined) growthNote = '7d change not recorded \u2014 treated as 0%';
    var maturityNote = rec.ageKnown ? 'Age ' + row.age_days + ' days' : 'Age unknown \u2014 ' + M.unknown_age_days + ' days assumed';
    var chainNote = rec.nChains + (rec.nChains === 1 ? ' chain' : ' chains');

    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'drawer-body' },
      el('div', { class: 'detail-head' },
        el('div', null,
          el('span', { class: 'eyebrow', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
          el('h2', { id: 'detail-title', text: row.name }),
          el('p', { class: 'sub', text: (row.category || 'Other') + ' \u00b7 ' + chainsText(row, 99) })),
        el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { closeDrawer(); } })),
      row.on_watchlist
        ? el('p', null, el('span', { class: 'badge watch', text: 'On the house watchlist' }))
        : null,
      (!row.on_watchlist && row.tvl_usd >= FLOOR)
        ? el('p', { class: 'note', text: 'Above the floor but not on the house watchlist \u2014 most likely a product of another protocol; verify before farming.' })
        : null,
      el('section', { class: 'detail-section', 'aria-label': 'Implied value' },
        el('h3', { text: 'Implied value' }),
        el('div', { class: 'equation' },
          eqRow('TVL', fmtUsd(row.tvl_usd)),
          eqRow(row.multiple_source === 'sector' ? 'Sector multiple' : 'Market multiple', fmt4(row.multiple), multipleNote),
          eqRow('Growth multiplier', fmt4(rec.growthMult), growthNote),
          eqRow('Maturity multiplier', fmt4(rec.maturityMult), maturityNote),
          eqRow('Chain multiplier', fmt4(rec.chainMult), chainNote),
          el('div', { class: 'eq-row total' },
            el('div', null, el('span', { class: 'eq-label', text: 'Implied value' })),
            el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))),
        el('p', { class: 'check', text: checkText })),
      el('section', { class: 'detail-section', 'aria-label': 'Farm plan' },
        el('h3', { text: 'Farm plan' }),
        el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
          var p = parseStep(s);
          return el('li', null,
            el('b', { text: p.action }),
            (p.cost || p.time) ? el('span', { class: 'cost', text: 'Cost: ' + p.cost + ' \u00b7 Time: ' + p.time }) : null);
        }))),
      el('p', { class: 'sub', text: 'This protocol records no token. The plan above is a generic farming routine for its category, not a promise of a token.' })));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  /* ---------- render ---------- */
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('hashchange', function () { readHash(); render(); });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) closeDrawer();
  });
})();
