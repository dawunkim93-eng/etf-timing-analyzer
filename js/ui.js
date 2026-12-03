/* 공통 UI 조각 — 배지·ETF 카드. 화면마다 다른 크기를 만들지 않는다. */
'use strict';


/* 종목명 우선 표기 — 목록·표·카드에서 공통으로 쓴다.
 * 티커는 이름 아래 작은 회색 메타로 내린다. */
function etfIdentityHtml(e, opts = {}) {
  const name = e.label || e.name || e.code;
  const bits = [e.code];
  if (opts.meta !== false) {
    if (e.category) bits.push(e.category);
    if (e.theme) bits.push(e.theme);
  }
  return `<span class="etf-name">${esc(name)}</span>` +
    `<span class="etf-meta">${esc(bits.join(' · '))}</span>`;
}

function signalPill(e) {
  if (!e.signal) return '<span class="pill n">—</span>';
  if (e.signal.regime_pass) return '<span class="pill p">★ 약세 국면</span>';
  if (e.signal.raw_pass) return '<span class="pill gold">원조건 충족</span>';
  if (typeof e.from_low_pct === 'number' && e.from_low_pct <= 10) {
    return '<span class="pill n">저점 근처</span>';
  }
  return '<span class="pill n">관찰</span>';
}

function scoreChip(e) {
  const sc = e.signal && e.signal.score;
  if (sc === null || sc === undefined) return '';
  const tier = typeof scoreTier === 'function' ? scoreTier(sc) : '';
  return `<span class="score-chip ${tier}">${sc}<small>/7</small></span>`;
}

function etfCardHtml(e, d, opts = {}) {
  const market = state.market;
  const held = isHeld(market, e.code);
  const ch = changePct(e);
  const rsi = e.rsi;
  const low = e.from_low_pct;
  const high = e.from_high_pct;
  return `<article class="etf-card" data-open-etf="${esc(market)}:${esc(e.code)}" role="link" tabindex="0">
    <div class="etf-card-top">
      <div class="etf-card-id">
        <span class="etf-card-name">${esc(e.label || e.name)}</span>
        <span class="etf-card-meta">${esc(e.code)} · ${esc(e.category)} · ${esc(e.theme)}</span>
      </div>
      <div class="etf-card-price">
        <b>${fmtPrice(e.price, d.currency_label)}</b>
        <span class="${cls(ch)}">${pct(ch, 2)}</span>
      </div>
    </div>
    <div class="etf-card-badges">
      ${signalPill(e)}
      ${opts.showScore ? scoreChip(e) : ''}
      ${held ? '<span class="pill n">보유 중</span>' : ''}
    </div>
    <div class="etf-card-grid">
      <div><span>저점 대비</span><b class="${low !== null && low <= 10 ? 'pos' : ''}">${pct(low)}</b></div>
      <div><span>RSI(14주)</span><b class="${rsi !== null && rsi <= 50 ? 'pos' : ''}">${num(rsi, 1)}</b></div>
      <div><span>고점 대비</span><b class="${cls(high)}">${pct(high)}</b></div>
    </div>
    ${opts.measured ? `<div class="etf-card-note">${opts.measured}</div>` : ''}
    <div class="etf-card-foot">
      <span class="mute">${esc(e.date || '')}</span>
      <button class="chip small ${held ? 'on' : ''}" data-hold-code="${esc(e.code)}" data-hold-mkt="${esc(market)}" aria-pressed="${held}">
        ${held ? '✓ 보유' : '+ 보유'}
      </button>
    </div>
  </article>`;
}
