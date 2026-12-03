/* ETF 상세 — 위치 · 닮은 과거 · 차트 · 관계 · 내 기록. */
'use strict';

function detailBadge(e) {
  if (e.signal && e.signal.raw_pass) return '<span class="pill p">매수 신호</span>';
  if (e.from_low_pct !== null && e.from_low_pct <= 10) return '<span class="pill n">저점 근처</span>';
  return '<span class="pill n">관찰</span>';
}

function statCard(k, v, sub = '', klass = '') {
  return `<div class="stat-card">
    <div class="k">${esc(k)}</div>
    <div class="v ${klass}">${v}</div>
    ${sub ? `<div class="mute">${sub}</div>` : ''}
  </div>`;
}

function positionGauge(pos) {
  if (pos === null) return '<div class="empty">위치 계산 불가</div>';
  return `<div class="pos-gauge">
    <div class="pos-gauge-bar"><i style="left:${pos.toFixed(1)}%"></i></div>
    <div class="pos-gauge-labels"><span>52주 저점</span><span>${pos.toFixed(0)} / 100</span><span>52주 고점</span></div>
  </div>`;
}

function renderDetail() {
  const root = $('detail-root');
  if (!root) return;
  const { market, code, tab } = state.detail;
  if (!state.data || state.data.market !== market) {
    root.innerHTML = '<div class="empty">시세 불러오는 중…</div>';
    return;
  }
  const d = state.data;
  const e = etfByCode(market, code);
  if (!e) {
    root.innerHTML = `<div class="empty">${esc(code)} 시세를 찾을 수 없습니다.
      <br><button class="link-btn" data-detail-back>돌아가기</button></div>`;
    return;
  }
  const pos = positionScore(e);
  const ch = changePct(e);
  const watched = isWatched(market, e.code);
  const held = isHeld(market, e.code);
  const official = e.official_name && e.official_name !== (e.label || e.name) ? e.official_name : '';
  const tabs = [
    ['position', '위치'],
    ['analog', '닮은 과거'],
    ['levels', '자리'],
    ['chart', '차트'],
    ['relations', '관계'],
    ['record', '내 기록'],
  ];

  root.innerHTML = `
    <div class="detail-top">
      <button class="icon-btn back" data-detail-back title="뒤로">←</button>
      <div class="detail-id">
        <h1>${esc(e.label || e.name)}</h1>
        <div class="detail-meta">${esc(e.code)} · ${esc(e.category)} · ${esc(e.theme)}</div>
        ${official ? `<div class="detail-official">${esc(official)}</div>` : ''}
      </div>
      <div class="detail-price">
        <b>${fmtPrice(e.price, d.currency_label)}</b>
        <span class="${cls(ch)}">${pct(ch, 2)}</span>
      </div>
    </div>
    <div class="detail-actions">
      ${detailBadge(e)}
      <span class="pill n">RSI ${num(e.rsi, 1)}</span>
      <button class="chip ${watched ? 'on' : ''}" data-watch-toggle="${esc(market)}:${esc(e.code)}">${watched ? '★ 관심' : '☆ 관심'}</button>
      <button class="chip ${held ? 'on' : ''}" data-hold-toggle="${esc(market)}:${esc(e.code)}">${held ? '✓ 보유' : '+ 보유'}</button>
    </div>

    <div class="detail-summary">
      ${statCard('52주 위치', pos === null ? '—' : `${pos.toFixed(0)}<small>/100</small>`, '저점 0 · 고점 100')}
      ${statCard('주봉 RSI', `<span class="${e.rsi <= 50 ? 'pos' : ''}">${num(e.rsi, 1)}</span>`, '50 이하가 매수 조건')}
      ${statCard('저점 대비', `<span class="${e.from_low_pct !== null && e.from_low_pct <= 10 ? 'pos' : ''}">${pct(e.from_low_pct)}</span>`, '10% 이내가 신호')}
    </div>
    ${positionGauge(pos)}

    <div class="subtabs detail-tabs" role="tablist">
      ${tabs.map(([k, label]) => `<button data-detail-tab="${k}" class="${tab === k ? 'on' : ''}" role="tab" aria-selected="${tab === k}">${label}</button>`).join('')}
    </div>
    <div class="detail-panel" id="detail-panel">${detailPanel(e, d, tab)}</div>
    <div class="detail-foot">
      기준일 ${esc(e.date || '—')} · 주봉 RSI 확정 ${esc(e.rsi_weekly_date || '—')} · 출처 ${esc(marketSource(market))}
      <br>이 화면은 과거 데이터 요약이며 투자 권유가 아닙니다.
    </div>`;
}

