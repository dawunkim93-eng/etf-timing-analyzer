/* 한눈에 — 홈 대시보드. 관심종목과 오늘의 신호를 한 화면에 모은다. */
'use strict';

function homeSignalBadge(e) {
  if (e.signal && e.signal.raw_pass) {
    return '<span class="pill p">매수 신호</span>';
  }
  if (e.from_low_pct !== null && e.from_low_pct <= 10) {
    return '<span class="pill n">저점 근처</span>';
  }
  return '<span class="pill n">관찰</span>';
}

function renderHome() {
  const d = state.data;
  if (!d) return;
  const etfs = d.etfs || [];
  const market = state.market;
  const bench = d.benchmark || {};
  const fg = market === 'kr' ? d.kr_fear_greed : d.fear_greed;
  const s = staleInfo(d);
  const regime = d.regime;

  const hero = $('home-hero');
  if (hero) {
    hero.innerHTML = `
      <div class="home-hero-main">
        <div class="home-kicker">${MARKETS[market].label} · ${esc(bench.name || '')}</div>
        <div class="home-title-row">
          <h1>${regime === 'bear' ? '약세 국면' : regime === 'bull' ? '상승 국면' : '국면 확인 중'}</h1>
          ${fg ? `<span class="fg-dot ${fgGrade(fg.rating)}">${esc(fg.rating_ko || '')}</span>` : ''}
        </div>
        <div class="home-price">${fmtPrice(bench.price, d.currency_label)}
          <span class="${cls(bench.from_high_pct)}">${pct(bench.from_high_pct)}</span>
          <span class="mute">고점 대비</span>
        </div>
        <div class="home-sub">
          ${bench.regime_since ? `${esc(bench.regime_since)} 전환` : ''}
          · 200일선 ${bench.ma200_above ? '위' : '아래'}
          · 주봉 RSI ${num(bench.rsi, 1)}
        </div>
      </div>
      <div class="home-hero-side">
        <div class="home-stat">
          <span class="k">공포·탐욕</span>
          <span class="v">${fg ? num(fg.score, 0) : '—'}</span>
          <span class="mute">${fg ? esc(fg.rating_ko || '') : '—'}</span>
        </div>
        <div class="home-stat">
          <span class="k">오늘 신호</span>
          <span class="v">${etfs.filter((e) => e.signal && e.signal.raw_pass).length}</span>
          <span class="mute">/ ${etfs.length}종목</span>
        </div>
      </div>
      <div class="home-source">
        기준일 ${esc((etfs.find((e) => e.date) || {}).date || '—')}
        · 갱신 ${esc(s.upd || '—')} KST
        · 출처 ${esc(marketSource(market))}
        ${s.stale ? '<span class="stale">· 오래됨</span>' : ''}
      </div>`;
  }

  renderHomeAlerts();
  renderHomeWatchlist(etfs, d);
  renderHomeSignals(etfs, d);
  renderHomeSell(etfs, d);
}

function renderHomeWatchlist(etfs, d) {
  const el = $('home-watchlist');
  if (!el) return;
  const market = state.market;
  const codes = watchList(market);
  const byCode = new Map(etfs.map((e) => [e.code, e]));
  const rows = codes.map((code, idx) => {
    const e = byCode.get(code);
    if (!e) {
      return `<div class="wl-row missing">
        <div class="wl-id"><b class="wl-name">알 수 없는 종목</b><span class="wl-meta">${esc(code)} · 시세 없음</span></div>
        <button class="link-btn" data-watch-remove="${esc(code)}" data-watch-mkt="${esc(market)}">삭제</button>
      </div>`;
    }
    const ch = changePct(e);
    const pos = positionScore(e);
    return `<div class="wl-row" data-open-etf="${esc(market)}:${esc(code)}" role="link" tabindex="0">
      <div class="wl-id">
        <b class="wl-name">${esc(e.label || e.name)}</b>
        <span class="wl-meta">${esc(e.code)} · ${esc(e.category)}</span>
      </div>
      <div class="wl-price">
        <b>${fmtPrice(e.price, d.currency_label)}</b>
        <span class="${cls(ch)}">${pct(ch, 2)}</span>
      </div>
      <div class="wl-pos">
        <div class="pos-bar"><i style="left:${pos === null ? 0 : pos.toFixed(1)}%"></i></div>
        <span class="mute">${pos === null ? '—' : pos.toFixed(0)}</span>
      </div>
      <div class="wl-rsi"><span class="mute">RSI</span> ${num(e.rsi, 1)}</div>
      <div class="wl-badge">${homeSignalBadge(e)}</div>
      <div class="wl-actions">
        <button class="icon-btn" title="위로" data-watch-up="${esc(code)}" data-watch-mkt="${esc(market)}" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" title="아래로" data-watch-down="${esc(code)}" data-watch-mkt="${esc(market)}" ${idx === codes.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-btn" title="관심에서 빼기" data-watch-remove="${esc(code)}" data-watch-mkt="${esc(market)}">×</button>
      </div>
    </div>`;
  });

  el.innerHTML = `
    <div class="section-head">
      <div>
        <h2>관심종목</h2>
        <p>내가 고른 줄만 한 화면에 모읍니다. 순서를 바꾸거나 빼세요.</p>
      </div>
      <button class="link-btn" data-goto="explore">+ 추가</button>
    </div>
    <div class="wl-list">
      ${rows.length ? rows.join('') : `<div class="empty">관심종목이 없습니다.<br><button class="link-btn" data-goto="explore">전체 목록에서 추가</button></div>`}
    </div>`;
}

