/* 검증 탭 렌더 — 백테스트·낙폭·점수·공포지수 */
function renderDepth() {
  const d = state.depth;
  const sum = $('depth-summary');
  if (!d) {
    sum.innerHTML =
      '<div class="empty">낙폭 분석 결과가 없습니다. scripts/backtest.py 를 실행해 data/depth.json 을 생성하세요.</div>';
    return;
  }

  const uf = d.unfiltered;
  const best = d.buckets.find((b) => b.sweet_spot);

  sum.innerHTML = `
    <div class="guide">
      <p>기존 매수 신호(<code>저점+10% 이내 AND RSI ≤ ${d.rules.rsi_max}</code>) 안에서,
      52주 고점 대비 낙폭에 따라 <b>${d.hold_days}일 후</b> 성과가 어떻게 달라지는지 나눈 것입니다.</p>
      <p>전체 신호 <b>${uf.n.toLocaleString()}건</b>의 평균은 <b>${pct(uf.avg_pct, 2)}</b>,
      승률 ${uf.win_pct}%, 알파 ${pct(uf.alpha_pct, 2)} 입니다.
      낙폭이 깊어질수록 대체로 좋아지지만 <b>단조 증가가 아니라 봉우리</b>입니다.</p>
      ${
        best
          ? `<div class="warnp"><b>${best.label} 구간이 가장 좋았습니다</b> —
             평균 ${pct(best.avg_pct, 2)}, 승률 ${best.win_pct}%, 알파 ${pct(best.alpha_pct, 2)}.
             단, 표본이 <b>${best.n}행</b>뿐입니다. 연도별로는 크게 흔들리므로 아래 표를 반드시 보세요.</div>`
          : ''
      }
    </div>`;

  // 버킷별 상세
  $('depth-table').innerHTML = `
    <thead><tr><th>구간</th><th>n</th><th>평균</th><th>중앙</th><th>승률</th><th>알파</th>
    <th>전반</th><th>후반</th><th>종목집중</th></tr></thead>
    <tbody>${d.buckets
      .map((b) => {
        const cls = b.sweet_spot ? 'sweet' : b.label === DEPTH_CRASH ? 'crashrow' : '';
        const half = b.half || {};
        const conc = b.concentration || {};
        return `<tr class="${cls}">
        <td class="c">${esc(b.label)}</td>
        <td>${b.n.toLocaleString()}</td>
        <td class="${cls2(b.avg_pct)}">${pct(b.avg_pct, 2)}</td>
        <td class="${cls2(b.median_pct)}">${pct(b.median_pct, 2)}</td>
        <td>${b.win_pct}%</td>
        <td class="${cls2(b.alpha_pct)}">${pct(b.alpha_pct, 2)}</td>
        <td class="${cls2(half.early_alpha_pct)}">${pct(half.early_alpha_pct, 2)}</td>
        <td class="${cls2(half.late_alpha_pct)}">${pct(half.late_alpha_pct, 2)}</td>
        <td class="mute">${conc.unique_tickers}종목 / 상위5 ${conc.top5_share_pct}%</td>
      </tr>`;
      })
      .join('')}</tbody>`;

  // 연도별 매트릭스
  const years = [...new Set(d.buckets.flatMap((b) => b.yearly.map((y) => y.year)))].sort();
  $('depth-yearly').innerHTML = `
    <thead><tr><th>구간</th>${years.map((y) => `<th>${y.slice(2)}</th>`).join('')}</tr></thead>
    <tbody>${d.buckets
      .map((b) => {
        const byYear = Object.fromEntries(b.yearly.map((y) => [y.year, y]));
        return `<tr class="${b.sweet_spot ? 'sweet' : ''}">
        <td class="c">${esc(b.label)}</td>
        ${years
          .map((y) => {
            const rec = byYear[y];
            if (!rec) return '<td class="none">—</td>';
            const thin = rec.n < 30 ? ' thin' : '';
            return `<td class="${rec.alpha_pct >= 0 ? 'pos' : 'neg'}${thin}">${rec.alpha_pct > 0 ? '+' : ''}${rec.alpha_pct}</td>`;
          })
          .join('')}
      </tr>`;
      })
      .join('')}</tbody>`;

  $('depth-yearly-note').innerHTML =
    '알파(%). 연도별 표본이 30건 미만인 칸은 흐리게 표시했습니다. ' +
    `분할 기준 ${d.split_pivot} (전체 신호 구간의 캘린더 중위). ` +
    '<b>전반과 후반 알파의 부호가 다르면 표본 편향을 의심해야 합니다.</b> ' +
    '표본을 지우지 않고 전부 공개합니다.';

  // 상한선 필터
  $('depth-caps').innerHTML = `
    <thead><tr><th>낙폭 상한</th><th>n</th><th>평균</th><th>중앙</th><th>승률</th><th>알파</th></tr></thead>
    <tbody>
      <tr><td class="c">제한 없음</td><td>${uf.n.toLocaleString()}</td>
        <td class="${cls2(uf.avg_pct)}">${pct(uf.avg_pct, 2)}</td>
        <td class="${cls2(uf.median_pct)}">${pct(uf.median_pct, 2)}</td>
        <td>${uf.win_pct}%</td>
        <td class="${cls2(uf.alpha_pct)}">${pct(uf.alpha_pct, 2)}</td></tr>
      ${d.cap_filters
        .map(
          (c) => `<tr><td class="c">${c.cap}% 이내</td><td>${c.n.toLocaleString()}</td>
        <td class="${cls2(c.avg_pct)}">${pct(c.avg_pct, 2)}</td>
        <td class="${cls2(c.median_pct)}">${pct(c.median_pct, 2)}</td>
        <td>${c.win_pct}%</td>
        <td class="${cls2(c.alpha_pct)}">${pct(c.alpha_pct, 2)}</td></tr>`
        )
        .join('')}
    </tbody>`;

  // 순위축
  $('depth-rank').innerHTML = `
    <thead><tr><th>방식</th><th>n</th><th>평균</th><th>중앙</th><th>승률</th><th>알파</th></tr></thead>
    <tbody>${d.rank_axis
      .map(
        (r) => `<tr>
      <td class="c">낙폭순 상위 ${r.n_top}개</td><td>${r.depth_sorted.n.toLocaleString()}</td>
      <td class="${cls2(r.depth_sorted.avg_pct)}">${pct(r.depth_sorted.avg_pct, 2)}</td>
      <td class="${cls2(r.depth_sorted.median_pct)}">${pct(r.depth_sorted.median_pct, 2)}</td>
      <td>${r.depth_sorted.win_pct}%</td>
      <td class="${cls2(r.depth_sorted.alpha_pct)}">${pct(r.depth_sorted.alpha_pct, 2)}</td></tr>
      <tr><td class="c mute">└ 무작위 ${r.n_top}개 (대조군)</td><td>${r.random.n.toLocaleString()}</td>
      <td class="${cls2(r.random.avg_pct)}">${pct(r.random.avg_pct, 2)}</td>
      <td class="${cls2(r.random.median_pct)}">${pct(r.random.median_pct, 2)}</td>
      <td>${r.random.win_pct}%</td>
      <td class="${cls2(r.random.alpha_pct)}">${pct(r.random.alpha_pct, 2)}</td></tr>`
      )
      .join('')}</tbody>`;

  // 한계
  const notes = (d.caveats || []).map((c) => `<li>${esc(c)}</li>`).join('');
  $('depth-notes').innerHTML = `
    <div class="guide">
      <p>낙폭 축은 <b>매수 후보를 좁히는 데</b> 쓸 수 있습니다.
      하지만 순위 재배치에 쓰면 알파가 여전히 음수입니다 — 상승장을 따라가지 못하는
      근본 문제는 낙폭으로 고쳐지지 않습니다.</p>
      <ul>${notes}</ul>
      <div class="legend">
        <span><i class="lg-sweet"></i> 곡점 구간</span>
        <span><i class="lg-crash"></i> 폭락 구간 (밸류 트랩 위험)</span>
        <span><i class="lg-low"></i> 저수표 (n &lt; 500)</span>
      </div>
    </div>`;
}

