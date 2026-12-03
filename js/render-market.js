/* 시장 탭 렌더 — 국면 요약·벤치마크·공포탐욕 */
function fillThemeOptions(etfs) {
  const sel = $('f-theme');
  if (!sel) return;
  const counts = {};
  for (const e of etfs) counts[e.theme] = (counts[e.theme] || 0) + 1;
  const prev = sel.value;
  sel.innerHTML = '<option value="">테마 전체</option>';
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
    .forEach(([theme, n]) => {
      const o = document.createElement('option');
      o.value = theme;
      o.textContent = `${theme} (${n})`;
      sel.appendChild(o);
    });
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  else state.filters.theme = '';
}

/* ---------------- 시장 맥락 요약 (매수 탭 상단 배지) ---------------- */
function renderMarketSummary() {
  const d = state.data;
  if (!d) return;
  const b = d.benchmark || {};
  const isBear = d.regime === 'bear';
  const badge = $('ms-badge');
  const text = $('ms-text');
  if (!badge || !text) return;
  badge.textContent = isBear ? '약세 국면' : '상승 국면';
  badge.className = 'ms-badge ' + (isBear ? 'bear' : 'bull');
  const bits = [];
  bits.push(state.market === 'kr' ? '한국' : '미국');
  if (b.regime_since) bits.push(`${b.regime_since} 전환`);
  if (b.regime_dd !== null && b.regime_dd !== undefined) {
    bits.push(`고점 대비 ${pct(b.regime_dd)}`);
  }
  // 한국은 민간 계산 지수, 미국은 CNN 공식 지수
  const isKr = state.market === 'kr';
  const fg = isKr ? d.kr_fear_greed : d.fear_greed;
  if (fg) bits.push(`공포 ${num(fg.score, 0)}`);
  text.textContent = bits.length ? bits.join(' · ') : '시장 상황 보기';
}

/* ---------------- 벤치마크 지표 ---------------- */
function renderBenchmark() {
  const d = state.data;
  const el = $('bench-body');
  if (!d || !el) return;
  const b = d.benchmark || {};
  if (!b.price) {
    el.innerHTML = '<div class="empty">벤치마크를 불러오지 못했습니다.</div>';
    return;
  }
  // 벤치마크 ETF 항목을 찾아 저점대비·200일선 이격·낙폭 버킷을 얻는다
  const own = d.etfs.find((e) => e.code === b.ticker);

  const item = (label, value, cls) =>
    `<div class="bench-item">
      <div class="bench-k">${esc(label)}</div>
      <div class="bench-v ${cls || ''}">${value}</div>
    </div>`;

  const maDist = own ? own.ma200_dist_pct : null;
  el.innerHTML = `
    <div class="bench-grid">
      ${item('현재가', fmtPrice(b.price, d.currency_label))}
      ${item('1년 수익률', pct(b.ret_12m), cls(b.ret_12m))}
      ${item('52주 고점 대비', pct(b.from_high_pct), cls(b.from_high_pct))}
      ${item('52주 저점 대비', own ? pct(own.from_low_pct) : '—', own && own.from_low_pct <= 10 ? 'pos' : '')}
      ${item('200일선', b.ma200_above ? '위' : '아래', b.ma200_above ? 'pos' : 'neg')}
      ${item('200일선 이격', pct(maDist), cls(maDist))}
      ${item('주봉 RSI(14주)', num(b.rsi, 1), b.rsi <= 50 ? 'pos' : '')}
      ${item('낙폭 구간', own ? esc(own.signal.depth_label) : '—')}
    </div>
    <div class="fg-note">
      ${esc(b.name || b.ticker)} · 국면 판정 기준 지수 ${esc(b.regime_index || '')} (${b.regime_index_bars || 0}봉).
      주봉 RSI 기준일은 ${esc((d.etfs.find((e) => e.rsi_weekly_date) || {}).rsi_weekly_date || '—')} 주 확정.
    </div>`;
}

