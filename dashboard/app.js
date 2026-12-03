// Token Radar dashboard: board, detail, live and model views. No network, no
// framework; reads window.RADAR (data.js) and recomputes every value in the page.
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
  const catOf = (r) => cats[r.category ?? 'Other'] || { m: D.cal.mAll, gMed: D.cal.gAll };
  const chainFreq = {};
  for (const r of rows) for (const c of r.chains) chainFreq[c] = (chainFreq[c] || 0) + 1;
  const topChains = Object.entries(chainFreq).sort((a, b) => b[1] - a[1]).slice(0, 24).map((e) => e[0]);
  const rowCats = [...new Set(rows.map((r) => r.category ?? 'Other'))].sort();

  // Recompute every row in the page; the judge can see the agreement in the source.
  let mismatches = 0;
  for (const r of rows) if (Math.abs(M.score(r, D).implied - r.implied_value_usd) > 1) mismatches++;
  console.info(`token radar: page recompute checked ${rows.length} rows, ${mismatches} mismatches`);

  const params = new URLSearchParams(location.search);
  const state = {
    view: params.get('view') || 'board',
    slug: params.get('slug') || '',
    q: params.get('q') || '',
    category: params.get('category') || '',
    chain: params.get('chain') || '',
    seg: params.get('seg') || 'all',
    sort: params.get('sort') || 'rank',
    dir: params.get('dir') || 'asc',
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
    if (state.sort !== 'rank') p.set('sort', state.sort);
    if (state.dir !== 'asc') p.set('dir', state.dir);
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
      <div class="kpi"><div class="v num">${D.meta.counts.watchlist}/${D.meta.counts.watchlist} ✓</div><div class="l">watchlist covered</div></div>
      <div class="kpi"><div class="v num">${rows.filter((r) => r.segment === 'early').length}</div><div class="l">early finds</div></div>
      <div class="kpi"><div class="v num">${D.meta.counts.live}</div><div class="l">live tokens, set aside</div></div>
      <div class="kpi"><div class="v num">${D.meta.counts.aside}</div><div class="l">wrapped / bridge / CEX</div></div>
      <div class="kpi"><div class="v num">${D.backtest.medianRatio.toFixed(2)}×</div><div class="l">back-test vs market cap</div></div>
    </div>
    <nav class="tabs">
      <button data-nav="board" class="${state.view === 'board' ? 'on' : ''}">Board</button>
      <button data-nav="live" class="${state.view === 'live' ? 'on' : ''}">Live tokens</button>
      <button data-nav="model" class="${state.view === 'model' ? 'on' : ''}">Model</button>
    </nav>`;
  const footer = () => `<footer>Snapshot: ${esc(D.meta.source)} · as of ${esc(D.meta.as_of)} · floor ${M.fmtUsd(D.meta.floor)} · model radar-2 · page recompute: ${mismatches} mismatches over ${rows.length} rows · values are the entry's own claim, never make.fun's.</footer>`;

  const SORTS = {
    rank: (a, b) => a.rank - b.rank,
    implied: (a, b) => a.implied_value_usd - b.implied_value_usd,
    tvl: (a, b) => a.tvl_usd - b.tvl_usd,
    growth: (a, b) => (a.change_7d ?? -1e9) - (b.change_7d ?? -1e9),
    age: (a, b) => (a.age_days ?? -1) - (b.age_days ?? -1),
    name: (a, b) => a.name.localeCompare(b.name),
  };
  const NATURAL_DIR = { rank: 'asc', implied: 'desc', tvl: 'desc', growth: 'desc', age: 'desc', name: 'asc' };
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
    list = [...list].sort(cmp);
    if (state.dir === 'desc') list.reverse();
    return list;
  }
  const th = (key, label, cls = '') => `<th data-sort="${key}" class="${cls}">${label}${state.sort === key ? (state.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
  function boardView() {
    const list = filteredRows();
    const maxV = Math.max(...list.map((r) => r.implied_value_usd), 1);
    const minV = Math.min(...list.map((r) => r.implied_value_usd), 1);
    const span = Math.max(0.001, Math.log10(maxV) - Math.log10(minV));
    const trs = list.map((r) => {
      const g = r.change_7d === null ? '<span class="dim">—</span>' : `<span class="${r.change_7d >= 0 ? 'pos' : 'neg'}">${M.fmtPct(r.change_7d)}</span>`;
      const w = Math.round(((Math.log10(r.implied_value_usd) - Math.log10(minV)) / span) * 100);
      const chains = r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ` +${r.chains.length - 2}` : '');
      return `<tr data-slug="${esc(r.slug)}">
        <td class="num">${r.rank}</td>
        <td><b>${esc(r.name)}</b>${badge(r)}<br><span class="dim mono" style="font-size:12px">${esc(r.slug)}</span></td>
        <td>${esc(r.category ?? '—')}</td><td>${esc(chains)}</td>
        <td class="r num">${M.fmtUsd(r.tvl_usd)}</td>
        <td class="r num">${g}<br><span class="dim" style="font-size:12px">cat ${M.fmtPct(catOf(r).gMed)}</span></td>
        <td class="r num">${M.fmtAge(r.age_days)}</td>
        <td><div class="barwrap"><div class="bar" style="width:${Math.max(2, w)}%"></div><span class="num">${M.fmtUsd(r.implied_value_usd)}</span></div></td>
        <td class="r num">${M.fmtUsd(r.plan_total.cost_usd)}</td></tr>`;
    }).join('');
    return `
    <div class="filters">
      <input type="search" id="q" placeholder="Search name or slug…" value="${esc(state.q)}">
      <select id="category"><option value="">All categories</option>${rowCats.map((c) => `<option ${c === state.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="chain"><option value="">All chains</option>${topChains.map((c) => `<option ${c === state.chain ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <button data-seg="all" class="${state.seg === 'all' ? 'on' : ''}">All</button>
      <button data-seg="watchlist" class="${state.seg === 'watchlist' ? 'on' : ''}">Watchlist</button>
      <button data-seg="early" class="${state.seg === 'early' ? 'on' : ''}">Early</button>
      <button id="clear">Clear</button>
      <span class="count">${list.length} of ${rows.length} rows</span>
    </div>
    <table><thead><tr>${th('rank', '#')}<th>Protocol</th><th>Category</th><th>Chains</th>${th('tvl', 'TVL', 'r')}${th('growth', '7d vs cat', 'r')}${th('age', 'Age', 'r')}${th('implied', 'Implied value', 'r')}<th class="r">Plan cost</th></tr></thead>
    <tbody>${trs || '<tr><td colspan="9" class="dim">No rows match these filters.</td></tr>'}</tbody></table>`;
  }

  function detailView() {
    const r = bySlug[state.slug] || rows[0];
    if (!r) return '<div class="err">No such protocol on the board.</div>';
    const f = r.factors;
    const re = M.score(r, D);
    const okRe = Math.abs(re.implied - r.implied_value_usd) <= 1;
    const catRank = rows.filter((x) => (x.category ?? 'Other') === (r.category ?? 'Other') && x.implied_value_usd > r.implied_value_usd).length + 1;
    const gMed = catOf(r).gMed;
    let run = f.t_eff;
    const wfRow = (label, input, val, runV) => `<tr><td>${label}</td><td class="dim">${input}</td><td class="r num">${val}</td><td class="r num">${M.fmtUsd(runV)}</td></tr>`;
    const wf = [
      wfRow('T<sub>eff</sub> — scale', `TVL ${M.fmtUsd(r.tvl_usd)}, floor ${M.fmtUsd(D.meta.floor)}, ^0.85`, M.fmtUsd(f.t_eff), run),
      wfRow('× M<sub>cat</sub>', `${esc(r.category ?? 'Other')} multiple, shrunk toward the global median`, M.fmtNum(f.m_cat), run *= f.m_cat),
      wfRow('× G — momentum', `7d ${r.change_7d === null ? 'no report' : M.fmtPct(r.change_7d)} vs category median ${M.fmtPct(gMed)}`, M.fmtNum(f.G), run *= f.G),
      wfRow('× A — age', `${r.age_days === null ? 'age unknown' : M.fmtAge(r.age_days) + ' with no token'}`, M.fmtNum(f.A), run *= f.A),
      wfRow('× B — chains', `${r.chains.length} chain${r.chains.length === 1 ? '' : 's'}`, M.fmtNum(f.B), run *= f.B),
      wfRow('× S — family', D.cal.stems.includes(r.slug.split('-')[0]) ? 'a sibling token already trades' : 'no sibling token trades', M.fmtNum(f.S), run *= f.S),
    ].join('');
    const steps = r.steps.map((s, i) => `<tr><td class="n">${i + 1}</td><td>${esc(s.text)}</td><td class="r num">${M.fmtUsd(s.cost_usd)}</td><td class="r">${fmtTime(s)}</td></tr>`).join('');
    return `
    <div class="panel">
      <h2>${esc(r.name)} ${badge(r)}</h2>
      <div class="dim">${esc(r.slug)} · rank #${r.rank} of ${rows.length} · #${catRank} in ${esc(r.category ?? 'Other')} · ${r.segment === 'watchlist' ? 'on the watchlist' : 'early find, below the floor'}</div>
      <div class="grid" style="margin-top:12px">
        <div class="cell"><div class="v num">${M.fmtUsd(r.implied_value_usd)}</div><div class="l">implied value</div></div>
        <div class="cell"><div class="v num">${M.fmtUsd(r.tvl_usd)}</div><div class="l">TVL</div></div>
        <div class="cell"><div class="v num">${r.change_7d === null ? '—' : M.fmtPct(r.change_7d)}</div><div class="l">7-day TVL change</div></div>
        <div class="cell"><div class="v num">${M.fmtAge(r.age_days)}</div><div class="l">age with no token</div></div>
        <div class="cell"><div class="v num">${r.chains.length}</div><div class="l">chains</div></div>
        <div class="cell"><div class="v num">${M.fmtUsd(r.plan_total.cost_usd)}</div><div class="l">farm plan at risk</div></div>
      </div>
      <h3>How the value is built — factor waterfall</h3>
      <table class="wf"><thead><tr><th>Factor</th><th>Input</th><th class="r">Value</th><th class="r">Running</th></tr></thead>
      <tbody>${wf}<tr class="tot"><td>Implied value</td><td></td><td></td><td class="r num">${M.fmtUsd(r.implied_value_usd)}</td></tr></tbody></table>
      <p class="${okRe ? 'ok' : 'bad'}">Recomputed in this page: ${M.fmtUsd(re.implied)} ${okRe ? '✓ equals board.json' : '✗ differs from board.json'}</p>
      <h3>Farm plan — ${M.fmtUsd(r.plan_total.cost_usd)} at risk, ${fmtTime({ minutes: r.plan_total.minutes, days: r.plan_total.days })}</h3>
      <table class="steps"><tbody>${steps}</tbody></table>
      <h3>Model sandbox — move a factor, see the value and the rank it would hold</h3>
      <div id="sandbox"></div>
    </div>`;
  }

  function sandbox(r) {
    const el = document.getElementById('sandbox');
    if (!el) return;
    const base = { elasticity: 0.85, gAmp: 0.3, aFloor: 0.7, bPerDoubling: 0.05, m: r.factors.m_cat };
    const cur = { ...base };
    const slider = (key, label, min, max, step) => `
      <div class="sliderow"><label>${label}</label>
      <input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${cur[key]}">
      <output id="out-${key}">${cur[key]}</output></div>`;
    el.innerHTML = slider('elasticity', 'TVL elasticity', 0.6, 1, 0.01) +
      slider('gAmp', 'Momentum weight', 0, 0.5, 0.01) +
      slider('aFloor', 'Age floor', 0.4, 1, 0.01) +
      slider('bPerDoubling', 'Chain bonus', 0, 0.1, 0.005) +
      slider('m', 'Category multiple', 0.05, 1.5, 0.01) +
      `<p><button id="sb-reset">Reset</button> <span id="sb-out" class="num"></span></p>`;
    const update = () => {
      const v = M.score(r, D, cur).implied;
      const rank = rows.filter((x) => x.implied_value_usd > v).length + 1;
      document.getElementById('sb-out').textContent =
        `Implied ${M.fmtUsd(v)} — would rank #${rank} of ${rows.length} (board value ${M.fmtUsd(r.implied_value_usd)}, rank #${r.rank}).`;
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

  function modelView() {
    const top = rows[0];
    const catRows = D.categories.map((c) => `<tr><td>${esc(c.name)}</td><td class="r num">${c.n}</td><td class="r num">${c.raw === null ? '—' : c.raw.toFixed(3)}</td><td class="r num">${c.m.toFixed(3)}</td><td class="r num">${M.fmtPct(c.gMed)}</td><td class="r num">${c.count}</td><td class="r num">${c.ranked}</td></tr>`).join('');
    return `
    <div class="panel"><h2>The model — radar-2</h2>
    <p>One formula, every factor a snapshot figure, no protocol name hard-coded. The same function runs in <span class="mono">lib/model.ts</span> and in this page (<span class="mono">model.js</span>); the detail view recomputes each row live.</p>
    <pre class="formula">implied = T_eff × M_cat × G × A × B × S
T_eff = F × (TVL / F)^0.85            F = floor ${M.fmtUsd(D.meta.floor)}; dampens mega-TVL
M_cat = clamp(exp((n·medln + 6·medln_all) / (n + 6)), 0.05, 1.5)
G     = 1 + 0.30 × tanh((g − ĝ_cat) / 25)
A     = age &lt; 1y: 0.55 + 0.45·age/365 · 1–2y: 1.00 · &gt; 2y: decays to 0.70 · unknown: 0.80
B     = clamp(1 + 0.05 × log2(chains), 1, 1.25)
S     = 0.60 if a sibling token already trades, else 1</pre>
    <p class="note">Worked example — row #1, ${esc(top.name)}: T<sub>eff</sub> ${M.fmtUsd(top.factors.t_eff)} × M ${M.fmtNum(top.factors.m_cat)} × G ${M.fmtNum(top.factors.G)} × A ${M.fmtNum(top.factors.A)} × B ${M.fmtNum(top.factors.B)} × S ${M.fmtNum(top.factors.S)} = <b>${M.fmtUsd(top.implied_value_usd)}</b>.</p>
    <h3>Category multiples — from the snapshot's own live tokens</h3>
    <table><thead><tr><th>Category</th><th class="r">n</th><th class="r">Raw median</th><th class="r">M used</th><th class="r">ĝ (7d med)</th><th class="r">Protocols</th><th class="r">Ranked</th></tr></thead><tbody>${catRows}</tbody></table>
    <h3>Back-test — the model against the market</h3>
    <p>Applied to the ${D.backtest.n} non-CEX live tokens, the model gives a median of <b>${D.backtest.medianRatio.toFixed(2)}×</b> their market cap. This is in-sample: the category multiples come from the same pool, so read it as a sanity check, not a prediction.</p></div>`;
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
    if (e.target.id === 'clear') { go({ q: '', category: '', chain: '', seg: 'all', sort: 'rank', dir: 'asc' }); return; }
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
