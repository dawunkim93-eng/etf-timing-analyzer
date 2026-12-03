/* 신호 탭 렌더 — 보유종목·매수 점수표·익절 목록 */
function renderHoldings() {
  const d = state.data;
  const listEl = $('hold-list');
  const sumEl = $('hold-summary');
  if (!d || !listEl) return;
  const market = state.market;
  const codes = heldList(market);
  const exitLine = state.exitRsi;
  const stop = state.stopPct === 'none' ? null : Number(state.stopPct);

  // 요약
  if (sumEl) {
    if (!codes.length) {
      sumEl.innerHTML = '';
    } else {
      const byMkt = Object.keys(state.portfolio.holdings || {}).filter(
        (m) => Object.keys(state.portfolio.holdings[m] || {}).length
      );
      const withSignal = codes.filter((c) => {
        const e = d.etfs.find((x) => x.code === c);
        return e && e.signal.raw_pass;
      }).length;
      sumEl.innerHTML = `<div class="hold-summary">
        <span>보유 <b>${codes.length}종목</b></span>
        <span class="mute">· ${byMkt.map((m) => (m === 'kr' ? '한국' : '미국') + ' ' + Object.keys(state.portfolio.holdings[m]).length).join(' · ')}</span>
        ${withSignal ? `<span class="pill p">지금 매수 신호 ${withSignal}개</span>` : ''}
      </div>`;
    }
  }

  if (!codes.length) {
    listEl.innerHTML = `<div class="empty">보유종목이 없습니다.<br>
      <b>전체 목록</b> 탭에서 각 행의 <b>+ 보유</b> 버튼으로 추가하세요.</div>`;
    return;
  }

  // 보유 종목별 카드
  const cards = codes.map((code) => {
    const e = d.etfs.find((x) => x.code === code);
    if (!e) {
      return `<div class="sig">
        <div class="sig-top">
          <span class="sig-code">${esc(code)}</span>
          <span class="sig-name">시세를 찾을 수 없는 종목</span>
        </div>
        <div class="sig-warn">이 종목의 시세 데이터가 없습니다. 유니버스에서 제외되었을 수 있습니다.
          아래 '제거' 로 정리하세요.</div>
        <div class="sig-foot">
          <button class="pf-remove" data-hold-code="${esc(code)}" data-hold-mkt="${esc(market)}">제거</button>
        </div>
      </div>`;
    }

    const rsi = e.rsi ?? 0;
    const lowPct = e.from_low_pct;
    const highPct = e.from_high_pct;
    // 게이지: RSI 30~80 구간을 0~100%로
    const pctPos = Math.max(0, Math.min(100, ((rsi - 30) / 50) * 100));
    const hot = rsi >= exitLine;
    const near = rsi >= exitLine - 10 && rsi < exitLine;
    const fillCls = hot ? 'hot' : near ? 'near' : '';
    const dist = exitLine - rsi;

    const status = hot
      ? '<span class="pill r">익절 도달</span>'
      : near
        ? '<span class="pill r">익절 임박</span>'
        : '<span class="pill n">보유</span>';

    // 저점 근접 유지 여부 (매수 조건: 저점+10% 이내)
    const nearLow = lowPct !== null && lowPct <= 10;
    const lowTag = nearLow
      ? '<span class="pill p">저점 근처 유지</span>'
      : lowPct !== null
        ? `<span class="pill n">저점 +${lowPct.toFixed(1)}%</span>`
        : '';

    let stopLine = '';
    if (stop !== null) {
      const stopPrice = e.price / (1 + stop / 100);
      const remain = ((e.price - stopPrice) / e.price) * 100;
      stopLine = `손절가 ${fmtPrice(stopPrice, d.currency_label)} (${remain.toFixed(1)}% 아래)`;
    } else {
      stopLine = '손절 없음';
    }

    return `<div class="sig clickable" data-open-etf="${esc(state.market)}:${esc(e.code)}" role="link" tabindex="0">
      <div class="sig-top">
        <span class="sig-code">${esc(e.code)}</span>
        <span class="sig-name">${esc(e.label || e.name)}</span>
        ${status}
      </div>
      ${officialLine(e)}
      <div class="sig-tags" style="margin-top:6px">
        <span class="tag cat">${esc(e.category)}</span>
        <span class="tag theme">${esc(e.theme)}</span>
        ${lowTag}
      </div>
      <div class="sig-metrics" style="margin-top:9px">
        <div class="metric">
          <div class="k">현재가</div>
          <div class="v">${fmtPrice(e.price, d.currency_label)}</div>
        </div>
        <div class="metric">
          <div class="k">RSI(14주)</div>
          <div class="v ${hot ? 'warn' : near ? 'warn' : ''}">${num(rsi, 1)}</div>
        </div>
        <div class="metric">
          <div class="k">52주 저점 대비</div>
          <div class="v ${nearLow ? 'pass' : ''}">${pct(lowPct)}</div>
        </div>
      </div>
      <div class="gauge">
        <span class="gauge-label">RSI ${num(rsi, 1)} → ${exitLine}</span>
        <div class="gauge-bar"><div class="gauge-fill ${fillCls}" style="width:${pctPos.toFixed(1)}%"></div></div>
      </div>
      <div class="sig-extra">
        ${hot
          ? '익절 기준에 도달했습니다'
          : `익절까지 RSI ${dist.toFixed(1)}pt`}
        · 고점 대비 ${pct(highPct)}
        · ${esc(stopLine)}
      </div>
      <div class="sig-foot">
        <span class="sig-extra">${e.rsi_weekly_date ? esc(e.rsi_weekly_date) + ' 주 확정' : ''}</span>
        <button class="pf-remove" data-hold-code="${esc(e.code)}" data-hold-mkt="${esc(market)}">제거</button>
      </div>
    </div>`;
  });

  listEl.innerHTML = cards.join('');
}