/* ---------------- 공포지수 요약 (시장 탭) ---------------- */
function renderFearGreedSummary() {
  const fg = state.fearGreed;
  const el = $('fg-summary');
  if (!el) return;
  const isKr = state.market === 'kr';
  const kr = state.fearGreed?.kr;

  if (isKr) {
    if (!kr) {
      el.innerHTML = '<div class="empty">한국 공포·탐욕 분석 결과가 없습니다.</div>';
      return;
    }
    const kSweet = (kr.buckets || []).find((b) => b.label === 'extreme fear');
    el.innerHTML = `
      <div class="guide">
        <p><b>공포가 극심할수록 매수 신호의 성과가 좋다.</b>
        한국 공포·탐욕이 극단적 공포였던 날은 평균 <b>${kSweet ? num(kSweet.avg_signals, 1) : '—'}개</b>의
        한국 ETF 가 매수 신호를 냈고, 이후 21거래일 KOSPI 수익률은
        평균 <b>${kSweet ? pct(kSweet.avg_21d_kospi_pct, 2) : '—'}</b>,
        승률 <b>${kSweet ? kSweet.win_pct : '—'}%</b>였다
        (n=${kSweet ? kSweet.n_days : '—'}, ${kr.source ? esc(kr.source) : '4.5년'}).</p>
        <p>한국 공포·탐욕 점수와 한국 ETF 매수 신호수의 상관계수는
        <b>${kr.corr !== null && kr.corr !== undefined ? kr.corr : '—'}</b>다.
        (점수가 낮을수록 — 즉 공포가 클수록 — 매수 신호가 많다.)</p>
        <div class="warnp">극단적 공포 구간 표본(${kSweet ? kSweet.n_days : '—'}일)은
        <b>2022년 하락장에 44%가 몰려 있다.</b> 이 구간의 수치는 2022년의 결과를
        크게 반영하므로 한 해의 Special situation 일 수 있다.</div>
        <p><button class="link-btn" data-goto="verify">검증 탭에서 자세히 ›</button></p>
      </div>`;
    return;
  }

  if (!fg) {
    el.innerHTML = '<div class="empty">공포지수 분석 결과가 없습니다.</div>';
    return;
  }
  const sweet = (fg.fg_buckets || []).find((b) => b.label === 'extreme fear');
  const vSweet = (fg.vix_buckets || []).find((b) => b.lo === 20);
  el.innerHTML = `
    <div class="guide">
      <p><b>공포가 극심할수록 매수 신호의 성과가 좋다.</b>
      CNN Fear & Greed 가 extreme fear 였던 날은 SPY 21거래일 후
      평균 <b>${sweet ? pct(sweet.avg_21d_pct, 2) : '—'}</b>,
      승률 <b>${sweet ? sweet.win_pct : '—'}%</b> 였다
      (n=${sweet ? sweet.n : '—'}, 최근 1년).</p>
      <p>10년 검증도 같은 방향이다. VIX 가 52주 고점 대비
      <b>20~30%</b> 구간(=극심한 공포)이었을 때 SPY 21거래일 수익률은
      <b>${vSweet ? pct(vSweet.avg_21d_pct, 2) : '—'}</b>,
      승률 <b>${vSweet ? vSweet.win_pct : '—'}%</b> (n=${vSweet ? vSweet.n : '—'}).</p>
      <p><button class="link-btn" data-goto="verify">검증 탭에서 자세히 ›</button></p>
    </div>`;
}