function detailPanel(e, d, tab) {
  if (tab === 'analog') return detailAnalog(e, d);
  if (tab === 'levels') return detailLevels(e, d);
  if (tab === 'chart') return detailChart(e, d);
  if (tab === 'relations') return detailRelations(e, d);
  if (tab === 'record') return detailRecord(e, d);
  return detailPosition(e, d);
}


/* 1·3·5·10년 가격 percentile — 자리 데이터에 같이 계산돼 있다. */
function detailPositionCard(e) {
  const market = state.detail.market;
  const lv = levelsFor(market, e.code);
  if (!state.loaded.levels) return '';
  if (!lv || !lv.position) return '';
  const rows = [
    ['52주', 'w52'],
    ['3년', 'w156'],
    ['5년', 'w260'],
    ['10년', 'all'],
  ].map(([label, key]) => {
    const v = lv.position[key];
    return `<div class="position-row">
      <span class="position-label">${label}</span>
      <div class="position-bar"><i style="width:${v === null ? 0 : Math.max(0, Math.min(100, v))}%"></i></div>
      <b class="position-value">${v === null ? '—' : `${v.toFixed(0)}<small>/100</small>`}</b>
    </div>`;
  }).join('');
  return `<div class="card">
    <div class="card-h">가격 위치</div>
    <div class="card-b">
      <div class="position-list">${rows}</div>
      <div class="note">현재가가 해당 기간의 주봉 종가 중 몇 %보다 높은지 나타냅니다.
        높을수록 과거 가격대의 위쪽에 있습니다.</div>
    </div>
  </div>`;
}

function detailPosition(e, d) {
  const cond1 = e.from_low_pct !== null && e.from_low_pct <= 10;
  const cond2 = e.rsi !== null && e.rsi <= 50;
  const cond3 = d.regime === 'bear';
  return `
    <div class="card">
      <div class="card-h">매수 조건 점검</div>
      <div class="card-b">
        <div class="check-row ${cond1 ? 'pass' : ''}">
          <span class="check-mark">${cond1 ? '✓' : '·'}</span>
          <span>52주 최저가 대비 <b>+10% 이내</b></span>
          <b>${pct(e.from_low_pct)}</b>
        </div>
        <div class="check-row ${cond2 ? 'pass' : ''}">
          <span class="check-mark">${cond2 ? '✓' : '·'}</span>
          <span>주봉 RSI(14) <b>50 이하</b></span>
          <b>${num(e.rsi, 1)}</b>
        </div>
        <div class="check-row ${cond3 ? 'pass' : ''}">
          <span class="check-mark">${cond3 ? '✓' : '·'}</span>
          <span>시장 국면 <b>약세</b> (2순위 조건)</span>
          <b>${d.regime === 'bear' ? '약세' : '상승'}</b>
        </div>
        <div class="note">원조건 2개를 모두 만족하면 <b>1순위</b>, 약세 국면까지 맞으면 <b>2순위</b>입니다.
          점수는 신호끼리의 상대 순위이며 수익 예측이 아닙니다.</div>
      </div>
    </div>
    ${detailPositionCard(e)}
    <div class="card">
      <div class="card-h">최근 120일</div>
      <div class="card-b">
        <div class="spark-big ${cls(changePct(e))}">${sparklineSvg(e.spark, { w: 320, h: 72 })}</div>
        <div class="metric-grid">
          ${statCard('현재가', fmtPrice(e.price, d.currency_label), '')}
          ${statCard('200일선', e.ma200_above ? '위' : '아래', e.ma200_dist_pct === null ? '' : `이격 ${pct(e.ma200_dist_pct)}`, e.ma200_above ? 'pos' : 'neg')}
          ${statCard('1년 수익률', `<span class="${cls(e.ret_12m)}">${pct(e.ret_12m)}</span>`, '')}
          ${statCard('매수 점수', e.signal && e.signal.score !== null ? `${e.signal.score}<small>/7</small>` : '—', '신호일 때만 계산', '')}
        </div>
        <details class="more-metrics">
          <summary>지표 더 보기</summary>
          <div class="metric-grid">
            ${statCard('고점 대비', `<span class="${cls(e.from_high_pct)}">${pct(e.from_high_pct)}</span>`, e.signal ? esc(e.signal.depth_label || '') : '')}
            ${statCard('MA50', fmtPrice(e.ma50, d.currency_label), '')}
            ${statCard('MA200', fmtPrice(e.ma200, d.currency_label), '')}
            ${statCard('1개월', `<span class="${cls(e.ret_1m)}">${pct(e.ret_1m)}</span>`, '')}
            ${statCard('3개월', `<span class="${cls(e.ret_3m)}">${pct(e.ret_3m)}</span>`, '')}
            ${statCard('6개월', `<span class="${cls(e.ret_6m)}">${pct(e.ret_6m)}</span>`, '')}
          </div>
        </details>
      </div>
    </div>`;
}

