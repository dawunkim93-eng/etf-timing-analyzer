/* 전체 목록 렌더 — 필터·검색·정렬 */
function renderAll(etfs) {
  const catSel = $('f-cat');
  if (catSel.options.length <= 1) {
    const cats = [...new Set(etfs.map((e) => e.category))].sort();
    for (const c of cats) {
      const o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      catSel.appendChild(o);
    }
  }
  // 카테고리 셀렉트 — 테마도 선택할 수 있게 한다
  const catSel2 = $('f-cat');
  if (catSel2 && catSel2.dataset.themed === '1') {
    catSel2.innerHTML = '<option value="">전체 카테고리</option>';
  }
  // 낙폭 버킷 셀렉트 — 시장이 바뀌면 개수가 달라지니 매번 다시 만든다
  for (const sel of [$('f-depth'), $('f-depth-all')]) {
    if (!sel) continue;
    const prev = sel.value;
    sel.innerHTML = '';
    const first = document.createElement('option');
    first.value = '';
    first.textContent = sel.id === 'f-depth' ? '낙폭 전체 보기' : '낙폭 전체';
    sel.appendChild(first);
    for (const label of DEPTH_ORDER) {
      const count = etfs.filter((e) => e.signal?.depth_label === label).length;
      if (!count) continue;
      const o = document.createElement('option');
      o.value = label;
      o.textContent = `고점 대비 ${label} (${count})`;
      sel.appendChild(o);
    }
    // 시장 전환 전 선택을 되돌린다 (그 버킷이 없으면 해제)
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    else if (prev) {
      state.filters.depth = '';
      state.filters.depthAll = '';
    }
  }

  const f = state.filters;
  // B 방식 — 테마 필터를 고르면 검색어는 무시한다.
  // 서로 다른 축을 동시에 좁히면 결과가 0건이 되어 답답하다.
  const q = f.theme ? '' : normalizeQuery(f.search);
  const hit = (e) =>
    !q ||
    normalizeQuery(e.code).includes(q) ||
    normalizeQuery(e.label || e.name).includes(q) ||   // 한국어 라벨
    normalizeQuery(e.name).includes(q) ||              // 영문 실명칭
    normalizeQuery(e.official_name || '').includes(q) ||
    normalizeQuery(e.theme).includes(q) ||
    normalizeQuery(e.category).includes(q);
  let rows = etfs.filter((e) => {
    if (!hit(e)) return false;
    if (f.theme && e.theme !== f.theme) return false;
    if (f.cat && e.category !== f.cat) return false;
    if (f.state === 'regime' && !e.signal.regime_pass) return false;
    if (f.state === 'raw' && !e.signal.raw_pass) return false;
    if (f.state === 'none' && e.signal.raw_pass) return false;
    if (f.depthAll && e.signal?.depth_label !== f.depthAll) return false;
    return true;
  });

  const key = {
    // 그룹 1·2 (신호 충족) → 저점 근접순 (막 반등한 종목이 진입 대상)
    // 그룹 3 (미충족)     → 조건 부족분 순 (조건에 가까운 것부터)
    signal: (e) => {
      const grp = e.signal.regime_pass ? 0 : e.signal.raw_pass ? 1 : 2;
      const sub = grp === 2 ? signalDeficit(e) : (e.from_low_pct ?? 999);
      return grp * 1000 + sub;
    },
    low: (e) => e.from_low_pct ?? 999,
    rsi: (e) => e.rsi ?? 999,
    low52: (e) => -(e.from_low_pct ?? -999),
    ret12: (e) => -(e.ret_12m ?? -999),
    ma200: (e) => -(e.ma200_dist_pct ?? -999),
    depth: (e) => e.from_high_pct ?? 999,
    depth_shallow: (e) => -(e.from_high_pct ?? -999),
  }[f.sort];
  rows = rows.slice().sort((a, b) => key(a) - key(b));

  $('all-count').textContent = q
    ? `${rows.length} / ${etfs.length}종목`
    : `${rows.length}종목`;
  const empty = $('search-empty');
  if (empty) {
    empty.style.display = rows.length ? 'none' : '';
  }
  // 시장별 클래스를 붙여 고정 열 폭을 분기한다 (CSS 에서 mkt-us / mkt-kr)
  $('all-table').className = `mkt-${state.market}`;
  $('all-table').innerHTML = `
    <thead><tr>
      <th>종목</th><th>카테고리</th><th>현재가</th><th>저점대비</th><th>RSI(14주)</th>
      <th>고점대비</th><th>200일선</th><th>1년</th><th>이력</th><th>상태</th><th>보유</th>
    </tr></thead>
    <tbody>${rows
      .map(
        (e) => `<tr class="etf-row" data-open-etf="${esc(state.market)}:${esc(e.code)}">
      <td title="${esc(e.official_name || e.label || e.name)}"><span class="c">${esc(e.code)}</span> <span class="mute">${esc(e.label || e.name)}</span></td>
      <td class="mute">${esc(e.category)}</td>
      <td>${fmtPrice(e.price, state.data.currency_label)}</td>
      <td class="${e.from_low_pct <= 10 ? 'pos' : ''}">${pct(e.from_low_pct)}</td>
      <td class="${e.rsi <= 50 ? 'pos' : ''}" title="일봉 RSI ${num(e.rsi_daily, 1)} (참고)">${num(e.rsi, 1)}</td>
      <td class="${e.from_high_pct <= -30 ? 'pos' : ''}">${pct(e.from_high_pct)}</td>
      <td class="${cls(e.ma200_dist_pct)}">${pct(e.ma200_dist_pct)}</td>
      <td class="${cls(e.ret_12m)}">${pct(e.ret_12m)}</td>
      <td class="mute">${e.history_weeks}주</td>
      <td>${
        e.signal.regime_pass
          ? '<span class="pill p">★약세</span>'
          : e.signal.raw_pass
            ? '<span class="pill r">원조건</span>'
            : '<span class="pill n">—</span>'
      }</td>
      <td><button class="pf-add${isHeld(state.market, e.code) ? ' on' : ''}"
        data-hold-code="${esc(e.code)}" data-hold-mkt="${esc(state.market)}"
        aria-pressed="${isHeld(state.market, e.code)}">${
          isHeld(state.market, e.code) ? '✓ 보유' : '+ 보유'
        }</button></td>
    </tr>`
      )
      .join('')}</tbody>`;
}

/* ---------------- 검증 · 낙폭 ---------------- */