/* 실명칭(발행사 포함) — 카드 제목(한국어 라벨) 아래 2번째 줄로 보여준다.
   표에서는 길어서 못 쓰지만 카드에는 여유가 있다.
   카드는 항상 한국어 라벨을 제목으로 쓰고, 실명칭은 보조로 붙인다. */
const officialLine = (e) =>
  e.official_name && e.official_name !== (e.label || e.name)
    ? `<span class="sig-sub">${esc(e.official_name)}</span>`
    : '';

/* ---------------- 매수 (점수표) ---------------- */
// 점수 그룹의 과거 실측값 — data/score.json 의 groups
function scoreGroup(score) {
  const g = state.score?.groups?.find((x) => x.score === score);
  return g || null;
}

function scoreTier(score) {
  if (score >= 6) return 's-gold';
  if (score >= 4) return 's-good';
  if (score >= 2) return 's-mid';
  return 's-low';
}

const BUY_SORTERS = {
  score: (a, b) =>
    (b.signal?.score ?? 0) - (a.signal?.score ?? 0) ||
    (a.from_low_pct ?? 99) - (b.from_low_pct ?? 99) ||
    (a.rsi ?? 99) - (b.rsi ?? 99),
  low: (a, b) => (a.from_low_pct ?? 99) - (b.from_low_pct ?? 99),
  rsi: (a, b) => (a.rsi ?? 99) - (b.rsi ?? 99),
  depth: (a, b) => (a.from_high_pct ?? 0) - (b.from_high_pct ?? 0),  // 더 깊은 낙폭 먼저
  name: (a, b) => String(a.label || a.name).localeCompare(String(b.label || b.name), 'ko'),
};

// hide-sm: 폰(<=640)에서 숨김 · hide-md: 태블릿 이하(<=1023)에서 숨김
// short: 폰에서만 쓰는 축약 헤더 (전체 라벨은 폭이 모자라 잘린다)
const BUY_COLS = [
  { k: 'name', label: '종목' },
  { k: 'score', label: '점수' },
  { k: 'price', label: '현재가' },
  { k: 'low', label: '저점대비', short: '저점' },
  { k: 'rsi', label: 'RSI(14주)', short: 'RSI' },
  { k: 'high', label: '고점대비', short: '고점' },
  { k: 'hold', label: '보유' },
];

