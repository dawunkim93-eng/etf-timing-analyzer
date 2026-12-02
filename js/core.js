/* ETF 타이밍 분석 — 공통 상태·저장소·데이터 로더.
 * 프레임워크 없음. 이후에 로드되는 화면 스크립트가 같은 전역을 쓴다.
 */
'use strict';

const $ = (id) => document.getElementById(id);
const STALE_HOURS = 30;

const state = {
  market: 'us',
  data: null,
  portfolio: null,
  watchlist: null,
  backtest: null,
  depth: null,
  score: null,
  fearGreed: null,
  analog: null,
  relations: null,
  series: {},
  loaded: { analytics: false, analog: false, relations: false, series: {} },
  loading: {},
  buySort: 'score',
  exitRsi: 60,
  stopPct: 15,
  filters: { cat: '', sort: 'signal', state: '', depth: '', depthAll: '', search: '', theme: '' },
  detail: { market: 'us', code: '', tab: 'position' },
  previousDetail: null,
};

const DEPTH_ORDER = ['15% 미만', '15~20%', '20~25%', '25~30%', '30~35%', '35~40%', '40%+'];
const DEPTH_SWEET = '30~35%';
const DEPTH_CRASH = '40%+';

const FG_GRADE = {
  'extreme fear': 'ef',
  fear: 'f',
  neutral: 'n',
  greed: 'g',
  'extreme greed': 'eg',
};
const fgGrade = (rating) => FG_GRADE[rating] || 'n';

const MARKETS = {
  us: { label: '🇺🇸 미국', short: '미국', file: 'data/etf_us.json', other: 'kr', otherLabel: '🇰🇷 한국', source: 'Yahoo Finance' },
  kr: { label: '🇰🇷 한국', short: '한국', file: 'data/etf_kr.json', other: 'us', otherLabel: '🇺🇸 미국', source: 'Yahoo Finance' },
};

/* ------------------------------------------------------------------ 저장소
 * localStorage 는 브라우저·기기별이다. 서버가 없으므로 JSON 백업을 쓴다.
 */
const PF_KEY = 'etf-portfolio';
const PF_VERSION = 1;
const WL_KEY = 'etf-watchlist';
const WL_VERSION = 1;
const DEFAULT_PF = { version: PF_VERSION, holdings: {} };

function safeLocalGet(key) {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key, value) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 프라이빗 모드 등 — 조용히 무시 */
  }
}

function loadPortfolio() {
  const raw = safeLocalGet(PF_KEY);
  if (!raw) return { ...DEFAULT_PF, holdings: {} };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.holdings || typeof parsed.holdings !== 'object') {
      return { ...DEFAULT_PF, holdings: {} };
    }
    return { version: PF_VERSION, holdings: parsed.holdings };
  } catch {
    return { ...DEFAULT_PF, holdings: {} };
  }
}

function savePortfolio(pf) {
  safeLocalSet(PF_KEY, JSON.stringify(pf));
}

function heldList(market) {
  const pf = state.portfolio;
  const bucket = pf && pf.holdings && pf.holdings[market];
  return bucket ? Object.keys(bucket) : [];
}

function isHeld(market, code) {
  return heldList(market).includes(code);
}

function toggleHold(market, code) {
  if (!state.portfolio) state.portfolio = { version: PF_VERSION, holdings: {} };
  if (!state.portfolio.holdings) state.portfolio.holdings = {};
  if (!state.portfolio.holdings[market]) state.portfolio.holdings[market] = {};
  const bucket = state.portfolio.holdings[market];
  if (bucket[code]) delete bucket[code];
  else bucket[code] = { addedAt: new Date().toISOString().slice(0, 10) };
  savePortfolio(state.portfolio);
  triggerRender();
}

