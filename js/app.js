/* ETF 타이밍 분석 — 라우터·이벤트·전체 렌더 조립.
 * 화면 스크립트(core, render-*, home, detail)는 이 파일보다 먼저 로드된다.
 */
'use strict';

const VIEWS = ['home', 'signals', 'explore', 'market', 'more', 'detail'];
const SUBS = {
  signals: ['buy', 'sell'],
  more: ['verify', 'guide', 'sources'],
};

function currentView() {
  return parseRoute().view;
}

function parseRoute() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const seg = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart || '');
  let view = seg[0] === 'etf' ? 'detail' : (seg[0] || 'home');
  if (!VIEWS.includes(view)) view = 'home';
  if (view === 'detail') {
    return {
      view,
      market: seg[1] === 'kr' ? 'kr' : 'us',
      code: seg[2] ? decodeURIComponent(seg[2]) : '',
      tab: seg[3] || 'position',
    };
  }
  let sub = params.get('sub') || '';
  if (SUBS[view] && !SUBS[view].includes(sub)) sub = SUBS[view][0];
  return { view, sub, market: params.get('market') === 'kr' ? 'kr' : params.get('market') === 'us' ? 'us' : null, code: '', tab: '' };
}

function routeHash(view, opts = {}) {
  if (view === 'detail') {
    const market = opts.market || state.market;
    const code = opts.code || state.detail.code;
    const tab = opts.tab || state.detail.tab || 'position';
    return `#/etf/${market}/${encodeURIComponent(code)}/${tab}`;
  }
  const q = new URLSearchParams();
  q.set('market', opts.market || state.market);
  if (opts.sub) q.set('sub', opts.sub);
  return `#/${view}?${q.toString()}`;
}

function navigate(view, opts = {}) {
  const hash = routeHash(view, opts);
  if (location.hash === hash) {
    applyRoute();
    return;
  }
  location.hash = hash;
}