function renderFearGreedVerify() {
  const fg = state.fearGreed;
  const body = $('fg-verify');
  const table = $('fg-table');
  if (!fg) {
    body.innerHTML = '<div class="empty">공포지수 분석 결과가 없습니다. scripts/backtest.py 를 실행해 data/feargreed.json 을 생성하세요.</div>';
    table.innerHTML = '';
    return;
  }
  const fgB = fg.fg_buckets || [];
  const vxB = fg.vix_buckets || [];
  const sweet = fgB.find((b) => b.label === 'extreme fear');
  const vSweet = vxB.find((b) => b.lo === 20);

  body.innerHTML = `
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
      <div class="warnp"><b>단, 공포지수는 매수 신호 판정에 쓰지 않는다.</b>
      지금 규칙(저점+10% · RSI≤50 · 국면)과 독립적인 참고 지표다.
      또 CNN 은 <b>252일(1년)치만</b> 제공하므로 10년 검증은
      VIX 52주 고점 대비 비율로 재구성했다. VIX 비율은 '변동성의 위치',
      Fear &amp; Greed 는 '심리지수' 라서 <b>서로 사실상 무관</b>하다
      (상관계수 +0.01).</div>
    </div>`;

  const rows = [];
  for (const b of fgB) {
    const g = fgGrade(b.label);
    rows.push(`<tr>
      <td class="c rg-${g}">${esc(b.label)}</td>
      <td class="mute">${esc(b.rating_ko || '')}</td>
      <td>${b.n}</td>
      <td>${num(b.avg_signals, 1)}개</td>
      <td class="${cls2(b.avg_21d_pct)}">${pct(b.avg_21d_pct, 2)}</td>
      <td>${b.win_pct}%</td>
    </tr>`);
  }
  for (const b of vxB) {
    rows.push(`<tr style="border-top:2px solid var(--line)">
      <td class="c mute">VIX ${esc(b.label)}</td>
      <td class="mute">10년 검증</td>
      <td>${b.n}</td>
      <td class="mute">—</td>
      <td class="${cls2(b.avg_21d_pct)}">${pct(b.avg_21d_pct, 2)}</td>
      <td>${b.win_pct}%</td>
    </tr>`);
  }
  // 한국 공포·탐욕 구간 (민간 계산 지수 — 공식 지수가 아니다)
  const kr = state.fearGreed?.kr;
  if (kr && kr.buckets) {
    for (const b of kr.buckets) {
      const g = fgGrade(b.label);
      rows.push(`<tr style="border-top:2px solid var(--line)">
        <td class="c rg-${g}">한국 ${esc(b.label_ko || b.label)}</td>
        <td class="mute">${esc(kr.source || '')}</td>
        <td>${b.n_days}</td>
        <td>${num(b.avg_signals, 1)}개</td>
        <td class="${cls2(b.avg_21d_kospi_pct)}">${pct(b.avg_21d_kospi_pct, 2)}</td>
        <td>${b.win_pct}%</td>
      </tr>`);
    }
  }
  table.innerHTML = `
    <thead><tr><th>구간</th><th>근거</th><th>일수</th><th>평균신호수</th>
    <th>21일 후</th><th>승률</th></tr></thead>
    <tbody>${rows.join('')}</tbody>`;
  const krNote = state.fearGreed?.kr;
  if (krNote) {
    table.insertAdjacentHTML('afterend',
      `<div class="fg-note">한국 행은 21거래일 후 <b>KOSPI</b> 수익률, 위의 미국/VIX 행은 <b>SPY</b> 수익률이다.
       한국 지수는 <b>공식 지수가 아니라 민간 서비스가 계산한 값</b>이라 서비스마다 값이 다르다.</div>`);
  }
}