function exportPortfolio() {
  if (!state.portfolio) return;
  const blob = new Blob([JSON.stringify(state.portfolio, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `etf-portfolio-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importPortfolio(text) {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || !parsed.holdings || typeof parsed.holdings !== 'object') {
      return false;
    }
    state.portfolio = { version: PF_VERSION, holdings: parsed.holdings };
    savePortfolio(state.portfolio);
    triggerRender();
    return true;
  } catch {
    return false;
  }
}

/* 관심종목 — 보유(portfolio)와 분리한다. 홈 화면의 '한눈에' 줄이다. */
const DEFAULT_WATCH = {
  us: ['SPY', 'QQQ', 'SMH', 'TLT', 'GLD'],
  kr: ['069500', '133690', '091160', '411060'],
};

function loadWatchlist() {
  const raw = safeLocalGet(WL_KEY);
  if (!raw) return { version: WL_VERSION, markets: {} };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.markets || typeof parsed.markets !== 'object') {
      return { version: WL_VERSION, markets: {} };
    }
    return { version: WL_VERSION, markets: parsed.markets };
  } catch {
    return { version: WL_VERSION, markets: {} };
  }
}

function saveWatchlist(wl) {
  safeLocalSet(WL_KEY, JSON.stringify(wl));
}

function watchList(market) {
  const wl = state.watchlist;
  const arr = wl && wl.markets && wl.markets[market];
  return Array.isArray(arr) ? arr : [];
}

function isWatched(market, code) {
  return watchList(market).includes(code);
}

function toggleWatch(market, code) {
  if (!state.watchlist) state.watchlist = { version: WL_VERSION, markets: {} };
  if (!state.watchlist.markets) state.watchlist.markets = {};
  const arr = Array.isArray(state.watchlist.markets[market]) ? state.watchlist.markets[market] : [];
  const i = arr.indexOf(code);
  if (i >= 0) arr.splice(i, 1);
  else arr.push(code);
  state.watchlist.markets[market] = arr;
  saveWatchlist(state.watchlist);
  triggerRender();
}

function moveWatch(market, code, dir) {
  const arr = watchList(market).slice();
  const i = arr.indexOf(code);
  if (i < 0) return;
  const j = Math.max(0, Math.min(arr.length - 1, i + dir));
  if (i === j) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  state.watchlist.markets[market] = arr;
  saveWatchlist(state.watchlist);
  triggerRender();
}

function seedWatchlist(market) {
  if (!state.watchlist) state.watchlist = loadWatchlist();
  if (!state.watchlist.markets) state.watchlist.markets = {};
  if (Array.isArray(state.watchlist.markets[market])) return;
  const etfs = (state.data && state.data.market === market && state.data.etfs) || [];
  const known = new Set(etfs.map((e) => e.code));
  const picks = DEFAULT_WATCH[market].filter((c) => known.has(c));
  if (!picks.length) {
    const bench = state.data && state.data.benchmark && state.data.benchmark.ticker;
    if (bench && known.has(bench)) picks.push(bench);
    picks.push(...etfs.slice(0, 4).map((e) => e.code));
  }
  state.watchlist.markets[market] = [...new Set(picks)];
  saveWatchlist(state.watchlist);
}

/* ------------------------------------------------------------------ 유틸 */
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const num = (v, d = 2) =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toLocaleString('ko-KR', {
    minimumFractionDigits: d, maximumFractionDigits: d,
  });

const pct = (v, d = 1) => (v === null || v === undefined ? '—' : `${v >= 0 ? '+' : ''}${Number(v).toFixed(d)}%`);

function signalDeficit(e) {
  const rsiDef = Math.max(0, (e.rsi ?? 100) - 50);
  const lowDef = Math.max(0, (e.from_low_pct ?? 999) - 10);
  return rsiDef + lowDef;
}

const normalizeQuery = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

const fmtPrice = (v, cur) => {
  if (v === null || v === undefined) return '—';
  const n = Number(v).toLocaleString('ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return cur === 'KRW' ? `${n}원` : `$${n}`;
};

const cls = (v) => (v === null || v === undefined ? '' : v >= 0 ? 'pos' : 'neg');

function changePct(e) {
  if (typeof e.change_pct === 'number') return e.change_pct;
  const spark = e.spark || [];
  if (spark.length >= 2 && spark[spark.length - 2]) {
    return (spark[spark.length - 1] / spark[spark.length - 2] - 1) * 100;
  }
  return null;
}

function positionScore(e) {
  const lo = e.low_52w;
  const hi = e.high_52w;
  const px = e.price;
  if (![lo, hi, px].every((v) => typeof v === 'number') || hi <= lo) return null;
  return Math.max(0, Math.min(100, ((px - lo) / (hi - lo)) * 100));
}

function etfByCode(market, code) {
  if (!state.data || state.data.market !== market) return null;
  return (state.data.etfs || []).find((e) => e.code === code) || null;
}

function marketSource(market) {
  return MARKETS[market] ? MARKETS[market].source : 'Yahoo Finance';
}

function staleInfo(d) {
  const upd = d && d.updated_at;
  const ageH = upd ? (Date.now() - Date.parse(upd)) / 3600000 : null;
  return { ageH, stale: ageH !== null && ageH > STALE_HOURS, upd: d && d.updated_at_kst };
}

/* ------------------------------------------------------------------ 렌더 훅
 * 데이터 로드·저장 후 화면을 다시 그린다. app.js 가 실제 렌더 함수를 등록한다.
 * core 가 화면 모듈을 직접 부르면 로드 순서·순환 참조가 엉키므로 훅으로 분리했다.
 */
let renderHook = () => {};
function setRenderHook(fn) {
  renderHook = fn;
}
function triggerRender() {
  renderHook();
}

/* ------------------------------------------------------------------ 데이터 */
async function fetchJson(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function updateMarketButtons() {
  document.querySelectorAll('[data-market]').forEach((b) => {
    const on = b.dataset.market === state.market;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}

async function loadMarket(market) {
  const cfg = MARKETS[market];
  if (!cfg) return;
  const status = $('data-status');
  if (status) status.textContent = '불러오는 중…';
  try {
    state.data = await fetchJson(cfg.file);
  } catch (err) {
    if (status) status.innerHTML = `<span class="stale">데이터를 못 불러왔습니다 (${esc(err.message)})</span>`;
    return;
  }
  state.market = market;
  updateMarketButtons();
  seedWatchlist(market);
  triggerRender();
}

async function ensureAnalytics() {
  if (state.loaded.analytics) return;
  if (state.loading.analytics) return state.loading.analytics;
  state.loading.analytics = (async () => {
    const jobs = [
      ['backtest', 'data/backtest.json'],
      ['depth', 'data/depth.json'],
      ['score', 'data/score.json'],
      ['fearGreed', 'data/feargreed.json'],
    ];
    await Promise.all(jobs.map(async ([key, path]) => {
      try {
        state[key] = await fetchJson(path);
      } catch {
        state[key] = null;
      }
    }));
    state.loaded.analytics = true;
    triggerRender();
  })();
  return state.loading.analytics;
}

async function ensureAnalog() {
  if (state.loaded.analog) return state.analog;
  if (state.loading.analog) return state.loading.analog;
  state.loading.analog = (async () => {
    try {
      state.analog = await fetchJson('data/analog.json');
    } catch {
      state.analog = null;
    }
    state.loaded.analog = true;
    return state.analog;
  })();
  return state.loading.analog;
}

async function ensureRelations() {
  if (state.loaded.relations) return state.relations;
  if (state.loading.relations) return state.loading.relations;
  state.loading.relations = (async () => {
    try {
      state.relations = await fetchJson('data/relations.json');
    } catch {
      state.relations = null;
    }
    state.loaded.relations = true;
    return state.relations;
  })();
  return state.loading.relations;
}

async function ensureSeries(market) {
  if (state.loaded.series[market]) return state.series[market];
  if (state.loading[`series_${market}`]) return state.loading[`series_${market}`];
  state.loading[`series_${market}`] = (async () => {
    try {
      state.series[market] = await fetchJson(`data/series_${market}.json`);
    } catch {
      state.series[market] = null;
    }
    state.loaded.series[market] = true;
    return state.series[market];
  })();
  return state.loading[`series_${market}`];
}

function analogFor(market, code) {
  return (state.analog && state.analog.markets && state.analog.markets[market]
    && state.analog.markets[market].by_code && state.analog.markets[market].by_code[code]) || null;
}

function relationsFor(market, code) {
  return (state.relations && state.relations.markets && state.relations.markets[market]
    && state.relations.markets[market].by_code && state.relations.markets[market].by_code[code]) || null;
}

function seriesFor(market, code) {
  return (state.series[market] && state.series[market].by_code && state.series[market].by_code[code]) || null;
}