function showView(view) {
  document.querySelectorAll('.view').forEach((el) => el.classList.toggle('on', el.id === `view-${view}`));
  if (view === 'detail') document.querySelectorAll('.tabpane').forEach((p) => p.classList.remove('on'));
  document.querySelectorAll('.nav [data-nav]').forEach((b) => {
    const on = b.dataset.nav === view;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}

function showSub(view, sub) {
  document.querySelectorAll('.subtabs [data-sub]').forEach((b) => {
    const on = b.dataset.sub === sub;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.tabpane').forEach((p) => p.classList.remove('on'));
  if (view === 'signals') {
    const el = $(`tab-${sub === 'sell' ? 'sell' : 'buy'}`);
    if (el) el.classList.add('on');
  } else if (view === 'more') {
    const el = $(`tab-${sub === 'guide' ? 'guide' : sub === 'sources' ? 'sources' : 'verify'}`);
    if (el) el.classList.add('on');
  } else if (view === 'explore') {
    const el = $('tab-all');
    if (el) el.classList.add('on');
  } else if (view === 'market') {
    const el = $('tab-market');
    if (el) el.classList.add('on');
  }
}

function updateStatus() {
  const el = $('data-status');
  const d = state.data;
  if (!el || !d) return;
  const bench = d.benchmark || {};
  const s = staleInfo(d);
  const mk = state.market === 'kr' ? '한국' : '미국';
  el.innerHTML =
    `<span><b>${mk}</b>${bench.name ? ` · ${esc(bench.name)}` : ''}</span>` +
    `<span>갱신 ${esc(s.upd || '—')} KST</span>` +
    `<span class="${s.stale ? 'stale' : ''}">` +
    `${s.stale ? '오래됨' : '정상'} · ${(d.etfs || []).length}종목</span>`;
}

function renderAllViews() {
  const d = state.data;
  if (!d) return;
  updateStatus();
  renderHome();
  renderRegimeCard();
  renderMarketSummary();
  renderFearGreed();
  renderBenchmark();
  renderThemeFlow();
  renderFearGreedSummary();
  fillThemeOptions(d.etfs || []);
  renderBuy(d.etfs || []);
  renderHoldings();
  renderSell(d.etfs || []);
  renderAll(d.etfs || []);
  renderGuide();
  renderVerify();
  if (currentView() === 'detail') renderDetail();
}

async function openDetail(market, code, tab = 'position') {
  if (!code) {
    navigate('explore');
    return;
  }
  const same = state.detail.code === code && state.detail.market === market;
  if (state.detail.code && !same) {
    state.previousDetail = { ...state.detail };
  }
  state.detail = {
    market,
    code,
    tab,
    analogMode: same ? (state.detail.analogMode || 'state') : 'state',
    chartWindow: same ? (state.detail.chartWindow || 26) : 26,
    chartRange: same ? (state.detail.chartRange || 260) : 260,
  };
  showView('detail');
  if (market !== state.market) {
    await loadMarket(market);
    showView('detail');
  }
  renderDetail();
  window.scrollTo({ top: 0 });
  const jobs = [ensureAnalog(), ensureRelations(), ensureLevels()];
  if (tab === 'chart') jobs.push(ensureSeries(market));
  await Promise.all(jobs);
  showView('detail');
  renderDetail();
}

async function applyRoute() {
  const route = parseRoute();
  if (route.view === 'detail') {
    if (route.market !== state.market) await loadMarket(route.market);
    await openDetail(route.market, route.code, route.tab);
    return;
  }
  if (route.market && route.market !== state.market) await loadMarket(route.market);
  showView(route.view);
  showSub(route.view, route.sub);
  if (route.view === 'signals' || route.view === 'market' || route.view === 'more') {
    await ensureAnalytics();
  }
  renderAllViews();
  window.scrollTo({ top: 0 });
}

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('on'), 1800);
}

async function switchMarket(market) {
  if (market === state.market) return;
  const route = parseRoute();
  await loadMarket(market);
  if (route.view === 'detail') {
    navigate('home', { market });
  } else {
    navigate(route.view, { sub: route.sub, market });
  }
}

/* ------------------------------------------------------------------ 이벤트 */
setRenderHook(renderAllViews);

document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav) {
    e.preventDefault();
    navigate(nav.dataset.nav);
    return;
  }
  const subBtn = e.target.closest('.subtabs [data-sub]');
  if (subBtn) {
    const route = parseRoute();
    navigate(route.view, { sub: subBtn.dataset.sub });
    return;
  }
  const goto = e.target.closest('[data-goto]');
  if (goto) {
    e.preventDefault();
    navigate(goto.dataset.goto, { sub: goto.dataset.sub || '' });
    return;
  }
  const back = e.target.closest('[data-detail-back]');
  if (back) {
    e.preventDefault();
    if (state.previousDetail && state.previousDetail.code) {
      navigate('detail', state.previousDetail);
    } else {
      history.length > 1 ? history.back() : navigate('home');
    }
    return;
  }
  const dtab = e.target.closest('[data-detail-tab]');
  if (dtab) {
    e.preventDefault();
    const { market, code } = state.detail;
    history.replaceState(null, '', routeHash('detail', { market, code, tab: dtab.dataset.detailTab }));
    applyRoute();
    return;
  }
  const am = e.target.closest('[data-analog-mode]');
  if (am) {
    e.preventDefault();
    state.detail.analogMode = am.dataset.analogMode;
    renderDetail();
    return;
  }
  const cw = e.target.closest('[data-chart-window]');
  if (cw) {
    e.preventDefault();
    state.detail.chartWindow = Number(cw.dataset.chartWindow) === 52 ? 52 : 26;
    renderDetail();
    return;
  }
  const cr = e.target.closest('[data-chart-range]');
  if (cr) {
    e.preventDefault();
    const v = Number(cr.dataset.chartRange);
    state.detail.chartRange = [52, 156, 260, 520].includes(v) ? v : 260;
    renderDetail();
    return;
  }
  const wt = e.target.closest('[data-watch-toggle]');
  if (wt) {
    e.preventDefault();
    const [market, code] = wt.dataset.watchToggle.split(':');
    toggleWatch(market, code);
    toast(isWatched(market, code) ? '관심종목에 추가했습니다.' : '관심종목에서 뺐습니다.');
    return;
  }
  const ht = e.target.closest('[data-hold-toggle]');
  if (ht) {
    e.preventDefault();
    const [market, code] = ht.dataset.holdToggle.split(':');
    toggleHold(market, code);
    return;
  }
  const wr = e.target.closest('[data-watch-remove]');
  if (wr) {
    e.preventDefault();
    const market = wr.dataset.watchMkt || state.market;
    if (isWatched(market, wr.dataset.watchRemove)) toggleWatch(market, wr.dataset.watchRemove);
    return;
  }
  const wu = e.target.closest('[data-watch-up]');
  if (wu) {
    e.preventDefault();
    moveWatch(wu.dataset.watchMkt || state.market, wu.dataset.watchUp, -1);
    return;
  }
  const wd = e.target.closest('[data-watch-down]');
  if (wd) {
    e.preventDefault();
    moveWatch(wd.dataset.watchMkt || state.market, wd.dataset.watchDown, 1);
    return;
  }
  const hold = e.target.closest('[data-hold-code]');
  if (hold) {
    e.preventDefault();
    toggleHold(hold.dataset.holdMkt, hold.dataset.holdCode);
    return;
  }
  const ad = e.target.closest('[data-alert-dismiss]');
  if (ad) {
    e.preventDefault();
    dismissAlert(ad.dataset.alertDismiss);
    return;
  }
  const ac = e.target.closest('[data-alert-clear]');
  if (ac) {
    e.preventDefault();
    clearAlerts();
    toast('알림을 모두 지웠습니다.');
    return;
  }
  const open = e.target.closest('[data-open-etf]');
  if (open) {
    // 관심종목 행(div) 안의 ↑/↓/× 버튼은 위에서 처리했다.
    // 미니 행은 버튼 자체가 이동 트리거이므로 막지 않는다.
    if (open.tagName !== 'BUTTON' && e.target.closest('button')) return;
    e.preventDefault();
    if (currentView() !== 'detail') {
      state.previousDetail = null;
      state.detail = { market: '', code: '', tab: 'position' };
    }
    const [market, code] = open.dataset.openEtf.split(':');
    navigate('detail', { market, code, tab: 'position' });
    return;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const open = e.target.closest('[data-open-etf]');
  if (!open || (open.tagName !== 'BUTTON' && e.target.closest('button'))) return;
  e.preventDefault();
  if (currentView() !== 'detail') {
    state.previousDetail = null;
    state.detail = { market: '', code: '', tab: 'position' };
  }
  const [market, code] = open.dataset.openEtf.split(':');
  navigate('detail', { market, code, tab: 'position' });
});