function buyRow(e) {
  const d = state.data;
  const sc = e.signal?.score;
  const g = scoreGroup(sc);
  const held = isHeld(state.market, e.code);
  const level = e.history_level || 'standard';
  const badges = [];
  if (level === 'new') badges.push('<span class="tag new">신규</span>');
  else if (level === 'insufficient') badges.push('<span class="tag observe">이력부족</span>');
  if (e.theme === '커버드콜') badges.push('<span class="tag warn">커버드콜</span>');

  // 점수 + 그 점수 그룹의 63일 실측 (없으면 점수만)
  const max = state.score?.score_def?.max ?? 7;
  const bar = sc == null ? '' :
    `<span class="scbar"><i style="width:${Math.round((sc / max) * 100)}%"></i></span>`;
  const measured = g
    ? `<span class="sc-sub">63일 ${pct(g.alpha_pct)} · 승률 ${num(g.win_pct, 0)}% (n=${g.n.toLocaleString()})</span>`
    : '<span class="sc-sub">실측 없음</span>';
  const measuredShort = g ? `<span class="sc-sub sc-short">${pct(g.alpha_pct)}</span>` : '';

  return `<tr class="etf-row" data-open-etf="${esc(state.market)}:${esc(e.code)}">
    <td class="nm" title="${esc(e.label || e.name)}${e.official_name && e.official_name !== (e.label || e.name) ? ' · ' + esc(e.official_name) : ''}"><span class="c">${esc(e.code)}</span><span class="mute">${esc(e.label || e.name)}</span>${badges.join('')}</td>
    <td class="sc ${sc == null ? '' : scoreTier(sc)}"><span class="scv ${sc == null ? '' : scoreTier(sc)}">${sc == null ? '—' : sc}</span>${bar}${measured}${measuredShort}</td>
    <td class="hide-sm">${fmtPrice(e.price, d.currency_label)}</td>
    <td class="${e.from_low_pct <= 10 ? 'pos' : ''}">${pct(e.from_low_pct)}</td>
    <td class="${e.rsi <= 50 ? 'pos' : ''}">${num(e.rsi, 1)}</td>
    <td class="col-high ${e.from_high_pct <= -30 ? 'pos' : ''}"
      title="52주 고점 ${fmtPrice(e.high_52w, d.currency_label)} 대비 ${pct(e.from_high_pct)}">${pct(e.from_high_pct)}</td>
    <td><button class="pf-add${held ? ' on' : ''}"
      data-hold-code="${esc(e.code)}" data-hold-mkt="${esc(state.market)}"
      aria-pressed="${held}" title="${held ? '보유 목록에서 제거' : '보유 목록에 추가'}">${
        held ? '✓' : '+'
      }</button></td>
  </tr>`;
}

function renderBuy(etfs) {
  const t = $('buy-table');
  if (!t) return;
  const depthFilter = state.filters.depth;
  const match = (e) => !depthFilter || e.signal?.depth_label === depthFilter;
  const sortFn = BUY_SORTERS[state.buySort] || BUY_SORTERS.score;

  const all = etfs.filter((e) => e.signal?.raw_pass && match(e));
  const regimeList = all.filter((e) => e.signal.regime_pass).sort(sortFn);
  const rawOnly = all.filter((e) => !e.signal.regime_pass).sort(sortFn);

  // 헤더
  const head = `<thead><tr>${BUY_COLS.map(
    (c) =>
      `<th class="col-${c.k} ${c.short ? 'has-short' : ''} ${c.hide || ''}">` +
      `<span class="lbl-full">${c.label}</span>` +
      `${c.short ? `<span class="lbl-short">${c.short}</span>` : ''}</th>`
  ).join('')}</tr></thead>`;

  const grpRow = (label, rows) =>
    `<tr class="grp"><td colspan="${BUY_COLS.length}">${label} <b>${rows.length}</b></td></tr>`;

  const body = [];
  if (regimeList.length) {
    body.push(grpRow('★ 국면 필터 통과', regimeList));
    body.push(...regimeList.map(buyRow));
  }
  if (rawOnly.length) {
    body.push(grpRow(state.data.regime === 'bear' ? '원조건만 충족' : '참고용 · 원조건만 충족', rawOnly));
    body.push(...rawOnly.map(buyRow));
  }
  if (!all.length) {
    body.push(
      `<tr><td colspan="${BUY_COLS.length}" class="empty-cell">${
        state.data.regime === 'bear'
          ? '조건을 만족하는 종목이 없습니다.'
          : '<b>지금은 상승 국면입니다.</b> 이 규칙은 약세 국면에서만 검증되었습니다. ' +
            '아래 참고용 신호도 두 조건을 만족한 종목이 없습니다.'
      }</td></tr>`
    );
  }

  t.className = state.buySort;
  t.innerHTML = `${head}<tbody>${body.join('')}</tbody>`;

  const cardFor = (e) => {
    const g = scoreGroup(e.signal?.score);
    const measured = g
      ? `63일 ${pct(g.alpha_pct)} · 승률 ${num(g.win_pct, 0)}% (n=${g.n.toLocaleString()})`
      : '';
    return etfCardHtml(e, state.data, { showScore: true, measured });
  };
  const cards = $('buy-cards');
  if (cards) {
    const blocks = [];
    if (regimeList.length) {
      blocks.push(`<div class="card-group-title">★ 국면 필터 통과 <b>${regimeList.length}</b></div>`);
      blocks.push(...regimeList.map(cardFor));
    }
    if (rawOnly.length) {
      blocks.push(`<div class="card-group-title">${state.data.regime === 'bear' ? '원조건만 충족' : '참고용 · 원조건만 충족'} <b>${rawOnly.length}</b></div>`);
      blocks.push(...rawOnly.map(cardFor));
    }
    cards.innerHTML = blocks.length
      ? blocks.join('')
      : `<div class="empty">${state.data.regime === 'bear'
        ? '조건을 만족하는 종목이 없습니다.'
        : '지금은 상승 국면입니다. 이 규칙은 약세 국면에서만 검증되었습니다.'}</div>`;
  }

  const count = $('buy-count');
  if (count) {
    count.textContent = all.length
      ? `${all.length}종목 · 국면 통과 ${regimeList.length}`
      : '0종목';
  }
}