function detailStateAnalog(e, d) {
  const market = state.detail.market;
  const rec = analogFor(market, e.code);
  if (!state.loaded.analog) return '<div class="empty">닮은 과거를 불러오는 중…</div>';
  if (!rec) return '<div class="empty">이 종목의 닮은 과거 데이터가 없습니다.</div>';
  const horizons = (state.analog && state.analog.horizons) || [21, 63, 126];
  const labels = { 21: '1개월', 63: '3개월', 126: '6개월' };
  const fallback = rec.fallback;
  const uniAll = state.analog && state.analog.markets && state.analog.markets[market]
    && state.analog.markets[market].universe_all;
  const stats = rec.stats || {};
  const useAll = !rec.available;
  const cards = horizons.map((h) => {
    const s = useAll ? (uniAll && uniAll[String(h)]) : stats[String(h)];
    if (!s || !s.n) {
      return `<div class="analog-card empty-stat"><div class="k">${labels[h] || h + '일'}</div><div class="empty">표본 없음</div></div>`;
    }
    return `<div class="analog-card">
      <div class="analog-h">${labels[h] || h + '일'} <span class="mute">n=${s.n.toLocaleString()}</span></div>
      <div class="analog-main ${s.median_pct >= 0 ? 'pos' : 'neg'}">${pct(s.median_pct, 2)}</div>
      <div class="analog-sub">중위 · 승률 <b>${num(s.win_pct, 1)}%</b></div>
      <div class="analog-range">${pct(s.p25_pct)} ~ ${pct(s.p75_pct)} <span class="mute">(사분위)</span></div>
      <div class="analog-sub">평균 ${pct(s.avg_pct, 2)} · 최악 ${pct(s.worst_pct)} · 최고 ${pct(s.best_pct)}</div>
    </div>`;
  }).join('');

  const current = rec.current || {};
  return `
    <div class="card">
      <div class="card-h">지금과 닮은 과거</div>
      <div class="card-b">
        <div class="analog-state">
          <span class="tag">낙폭 ${esc(current.depth_bucket || '—')}</span>
          <span class="tag">RSI ${esc(current.rsi_bucket || '—')}</span>
          <span class="tag">200일선 ${esc(current.ma200_side || '—')}</span>
          <span class="mute">기준일 ${esc(rec.as_of || '—')}</span>
        </div>
        ${useAll ? `<div class="note warn-note">이 종목은 52주 이력이 부족해 <b>시장 전체</b> 통계를 보여줍니다.</div>` : ''}
        ${fallback ? `<div class="note warn-note">종목 표본이 적어 <b>유니버스 전체</b>의 같은 상태 통계로 대체했습니다.</div>` : ''}
        <div class="analog-grid">${cards}</div>
        <div class="note">
          방법: ${esc((state.analog && state.analog.method) || '')}.
          미래 정보를 쓰지 않고, 그 상태였던 날의 다음 날부터 수익률을 쟀습니다.
          <b>과거 통계이며 미래 수익을 보장하지 않습니다.</b>
          ${(state.analog && state.analog.caveats || []).map((c) => `<br>· ${esc(c)}`).join('')}
        </div>
      </div>
    </div>`;
}


/* 닮은 과거 — 상태 기준 / 차트 모양 기준 토글 */
function detailAnalog(e, d) {
  const mode = state.detail.analogMode || 'state';
  return `
    <div class="seg analog-toggle" role="tablist" aria-label="닮은 과거 기준">
      <button data-analog-mode="state" class="${mode === 'state' ? 'on' : ''}" role="tab" aria-selected="${mode === 'state'}">상태 기준</button>
      <button data-analog-mode="shape" class="${mode === 'shape' ? 'on' : ''}" role="tab" aria-selected="${mode === 'shape'}">차트 모양 기준</button>
    </div>
    ${mode === 'shape' ? detailChartAnalog(e, d) : detailStateAnalog(e, d)}`;
}