function renderHomeSignals(etfs, d) {
  const el = $('home-signals');
  if (!el) return;
  const picks = etfs
    .filter((e) => e.signal && e.signal.raw_pass)
    .sort((a, b) => (b.signal.score || 0) - (a.signal.score || 0) || (a.from_low_pct ?? 999) - (b.from_low_pct ?? 999))
    .slice(0, 3);
  el.innerHTML = `
    <div class="section-head">
      <div>
        <h2>오늘 매수 신호</h2>
        <p>52주 저점 +10% 이내 + 주봉 RSI 50 이하.</p>
      </div>
      <button class="link-btn" data-goto="signals" data-sub="buy">전체 보기</button>
    </div>
    <div class="mini-list">
      ${picks.length ? picks.map((e) => {
        const ch = changePct(e);
        return `<button class="mini-row" data-open-etf="${esc(state.market)}:${esc(e.code)}">
          <span class="mini-id"><b class="mini-name">${esc(e.label || e.name)}</b><span class="mini-meta">${esc(e.code)}</span></span>
          <span class="mini-score">${e.signal.score ?? '—'}점</span>
          <span class="mini-price">${fmtPrice(e.price, d.currency_label)} <em class="${cls(ch)}">${pct(ch, 2)}</em></span>
          <span class="mini-rsi">RSI ${num(e.rsi, 0)}</span>
        </button>`;
      }).join('') : '<div class="empty">오늘은 원조건을 충족한 종목이 없습니다.</div>'}
    </div>`;
}

function renderHomeSell(etfs, d) {
  const el = $('home-sell');
  if (!el) return;
  const market = state.market;
  const held = heldList(market);
  const rows = held
    .map((code) => etfs.find((e) => e.code === code))
    .filter(Boolean)
    .map((e) => ({ e, rsi: e.rsi ?? 0 }))
    .sort((a, b) => b.rsi - a.rsi)
    .slice(0, 3);
  el.innerHTML = `
    <div class="section-head">
      <div>
        <h2>내 보유 · 익절 점검</h2>
        <p>${state.exitRsi} 초과면 익절 기준선입니다.</p>
      </div>
      <button class="link-btn" data-goto="signals" data-sub="sell">관리</button>
    </div>
    <div class="mini-list">
      ${rows.length ? rows.map(({ e, rsi }) => {
        const hot = rsi >= state.exitRsi;
        const near = rsi >= state.exitRsi - 10 && rsi < state.exitRsi;
        return `<button class="mini-row" data-open-etf="${esc(market)}:${esc(e.code)}">
          <span class="mini-id"><b class="mini-name">${esc(e.label || e.name)}</b><span class="mini-meta">${esc(e.code)}</span></span>
          <span class="mini-score">${hot ? '<span class="pill r">익절 도달</span>' : near ? '<span class="pill r">임박</span>' : '<span class="pill n">보유</span>'}</span>
          <span class="mini-rsi">RSI ${num(rsi, 1)}</span>
          <span class="mini-price">${fmtPrice(e.price, d.currency_label)}</span>
        </button>`;
      }).join('') : '<div class="empty">보유종목이 없습니다.<br><button class="link-btn" data-goto="explore">전체 목록에서 + 보유</button></div>'}
    </div>`;
}

function renderHomeAlerts() {
  const el = $('home-alerts');
  if (!el) return;
  const market = state.market;
  const items = (state.alerts || []).filter((a) => a.market === market).slice(0, 3);
  if (!items.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  const typeLabel = { buy: '매수', sell: '익절', low: '저점', ma200: '추세', off: '해제' };
  el.innerHTML = `
    <div class="section-head">
      <div>
        <h2>접속 시 알림 <span class="pill r">${items.length}</span></h2>
        <p>지난 접속과 비교해 관심·보유 종목의 상태가 달라졌습니다.</p>
      </div>
      <button class="link-btn" data-alert-clear>모두 지우기</button>
    </div>
    <div class="alert-list">
      ${items.map((a) => `<div class="alert-row ${esc(a.type)}">
        <button class="alert-main" data-open-etf="${esc(a.market)}:${esc(a.code)}">
          <span class="alert-label">${esc(a.label)}</span>
          <span class="alert-code">${esc(a.code)}</span>
          <span class="alert-text">${esc(a.text)}</span>
          <span class="alert-date">${esc(a.date || '')}</span>
        </button>
        <button class="icon-btn" title="알림 지우기" data-alert-dismiss="${esc(a.id)}">×</button>
      </div>`).join('')}
    </div>
    <div class="note">접속할 때만 확인합니다. 서버 푸시 알림이 아니며, 브라우저를 닫아 두면 오지 않습니다.</div>`;
}