function cls2(v) {
  if (v === null || v === undefined) return '';
  return v >= 0 ? 'pos' : 'neg';
}

/* ---------------- 검증 ---------------- */
/* ---------------- 검증 · 매수 점수 ---------------- */
function renderScoreVerify() {
  const sc = state.score;
  const sum = $('score-summary');
  const tbl = $('score-table');
  const fac = $('score-factors');
  const note = $('score-note');
  if (!sum || !tbl) return;
  if (!sc) {
    sum.innerHTML =
      '<div class="empty">점수 검증 결과가 없습니다. scripts/backtest.py 를 실행해 data/score.json 을 생성하세요.</div>';
    tbl.innerHTML = '';
    if (fac) fac.innerHTML = '';
    if (note) note.innerHTML = '';
    return;
  }

  const def = sc.score_def || {};
  const mono = sc.monotonic || {};
  const yw = sc.year_wins || {};
  const ov = sc.overall || {};

  sum.innerHTML = `
    <div class="guide">
      <p><b>점수 = 낙폭 점수(0~${maxDepthPoints(def)}) + RSI 점수(0~${maxRsiPoints(def)})</b>.
      매수 신호끼리의 <b>상대 순위</b>이며 미래 수익 예측이 아닙니다.</p>
      <ul>
        <li>기준은 손으로 정하지 않았습니다. 10년 신호 ${(ov.n || 0).toLocaleString()}건을
          <b>신호 날짜의 캘린더 중위</b>로 전/후반 분할해 전반에서 구간·가중치를 도출하고
          후반에서 검증했습니다 (<code>scripts/score_search.py</code>).</li>
        <li>점수 축 단조: <b>${mono.score_axis ? '✓ 유지' : '✗ 역전 있음'}</b>
          ${(mono.inversions || []).length ? `— 역전 ${mono.inversions.length}건` : ''}</li>
        <li>연도별 상위 &gt; 하위: <b>${yw.top_better_years}/${yw.measured_years}년</b></li>
        <li>63거래일 보유 기준 · 표본 ${(ov.n || 0).toLocaleString()}건 ·
          전체 알파 ${pct(ov.alpha_pct)} · 승률 ${num(ov.win_pct, 1)}%</li>
      </ul>
    </div>`;

  // 점수 그룹 표
  const rows = (sc.groups || []).map((g) => {
    const inv = (mono.inversions || []).some((x) => x.higher_score === g.score);
    return `<tr>
      <td><b>${g.score}</b>점</td>
      <td>${g.n.toLocaleString()}</td>
      <td>${pct(g.avg_pct)}</td>
      <td>${pct(g.median_pct)}</td>
      <td class="${g.win_pct >= 50 ? 'pos' : 'neg'}">${num(g.win_pct, 1)}%</td>
      <td class="${cls(g.alpha_pct)}"><b>${pct(g.alpha_pct)}</b></td>
      <td class="${cls(g.alpha_first_half)}">${pct(g.alpha_first_half)}</td>
      <td class="${cls(g.alpha_second_half)}">${pct(g.alpha_second_half)}</td>
      <td class="mute">${g.low_sample ? '저수표' : ''}${inv ? ' 역전' : ''}</td>
    </tr>`;
  });
  tbl.innerHTML = `<thead><tr>
      <th>점수</th><th>n</th><th>평균</th><th>중앙</th><th>승률</th>
      <th>알파</th><th>전반 알파</th><th>후반 알파</th><th></th>
    </tr></thead><tbody>${rows.join('')}</tbody>`;

  // 요소별 구간
  const depthRows = ((sc.factor_buckets || {}).depth || []).map((b) => `<tr>
      <td>${esc(b.label)}</td><td><b>${b.points}</b></td><td>${b.n.toLocaleString()}</td>
      <td class="${cls(b.alpha_pct)}">${pct(b.alpha_pct)}</td>
      <td class="${cls(b.alpha_first_half)}">${pct(b.alpha_first_half)}</td>
      <td class="${cls(b.alpha_second_half)}">${pct(b.alpha_second_half)}</td>
      <td class="mute">${b.low_sample ? '저수표' : ''}</td>
    </tr>`);
  const rsiRows = ((sc.factor_buckets || {}).rsi || []).map((b) => `<tr>
      <td>RSI ${esc(b.label)}</td><td><b>${b.points}</b></td><td>${b.n.toLocaleString()}</td>
      <td class="${cls(b.alpha_pct)}">${pct(b.alpha_pct)}</td>
      <td class="${cls(b.alpha_first_half)}">${pct(b.alpha_first_half)}</td>
      <td class="${cls(b.alpha_second_half)}">${pct(b.alpha_second_half)}</td>
      <td></td>
    </tr>`);
  if (fac) {
    fac.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>구간</th><th>점수</th><th>n</th><th>알파</th>
          <th>전반</th><th>후반</th><th></th></tr></thead>
        <tbody>${depthRows.join('')}${rsiRows.join('')}</tbody>
      </table></div>`;
  }

  if (note) {
    note.innerHTML = `
      점수 기준 후보 8개를 비교해 <b>낙폭+RSI</b>를 골랐습니다 (전/후반 IC 0.158 → 0.164).
      저점 근접도·이력은 전/후반 구간 순서가 뒤집혀 <b>탈락</b>했습니다.
      200일선·3개월·1년은 단독으로는 안정적이었지만 조합에서 상위 그룹 성과가 약했습니다.<br>
      ※ 63일 창이 겹쳐 통계적 유의성은 과장됩니다 · 생존 편향 있음 · 거래비용·세금 미반영.
      점수는 <b>상대 순위</b>이며 수익 예측이 아닙니다.`;
  }
}

const maxDepthPoints = (def) =>
  Math.max(0, ...(def.depth || []).map((d) => Number(d.points) || 0));
const maxRsiPoints = (def) =>
  Math.max(0, ...(def.rsi || []).map((d) => Number(d.points) || 0));

function renderVerify() {
  renderScoreVerify();
  const bt = state.backtest;
  const sum = $('bt-summary');
  if (!bt) {
    sum.innerHTML =
      '<div class="empty">백테스트 결과가 없습니다. scripts/backtest.py 를 실행해 data/backtest.json 을 생성하세요.</div>';
    return;
  }

  const v = bt.variants;
  const plain = v.rsi60_plain;
  const bear = v.rsi60_plain_bear;
  const strictBear = v.rsi70_plain_bear;
  const ctrl = bt.random_control || {};

  sum.innerHTML = `
    <div class="guide">
      <p>미국 ETF <b>${bt.universe_size}종목</b>, ${bt.rules.bear_rule}, 2016-10 ~ 2026-10 (10년 일봉).
      매수 조건은 <code>52주 저점 +10% 이내 AND RSI ≤ ${bt.rules.rsi_max}</code> 입니다.</p>
      <div class="warnp">
        결론부터: 이 규칙은 <b>지수를 이기지 못했습니다</b>.
        무작위 진입보다 확실히 나쁘지는 않지만, SPY 를 사서 가만히 있는 것보다
        수익이 낮고 낙폭은 비슷했습니다. 강점은 <b>약세 국면에만 쓸 때</b> 드러납니다.
      </div>
      <h4>무작위 대조군 (같은 날짜 구간에서 랜덤 진입)</h4>
      <ul>
        <li>신호 진입: 평균 <b>+${plain.trade_stats.avg_pct}%</b>, 승률 ${plain.trade_stats.win_pct}%</li>
        <li>무작위 진입: 평균 <b>${ctrl.avg_pct}%</b>, 승률 ${ctrl.win_pct}%</li>
      </ul>
      <p class="em">규칙 자체는 작동합니다. 다만 그 효과는 "지수를 대체"하는 수준이 아니라
      "약세 국면에서 손실 폭을 줄이는" 수준입니다.</p>
    </div>`;

  const rows = [
    ['원조건만 · RSI&gt;60 익절', plain],
    ['원조건만 · RSI&gt;70 익절', v.rsi70_plain],
    ['약세 필터 · RSI&gt;60 익절', bear],
    ['약세 필터 · RSI&gt;70 익절', strictBear],
  ];
  $('bt-table').innerHTML = `
    <thead><tr><th>구성</th><th>거래</th><th>평균</th><th>승률</th><th>알파</th>
    <th>포트폴리오</th><th>연평균</th><th>MDD</th><th>SPY</th><th>투자비중</th></tr></thead>
    <tbody>${rows
      .map(([label, o]) => {
        const s = o.trade_stats;
        const p = o.portfolio;
        return `<tr>
        <td class="c">${label}</td>
        <td>${s.n}</td>
        <td class="${cls(s.avg_pct)}">${pct(s.avg_pct, 2)}</td>
        <td>${s.win_pct}%</td>
        <td class="${cls(s.alpha_avg_pct)}">${pct(s.alpha_avg_pct, 2)}</td>
        <td>${num(p.final, 2)}배</td>
        <td class="${cls(p.cagr_pct)}">${pct(p.cagr_pct, 2)}</td>
        <td class="neg">${pct(p.max_dd_pct, 1)}</td>
        <td class="mute">연${pct(p.bench_cagr_pct, 1)} / MDD${pct(p.bench_max_dd_pct, 1)}</td>
        <td class="mute">${p.invested_pct}%</td>
      </tr>`;
      })
      .join('')}</tbody>`;

  // ── 주봉 vs 일봉 비교 ──
  const dv = bt.daily_variants;
  if (dv) {
    $('tf-compare').innerHTML = `
      <div class="guide">
        <p>RSI 기준을 <b>일봉 → 주봉</b> 으로 바꿨을 때의 차이입니다.
        주봉은 "그 주가 끝나야" 확정되므로 <b>평일 중에는 값이 안 바뀝니다</b>.
        신호가 사라졌다가 다시 뜨는 일이 일봉보다 5배 적습니다.</p>
        <ul>
          <li>판정 안정성 — 일봉 10.95% → 주봉 <b>2.18%</b> (뒤집힘 비율)</li>
          <li>약세 국면 알파 — 일봉 ${pct(dv.rsi60_plain_bear.trade_stats.alpha_avg_pct, 2)} → 주봉 <b>${pct(bear.trade_stats.alpha_avg_pct, 2)}</b></li>
        </ul>
        <div class="warnp"><b>약세 필터 기준 연평균은 거의 같다</b>
        (${pct(dv.rsi60_plain_bear.portfolio.cagr_pct, 2)} → ${pct(bear.portfolio.cagr_pct, 2)}).
        대신 <b>알파가 확실히 낫다</b>
        (${pct(dv.rsi60_plain_bear.trade_stats.alpha_avg_pct, 2)} → ${pct(bear.trade_stats.alpha_avg_pct, 2)}).
        국면 필터 없이 쓰면 주봉이 손해다
        (연 ${pct(dv.rsi60_plain.portfolio.cagr_pct, 2)} → ${pct(plain.portfolio.cagr_pct, 2)}).
        주봉은 "느린" 탓이다 — 약세장 초반엔 아직 과열이라 신호가 안 나온다.</div>
      </div>`;

    const tfRows = [
      ['원조건만 · RSI&gt;60 익절', 'rsi60_plain', false],
      ['약세 필터 · RSI&gt;60 익절', 'rsi60_plain_bear', true],
      ['약세 필터 · RSI&gt;70 익절', 'rsi70_plain_bear', true],
    ];
    $('tf-table').innerHTML = `
      <thead><tr><th>구성</th><th>기준</th><th>거래</th><th>평균</th><th>승률</th><th>알파</th>
      <th>연평균</th><th>MDD</th><th>투자비중</th></tr></thead>
      <tbody>${tfRows
        .map(([label, key]) => {
          const w = bt.variants[key];
          const d = dv[key];
          const row = (o, tfName) => {
            const s = o.trade_stats, p = o.portfolio;
            return `<tr>
            <td class="c">${label}</td>
            <td class="mute">${tfName}</td>
            <td>${s.n}</td>
            <td class="${cls2(s.avg_pct)}">${pct(s.avg_pct, 2)}</td>
            <td>${s.win_pct}%</td>
            <td class="${cls2(s.alpha_avg_pct)}">${pct(s.alpha_avg_pct, 2)}</td>
            <td class="${cls2(p.cagr_pct)}">${pct(p.cagr_pct, 2)}</td>
            <td class="neg">${pct(p.max_dd_pct, 1)}</td>
            <td class="mute">${p.invested_pct}%</td>
          </tr>`;
          };
          return row(d, '일봉') + row(w, '주봉(현행)');
        })
        .join('')}</tbody>`;
  } else {
    $('tf-compare').innerHTML = '';
    $('tf-table').innerHTML = '';
  }

  // ── 국면 판정 방식 비교 ──
  const rv = bt.ret12_variants;
  if (rv) {
    $('rg-compare').innerHTML = `
      <div class="guide">
        <p>국면을 <b>1년 수익률 부호</b>로 판정하면 오류가 난다.
        한국 KODEX 200 이 1년 +81.8% 여서 "상승 국면" 으로 표시됐는데,
        실제로는 52주 고점 대비 -42.6%, 200일선 아래였다.
        1년 수익률은 <b>추세가 아니라 '과거 대비'</b> 다.</p>
        <p><b>Lunde-Timmermann 20% 규칙</b>은 직전 고점에서 20% 빠지면 하락장,
        직전 저점에서 20% 오르면 상승장으로 판정한다. 상태가 유지되므로
        10년 동안 국면 전환이 <b>22회 → 6회</b>로 줄었다.</p>
        <div class="warnp">단점도 있다. LT 규칙은 2022-2023 하락장을 243일짜리
        하나로 묶어, "지수가 아직 덜 빠진 때" 진입하는 비율이 낮아진다.
        그래서 <b>연평균과 알파는 1년 방식이 낫고, 승률·평균수익·최대낙폭은 LT 가 낫다.</b>
        어느 쪽도 지수를 이기지는 못한다.</div>
      </div>`;

    const rgRows = [
      ['원조건만 · RSI&gt;60 익절', 'rsi60_plain'],
      ['약세 필터 · RSI&gt;60 익절', 'rsi60_plain_bear'],
      ['약세 필터 · RSI&gt;70 익절', 'rsi70_plain_bear'],
    ];
    $('rg-table').innerHTML = `
      <thead><tr><th>구성</th><th>국면 기준</th><th>거래</th><th>평균</th><th>승률</th>
      <th>알파</th><th>연평균</th><th>MDD</th><th>투자비중</th></tr></thead>
      <tbody>${rgRows
        .map(([label, key]) => {
          const l = bt.variants[key];
          const r = rv[key];
          const row = (o, tfName) => {
            const s = o.trade_stats, p = o.portfolio;
            return `<tr>
            <td class="c">${label}</td>
            <td class="mute">${tfName}</td>
            <td>${s.n}</td>
            <td class="${cls2(s.avg_pct)}">${pct(s.avg_pct, 2)}</td>
            <td>${s.win_pct}%</td>
            <td class="${cls2(s.alpha_avg_pct)}">${pct(s.alpha_avg_pct, 2)}</td>
            <td class="${cls2(p.cagr_pct)}">${pct(p.cagr_pct, 2)}</td>
            <td class="neg">${pct(p.max_dd_pct, 1)}</td>
            <td class="mute">${p.invested_pct}%</td>
          </tr>`;
          };
          return row(r, '1년수익률') + row(l, 'LT 20% (현행)');
        })
        .join('')}</tbody>`;
  } else {
    $('rg-compare').innerHTML = '';
    $('rg-table').innerHTML = '';
  }

  // ── 공포지수 ↔ 매수 신호 관계 ──
  renderFearGreedVerify();

  const reasonRows = bear.trade_stats.reasons || {};
  $('bt-reasons').innerHTML = `
    <thead><tr><th>청산 사유</th><th>거래</th><th>평균</th><th>승률</th></tr></thead>
    <tbody>${Object.entries(reasonRows)
      .map(
        ([k, s]) =>
          `<tr><td class="c">${esc(k)}</td><td>${s.n}</td><td class="${cls(s.avg_pct)}">${pct(s.avg_pct, 2)}</td><td>${s.win_pct}%</td></tr>`
      )
      .join('')}</tbody>`;

  renderDepth();

  $('bt-notes').innerHTML = `
    <div class="guide">
      <h4>알파란 무엇인가</h4>
      <p>거래 수익률에서 <b>같은 기간 지수 수익률을 뺀 값</b>입니다.
      알파가 0 이라는 건 "지수보다 나았다"는 뜻이 아니라
      "지수를 못 이겼다"는 뜻입니다. 이 전략의 알파는 거의 0 입니다.</p>

      <h4>약세 필터의 대가</h4>
      <p>약세 국면에만 매수하면 투자 비중이 <b>${bear.portfolio.invested_pct}%</b> 로 떨어집니다.
      나머지 시간은 현금입니다. 그래서 연평균 수익은 지수에 못 미치지만
      최대 낙폭은 ${pct(bear.portfolio.max_dd_pct, 1)} 로 ${pct(bear.portfolio.bench_max_dd_pct, 1)} 보다
      ${Math.abs(bear.portfolio.bench_max_dd_pct - bear.portfolio.max_dd_pct).toFixed(1)}%p 나옵니다.</p>

      <h4>왜 이런 결과가 나오는가</h4>
      <ul>
        <li>52주 저점 근처 + RSI 50 이하라는 조건은 <b>약세장 끝부분</b>에 주로 성립합니다.
        그때 지수가 이미 많이 떨어졌으니, 지수보다 많이 오르기는 어렵습니다.</li>
        <li>반대로 지수가 오른 국면에서는 이 조건을 만족하는 종목이 거의 없습니다.
        그래서 그 구간의 상승을 따라가지를 못합니다.</li>
        <li>즉 이 규칙은 <b>상승을 따라가는 규칙이 아니라 낙폭을 줄이는 규칙</b>입니다.</li>
      </ul>

      <h4>이 백테스트가 못 하는 것</h4>
      <ul>
        <li><b>생존 편향</b> — 지금 살아있는 ETF 만으로 과거를 돌립니다.
        상장폐지된 3X·인버스 ETF 의 과거가 빠집니다.</li>
        <li><b>거래비용·세금</b> — 수수료와 배당세, 환율이 빠져 있습니다.
        특히 매번 거래하는 만큼 이 비용이 실제로는 큽니다.</li>
        <li><b>구간 겹침</b> — 3개월 구간이 주 단위로 겹쳐 통계적 유의성이 과장됩니다.</li>
        <li><b>앞으로의 미래</b> — 과거 규칙이 앞으로도 작동한다는 보장이 없습니다.</li>
      </ul>
    </div>`;
}

/* ---------------- 설명서 ---------------- */