function shapeLine(shape) {
  const vals = shape || [];
  const last = vals.length ? vals[vals.length - 1] : 0;
  return `<div class="shape-svg ${last >= 0 ? 'pos' : 'neg'}">${sparklineSvg(vals, { w: 220, h: 62 })}</div>`;
}

function detailChartAnalog(e, d) {
  const market = state.detail.market;
  if (!state.loaded.chartAnalog) {
    ensureChartAnalog().then(() => renderDetail());
    return '<div class="empty">차트 닮은 과거를 불러오는 중…</div>';
  }
  const rec = chartAnalogFor(market, e.code);
  if (!rec || !rec.available) {
    return '<div class="empty">차트 모양을 비교할 이력이 부족합니다.</div>';
  }
  const window = state.detail.chartWindow || 26;
  const win = (rec.windows || {})[String(window)];
  if (!win || !win.available) {
    return `<div class="empty">${window}주 차트를 비교할 이력이 부족합니다.
      <br><button class="link-btn" data-chart-window="${window === 26 ? 52 : 26}">${window === 26 ? '52주' : '26주'} 기준 보기</button></div>`;
  }
  const labels = { 4: '1개월', 13: '3개월', 26: '6개월' };
  const stats = win.stats || {};
  const cards = [4, 13, 26].map((h) => {
    const s = stats[String(h)];
    if (!s || !s.n) return `<div class="analog-card empty-stat"><div class="k">${labels[h]}</div><div class="empty">표본 없음</div></div>`;
    return `<div class="analog-card">
      <div class="analog-h">${labels[h]} <span class="mute">n=${s.n}</span></div>
      <div class="analog-main ${s.median_pct >= 0 ? 'pos' : 'neg'}">${pct(s.median_pct, 2)}</div>
      <div class="analog-sub">중위 · 승률 <b>${num(s.win_pct, 1)}%</b></div>
      <div class="analog-range">${pct(s.p25_pct)} ~ ${pct(s.p75_pct)} <span class="mute">(사분위)</span></div>
      <div class="analog-sub">평균 ${pct(s.avg_pct, 2)} · 최악 ${pct(s.worst_pct)} · 최고 ${pct(s.best_pct)}</div>
    </div>`;
  }).join('');
  const matches = (win.matches || []).slice(0, 3).map((m) => {
    const f13 = m.forward ? m.forward['13'] : null;
    return `<div class="shape-card">
      ${shapeLine(m.shape)}
      <div class="shape-foot">
        <b>${esc(m.end_date || '')}</b>
        <span class="mute">유사도 ${num(m.similarity, 2)}</span>
      </div>
      <div class="shape-ret ${cls(f13)}">3개월 ${pct(f13, 2)}</div>
    </div>`;
  }).join('');
  return `
    <div class="card">
      <div class="card-h">차트 모양이 닮은 과거</div>
      <div class="card-b">
        <div class="seg window-toggle" role="tablist" aria-label="비교 기간">
          <button data-chart-window="26" class="${window === 26 ? 'on' : ''}" role="tab" aria-selected="${window === 26}">최근 26주</button>
          <button data-chart-window="52" class="${window === 52 ? 'on' : ''}" role="tab" aria-selected="${window === 52}">최근 52주</button>
        </div>
        ${win.weak_match ? '<div class="note warn-note">가장 닮은 구간의 유사도가 낮습니다. 참고만 하세요.</div>' : ''}
        <div class="shape-current">
          <div class="shape-label">현재 차트 <span class="mute">유사도 ${num(win.top_similarity, 2)}</span></div>
          ${shapeLine(win.current_shape)}
        </div>
        <div class="analog-grid">${cards}</div>
        <div class="shape-title">가장 닮은 구간 3개</div>
        <div class="shape-grid">${matches}</div>
        <div class="note">
          ${window}주 수익률 곡선을 정규화해 비교했습니다. 과거 구간의 이후 4/13/26주 실제 수익률입니다.
          겹치는 구간과 생존 편향이 있고, <b>차트가 닮았다고 미래가 같지는 않습니다.</b>
          ${(state.chartAnalog && state.chartAnalog.caveats || []).map((c) => `<br>· ${esc(c)}`).join('')}
        </div>
      </div>
    </div>`;
}


