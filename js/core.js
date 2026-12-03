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
  alerts: [],
  analog: null,
  relations: null,
  levels: null,
  chartAnalog: null,
  series: {},
  loaded: { analytics: false, analog: false, relations: false, levels: false, chartAnalog: false, series: {} },
  loading: {},
  buySort: 'score',
  exitRsi: 60,
  stopPct: 15,
  filters: { cat: '', sort: 'signal', state: '', depth: '', depthAll: '', search: '', theme: '' },
  detail: { market: 'us', code: '', tab: 'position', analogMode: 'state', chartWindow: 26, chartRange: 260 },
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


/* ------------------------------------------------------------------ 알림
 * 서버가 없으므로 푸시는 못 보낸다. 대신 접속할 때 관심·보유 종목의
 * 상태가 지난 접속과 달라졌는지 비교해 '접속 시 알림'을 만든다.
 * 상태 스냅샷과 알림 로그는 localStorage 에 남겨 새로고침해도 유지된다.
 */
const ALERT_STATE_KEY = 'etf-alert-state';
const ALERT_LOG_KEY = 'etf-alert-log';
const ALERT_VERSION = 1;
const ALERT_KEEP = 50;

function loadJsonStore(key, fallback) {
  const raw = safeLocalGet(key);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function loadAlertLog() {
  const log = loadJsonStore(ALERT_LOG_KEY, { version: ALERT_VERSION, items: [] });
  return { version: ALERT_VERSION, items: Array.isArray(log.items) ? log.items : [] };
}

function saveAlertLog(log) {
  safeLocalSet(ALERT_LOG_KEY, JSON.stringify({ version: ALERT_VERSION, items: log.items.slice(0, ALERT_KEEP) }));
}

function loadAlertState() {
  const st = loadJsonStore(ALERT_STATE_KEY, { version: ALERT_VERSION, markets: {} });
  return { version: ALERT_VERSION, markets: st.markets && typeof st.markets === 'object' ? st.markets : {} };
}

function saveAlertState(st) {
  safeLocalSet(ALERT_STATE_KEY, JSON.stringify({ version: ALERT_VERSION, markets: st.markets || {} }));
}

function checkAlerts() {
  if (!state.data) return;
  const market = state.market;
  const etfs = state.data.etfs || [];
  const byCode = new Map(etfs.map((e) => [e.code, e]));
  const codes = [...new Set([...watchList(market), ...heldList(market)])];
  const prev = loadAlertState();
  const prevMarket = (prev.markets && prev.markets[market]) || {};
  const nextMarket = {};
  const log = loadAlertLog();
  const now = new Date().toISOString();
  const found = [];

  const add = (e, type, text) => {
    const date = e.date || state.data.updated_at_kst || '';
    const id = `${market}:${e.code}:${type}:${date}`;
    found.push({
      id,
      market,
      code: e.code,
      label: e.label || e.name || e.code,
      type,
      text,
      date,
      createdAt: now,
    });
  };

  for (const code of codes) {
    const e = byCode.get(code);
    if (!e || !e.signal) continue;
    const snap = {
      raw: !!e.signal.raw_pass,
      rsi: typeof e.rsi === 'number' ? e.rsi : null,
      low: typeof e.from_low_pct === 'number' ? e.from_low_pct : null,
      ma200: !!e.ma200_above,
      date: e.date || '',
    };
    const old = prevMarket[code];
    if (old) {
      if (!old.raw && snap.raw) add(e, 'buy', '매수 신호에 진입했습니다.');
      if (old.raw && !snap.raw) add(e, 'off', '매수 신호에서 벗어났습니다.');
      if (old.rsi !== null && snap.rsi !== null && old.rsi < state.exitRsi && snap.rsi >= state.exitRsi) {
        add(e, 'sell', `익절 기준 RSI ${state.exitRsi}를 넘었습니다 (RSI ${num(snap.rsi, 1)}).`);
      }
      if (old.low !== null && snap.low !== null && old.low > 10 && snap.low <= 10) {
        add(e, 'low', '52주 저점 +10% 이내로 들어왔습니다.');
      }
      if (old.ma200 !== snap.ma200) {
        add(e, 'ma200', snap.ma200 ? '200일선 위로 올라섰습니다.' : '200일선 아래로 내려갔습니다.');
      }
    }
    nextMarket[code] = snap;
  }

  if (found.length) {
    const seen = new Set(log.items.map((x) => x.id));
    const fresh = found.filter((x) => !seen.has(x.id));
    log.items = [...fresh, ...log.items].slice(0, ALERT_KEEP);
    saveAlertLog(log);
  }
  state.alerts = log.items;
  saveAlertState({ version: ALERT_VERSION, markets: { ...prev.markets, [market]: nextMarket } });
}

function dismissAlert(id) {
  const log = loadAlertLog();
  log.items = log.items.filter((x) => x.id !== id);
  saveAlertLog(log);
  state.alerts = log.items;
  triggerRender();
}

function clearAlerts() {
  saveAlertLog({ version: ALERT_VERSION, items: [] });
  state.alerts = [];
  triggerRender();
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
  checkAlerts();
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


async function ensureLevels() {
  if (state.loaded.levels) return state.levels;
  if (state.loading.levels) return state.loading.levels;
  state.loading.levels = (async () => {
    try {
      state.levels = await fetchJson('data/levels.json');
    } catch {
      state.levels = null;
    }
    state.loaded.levels = true;
    return state.levels;
  })();
  return state.loading.levels;
}

async function ensureChartAnalog() {
  if (state.loaded.chartAnalog) return state.chartAnalog;
  if (state.loading.chartAnalog) return state.loading.chartAnalog;
  state.loading.chartAnalog = (async () => {
    try {
      state.chartAnalog = await fetchJson('data/chart_analog.json');
    } catch {
      state.chartAnalog = null;
    }
    state.loaded.chartAnalog = true;
    return state.chartAnalog;
  })();
  return state.loading.chartAnalog;
}

function analogFor(market, code) {
  return (state.analog && state.analog.markets && state.analog.markets[market]
    && state.analog.markets[market].by_code && state.analog.markets[market].by_code[code]) || null;
}

function relationsFor(market, code) {
  return (state.relations && state.relations.markets && state.relations.markets[market]
    && state.relations.markets[market].by_code && state.relations.markets[market].by_code[code]) || null;
}

function levelsFor(market, code) {
  return (state.levels && state.levels.markets && state.levels.markets[market]
    && state.levels.markets[market].by_code && state.levels.markets[market].by_code[code]) || null;
}

function chartAnalogFor(market, code) {
  return (state.chartAnalog && state.chartAnalog.markets && state.chartAnalog.markets[market]
    && state.chartAnalog.markets[market].by_code && state.chartAnalog.markets[market].by_code[code]) || null;
}

function seriesFor(market, code) {
  return (state.series[market] && state.series[market].by_code && state.series[market].by_code[code]) || null;
}
