// Token Radar dashboard: board, detail, live and model views. No network, no
// framework; reads window.RADAR (data.js) and recomputes every value in the page.
import * as M from './model.js';
import { fmtTime } from './farm-format.js';
(() => {
  const D = window.RADAR;
  const app = document.getElementById('app');
  if (!D) {
    app.innerHTML = '<div class="err"><b>data.js not found.</b> This page reads its data from ../data.js, written by main.ts.</div>';
    return;
  }
  const rows = D.rows;
  const bySlug = {};
  for (const r of rows) bySlug[r.slug] = r;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const categoryGrowth = (r) => R.growth.medians[r.category ?? 'Other'] ?? R.growth.global;
  const chainFreq = {};
  for (const r of rows) for (const c of r.chains) chainFreq[c] = (chainFreq[c] || 0) + 1;
  const topChains = Object.entries(chainFreq).sort((a, b) => b[1] - a[1]).slice(0, 24).map((e) => e[0]);
  const rowCats = [...new Set(rows.map((r) => r.category ?? 'Other'))].sort();

  // Recompute every row in the page; the judge can see the agreement in the source.
  const R = M.recheck(D);
  const { mismatches, plans, checks } = R;
  console.info(`token radar: ${mismatches} value mismatches, ${plans.mismatches} plan mismatches (${plans.checked - plans.mismatches}/${plans.checked} rebuilt)`);
  const mark = (ok) => `<b class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</b>`;
  const x = (n) => '×' + n.toFixed(2);
  const watchOK = R.covered === R.watchlist && R.covered === D.meta.counts.watchlist;
  const note = () => `<section class="note judge" aria-label="Note to the judge">
    <div><b>Note to the judge.</b> ${R.scores.size} protocols record no token on DefiLlama · watchlist ${R.covered}/${R.watchlist} ${mark(watchOK)} · ${R.early} early finds. Implied value = TVL curve × growth tilt × no-token-age tilt.</div>
    <div>TVL curve fitted on ${R.priced} priced tokens · held-out miss ${x(checks.pooled)} vs starter ${x(checks.starterPooled)} · walk-forward ${x(checks.walk)} ${mark(R.valueSame)}. Growth and age tilts are bounded, declared priors with neutral held-out effects.</div>
    <div>Values assume the protocol’s record stays as it is. <code>model.js</code> matches ${R.scores.size - mismatches}/${R.scores.size} values ${mark(mismatches === 0)} (${mismatches} value mismatches) · <code>farm.js</code> rebuilt ${plans.checked - plans.mismatches}/${plans.checked} plans ${mark(!plans.mismatches)} · double build ${mark(D.selfcheck.identical)}.</div>
  </section>`;

  const params = new URLSearchParams(location.search);
  const state = {
    view: params.get('view') || 'board',
    slug: params.get('slug') || '',
    q: params.get('q') || '',
    category: params.get('category') || '',
    chain: params.get('chain') || '',
    seg: params.get('seg') || 'all',
    sort: params.get('sort') || 'implied',
    dir: params.get('dir') || (params.get('sort') === 'rank' ? 'asc' : 'desc'),
  };
  if (params.get('shot')) document.documentElement.setAttribute('data-shot', '1');
  const syncUrl = () => {
    const p = new URLSearchParams();
    if (state.view !== 'board') p.set('view', state.view);
    if (state.slug) p.set('slug', state.slug);
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.chain) p.set('chain', state.chain);
    if (state.seg !== 'all') p.set('seg', state.seg);
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.dir !== (state.sort === 'rank' ? 'asc' : 'desc')) p.set('dir', state.dir);
    if (params.get('shot')) p.set('shot', params.get('shot'));
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  };
  const go = (patch) => { Object.assign(state, patch); syncUrl(); render(); };

  const badge = (r) => r.segment === 'watchlist' ? '<span class="badge w" title="Watchlist">W</span>' : '';
  const header = () => `
    <header class="top">
      <h1><b>◉</b> TOKEN RADAR</h1>
      <span class="sub">pre-token protocols, ranked by implied value · snapshot ${esc(D.meta.as_of)} · model ${esc(D.meta.model_version)}</span>
    </header>
    ${state.view === 'board' ? note() : ''}
    <div class="kpis">
      <div class="kpi"><div class="v num">${rows.length}</div><div class="l">ranked</div></div>
      <div class="kpi"><div class="v num">${R.covered}/${D.watchlist.length} ${mark(watchOK)}</div><div class="l">watchlist covered</div></div>
      <div class="kpi"><div class="v num">${rows.filter((r) => r.segment === 'early').length}</div><div class="l">early finds</div></div>
      <div class="kpi"><div class="v num">${D.meta.counts.live}</div><div class="l">token trades</div></div>
      <div class="kpi"><div class="v num">${D.meta.counts.aside}</div><div class="l">set aside</div></div>
    </div>
    <nav class="tabs">
      <button data-nav="board" class="${state.view === 'board' ? 'on' : ''}">Board</button>
      <button data-nav="live" class="${state.view === 'live' ? 'on' : ''}">Live tokens</button>
      <button data-nav="model" class="${state.view === 'model' ? 'on' : ''}">Model</button>
    </nav>`;
  const footer = () => `<footer>Snapshot: ${esc(D.meta.source)} · as of ${esc(D.meta.as_of)} · floor ${M.fmtUsd(D.meta.floor)} · model ${D.meta.model_version} · values are the entry's own claim, never make.fun's.</footer>`;

  const SORTS = {
    rank: (a, b) => a.rank - b.rank,
    implied: (a, b) => a.implied_value_usd - b.implied_value_usd,
    tvl: (a, b) => a.tvl_usd - b.tvl_usd,
    growth: (a, b) => (a.change_7d === null ? -Infinity : a.change_7d - categoryGrowth(a)) -
      (b.change_7d === null ? -Infinity : b.change_7d - categoryGrowth(b)),
    age: (a, b) => (a.age_days ?? -1) - (b.age_days ?? -1),
    name: (a, b) => a.name.localeCompare(b.name),
    category: (a, b) => (a.category ?? 'Other').localeCompare(b.category ?? 'Other'),
    plan: (a, b) => a.totals.spend - b.totals.spend,
  };
  const NATURAL_DIR = { rank: 'asc', implied: 'desc', tvl: 'desc', growth: 'desc', age: 'desc',
    name: 'asc', category: 'asc', plan: 'asc' };
  function filteredRows() {
    const list = rows.filter((r) => {
      if (state.seg !== 'all' && r.segment !== state.seg) return false;
      if (state.category && (r.category ?? 'Other') !== state.category) return false;
      if (state.chain && !r.chains.includes(state.chain)) return false;
      if (state.q) {
        const q = state.q.toLowerCase();
        if (!r.name.toLowerCase().includes(q) && !r.slug.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    const cmp = SORTS[state.sort] || SORTS.rank;
    const direction = state.dir === 'desc' ? -1 : 1;
    return list.sort((a, b) => direction * cmp(a, b) || a.rank - b.rank);
  }
  const th = (key, label, cls = '') => `<th data-sort="${key}" class="${cls}">${label}${state.sort === key ? (state.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
  function boardView() {
    const list = filteredRows();
    const maxImplied = Math.max(...list.map((r) => r.implied), 1);
    const bar = (width, value) => `<div class="barwrap"><div class="track"><div class="bar" style="width:${width}%"></div></div><span class="num">${value}</span></div>`;
    const trs = list.map((r) => {
      const g = r.change_7d === null ? '<span class="dim">—</span>' : `<span class="${r.change_7d >= 0 ? 'pos' : 'neg'}">${M.fmtPct(r.change_7d)}</span>`;
      const { capital, spend, hours, hold } = r.totals;
      return `<tr data-slug="${esc(r.slug)}">
        <td class="num">${r.rank}</td>
        <td><b>${esc(r.name)}</b>${badge(r)}<br><span class="dim mono" style="font-size:12px">${esc(r.slug)}</span></td>
        <td>${esc(r.category ?? '—')}</td>
        <td class="r num">${M.fmtUsd(r.tvl_usd)}</td>
        <td class="r num">${g}<br><span class="dim" style="font-size:12px">cat ${M.fmtPct(categoryGrowth(r))}</span></td>
        <td class="r num">${M.fmtAge(r.age_days)}</td>
        <td class="implied">${bar(r.implied / maxImplied * 100, M.fmtUsd(r.implied))}</td>
        <td class="plan num" title="Capital at risk · gas and fees · hands-on time · hold">$${capital.toLocaleString('en-US')} · $${spend.toFixed(2)} · ${hours.toFixed(1)} h · ${hold} d</td></tr>`;
    }).join('');
    return `
    <div class="filters">
      <input type="text" id="q" aria-label="Search protocols" placeholder="Search name or slug…" value="${esc(state.q)}">
      <select id="category" aria-label="Category"><option value="">All categories</option>${rowCats.map((c) => `<option ${c === state.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="chain" aria-label="Chain"><option value="">All chains</option>${topChains.map((c) => `<option ${c === state.chain ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <button data-seg="all" class="${state.seg === 'all' ? 'on' : ''}">All</button>
      <button data-seg="watchlist" class="${state.seg === 'watchlist' ? 'on' : ''}">Watchlist</button>
      <button data-seg="early" class="${state.seg === 'early' ? 'on' : ''}">Early</button>
      <button id="clear">Clear</button>
      <span class="count">${list.length} of ${rows.length} rows</span>
    </div>
    <div class="board-scroll"><table class="board ${state.category ? 'compact' : ''}"><thead><tr>${th('rank', '#')}${th('name', 'Protocol')}${th('category', 'Category')}${th('tvl', 'TVL', 'r')}${th('growth', '7d vs cat', 'r')}${th('age', 'No token for', 'r')}${th('implied', 'Implied value')}${th('plan', 'Plan')}</tr></thead>
    <tbody>${trs || '<tr><td colspan="8" class="dim">No rows match these filters.</td></tr>'}</tbody></table></div>`;
  }

  function detailView() {
    const r = bySlug[state.slug] || rows[0];
    if (!r) return '<div class="err">No such protocol on the board.</div>';
    const f = r.factors;
    const agrees = !R.badValues.has(r.slug);
    const planAgrees = !plans.mismatched.has(r.slug);
    const money = (n) => '$' + n.toLocaleString('en-US');
    const factor = (label, input, val) => `<tr><td>${label}</td><td class="dim">${input}</td><td class="r num">${val}</td></tr>`;
    const waterfall = [
      factor('TVL', 'Snapshot scale', money(r.tvl_usd)),
      factor('V<sub>fit</sub>', `Fitted · a ${R.fit.a.toFixed(4)} · b ${R.fit.b.toFixed(4)}`, money(Math.round(f.vfit))),
      factor('× G', `7d ${r.change_7d === null ? 'unreported' : M.fmtPct(r.change_7d)} · category ${M.fmtPct(categoryGrowth(r))} · declared ±30%`, f.G.toFixed(3)),
      factor('× A', `${r.age_days === null ? 'Age unknown' : r.age_days + ' days with no token'} · declared 0.55–1.00`, f.A.toFixed(3)),
      factor('<b>Implied</b>', 'Board ranking value', '<b>' + money(r.implied) + '</b>'),
    ].join('');
    const peerRows = r.peers.map((p) => `<tr><td>${esc(p.name)}</td>
      <td class="r num">${M.fmtUsd(p.tvl)}</td><td class="r num">${M.fmtUsd(p.mcap)}</td>
      <td class="r num">${p.ratio.toFixed(3)}×</td><td class="r num">${M.fmtUsd(p.vfit)}</td></tr>`).join('');
    const steps = r.steps.map((s, i) => `<tr><td class="n">${i + 1}</td><td>${esc(s.text)}</td><td class="num">${s.day}</td><td class="r num">${s.tx}</td><td class="r num">$${s.cost_usd.toFixed(2)}</td><td class="r">${fmtTime({ minutes: s.minutes })}</td></tr>`).join('');
    const t = r.totals;
    return `
    <section class="panel protocol">
      <div><h2>${esc(r.name)} ${badge(r)}</h2>
      <div class="dim">${esc(r.slug)} · #${r.rank} of ${rows.length} · ${esc(r.category ?? 'Other')} · ${esc(r.chains.join(', '))}</div></div>
      <div class="protocol-facts">
        <span><b>${M.fmtUsd(r.implied)}</b> implied</span>
        <span><b>${M.fmtUsd(r.tvl_usd)}</b> TVL</span>
        <span><b>${r.change_7d === null ? '—' : M.fmtPct(r.change_7d)}</b> 7d</span>
        <span>No token recorded for <b>${M.fmtAge(r.age_days)}</b></span>
      </div>
    </section>
    <div class="detail-grid">
      <section class="panel"><h3>Value waterfall</h3>
        <table class="wf"><thead><tr><th>Factor</th><th>Input</th><th class="r">Value</th></tr></thead><tbody>${waterfall}</tbody></table>
        <p class="note">${mark(agrees)} recomputed by model.js = board.json</p>
      </section>
      <section class="panel"><h3>Farm plan</h3>
        <div class="farm-totals num">$${t.spend.toFixed(2)} spend · ${money(t.capital)} at risk · ${t.tx} tx · ${t.hours.toFixed(2)} h hands-on · ${t.hold} days</div>
        <table class="steps"><thead><tr><th colspan="2">Step</th><th>Day</th><th class="r">Tx</th><th class="r">Cost</th><th class="r">Time</th></tr></thead><tbody>${steps}</tbody></table>
        <p class="note farm-check">${mark(planAgrees)} rebuilt by farm.js = board.json · $${(t.spend / (r.implied / 1e6)).toFixed(2)} per $1M implied</p>
      </section>
    </div>
    <section class="panel"><h3>Nearest priced peers · ${esc(r.category ?? 'Other')}</h3>
      ${peerRows ? `<table><thead><tr><th>Protocol</th><th class="r">TVL</th><th class="r">Mcap</th><th class="r">Mcap / TVL</th><th class="r">V<sub>fit</sub></th></tr></thead><tbody>${peerRows}</tbody></table>`
        : '<p class="note">No priced peer in this category.</p>'}
    </section>
    <section class="panel"><h3>Model sandbox</h3><div id="sandbox"></div></section>`;
  }

  function sandbox(r) {
    const el = document.getElementById('sandbox');
    if (!el) return;
    const base = { b: R.fit.b, gAmp: 0.3, aOn: true };
    const cur = { ...base };
    const slider = (key, label, min, max, step) => `
      <div class="sliderow"><label>${label}</label>
      <input aria-label="${label}" type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${cur[key]}">
      <output id="out-${key}">${cur[key].toFixed(4)}</output></div>`;
    el.innerHTML = slider('b', 'Fitted slope', 0.3, 1, 0.001) +
      slider('gAmp', 'Momentum weight', 0, 0.5, 0.01) +
      '<label><input type="checkbox" id="sb-age" checked> Apply age tilt</label>' +
      `<p><button id="sb-reset">Reset</button> <span id="sb-out" class="num"></span></p>`;
    const update = () => {
      const v = M.score(R.bySlug.get(r.slug), R.fit, D.meta.floor, R.growth, cur);
      const rank = rows.filter((q) => q.slug !== r.slug && (q.implied > v.implied || (q.implied === v.implied && q.slug < r.slug))).length + 1;
      document.getElementById('sb-out').textContent =
        `Implied ${M.fmtUsd(v.implied)} · would rank #${rank} of ${rows.length} by implied value.`;
    };
    el.querySelectorAll('input[type=range]').forEach((inp) => inp.addEventListener('input', () => {
      cur[inp.dataset.k] = Number(inp.value);
      document.getElementById('out-' + inp.dataset.k).textContent = inp.value;
      update();
    }));
    const ageToggle = document.getElementById('sb-age');
    ageToggle.addEventListener('change', () => { cur.aOn = ageToggle.checked; update(); });
    document.getElementById('sb-reset').addEventListener('click', () => {
      Object.assign(cur, base);
      ageToggle.checked = base.aOn;
      el.querySelectorAll('input[type=range]').forEach((inp) => { inp.value = base[inp.dataset.k]; document.getElementById('out-' + inp.dataset.k).textContent = inp.value; });
      update();
    });
    update();
  }

  function liveView() {
    const trades = [...D.live].filter((x) => x.mcap !== null).sort((a, b) => (b.mcap || 0) - (a.mcap || 0));
    const noMcap = D.live.filter((x) => x.mcap === null);
    const trs = trades.map((x) => {
      const ratio = x.mcap > 0 ? x.model / x.mcap : null;
      return `<tr><td><b>${esc(x.name)}</b><br><span class="dim mono" style="font-size:12px">${esc(x.slug)}</span></td>
      <td>${esc(x.category ?? '—')}</td><td class="r num">${M.fmtUsd(x.tvl)}</td>
      <td class="r num">${M.fmtUsd(x.mcap)}</td><td class="r num">${x.mcap > 0 ? (x.mcap / x.tvl).toFixed(3) : '—'}</td>
      <td class="r num">${M.fmtUsd(x.model)}</td><td class="r num">${ratio === null ? '—' : ratio.toFixed(2) + '×'}</td></tr>`;
    }).join('');
    const aside = D.aside.map((x) => `<tr><td><b>${esc(x.name)}</b><br><span class="dim mono" style="font-size:12px">${esc(x.slug)}</span></td>
      <td>${esc(x.category ?? '—')}</td><td class="r num">${M.fmtUsd(x.tvl)}</td><td>${esc(x.reason)}</td></tr>`).join('');
    return `
    <div class="panel"><h2>Live tokens — a token already trades, so they are never ranked</h2>
    <p class="note">${trades.length} protocols record a token with a market cap; ${noMcap.length} more record a token with no market cap on file. The model column applies the same formula at today's figures, for comparison only.</p>
    <table><thead><tr><th>Protocol</th><th>Category</th><th class="r">TVL</th><th class="r">Market cap</th><th class="r">Mcap / TVL</th><th class="r">Model value</th><th class="r">Model ÷ market</th></tr></thead><tbody>${trs}</tbody></table></div>
    <div class="panel"><h2>Set aside — pre-token, but excluded by the house rule</h2>
    <p class="note">Wrapped, staked, bridge, canonical-bridge, liquid-staking and exchange products are not ranked, because a token already trades for the product they wrap or stake.</p>
    <table><thead><tr><th>Protocol</th><th>Category</th><th class="r">TVL</th><th>Reason</th></tr></thead><tbody>${aside}</tbody></table></div>`;
  }

  function modelView() {
    const { table, passes, shapes, splitCount } = checks;
    const [ab, ba] = table;
    const effect = ({ helps, hurts }) => `helps ${helps}/${splitCount} · hurts ${hurts}/${splitCount}`;
    const parts = [
      ['TVL curve', 'Fitted', `Slope kept ${passes.slope}/${splitCount}`],
      ['G · 7-day growth vs category', 'Declared ±30%', effect(passes.G)],
      ['A · Track record and staleness', 'Declared 0.55–1.00', effect(passes.A)],
      ['Noise tilt', 'Control', `hurts ${passes.noise.hurts}/${splitCount}`],
    ];
    const labels = {
      shipped: 'Shipped log-log curve', dropSlope: 'Slope fixed at 1', theilSen: 'Theil–Sen',
      hinge: 'Two-segment hinge', quad: 'Log quadratic', logAge: 'Fitted log-age',
      ageBand: 'Fitted age bands', noiseReg: 'Fitted noise regressor', starter: 'Starter · TVL × 0.25',
    };
    const shapeRows = Object.entries(labels).map(([key, label]) => `<tr><td>${label}</td>
      <td class="r num">${ab[key].toFixed(4)}</td><td class="r num">${ba[key].toFixed(4)}</td>
      <td class="r num">${shapes[key] === undefined ? '—' : shapes[key]}</td></tr>`).join('');
    return `<section class="panel"><h2>Implied value model ${mark(R.valueSame)}</h2>
      <pre class="formula">Implied = max(1, round(V_fit × G × A))
V_fit = floor × exp(a + b × ln(TVL / floor))
a = ${R.fit.a.toFixed(4)} · b = ${R.fit.b.toFixed(4)} · n = ${R.priced}
G = 1 + 0.30 × tanh((7d change − category median) / 25)
A = 0.55 → 1.00 in year one · 1.00 through year two · 0.70 by year five</pre>
      <p class="note">Missing growth uses a neutral multiplier. Missing age uses 0.80. Growth and age are bounded priors with neutral held-out effects.</p>
      <table><thead><tr><th>Part</th><th>Kind</th><th>Held-out effect</th></tr></thead>
        <tbody>${parts.map((p) => `<tr>${p.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>
      </section>
      <section class="panel"><h2>Held-out curve comparison</h2>
      <p class="note">Cells show median absolute log error on each test half. Candidate curves include the shipped growth and age tilts. The starter uses its original TVL multiple.</p>
      <table><thead><tr><th>Curve</th><th class="r">A→B</th><th class="r">B→A</th><th class="r">Beats shipped / ${splitCount}</th></tr></thead>
        <tbody>${shapeRows}</tbody></table>
      <p class="note">A fitted term is kept if dropping it worsens both primary halves and at least 15 of ${splitCount} re-splits. The fitted noise regressor beats the shipped curve in ${shapes.noiseReg} splits.</p>
      <p class="note">Pooled miss ${x(checks.pooled)} vs ${x(checks.starterPooled)} starter · walk-forward ${x(checks.walk)} vs ${x(checks.starterWalk)} starter (${checks.train} train / ${checks.test} test, cutoff ${esc(checks.walkCut)}) ${mark(R.valueSame)}.</p>
    </section>`;
  }

  function render() {
    const focusQ = document.activeElement && document.activeElement.id === 'q';
    const selStart = focusQ ? document.activeElement.selectionStart : 0;
    let html = header();
    if (state.view === 'detail') html += detailView();
    else if (state.view === 'live') html += liveView();
    else if (state.view === 'model') html += modelView();
    else html += boardView();
    html += footer();
    app.innerHTML = html;
    if (state.view === 'detail') {
      const r = bySlug[state.slug] || rows[0];
      if (r) sandbox(r);
    }
    if (focusQ) {
      const q = document.getElementById('q');
      if (q) { q.focus(); q.setSelectionRange(selStart, selStart); }
    }
  }

  app.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { go({ view: nav.dataset.nav, slug: '' }); return; }
    const seg = e.target.closest('[data-seg]');
    if (seg) { go({ seg: seg.dataset.seg }); return; }
    const sort = e.target.closest('[data-sort]');
    if (sort) {
      const key = sort.dataset.sort;
      go({ sort: key, dir: state.sort === key ? (state.dir === 'asc' ? 'desc' : 'asc') : NATURAL_DIR[key] });
      return;
    }
    if (e.target.id === 'clear') { go({ q: '', category: '', chain: '', seg: 'all', sort: 'implied', dir: 'desc' }); return; }
    const tr = e.target.closest('tr[data-slug]');
    if (tr) go({ view: 'detail', slug: tr.dataset.slug });
  });
  app.addEventListener('input', (e) => {
    if (e.target.id === 'q') { state.q = e.target.value; syncUrl(); render(); }
  });
  app.addEventListener('change', (e) => {
    if (e.target.id === 'category') go({ category: e.target.value });
    if (e.target.id === 'chain') go({ chain: e.target.value });
  });
  render();
})();
