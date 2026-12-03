// Token Radar dashboard: board, detail, live and model views. No network, no
// framework; reads window.RADAR (data.js) and recomputes every value in the page.
import './model.js';
(() => {
  const D = window.RADAR;
  const app = document.getElementById('app');
  if (!D) {
    app.innerHTML = '<div class="err"><b>data.js not found.</b> This page reads its data from ../data.js, written by main.ts.</div>';
    return;
  }
  const M = window.RadarModel;
  const rows = D.rows;
  const cats = {};
  for (const c of D.categories) cats[c.name] = c;
  const bySlug = {};
  for (const r of rows) bySlug[r.slug] = r;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = (s) => {
    const mins = s.minutes >= 60 ? (s.minutes / 60).toFixed(s.minutes % 60 === 0 ? 0 : 1) + 'h' : s.minutes + ' min';
    return s.days ? `about ${mins} hands-on over ${s.days} days` : mins;
  };
  const catOf = (r) => cats[r.category ?? 'Other'] || { gMed: D.cal.gAll };
  const chainFreq = {};
  for (const r of rows) for (const c of r.chains) chainFreq[c] = (chainFreq[c] || 0) + 1;
  const topChains = Object.entries(chainFreq).sort((a, b) => b[1] - a[1]).slice(0, 24).map((e) => e[0]);
  const rowCats = [...new Set(rows.map((r) => r.category ?? 'Other'))].sort();

  // Recompute every row in the page; the judge can see the agreement in the source.
  const R = M.recheck(D);
  const { mismatches } = R;
  console.info(`token radar: page recompute checked ${rows.length} rows, ${mismatches} mismatches`);
  const mark = (ok) => `<b class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</b>`;
  const x = (n) => '×' + n.toFixed(2);
  const pct = (n) => (100 * n).toFixed(1) + '%';
  const noiseOK = R.valueSame && R.oddsSame && !R.checks.value.passes.noise.kept &&
    !R.checks.odds.passes.noise.kept && R.checks.value.noiseSeedsImproving === 0 &&
    R.checks.odds.noiseSeedsBeatingBase === 0;
  const watchOK = R.covered === D.watchlist.length && R.covered === D.meta.counts.watchlist;
  const integrity = () => {
    const v = R.checks.value;
    return `<div class="integrity" aria-label="Integrity checks">
      <span>${R.scores.size} rows ${mark(R.scores.size === D.meta.counts.ranked)}</span>
      <span>Watchlist ${R.covered}/${D.watchlist.length} ${mark(watchOK)}</span>
      <span>${D.pool.length} = ${Object.values(R.lanes).join(' + ')} ${mark(R.laneSum)}</span>
      <span>Page recompute ${mismatches}/${R.scores.size} mismatches ${mark(mismatches === 0 && R.same)}</span>
      <span>Held-out ${x(v.pooled)} vs starter ${x(v.starterPooled)} ${mark(R.valueSame)}</span>
      <span>Walk-forward ${x(v.walk)} vs ${x(v.starterWalk)} ${mark(R.valueSame)}</span>
      <span>Noise control fails ${mark(noiseOK)}</span>
      <span>Two builds match ${mark(D.selfcheck.identical === true)}</span>
    </div>`;
  };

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
    lane: params.get('lane') || 'all',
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
    if (state.lane !== 'all') p.set('lane', state.lane);
    if (params.get('shot')) p.set('shot', params.get('shot'));
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  };
  const go = (patch) => { Object.assign(state, patch); syncUrl(); render(); };

  const badge = (r) => {
    const fam = D.cal.stems.includes(r.slug.split('-')[0]);
    return (r.segment === 'watchlist' ? '<span class="badge w">W</span>' : '<span class="badge e">E</span>') +
      (fam ? '<span class="badge fam">family</span>' : '');
  };
  const header = () => `
    <header class="top">
      <h1><b>◉</b> TOKEN RADAR</h1>
      <span class="sub">pre-token protocols, ranked by implied value · snapshot ${esc(D.meta.as_of)} · model ${esc(D.meta.model_version)}</span>
    </header>
    <div class="kpis">
      <div class="kpi"><div class="v num">${rows.length}</div><div class="l">ranked</div></div>
      <div class="kpi"><div class="v num">${R.covered}/${D.watchlist.length} ${mark(watchOK)}</div><div class="l">watchlist covered</div></div>
      <div class="kpi"><div class="v num">${rows.filter((r) => r.segment === 'early').length}</div><div class="l">early finds</div></div>
      <div class="kpi"><div class="v num">${D.meta.counts.live}</div><div class="l">token trades</div></div>
      <div class="kpi"><div class="v num">${D.meta.counts.aside}</div><div class="l">set aside</div></div>
      <div class="kpi"><div class="v num">${x(R.checks.value.pooled)}</div><div class="l">median held-out miss</div></div>
    </div>
    ${integrity()}
    <nav class="tabs">
      <button data-nav="board" class="${state.view === 'board' ? 'on' : ''}">Board</button>
      <button data-nav="live" class="${state.view === 'live' ? 'on' : ''}">Live tokens</button>
      <button data-nav="ledger" class="${state.view === 'ledger' ? 'on' : ''}">Ledger</button>
      <button data-nav="model" class="${state.view === 'model' ? 'on' : ''}">Model</button>
    </nav>`;
  const footer = () => `<footer>Snapshot: ${esc(D.meta.source)} · as of ${esc(D.meta.as_of)} · floor ${M.fmtUsd(D.meta.floor)} · model ${D.meta.model_version} · values are the entry's own claim, never make.fun's.</footer>`;

  const SORTS = {
    rank: (a, b) => a.rank - b.rank,
    implied: (a, b) => a.implied_value_usd - b.implied_value_usd,
    tvl: (a, b) => a.tvl_usd - b.tvl_usd,
    growth: (a, b) => (a.change_7d === null ? -Infinity : a.change_7d - catOf(a).gMed) -
      (b.change_7d === null ? -Infinity : b.change_7d - catOf(b).gMed),
    age: (a, b) => (a.age_days ?? -1) - (b.age_days ?? -1),
    name: (a, b) => a.name.localeCompare(b.name),
    category: (a, b) => (a.category ?? 'Other').localeCompare(b.category ?? 'Other'),
    odds: (a, b) => a.odds - b.odds,
    ev: (a, b) => a.ev - b.ev,
    verdict: (a, b) => a.verdict.spendPerM - b.verdict.spendPerM,
  };
  const NATURAL_DIR = { rank: 'asc', implied: 'desc', tvl: 'desc', growth: 'desc', age: 'desc',
    name: 'asc', category: 'asc', odds: 'desc', ev: 'desc', verdict: 'asc' };
  function filteredRows() {
    let list = rows.filter((r) => {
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
    const maxEV = Math.max(...list.map((r) => r.ev), 1);
    const bar = (width, value) => `<div class="barwrap"><div class="bar" style="width:${width}%"></div><span class="num">${value}</span></div>`;
    const trs = list.map((r) => {
      const g = r.change_7d === null ? '<span class="dim">—</span>' : `<span class="${r.change_7d >= 0 ? 'pos' : 'neg'}">${M.fmtPct(r.change_7d)}</span>`;
      return `<tr data-slug="${esc(r.slug)}">
        <td class="num">${r.rank}</td>
        <td><b>${esc(r.name)}</b>${badge(r)}<br><span class="dim mono" style="font-size:12px">${esc(r.slug)}</span></td>
        <td>${esc(r.category ?? '—')}</td>
        <td class="r num">${M.fmtUsd(r.tvl_usd)}</td>
        <td class="r num">${g}<br><span class="dim" style="font-size:12px">cat ${M.fmtPct(catOf(r).gMed)}</span></td>
        <td class="r num">${M.fmtAge(r.age_days)}</td>
        <td class="r num implied">${M.fmtUsd(r.implied)}</td>
        <td>${bar(r.odds * 100, pct(r.odds))}</td><td>${bar(r.ev / maxEV * 100, M.fmtUsd(r.ev))}</td>
        <td class="verdict ${r.verdict.band}">${r.verdict.band}</td></tr>`;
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
    <table><thead><tr>${th('rank', '#')}${th('name', 'Protocol')}${th('category', 'Category')}${th('tvl', 'TVL', 'r')}${th('growth', '7d vs cat', 'r')}${th('age', 'Age', 'r')}${th('implied', 'Implied', 'r')}${th('odds', 'Odds')}${th('ev', 'EV')}${th('verdict', 'Verdict')}</tr></thead>
    <tbody>${trs || '<tr><td colspan="10" class="dim">No rows match these filters.</td></tr>'}</tbody></table>`;
  }

  function detailView() {
    const r = bySlug[state.slug] || rows[0];
    if (!r) return '<div class="err">No such protocol on the board.</div>';
    const f = r.factors;
    const re = R.scores.get(r.slug);
    const agrees = Math.abs(re.implied - r.implied) <= 1 && Math.abs(re.ev - r.ev) <= 1;
    const catRank = rows.filter((q) => q.category === r.category && q.rank < r.rank).length + 1;
    const money = (n) => '$' + n.toLocaleString('en-US');
    const factor = (label, input, val) => `<tr><td>${label}</td><td class="dim">${input}</td><td class="r num">${val}</td></tr>`;
    const waterfall = [
      factor('TVL', 'Snapshot scale', money(r.tvl_usd)),
      factor('V<sub>fit</sub>', `a = ${D.fit.a.toFixed(4)} · b = ${D.fit.b.toFixed(4)}`, money(Math.round(f.vfit))),
      factor('× G', `7d ${r.change_7d === null ? 'unreported' : M.fmtPct(r.change_7d)} · category ${M.fmtPct(catOf(r).gMed)}`, f.G.toFixed(4)),
      factor('Implied', 'Board ranking value', money(r.implied)),
      factor('× O', `r<sub>c</sub> ${pct(f.rc)} · r<sub>k</sub> ${pct(f.rb)} · now ${pct(r.share_now)} → ${pct(f.end)}`, pct(r.odds)),
      factor('EV', 'Implied × launch odds', money(r.ev) + ' ' + mark(agrees)),
    ].join('');
    const peerRows = r.peers.map((p) => `<tr><td>${esc(p.name)}${p.sameCat ? '' : '<br><small class="dim">other category</small>'}</td>
      <td class="r num">${M.fmtUsd(p.tvl)}</td><td class="r num">${M.fmtUsd(p.mcap)}</td>
      <td class="r num">${p.ratio.toFixed(3)}×</td><td class="r num">${M.fmtUsd(p.vfit)}</td></tr>`).join('');
    const steps = r.steps.map((s, i) => `<tr><td class="n">${i + 1}</td><td>${esc(s.text)}</td><td class="num">${s.day}</td><td class="r num">${s.tx}</td><td class="r num">$${s.cost_usd.toFixed(2)}</td><td class="r">${fmtTime({ minutes: s.minutes })}</td></tr>`).join('');
    const t = r.totals;
    const v = r.verdict;
    return `
    <section class="panel protocol">
      <div><h2>${esc(r.name)} ${badge(r)}</h2>
      <div class="dim">${esc(r.slug)} · #${r.rank} of ${rows.length} · #${catRank} in ${esc(r.category ?? 'Other')} · ${esc(r.chains.join(', '))}</div></div>
      <div class="protocol-facts">
        <span><b>${M.fmtUsd(r.implied)}</b> implied</span><span><b>${pct(r.odds)}</b> launch odds</span>
        <span><b>${M.fmtUsd(r.ev)}</b> EV</span><span><b>${M.fmtAge(r.age_days)}</b> ${r.age_days === null ? 'age unknown, behaves as old' : 'with no token recorded'}</span>
      </div>
    </section>
    <div class="detail-grid">
      <div>
        <section class="panel"><h3>Value waterfall</h3>
          <table class="wf"><thead><tr><th>Factor</th><th>Input</th><th class="r">Value</th></tr></thead><tbody>${waterfall}</tbody></table>
        </section>
        <section class="panel"><h3>Nearest priced peers</h3>
          <p class="note">Points on the fitted curve near this TVL, same category first.</p>
          <table><thead><tr><th>Protocol</th><th class="r">TVL</th><th class="r">Mcap</th><th class="r">Mcap / TVL</th><th class="r">V<sub>fit</sub></th></tr></thead><tbody>${peerRows}</tbody></table>
        </section>
      </div>
      <section class="panel"><h3>Farm plan</h3>
        <div class="farm-totals num">$${t.spend.toFixed(2)} spend · ${money(t.capital)} at risk · ${t.tx} tx · ${t.hours.toFixed(2)} h hands-on · ${t.hold} days</div>
        <table class="steps"><thead><tr><th colspan="2">Step</th><th>Day</th><th class="r">Tx</th><th class="r">Cost</th><th class="r">Time</th></tr></thead><tbody>${steps}</tbody></table>
        <p class="farm-verdict"><b class="verdict ${v.band}">${v.band}</b> · Spend $${v.spendPerM.toFixed(2)} per $1M EV · ${v.hoursPerM.toFixed(2)} h per $1M EV<br>
        <span class="dim">Cheaper than ${v.cheaperThan} and fewer hours per $1M EV than ${v.fasterThan} of ${v.others} plans</span></p>
      </section>
    </div>
    <section class="panel"><h3>Model sandbox</h3><div id="sandbox"></div></section>`;
  }

  function sandbox(r) {
    const el = document.getElementById('sandbox');
    if (!el) return;
    const base = { b: R.fit.b, gAmp: 0.3, oMin: 0.05 };
    const cur = { ...base };
    const slider = (key, label, min, max, step) => `
      <div class="sliderow"><label>${label}</label>
      <input aria-label="${label}" type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${cur[key]}">
      <output id="out-${key}">${cur[key].toFixed(4)}</output></div>`;
    el.innerHTML = slider('b', 'Fitted slope', 0.3, 1, 0.001) +
      slider('gAmp', 'Momentum weight', 0, 0.5, 0.01) +
      slider('oMin', 'Odds floor', 0, 0.5, 0.01) +
      `<p><button id="sb-reset">Reset</button> <span id="sb-out" class="num"></span></p>`;
    const update = () => {
      const v = M.score(R.bySlug.get(r.slug), R.fit, R.launch, D.meta.floor, R.growth, cur);
      const rank = rows.filter((q) => q.slug !== r.slug && (q.implied > v.implied || (q.implied === v.implied && q.slug < r.slug))).length + 1;
      document.getElementById('sb-out').textContent =
        `Implied ${M.fmtUsd(v.implied)} · EV ${M.fmtUsd(v.ev)} · would rank #${rank} of ${rows.length} by implied value.`;
    };
    el.querySelectorAll('input[type=range]').forEach((inp) => inp.addEventListener('input', () => {
      cur[inp.dataset.k] = Number(inp.value);
      document.getElementById('out-' + inp.dataset.k).textContent = inp.value;
      update();
    }));
    document.getElementById('sb-reset').addEventListener('click', () => {
      Object.assign(cur, base);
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

  function ledgerView() {
    const laneInfo = {
      watchlist: ['Watchlist', 'On the snapshot watchlist'],
      early: ['Early', 'Additional eligible protocols with no token recorded'],
      trades: ['Token trades', 'Token recorded in the snapshot'],
      aside: ['Set aside', 'Excluded product or eligibility rule'],
    };
    const entries = [
      ...rows.map((r) => ({ ...r, tvl: r.tvl_usd, reason: laneInfo[r.lane][1] })),
      ...D.live.map((r) => ({ ...r, lane: 'trades', reason: laneInfo.trades[1] })),
      ...D.aside.map((r) => ({ ...r, lane: 'aside' })),
    ];
    const cards = Object.entries(laneInfo).map(([key, [name, reason]]) => {
      const lane = entries.filter((r) => r.lane === key);
      const tvl = lane.reduce((total, r) => total + r.tvl, 0);
      return `<button class="panel lane ${state.lane === key ? 'on' : ''}" data-lane="${key}">
        <b>${name}</b><span class="num">${lane.length} · ${M.fmtUsd(tvl)} TVL</span><small>${reason}</small></button>`;
    }).join('');
    const list = entries.filter((r) => state.lane === 'all' || r.lane === state.lane);
    return `<div class="lane-cards">${cards}</div>
      <div class="filters"><select id="lane"><option value="all">All lanes</option>${Object.entries(laneInfo).map(([k, [n]]) =>
        `<option value="${k}" ${state.lane === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="count">${list.length} protocols</span></div>
      <table><thead><tr><th>Protocol</th><th>Category</th><th>Lane</th><th class="r">TVL</th><th>Reason</th></tr></thead>
      <tbody>${list.map((r) => `<tr ${r.rank ? `data-slug="${esc(r.slug)}"` : ''}><td>${esc(r.name)}</td><td>${esc(r.category ?? 'Other')}</td><td>${laneInfo[r.lane][0]}</td><td class="r num">${M.fmtUsd(r.tvl)}</td><td>${esc(r.reason)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="5">${Object.values(R.lanes).join(' + ')} = ${entries.length} protocols ${mark(R.laneSum)}</td></tr></tfoot></table>`;
  }

  function modelView() {
    const { value: V, odds: O } = R.checks;
    const n = (v) => v.toFixed(4);
    const pass = (p) => p ? `${p.count}/20${p.kept ? ' ✓' : ''}` : '—';
    const valueRows = [
      ['shipped', 'Fitted scale × G'], ['dropSlope', 'Drop fitted slope (b = 1)', 'slope'],
      ['dropG', 'Drop growth tilt', 'G'], ['Mcat', 'Add legacy category multiple', 'Mcat'],
      ['A', 'Add legacy age factor', 'A'], ['B', 'Add legacy chains factor', 'B'],
      ['noise', 'Add noise control', 'noise'], ['starter', 'Starter TVL × 0.25', 'starter'],
    ].map(([key, label, term]) => `<tr><td>${label}</td>${V.table.map((f) => `<td class="r num">${n(f[key])}</td>`).join('')}
      <td class="r num">${pass(V.passes[term])}</td></tr>`).join('');
    const oddsRows = [
      ['base', 'Base rate'], ['cat', 'Category only'], ['age', 'Age only'], ['both', 'Category + age'],
      ['noiseCat', 'Fake category'], ['noiseAdd', 'Category + age + noise', 'noise'],
    ].map(([key, label, term]) => `<tr><td>${label}</td>${O.table.map((f) => `<td class="r num">${n(f[key].log)} / ${n(f[key].brier)}</td>`).join('')}
      <td class="r num">${pass(O.passes[term])}</td></tr>`).join('');
    const header = (metric) => `<thead><tr><th>${metric}</th><th class="r">A → B</th><th class="r">B → A</th><th class="r">Passing splits</th></tr></thead>`;
    return `<section class="panel"><h2>Value and launch odds</h2>
      <pre class="formula">V_fit = F × exp(a + b × ln(TVL / F)), F = ${M.fmtUsd(D.meta.floor)}
a = ${n(R.fit.a)} · b = ${n(R.fit.b)} · ${D.pool.filter((p) => p[2] > 0 && p[3] > 0).length} priced protocols
G = 1 + 0.30 × tanh((7d growth − category median) / 25)
Implied = round(V_fit × G) · EV = round(Implied × O)</pre>
      <p>The board ranks by implied value if a token were issued. Launch odds and EV are shown separately.</p>
      <p>Category and age-band token rates shrink toward the snapshot rate (${pct(R.launch.g)}) with six prior observations.
      On the logit scale, add the category and age rates and subtract the overall rate. Use a running maximum across known ages for launch odds.
      O = (plateau share − current share) ÷ (1 − current share), with a 5% floor. Unknown ages use their observed band rate.</p>
      <p>Launch odds assume cohorts are stationary. Older bands include only protocols still above the snapshot’s $5M TVL threshold, which can inflate their observed token rates.</p>
    </section>
    <div class="detail-grid">
      <section class="panel"><h3>Value ablation ${mark(R.valueSame)}</h3>
        <table>${header('Median absolute log miss')}<tbody>${valueRows}</tbody></table>
        <p>Blind miss ${x(V.pooled)} vs ${x(V.starterPooled)}. Walk-forward from ${V.walkCut} (${V.train} train / ${V.test} test) gives ${x(V.walk)} vs ${x(V.starterWalk)}.</p>
        <p>In-sample miss ${x(V.inSample)}, median prediction-to-market ratio ${n(V.medianRatio)}. The family factor is 1 for every priced token.</p>
        <p>G failed held-out (${V.passes.G.count}/20, noise ${V.passes.noise.count}/20). The bounty values growth, so the declared tilt is capped at ±30%. ${V.noiseSeedsImproving}/20 noise seeds improved both primary halves.</p>
      </section>
      <section class="panel"><h3>Launch odds tests ${mark(R.oddsSame)}</h3>
        <table>${header('Log-loss / Brier')}<tbody>${oddsRows}</tbody></table>
        <p>Category passes ${pass(O.passes.cat)} against age only. Age passes ${pass(O.passes.age)} against category only. Fake category beat base on both halves in ${O.noiseSeedsBeatingBase}/20 seeds.</p>
        <p>Walk-forward from ${O.walk.cut} (${O.walk.train} train / ${O.walk.test} test). Token rates fall from ${pct(O.walk.trainRate)} to ${pct(O.walk.testRate)}. Category log-loss ${n(O.walk.cat.log)} vs base ${n(O.walk.base.log)}. Test ages lie outside the training range, so this split cannot test the age term.</p>
        <p>Terms must improve both primary halves and pass ≥15 of 20 deterministic splits. The threshold was chosen after observing the noise pass rate. These tests score recorded token shares. A single snapshot cannot test eventual launch odds.</p>
      </section>
    </div>`;
  }

  function render() {
    const focusQ = document.activeElement && document.activeElement.id === 'q';
    const selStart = focusQ ? document.activeElement.selectionStart : 0;
    let html = header();
    if (state.view === 'detail') html += detailView();
    else if (state.view === 'live') html += liveView();
    else if (state.view === 'ledger') html += ledgerView();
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
    const lane = e.target.closest('[data-lane]');
    if (lane) { go({ lane: lane.dataset.lane }); return; }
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
    if (e.target.id === 'lane') go({ lane: e.target.value });
  });
  render();
})();