function renderFearGreed() {
  const d = state.data;
  const el = $('fg-body');
  if (!d || !el) return;
  // 한국은 민간 계산 지수, 미국은 CNN 공식 지수
  const isKr = state.market === 'kr';
  const fg = isKr ? d.kr_fear_greed : d.fear_greed;
  const vix = d.vix;
  const hist = isKr ? (d.kr_fg_history || []) : ((d.fear_greed && d.fear_greed.history) || []);

  if (!fg) {
    el.innerHTML = '<div class="empty">공포·탐욕 지수를 불러오지 못했습니다.</div>';
    return;
  }

  const g = fgGrade(fg.rating);
  const y = hist.map((h) => h.y);
  // 등급별 색으로 스파크라인 (점수 자체보다 등급 구간을 보여준다)
  const colorBy = (v) => {
    if (v < 25) return '#c0392b';
    if (v < 45) return '#e67e22';
    if (v < 55) return '#b8b8b2';
    if (v < 75) return '#2e8b57';
    return '#1e6b45';
  };
  let spark = '';
  if (y.length > 2) {
    const w = 340, h = 52, pad = 3;
    const min = 0, max = 100;
    const pts = y.map((v, i) => {
      const x = (i / (y.length - 1)) * (w - 2) + 1;
      const yy = h - pad - ((v - min) / (max - min)) * (h - pad * 2);
      return `${x.toFixed(1)},${yy.toFixed(1)}`;
    });
    // 등급 경계선 (25/45/55/75)
    const band = (lo, hi, c) => {
      const yTop = h - pad - ((hi - min) / (max - min)) * (h - pad * 2);
      const yBot = h - pad - ((lo - min) / (max - min)) * (h - pad * 2);
      return `<rect x="0" y="${yTop.toFixed(1)}" width="${w}" height="${(yBot - yTop).toFixed(1)}" fill="${c}" opacity="0.10"/>`;
    };
    const last = y[y.length - 1];
    const lastX = w - 1;
    const lastY = h - pad - ((last - min) / (max - min)) * (h - pad * 2);
    spark = `<svg class="fg-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      ${band(0, 25, '#c0392b')}${band(25, 45, '#e67e22')}${band(45, 55, '#b8b8b2')}
      ${band(55, 75, '#2e8b57')}${band(75, 100, '#1e6b45')}
      <polyline points="${pts.join(' ')}" fill="none" stroke="${colorBy(last)}" stroke-width="1.8"
        stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${lastX}" cy="${lastY.toFixed(1)}" r="3" fill="${colorBy(last)}"/>
    </svg>`;
  }

  const prev = (label, v) => {
    if (v === null || v === undefined) return `<span>${label} —</span>`;
    // 이전 값이 현재보다 높으면 그 사이에 점수가 내려간 것 → ▼
    const diff = fg.score - v;
    const cls = diff > 0.05 ? 'up' : diff < -0.05 ? 'down' : '';
    const arrow = diff > 0.05 ? '▲' : diff < -0.05 ? '▼' : '–';
    return `<span>${label} <b class="${cls}">${Number(v).toFixed(1)}</b> <span class="${cls}">${arrow}</span></span>`;
  };

  const comps = (fg.components || []).map((c) => {
    const cg = fgGrade(c.rating);
    return `<div class="fg-comp">
      <div class="fg-comp-t">
        <span class="fg-comp-n">${esc(c.label)}</span>
        <span class="fg-comp-v rg-${cg}">${num(c.score, 1)}</span>
      </div>
      <div class="fg-comp-bar"><div class="fg-comp-fill bg-${cg}" style="width:${Math.max(2, Math.min(100, c.score))}%"></div></div>
      <span class="fg-comp-r">${esc(c.rating_ko || c.rating)}</span>
    </div>`;
  }).join('');

  const vixLine = vix
    ? `<div class="fg-prev" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        <span>VIX <b>${num(vix.current, 2)}</b></span>
        <span>52주 고점 대비 <b>${num(vix.ratio_52w, 1)}%</b></span>
        <span style="color:var(--ink3)">공포가 클수록 낮아집니다</span>
      </div>`
    : '';

  el.innerHTML = `
    <div class="fg-head">
      <div>
        <div class="fg-score rg-${g}">${num(fg.score, 1)}</div>
      </div>
      <div class="fg-label rg-${g}">${esc(fg.rating_ko || fg.rating)}
        <small>${isKr ? '민간 서비스 계산 지수 · Supabase 공개 버킷' : `CNN Fear & Greed · ${esc(fg.rating || '')}`}</small>
      </div>
    </div>
    <div class="fg-gauge"><div class="fg-marker" style="left:${Math.max(1, Math.min(99, fg.score))}%"></div></div>
    <div class="fg-scale"><span>극심한 공포 0</span><span>중립 50</span><span>극심한 탐욕 100</span></div>
    ${isKr ? '' : `<div class="fg-prev">
      ${prev('어제', fg.prev_close)}
      ${prev('1주 전', fg.prev_week)}
      ${prev('1개월 전', fg.prev_month)}
      ${prev('1년 전', fg.prev_year)}
    </div>`}
    ${spark}
    <div class="fg-comps">${comps}</div>
    ${vixLine}
    <div class="fg-note">
      최근 ${hist.length}일. 구성요소 ${(fg.components || []).length}개로 계산된다.
      <b>매수 신호 판정에는 쓰지 않는다</b> — 독립적인 참고 지표다.
      ${isKr ? '한국 지수는 공개 기관이 아니라 민간 서비스가 계산한다.' : ''}
    </div>`;
}

/* ---------------- 내 보유종목 · 익절 타이밍 ---------------- */