/* ---------------- 익절 ---------------- */
function renderSell(etfs) {
  const held = etfs.filter((e) => e.signal.raw_pass);
  const exitLine = state.exitRsi;
  const stop = state.stopPct === 'none' ? null : Number(state.stopPct);

  $('exit-note').textContent =
    `RSI ${exitLine} 를 넘으면 익절 신호. 백테스트에서 RSI>60 익절로 청산한 거래는 평균 +8.1%, 승률 83.6%(약세 국면 한정)이었습니다.`;

  if (!held.length) {
    $('sell-list').innerHTML =
      '<div class="empty">보유 중으로 볼 종목이 없습니다.<br>매수 타이밍 탭에서 신호가 뜬 종목을 사면 여기에 표시됩니다.</div>';
    return;
  }

  $('sell-list').innerHTML = held
    .map((e) => {
      const rsi = e.rsi ?? 0;
      // 게이지: RSI 30~80 구간을 0~100%로
      const pctPos = Math.max(0, Math.min(100, ((rsi - 30) / 50) * 100));
      const distToExit = exitLine - rsi;
      const near = rsi >= exitLine - 10 && rsi < exitLine;
      const hot = rsi >= exitLine;
      const fillCls = hot ? 'hot' : near ? 'near' : '';

      // 손절까지 남은 거리
      let stopLine = '';
      if (stop !== null) {
        const stopPrice = e.price / (1 + stop / 100);
        const remain = ((e.price - stopPrice) / e.price) * 100;
        stopLine = `손절가 ${fmtPrice(stopPrice, state.data.currency_label)} (${remain.toFixed(1)}% 아래)`;
      } else {
        stopLine = '손절 없음';
      }

      const status = hot ? '익절 기준 도달' : near ? '익절 임박' : '보유 유지';
      const statusPill = hot ? '<span class="pill r">익절 도달</span>'
        : near ? '<span class="pill r">익절 임박</span>'
        : '<span class="pill n">보유</span>';

      return `<div class="sig clickable" data-open-etf="${esc(state.market)}:${esc(e.code)}" role="link" tabindex="0">
        <div class="sig-top">
          <span class="sig-code">${esc(e.code)}</span>
          <span class="sig-name">${esc(e.label || e.name)}</span>
          ${statusPill}
        </div>
        ${officialLine(e)}
        <div class="sig-metrics">
          <div class="metric">
            <div class="k">현재가</div>
            <div class="v">${fmtPrice(e.price, state.data.currency_label)}</div>
          </div>
          <div class="metric">
            <div class="k">RSI(14주)</div>
            <div class="v ${hot ? 'warn' : ''}">${num(e.rsi, 1)}</div>
            <div class="k sub">${esc(e.rsi_weekly_date || '')} 주 확정</div>
          </div>
          <div class="metric">
            <div class="k">고점 대비</div>
            <div class="v ${e.from_high_pct >= 0 ? 'pass' : 'warn'}">${pct(e.from_high_pct)}</div>
          </div>
        </div>
        <div class="gauge">
          <span class="gauge-label">RSI ${num(rsi, 1)} → ${exitLine}</span>
          <div class="gauge-bar"><div class="gauge-fill ${fillCls}" style="width:${pctPos.toFixed(1)}%"></div></div>
        </div>
        <div class="sig-extra" style="display:block;margin-top:6px">${esc(stopLine)}</div>
      </div>`;
    })
    .join('');
}

/* ---------------- 전체 목록 ---------------- */