function setupVerifyFold() {
  const verify = $('tab-verify');
  if (!verify || verify.dataset.foldReady === '1') return;
  const cards = [...verify.children].filter((el) => el.classList && el.classList.contains('card'));
  const folded = cards.filter((card) => {
    const title = (card.querySelector('.card-h') || {}).textContent || '';
    return title.startsWith('낙폭') || title.startsWith('연도별 알파') || title.startsWith('공포지수와 매수 신호');
  });
  if (!folded.length) return;
  verify.dataset.foldReady = '1';
  const bar = document.createElement('div');
  bar.className = 'verify-fold-bar';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'link-btn';
  btn.id = 'verify-fold';
  btn.setAttribute('aria-expanded', 'false');
  bar.appendChild(btn);
  folded[0].before(bar);
  const apply = (open) => {
    folded.forEach((card) => { card.hidden = !open; });
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? `낙폭·공포지수 상세 접기` : `낙폭·공포지수 상세 ${folded.length}개 펼치기`;
    safeLocalSet('etf-verify-open', open ? '1' : '0');
  };
  btn.addEventListener('click', () => apply(btn.getAttribute('aria-expanded') !== 'true'));
  apply(safeLocalGet('etf-verify-open') === '1');
}

document.addEventListener('DOMContentLoaded', async () => {
  setupVerifyFold();
  document.querySelectorAll('[data-market]').forEach((b) =>
    b.addEventListener('click', () => switchMarket(b.dataset.market))
  );
  const msBtn = $('ms-btn');
  if (msBtn) msBtn.addEventListener('click', () => navigate('market'));

  const themeBtn = $('theme-btn');
  const applyThemeMeta = () => {
    const dark = document.body.classList.contains('dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f141c' : '#eef1f5');
    if (themeBtn) themeBtn.textContent = dark ? '☀️' : '🌙';
  };
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      document.body.classList.toggle('dark');
      safeLocalSet('etf-theme', document.body.classList.contains('dark') ? 'dark' : 'light');
      applyThemeMeta();
    });
    if (safeLocalGet('etf-theme') === 'dark') document.body.classList.add('dark');
    applyThemeMeta();
  }

  // 검색 — 한글 IME 조합 중에는 필터링하지 않는다.
  let composing = false;
  const searchEl = $('f-search');
  if (searchEl) {
    searchEl.addEventListener('compositionstart', () => { composing = true; });
    searchEl.addEventListener('compositionend', (e) => {
      composing = false;
      state.filters.search = e.target.value;
      renderAll(state.data.etfs);
    });
    searchEl.addEventListener('input', (e) => {
      if (composing) return;
      state.filters.search = e.target.value;
      if (e.target.value && state.filters.theme) {
        state.filters.theme = '';
        const ts = $('f-theme');
        if (ts) ts.value = '';
      }
      renderAll(state.data.etfs);
    });
  }
  const themeSel = $('f-theme');
  if (themeSel) {
    themeSel.addEventListener('change', (e) => {
      state.filters.theme = e.target.value;
      if (e.target.value) {
        state.filters.search = '';
        const se = $('f-search');
        if (se) se.value = '';
      }
      renderAll(state.data.etfs);
    });
  }
  const searchReset = $('search-reset');
  if (searchReset) {
    searchReset.addEventListener('click', () => {
      state.filters = { ...state.filters, cat: '', sort: 'signal', state: '', depth: '', depthAll: '', search: '', theme: '' };
      if (searchEl) searchEl.value = '';
      const themeReset = $('f-theme');
      if (themeReset) themeReset.value = '';
      renderAll(state.data.etfs);
    });
  }

  const pfExport = $('pf-export');
  if (pfExport) pfExport.addEventListener('click', exportPortfolio);
  const pfImport = $('pf-import');
  const pfFile = $('pf-file');
  if (pfImport && pfFile) {
    pfImport.addEventListener('click', () => pfFile.click());
    pfFile.addEventListener('change', () => {
      const file = pfFile.files && pfFile.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const ok = importPortfolio(String(reader.result || ''));
        toast(ok ? '포트폴리오를 불러왔습니다.' : '형식이 올바르지 않습니다.');
        pfFile.value = '';
      };
      reader.readAsText(file);
    });
  }
  const wlReset = $('wl-reset');
  if (wlReset) {
    wlReset.addEventListener('click', () => {
      state.watchlist = { version: WL_VERSION, markets: {} };
      saveWatchlist(state.watchlist);
      seedWatchlist(state.market);
      triggerRender();
      toast('관심종목을 초기화했습니다.');
    });
  }

  const cat = $('f-cat');
  if (cat) cat.addEventListener('change', (e) => { state.filters.cat = e.target.value; renderAll(state.data.etfs); });
  const sort = $('f-sort');
  if (sort) sort.addEventListener('change', (e) => { state.filters.sort = e.target.value; renderAll(state.data.etfs); });
  const st = $('f-state');
  if (st) st.addEventListener('change', (e) => { state.filters.state = e.target.value; renderAll(state.data.etfs); });
  const depth = $('f-depth');
  if (depth) depth.addEventListener('change', (e) => { state.filters.depth = e.target.value; renderBuy(state.data.etfs); });
  const buySort = $('f-buy-sort');
  if (buySort) buySort.addEventListener('change', (e) => { state.buySort = e.target.value; renderBuy(state.data.etfs); });
  const depthAll = $('f-depth-all');
  if (depthAll) depthAll.addEventListener('change', (e) => { state.filters.depthAll = e.target.value; renderAll(state.data.etfs); });

  const exitSeg = $('exit-seg');
  if (exitSeg) {
    exitSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      exitSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      state.exitRsi = Number(b.dataset.exit);
      renderSell(state.data.etfs);
      renderHomeSell(state.data.etfs, state.data);
    });
  }
  const stopSeg = $('stop-seg');
  if (stopSeg) {
    stopSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      stopSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      state.stopPct = b.dataset.stop;
      renderSell(state.data.etfs);
    });
  }

  state.portfolio = loadPortfolio();
  state.watchlist = loadWatchlist();

  window.addEventListener('hashchange', applyRoute);
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (currentView() === 'detail') renderDetail();
    }, 150);
  });
  if (!location.hash) {
    history.replaceState(null, '', routeHash('home', { market: 'us' }));
  }
  const initial = parseRoute();
  await loadMarket(initial.market || 'us');
  await applyRoute();
});