/* 현재 시장 국면 카드 — 홈/시장 탭 공통 */
function renderRegimeCard() {
  const d = state.data;
  const el = $('regime-body');
  if (!d || !el) return;
  const bench = d.benchmark || {};
  const regime = d.regime;
  if (!bench || bench.price === undefined) {
    el.innerHTML = '<div class="empty">벤치마크를 못 불러와 국면을 판정하지 못했습니다.</div>';
    return;
  }
  const since = bench.regime_since;
  const dd = bench.regime_dd;
  el.innerHTML = `
    <span class="regime-badge ${regime === 'bear' ? 'bear' : 'bull'}">${
      regime === 'bear' ? '약세 국면' : '상승 국면'
    }</span>
    <div class="regime-detail">
      ${esc(bench.name || bench.ticker)} ${fmtPrice(bench.price, d.currency_label)}
      ${since ? `· <b>${esc(since)}</b> 전환` : ''}
      ${dd !== null && dd !== undefined ? `· 고점 대비 <b class="${cls(dd)}">${pct(dd)}</b>` : ''}
      <br>
      52주 고점 대비 <b class="${cls(bench.from_high_pct)}">${pct(bench.from_high_pct)}</b> ·
      200일선 <b>${bench.ma200_above ? '위' : '아래'}</b> ·
      주봉 RSI <b>${num(bench.rsi, 1)}</b> ·
      1년 <b class="${cls(bench.ret_12m)}">${pct(bench.ret_12m)}</b>
      <br><span class="regime-note">
      판정 기준: ${bench.regime_method === 'lt20'
        ? '직전 고점 대비 20% 하락 / 직전 저점 대비 20% 상승'
        : '1년 수익률 부호'} (${esc(bench.regime_index || '')} 지수 기준)
      </span>
    </div>`;
}

/* 테마 상대 성과 — 실제 자금 유입액이 아니라 ETF 가격 기반 상대 성과다. */
function renderThemeFlow() {
  const d = state.data;
  const el = $('theme-flow');
  if (!d || !el) return;
  const groups = new Map();
  for (const e of d.etfs || []) {
    const key = e.theme || '기타';
    const g = groups.get(key) || { theme: key, rows: [] };
    g.rows.push(e);
    groups.set(key, g);
  }
  const median = (vals) => {
    const a = vals.filter((v) => typeof v === 'number').sort((x, y) => x - y);
    if (!a.length) return null;
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const list = [...groups.values()].map((g) => ({
    theme: g.theme,
    n: g.rows.length,
    r1: median(g.rows.map((e) => e.ret_1m)),
    r3: median(g.rows.map((e) => e.ret_3m)),
    fromHigh: median(g.rows.map((e) => e.from_high_pct)),
    signals: g.rows.filter((e) => e.signal && e.signal.raw_pass).length,
    names: g.rows.slice(0, 3).map((e) => e.code),
  })).filter((x) => x.r3 !== null);
  if (!list.length) {
    el.innerHTML = '<div class="empty">테마 성과를 계산할 데이터가 없습니다.</div>';
    return;
  }
  list.sort((a, b) => b.r3 - a.r3);
  const maxAbs = Math.max(...list.map((x) => Math.abs(x.r3)), 1);
  const rows = list.slice(0, 8).map((x, i) => {
    const w = Math.max(3, Math.abs(x.r3) / maxAbs * 100);
    return `<div class="theme-row ${i < 3 ? 'top' : ''}">
      <div class="theme-name"><b>${esc(x.theme)}</b><span class="mute">${x.n}종목 · ${x.names.join(' ')}</span></div>
      <div class="theme-bar"><i class="${x.r3 >= 0 ? 'pos' : 'neg'}" style="width:${w.toFixed(1)}%"></i></div>
      <div class="theme-num ${cls(x.r1)}">${pct(x.r1)}</div>
      <div class="theme-num ${cls(x.r3)}">${pct(x.r3)}</div>
      <div class="theme-sig">${x.signals ? `<span class="pill p">${x.signals}</span>` : '<span class="mute">—</span>'}</div>
    </div>`;
  }).join('');
  const s = staleInfo(d);
  el.innerHTML = `
    <div class="theme-head">
      <span>테마</span><span></span><span>1개월</span><span>3개월</span><span>신호</span>
    </div>
    <div class="theme-list">${rows}</div>
    <div class="note">
      테마별 ETF의 <b>3개월 수익률 중위값</b> 상위 8개입니다. 실제 자금 유입액이 아니라 가격 기반 상대 성과입니다.
      신호는 오늘 원조건(저점+10%·RSI 50 이하)을 충족한 종목 수입니다.
      기준일 ${esc((d.etfs.find((e) => e.date) || {}).date || '—')} · 출처 ${esc(marketSource(state.market))}
      ${s.stale ? ' · <span class="stale">데이터 오래됨</span>' : ''}
    </div>`;
}