/* 자리 — 지지·저항 레벨. 매수·매도 신호에는 쓰지 않는다. */
function levelRowHtml(lv, kind, d) {
  return `<div class="level-row ${kind}">
    <span class="level-price">${fmtPrice(lv.price, d.currency_label)}</span>
    <span class="level-dist ${kind === 'support' ? 'pos' : 'neg'}">${pct(lv.distance_pct)}</span>
    <span class="level-touch">${lv.touches}회</span>
    <span class="level-bar"><i style="width:${Math.max(0, Math.min(100, lv.score || 0))}%"></i></span>
  </div>`;
}

function detailLevels(e, d) {
  const market = state.detail.market;
  if (!state.loaded.levels) return '<div class="empty">지지·저항을 불러오는 중…</div>';
  const rec = levelsFor(market, e.code);
  if (!rec) return '<div class="empty">이 종목의 지지·저항 데이터가 없습니다.</div>';
  if (!rec.available) {
    return `<div class="empty">${esc(rec.reason || '지지·저항을 계산할 이력이 부족합니다.')}</div>`;
  }
  const supports = rec.supports || [];
  const resistances = rec.resistances || [];
  const refs = rec.references || [];
  const resRows = [...resistances].reverse().map((lv) => levelRowHtml(lv, 'resistance', d)).join('');
  const supRows = supports.map((lv) => levelRowHtml(lv, 'support', d)).join('');
  const ns = rec.nearest_support;
  const nr = rec.nearest_resistance;
  return `
    <div class="card">
      <div class="card-h">가장 가까운 자리</div>
      <div class="card-b">
        <div class="level-summary">
          <div class="level-stat resistance">
            <span class="k">가까운 저항</span>
            <b>${nr ? fmtPrice(nr.price, d.currency_label) : '—'}</b>
            <span class="mute">${nr ? `${pct(nr.distance_pct)} · ${nr.touches}회` : '레벨 없음'}</span>
          </div>
          <div class="level-stat support">
            <span class="k">가까운 지지</span>
            <b>${ns ? fmtPrice(ns.price, d.currency_label) : '—'}</b>
            <span class="mute">${ns ? `${pct(ns.distance_pct)} · ${ns.touches}회` : '레벨 없음'}</span>
          </div>
          <div class="level-stat">
            <span class="k">상승여력 / 하락위험</span>
            <b>${rec.risk_reward === null || rec.risk_reward === undefined ? '—' : num(rec.risk_reward, 2)}</b>
            <span class="mute">${rec.risk_reward === null || rec.risk_reward === undefined ? '±12% 안의 양쪽 레벨이 있을 때만' : '가까운 레벨 기준'}</span>
          </div>
        </div>
        <div class="level-ladder">
          <div class="level-head"><span>가격</span><span>거리</span><span>터치</span><span>강도</span></div>
          <div class="level-section">저항</div>
          ${resRows || '<div class="empty">가까운 저항 레벨이 없습니다.</div>'}
          <div class="level-row current">
            <span class="level-price">현재가</span>
            <span class="level-dist">${fmtPrice(rec.price, d.currency_label)}</span>
            <span class="level-touch"></span>
            <span class="level-bar"></span>
          </div>
          <div class="level-section">지지</div>
          ${supRows || '<div class="empty">가까운 지지 레벨이 없습니다.</div>'}
        </div>
        <div class="level-refs">
          ${refs.map((r) => `<span><i class="ref-${r.kind}"></i>${esc(r.label)} ${fmtPrice(r.price, d.currency_label)} <em class="${cls(r.distance_pct)}">${pct(r.distance_pct)}</em></span>`).join('')}
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-h">최근 120일과 자리</div>
      <div class="card-b">
        ${levelSparkSvg(e, rec)}
        <div class="note">기준일 ${esc(rec.as_of || '—')} · ${esc((state.levels && state.levels.method) || '')}.
          ${(state.levels && state.levels.caveats || []).map((c) => `<br>· ${esc(c)}`).join('')}
        </div>
      </div>
    </div>`;
}

