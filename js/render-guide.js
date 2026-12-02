/* 설명서 렌더 */
function renderGuide() {
  const d = state.data;
  if (!d) return;
  const r = d.rules || {};

  $('g-buy').innerHTML = `
    <div class="guide">
      <h4>조건 1 — 52주 최저가 대비 ${r.low_from_52w}% 이내</h4>
      <p>현재가가 최근 252거래일의 <span class="em">최저가</span>에서
      ${r.low_from_52w}% 넘게 올랐지 않았다는 뜻입니다.popularity가 식은 지점입니다.</p>
      <h4>조건 2 — 주봉 RSI(14) ${r.rsi_max} 이하</h4>
      <p>과열되지 않았다는 뜻입니다. RSI 50 을 넘으면 이미 반등이 진행된 상태로 봅니다.</p>
      <p><b>주봉(14주 Wilder)</b> 을 씁니다. 일봉이 아니라.
      <b>주봉은 그 주가 끝나야 확정</b>되므로 평일 중에는 값이 안 바뀝니다 —
      금요일 종가 뒤 다음 주부터 새 값이 적용됩니다. 화면에는
      "기준일"로 표시합니다.</p>
      <p>주봉을 쓴 이유는 <b>안 흔들리기</b> 때문입니다. 'RSI 50 이하' 판정이
      일봉은 11일에 1번(10.95%) 뒤집히는데 주봉은 2.18% 다.
      하루 만에 신호가 사라졌다가 다시 뜨는 일이 줄어듭니다.</p>
      <p>대신 주봉은 <b>느립니다</b>. 약세장 초반에는 아직 과열이라 신호가 안 나오고
      바닥을 지나 반등이 확인된 뒤에야 잡힙니다. 그래서
      <b>포트폴리오 연평균이 떨어집니다</b> (약세 필터 기준
      ${state.backtest?.daily_variants?.rsi60_plain_bear?.portfolio?.cagr_pct ?? '—'}% →
      ${state.backtest?.variants?.rsi60_plain_bear?.portfolio?.cagr_pct ?? '—'}%).
      지수를 이기겠다는 게 아니라, <b>덜 흔들리고 손실은 더 작게</b> 만드는 선택입니다.</p>
      <h4>두 조건을 같이 쓰는 이유</h4>
      <p>저점 근접만 보면 <b>계속 떨어지는 중</b>인 종목도 잡힙니다. RSI 조건이 그걸 걸러냅니다.
      둘을 같이 쓰면 <span class="em">바닥을 확인한 반등 후보</span>만 남습니다.</p>
      <div class="warnp">조건 통과만으로 사라는 뜻은 아닙니다. 백테스트에서 이 조건은
      지수를 이기지 못했습니다. "사람들이 떠난 지점이 어디인가"를 찾는 도구로 쓰세요.</div>
      <h4>추적하는 ETF</h4>
      <p>현재 시장 <b>${d.etfs.length}</b>종목을 추적한다
      (미국 70 · 한국 50).
      섹터는 전부 덮고, 테마는 AUM 상위 600종목을 전수 조사해 빠진 테마를 메웠다
      (사이버보안·AI·원자력·로봇·인프라·전력인프라·우주·게임·배터리 등).</p>
      <p>레버리지·인버스 ETF 는 제외했다. 52주 저점 규칙이 의미가 없어진다
      (매일 2배로 움직여 52주 저점이 계속 갱신된다).</p>
    </div>`;

  $('g-sell').innerHTML = `
    <div class="guide">
      <h4>익절 — RSI 기준선 초과</h4>
      <p>보유 중 RSI 가 <span class="em">60</span> 또는 <span class="em">70</span> 을 넘으면
      과열로 판단해 익절 신호를 냅니다. 백테스트에서 RSI 익절로 청산한 거래는
      평균 수익이 가장 높고 승률도 높았습니다.</p>
      <h4>손절 — 진입가 대비 고정폭</h4>
      <p>기본 <span class="em">-15%</span>. 백테스트에서 -12% ~ -20% 구간은 결과 차이가
      크지 않았습니다. 손절이 없으면 익절을 기다리는 동안 손실이 커집니다.</p>
      <h4>보유 기간 상한</h4>
      <p>${d.rules?.max_hold ?? 63}거래일이 지나도 익절·손절이 없으면 정리합니다.
      백테스트에서 "만료"로 끝난 거래는 평균 수익이 음수였습니다.</p>
    </div>`;

  // 낙폭 설명
  const dep = state.depth;
  const sweet = dep?.buckets?.find((x) => x.sweet_spot);
  $('g-depth').innerHTML = `
    <div class="guide">
      <h4>52주 고점 대비 얼마나 떨어져 있는가</h4>
      <p>현재가가 최근 252거래일의 <span class="em">고점</span>에서 얼마나 내려와 있는지를
      낙폭이라고 합니다. 낙폭이 크면 "많이 빠졌다", 작으면 "거의 고점"이라는 뜻입니다.</p>
      <h4>왜 정보 축으로 쓰나</h4>
      <p>10년 백테스트에서 낙폭이 클수록 63일 후 성과가 대체로 좋았습니다.
      ${
        sweet
          ? `<br>특히 <span class="em">${esc(sweet.label)}</span> 구간이 가장 좋았지만
             (평균 ${pct(sweet.avg_pct, 2)}, 승률 ${sweet.win_pct}%, 알파 ${pct(sweet.alpha_pct, 2)}),
             표본이 ${sweet.n}행뿐이라 확정된 사실은 아닙니다.`
          : ''
      }</p>
      <h4>단조 증가가 아니다</h4>
      <p>40% 넘게 떨어진 구간은 오히려 성과가 나빠집니다. 구조적으로 망한 ETF 다수가
      거기 들어갑니다. <span class="em">많이 떨어졌다고 좋은 매수처는 아닙니다.</span></p>
      <h4>RSI 와 겹친다</h4>
      <p>낙폭만 조건을 걸어도 그 안의 RSI 중앙값이 59.8 에서 42.9 로 내려갑니다.
      즉 낙폭과 RSI 는 같은 방향을 보고 있고, <b>낙폭이 RSI 가 이미 잡은 것을 다시 잡는</b>
      성격입니다. 그래서 매수 조건에 추가하지 않고 정보로만 씁니다.</p>
      <h4>배지 색</h4>
      <ul>
        <li><span class="em">30~35%</span> — 곡점 구간 (초록)</li>
        <li><span class="em">40%+</span> — 폭락 구간 (주황, 밸류 트랩 주의)</li>
      </ul>
      <div class="warnp">매수 타이밍 탭의 "낙폭 필터"로 원하는 구간만 골라 볼 수 있습니다.
      다만 필터가 결과를 좋게 만드는 게 아니라, <b>높은 확신 구간만 골라 보는 도구</b>입니다.</div>
    </div>`;

  // 신규 상장 ETF 설명
  const std = d.etfs.filter((e) => e.history_level === 'standard').length;
  const newL = d.etfs.filter((e) => e.history_level === 'new').length;
  const ins = d.etfs.filter((e) => e.history_level === 'insufficient').length;
  $('g-new').innerHTML = `
    <div class="guide">
      <h4>이력에 따라 신호 등급이 달라진다</h4>
      <p>52주 저점 규칙은 <b>52주 이상 살아남은 ETF</b> 에서만 그대로 쓸 수 있다.
      상장한 지 얼마 안 된 ETF 는 52주 저점 자체가 없기 때문이다.
      그래서 이력을 세 단계로 나눈다.</p>
      <ul>
        <li><span class="em">표준</span> — 52주 이상. 52주 저점 규칙 그대로. 백테스트로 검증됨. (현재 ${std}종목)</li>
        <li><span class="em">신규</span> — 26~52주. 저점을 <b>가용 이력 전체</b> 로 계산한다.
        신호는 뜨지만 <b>백테스트로 검증되지 않았다</b> 고 화면에 표시한다. (현재 ${newL}종목)</li>
        <li><span class="em">관찰</span> — 26주 미만. <b>매수 신호로 승격하지 않는다.</b>
        지표만 보여준다. (현재 ${ins}종목)</li>
      </ul>
      <h4>왜 26주가 경계인가</h4>
      <p>가상 "상장 1년 ETF" 백테스트(과거 11개 시점, 미국 80종목)로 확인했다.
      상장을 1년 지났다고 가정하고 최근 1년치만 보고 신호를 낸 결과:</p>
      <ul>
        <li>상장 1년: 평균 <b>+9.80%</b>, 승률 <b>75.3%</b>, 알파 -0.01%</li>
        <li>상장 6주: 평균 <b>-3.37%</b>, 승률 <b>17.9%</b>, 알파 -3.85%</li>
      </ul>
      <p>즉 26주 이상이면 규칙이 그대로 작동하지만, 6개월 이내는 명백히 위험하다.
      주봉 RSI(14) 자체가 15주 최소 이력을 필요로 하므로 그 밑은 애초에 신뢰할 수 없다.</p>
      <div class="warnp">실전에서 신규 상장 ETF 가 화면에 떠는 일은 드물다.
      첫 상장 폭락 뒤 이미 저점에서 많이 회복돼 있어서, "저점 +10% 이내" 를
      만족하지 않는 경우가 많다. 신호가 뜨는 신규 ETF 는 예외적으로
      저점 근처에 있다는 뜻이다.</div>
    </div>`;

  // 공포지수 설명 (한국 탭은 한국 지수, 미국 탭은 CNN)
  const isKr = state.market === 'kr';
  const fgv = state.fearGreed;
  if (isKr) {
    const kr = state.fearGreed?.kr;
    const kSweet = kr?.buckets?.find((x) => x.label === 'extreme fear');
    $('g-fg').innerHTML = `
      <div class="guide">
        <h4>한국 공포 · 탐욕 지수</h4>
        <div class="warnp"><b>한국에는 "공식" 공포·탐욕 지수가 없다.</b>
        한국거래소(KRX)는 VKOSPI·KVIX 등 <b>변동성 지수만</b> 공표하고,
        공포·탐욕 지수는 전부 <b>민간 서비스가 각각 계산한 결과물</b>이다.
        그래서 서비스마다 값이 다르다 (2026-10-20 기준 Supabase 18 / feargree-api 27).
        이 사이트는 Supabase(현재값) + stockhub(30일 이력) 을 쓰며 둘은 같은 백엔드다.</div>
        <h4>공포가 극심할수록 매수 신호 성과가 좋다</h4>
        <ul>
          <li>극단적 공포였던 날: 한국 ETF 평균 <b>${kSweet ? num(kSweet.avg_signals, 1) : '—'}개</b>가
          매수 신호, 이후 21거래일 KOSPI 평균
          <b>${kSweet ? pct(kSweet.avg_21d_kospi_pct, 2) : '—'}</b>,
          승률 <b>${kSweet ? kSweet.win_pct : '—'}%</b> (n=${kSweet ? kSweet.n_days : '—'}, 4.5년)</li>
          <li>한국 공포·탐욕 점수 ↔ 한국 ETF 매수 신호수 상관계수
          <b>${kr?.corr !== null && kr?.corr !== undefined ? kr.corr : '—'}</b></li>
        </ul>
        <div class="warnp"><b>매수 신호 판정에는 쓰지 않는다.</b> 지금 규칙과 독립적인
        참고 지표로만 쓴다. 또 stockhub 이력은 <b>평일만 갱신</b>해서 주말 구간이
        평평하게 보인다 — 실제 변동이 아니다.</div>
      </div>`;
  } else {
    const fgSweet = fgv?.fg_buckets?.find((x) => x.label === 'extreme fear');
    const vSweet = fgv?.vix_buckets?.find((x) => x.lo === 20);
    $('g-fg').innerHTML = `
      <div class="guide">
        <h4>CNN Fear & Greed Index (미국 기준)</h4>
        <p>0~100 점수와 5개 등급(극심한 공포 · 공포 · 중립 · 탐욕 · 극심한 탐욕)이다.
        8개 구성요소(S&P500 모멘텀 · 주가 강도 · 시장 폭 · 풋/콜 비율 · VIX 변동성 ·
        저등급채 수요 · 안전자산 수요)를 합산해 만든다.
        카드는 <b>시장 탭</b>에 있다.</p>
        <h4>공포가 극심할수록 매수 신호 성과가 좋다</h4>
        <ul>
          <li>Fear &amp; Greed 가 extreme fear 였던 날: SPY 21거래일 후
          평균 <b>${fgSweet ? pct(fgSweet.avg_21d_pct, 2) : '—'}</b>,
          승률 <b>${fgSweet ? fgSweet.win_pct : '—'}%</b> (n=${fgSweet ? fgSweet.n : '—'}, 최근 1년)</li>
          <li>10년 검증 (VIX 52주 고점 대비 20~30% 구간):
          평균 <b>${vSweet ? pct(vSweet.avg_21d_pct, 2) : '—'}</b>,
          승률 <b>${vSweet ? vSweet.win_pct : '—'}%</b> (n=${vSweet ? vSweet.n : '—'})</li>
        </ul>
        <div class="warnp"><b>단, 매수 신호 판정에는 쓰지 않는다.</b>
        지금 규칙(저점+10% · RSI≤50 · 국면)과 독립적인 참고 지표로만 쓴다.
        또 CNN 은 <b>252일(1년)치만</b> 제공하므로 10년 검증은 VIX 로 재구성했다.
        VIX 비율('변동성의 위치')과 Fear &amp; Greed 점수('심리지수')는
        <b>사실상 무관</b>하다(상관계수 +0.01). 같은 숫자를 다른 각도로 보는 게 아니다.</div>
      </div>`;
  }

  const b = d.benchmark || {};
  const rg = state.backtest?.variants?.rsi60_plain_bear;
  const rg12 = state.backtest?.ret12_variants?.rsi60_plain_bear;
  $('g-regime').innerHTML = `
    <div class="guide">
      <h4>판정 기준 — Lunde-Timmermann 20% 규칙</h4>
      <p>지수(${esc(b.regime_index || b.name || '지수')})가
      <span class="em">직전 고점에서 20% 빠지면 하락장</span>,
      <span class="em">직전 저점에서 20% 오르면 상승장</span>입니다.
      상태가 유지되므로 "한 달짜리 지수"가 아니라 <b>추세</b>를 읽습니다.</p>
      <h4>왜 1년 수익률로 판정하지 않나</h4>
      <p>1년 수익률은 <b>추세가 아니라 '과거 대비'</b>입니다.
      한국 KODEX 200이 1년 +81.8%여서 "상승 국면"으로 표시됐던 적이 있는데,
      실제로는 52주 고점 대비 -42.6%, 200일선 아래였습니다.</p>
      <p>10년 동안 1년 방식은 국면을 <b>22번</b> 뒤집었고, LT 규칙은 <b>6번</b>입니다.
      1년 방식은 매달 국면이 반전돼 "약세 국면" 표시가 신뢰를 못 줍니다.</p>
      <h4>백테스트 결과 (10년, 미국 ETF 40종목)</h4>
      <ul>
        <li>약세 필터 시 평균수익 <b>${rg ? pct(rg.trade_stats.avg_pct, 2) : '—'}</b>,
        승률 <b>${rg ? rg.trade_stats.win_pct : '—'}%</b>,
        최대낙폭 <b>${rg ? pct(rg.portfolio.max_dd_pct, 1) : '—'}</b></li>
        <li>1년 방식 대비 연평균은 <b>${rg12 ? pct(rg12.portfolio.cagr_pct, 2) : '—'} →
        ${rg ? pct(rg.portfolio.cagr_pct, 2) : '—'}</b> 로 낮고,
        알파도 <b>${rg12 ? pct(rg12.trade_stats.alpha_avg_pct, 2) : '—'} →
        ${rg ? pct(rg.trade_stats.alpha_avg_pct, 2) : '—'}</b> 다</li>
      </ul>
      <div class="warnp">LT 규칙은 2022-2023 하락장을 243일짜리 하나로 묶기 때문에
      "지수가 아직 덜 빠진 때" 진입하는 비율이 낮아진다. 그래서 연평균과 알파는
      1년 방식이 낫고, <b>승률·평균수익·최대낙폭은 LT 가 낫다.</b>
      어느 쪽도 지수를 이기지는 못한다. 검증 탭에 두 방식의 자리를 다 비교해 둔다.</div>
      <div class="warnp">또 하나 — <b>이 규칙은 약세 국면에서만 검증되었다.</b>
      상승 국면에는 매수 신호가 거의 잡히지 않고, 잡힌 것은 지수를 따라가지 못했다.
      그래서 상승 국면에서 1순위 신호가 0개여도 <b>매수 후보를 임의로 만들지 않는다.</b></div>
    </div>`;

  $('g-calc').innerHTML = `
    <div class="guide">
      <h4>52주 저·고점</h4>
      <p>최근 <span class="em">252거래일의 일봉 저가/고가</span> 를 씁니다.
      종가가 아니라 <b>장중 저가</b> 기준이라 실제 브로커 화면의 52주 최고·최저와
      대체로 일치합니다. 야후 메타의 52주 필드는 <b>한국 ETF 에서 0 을 반환</b>해서
      전부 직접 계산합니다.</p>
      <h4>RSI (주봉)</h4>
      <p>Wilder 평활, 기간 <b>14주</b>, 주봉 종가 기준.
      일봉을 ISO 주(월~금)로 묶고 각 주 마지막 거래일 종가를 쓴다.</p>
      <p><b>무목적 처리</b> — 주봉은 그 주가 끝나야 확정된다. 그래서
      어떤 날짜 시점에서든 <b>이미 지나간 주</b>의 값만 쓴다.
      진행중 주의 RSI 를 쓰면 아직 오지 않은 날짜의 데이터가 섞여 미래정보가 된다.</p>
      <p><b>시간프레임 혼합 금지</b> — RSI 만 주봉이고 52주 저·고점 / MA50 / MA200 /
      수익률 / 낙폭은 <b>일봉 그대로</b>다. 이건 의도된 설계다.</p>
      <h4>현재가</h4>
      <p>야후 일봉 배열의 마지막 봉은 실제 마지막 거래일보다 하루씩 밀려 있다
      (meta 는 오늘 거래분을 가지고 있는데 배열은 그 전까지다). 그래서 현재가는
      meta 의 값을 쓰고, <b>52주 저·고점과 '저점 대비' 위치에는 현재가까지 포함</b>한다.
      포함하지 않으면 급락일에 현재가가 52주 저점 아래로 내려가 '저점 대비 -5%' 같은
      값이 생긴다. 이동평균·RSI·수익률은 마지막 확정 일봉까지로 계산한다.</p>
      <h4>이동평균</h4>
      <p>50일·200일 단순 이동평균, 종가 기준. 200일선 이격은
      <code>(현재가 ÷ 200일선 − 1) × 100</code> 입니다.</p>
      <h4>수익률</h4>
      <p>1M=21거래일, 3M=63, 6M=126, 12M=252. <b>달력일이 아니라 거래일</b>입니다.</p>
      <h4>수집 주기</h4>
      <p>하루 1회, 한국 시간 07:10 (미국 장 마감 이후 · 한국 장 시작 전). 그래서
      두 시장 모두 <b>직전 거래일 종가</b>가 반영된 상태로 아침에 열면 최신이다.
      지수는 주말에도 마지막 거래일 값을 그대로 씁니다.</p>
    </div>`;

  $('g-limits').innerHTML = `
    <div class="guide">
      <ul>
        <li><b>지수를 이기지 못합니다.</b> 백테스트 알파는 거의 0 입니다.</li>
        <li><b>약세 국면에만 강합니다.</b> 상승장에서 이 규칙은 자리가 없습니다.</li>
        <li><b>생존 편향</b> — 상장폐지 ETF 가 빠져 있습니다.</li>
        <li><b>거래비용·세금 미반영</b> — 실제로는 더 불리합니다.</li>
        <li><b>ETF 는 지수에 1:1로 안 따라갑니다.</b> 추적오차·수수료·이자비용이 있습니다.</li>
        <li><b>레버리지·인버스 ETF 는 제외</b>했습니다. 52주 저점 규칙이 의미가 없어집니다.</li>
        <li><b>한국 ETF 는 원화 기준</b>이라 환율이 빠져 있습니다. KODEX 200 은 지수와 거의 같지만
        다른 종목은 차이가 있습니다.</li>
        <li><b>낙폭 축도 표본 편향이 있습니다.</b> 표본 821행짜리 구간의 연도별 성과가
        2018 +6.6 → 2021 -18.9 → 2024 -5.7 로 흔들립니다.</li>
        <li><b>낙폭은 RSI 와 독립 정보가 아닙니다.</b> 낙폭이 크면 RSI 도 자동으로 낮아집니다.</li>
        <li><b>_site 는 보유 여부를 모릅니다.</b> "보유 중"은 매수 신호가 난 종목을 가리키는 표시입니다.</li>
      </ul>
    </div>`;
}

/* ------------------------------------------------------------------ 이벤트 */