function detailChart(e, d) {
  const market = state.detail.market;
  if (!state.loaded.series[market]) return '<div class="empty">차트를 불러오는 중…</div>';
  const s = seriesFor(market, e.code);
  if (!s) return '<div class="empty">이 종목의 주봉 시계열이 없습니다.</div>';
  const lv = levelsFor(market, e.code);
  const ranges = [[52, '1년'], [156, '3년'], [260, '5년'], [520, '10년']];
  const range = ranges.some(([v]) => v === state.detail.chartRange) ? state.detail.chartRange : 260;
  return `
    <div class="card">
      <div class="card-h">주봉 차트</div>
      <div class="card-b">
        <div class="seg chart-range" role="tablist" aria-label="차트 기간">
          ${ranges.map(([v, label]) => `<button data-chart-range="${v}" class="${range === v ? 'on' : ''}" role="tab" aria-selected="${range === v}">${label}</button>`).join('')}
        </div>
        ${priceChartSvg(s, { weeks: range, levels: lv })}
        <div class="note">시가는 10년 캐시에 없어 그리지 않습니다. 종가·주중 고저·이동평균을 표시합니다.
          ${lv ? '가까운 지지 2개·저항 2개를 선과 가격 라벨로 표시합니다.' : ''}
          기준일 ${esc(s.as_of || '—')}.</div>
      </div>
    </div>`;
}

function detailRelations(e, d) {
  const market = state.detail.market;
  const rec = relationsFor(market, e.code);
  if (!state.loaded.relations) return '<div class="empty">관계를 불러오는 중…</div>';
  if (!rec || !rec.peers || !rec.peers.length) {
    return '<div class="empty">상관 관계 데이터가 없습니다.</div>';
  }
  return `
    <div class="card">
      <div class="card-h">같이 움직이는 종목</div>
      <div class="card-b">
        <div class="peer-list">
          ${rec.peers.map((p) => `<button class="peer-row" data-open-etf="${esc(market)}:${esc(p.code)}">
            <span class="peer-id"><b class="peer-name">${esc(p.label)}</b><span class="peer-code">${esc(p.code)}</span></span>
            <span class="peer-tags"><span class="tag">${esc(p.category)}</span><span class="tag theme">${esc(p.theme)}</span></span>
            <span class="peer-corr">${num(p.corr, 3)}</span>
          </button>`).join('')}
        </div>
        <div class="note">최근 3년 일간 수익률의 피어슨 상관입니다. 상관은 인과가 아니며,
          시장 전체가 같이 움직이면 값이 높게 나옵니다. 겹치는 날짜 ${rec.peers[0] ? rec.peers[0].n : '—'}일 기준.</div>
      </div>
    </div>`;
}

function detailRecord(e, d) {
  const market = state.detail.market;
  const watched = isWatched(market, e.code);
  const held = isHeld(market, e.code);
  const pf = state.portfolio && state.portfolio.holdings && state.portfolio.holdings[market]
    && state.portfolio.holdings[market][e.code];
  return `
    <div class="card">
      <div class="card-h">내 기록</div>
      <div class="card-b">
        <div class="record-actions">
          <button class="chip ${watched ? 'on' : ''}" data-watch-toggle="${esc(market)}:${esc(e.code)}">${watched ? '★ 관심종목에서 빼기' : '☆ 관심종목에 추가'}</button>
          <button class="chip ${held ? 'on' : ''}" data-hold-toggle="${esc(market)}:${esc(e.code)}">${held ? '✓ 보유에서 빼기' : '+ 보유에 추가'}</button>
        </div>
        <div class="note">
          관심종목과 보유는 <b>이 브라우저(localStorage)</b>에만 저장됩니다.
          기기·브라우저를 바꾸면 따라오지 않으니 <b>더보기 → 데이터</b>에서 내보내기로 백업하세요.
          ${held && pf ? `<br>보유 추가일: ${esc(pf.addedAt || '—')}` : ''}
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-h">데이터 출처</div>
      <div class="card-b">
        <div class="source-row"><span>시세·지표</span><b>${esc(marketSource(market))}</b></div>
        <div class="source-row"><span>기준일</span><b>${esc(e.date || '—')}</b></div>
        <div class="source-row"><span>주봉 RSI 확정</span><b>${esc(e.rsi_weekly_date || '—')}</b></div>
        <div class="source-row"><span>닮은 과거</span><b>${state.analog ? esc(state.analog.generated_at || '') : '불러오는 중'}</b></div>
        <div class="source-row"><span>관계</span><b>${state.relations ? esc(state.relations.generated_at || '') : '불러오는 중'}</b></div>
      </div>
    </div>`;
}
