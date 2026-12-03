# 작업 지침

이 저장소는 참고 사이트([sowt89/my-invest-analysis](https://sowt89.github.io/my-invest-analysis/))의
구조를 따르는 ETF 타이밍 분석 사이트다. 서버 없이 정적 파일만으로 돌아간다.

## 먼저 읽어야 할 것

`README.md` 의 "검증 결과" 절. 이 프로젝트의 핵심은 **주장이 아니라 측정값**이다.
설명에 적힌 숫자는 전부 `scripts/backtest.py` 가 만든다. 손으로 숫자를 고치면 안 된다.

## 규칙 상수는 한 곳에 있다

`scripts/universe.py` 의 상수 블록이 유일한 원본이다.

```python
SIGNAL_LOW_FROM_52W = 10.0
SIGNAL_RSI_MAX = 50.0
EXIT_RSI = 60.0
EXIT_RSI_STRICT = 70.0
STOP_LOSS = 0.15
MAX_HOLD_DAYS = 63
RSI_TIMEFRAME = "weekly"   # "weekly" | "daily"
RSI_PERIOD = 14             # 주봉이면 14주
WEEKLY_MIN_BARS = 15
```

**국면 판정** (`universe.py`)

```python
REGIME_METHOD = "lt20"      # "lt20" | "ret12"
REGIME_THRESHOLD = 20.0     # 고점/저점 대비 반전 %
REGIME_HISTORY_YEARS = 10   # 국면 판정용 벤치마크 이력
```

LT 규칙은 지수의 **전체 경로**가 필요하다(고점·저점 누적 추적).
2년치로는 2022년 하락장을 기억 못한다 → 국면 판정용 지수(`^GSPC`/`^KS11`)는
**따로 10년치**를 받는다. ETF 유니버스는 2년치 그대로.

**★ 시간프레임 혼합 금지 ★**
RSI 만 주봉이고, 52주 저·고점 / MA50 / MA200 / 수익률 / 낙폭은 **일봉 그대로**다.
의도된 설계다. 섞지 말 것.

**매수 점수** (`universe.py` 의 `SCORE_*`, 0~7)

화면 매수 탭의 점수표가 쓴다. **손으로 정한 가중치가 아니다.**
`scripts/score_search.py` 가 10년 신호 27,132건을 신호 날짜의 캘린더 중위로
전/후반 분할해 **전반에서만** 구간·가중치를 도출하고 후반에서 검증했다.

```python
SCORE_DEPTH_POINTS = {"15% 미만":0, "15~20%":1, "20~25%":1, "25~30%":2,
                      "30~35%":4, "35~40%":1, "40%+":0}   # 낙폭(고점 대비)
SCORE_RSI_POINTS = [(35.0,3), (40.0,2), (45.0,1)]          # 주봉 RSI, 45+ 는 0
SCORE_MAX = 7
```

살아남은 요소는 **낙폭(+0.61 안정성)과 RSI(+1.00)** 둘뿐이다.
   - 저점 근접도(+0.20)·이력(0.00)은 전/후반 구간 순서가 뒤집혀 **탈락**
   - 200일선·3개월·1년은 단독으론 안정적이지만 조합에서 상위 그룹 성과가 약함
   - 후보 8개 중 **낙폭+RSI** 채택: 전/후반 IC 0.158 → 0.164, 후반 최상위 알파 +3.04%
   - 전체 10년 점수 축 단조 ✓ (7점 +3.33%/71.0% → 0점 −2.67%/46.1%)

★ 점수는 **신호(raw_pass)일 때만** 계산한다. 비신호는 `None`.
  `validate_data.py` 가 원시값에서 재계산해 일치를 검사한다.
★ **가중치를 바꾸려면 `score_search.py` 를 다시 돌려** 전/후반 근거를 먼저 확인한다.
  손으로 숫자를 고치면 "측정값" 원칙이 깨진다.
★ 점수는 **상대 순위**다. 미래 수익 예측이 아니다. 표에 그 점수 그룹의
  실측값(63일 알파·승률·n)을 함께 보여주고, 6↔5 같은 역전이 있으면 숨기지 않는다.
★ `data/score.json` 은 `backtest.py --refresh` 가 연쇄 생성한다
  (`scripts/score_analysis.py`). CI 커밋 목록에 포함되어 있다.

**Fear & Greed** (`universe.py`)

```python
FG_URL = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata"
FG_HISTORY_DAYS = 252       # CNN 이 주는 1년치뿐
FG_RATINGS = [("extreme fear", "극심한 공포"), ...]
FG_COMPONENTS = [("market_momentum_sp500", "S&P500 모멘텀"), ...]   # 8개
```

★ CNN 은 252일(1년)치만 준다. 10년 검증이 필요하면 **VIX 52주 고점 대비 비율**로
재구성한다 (`fear_greed_analysis.py`).
★ VIX 비율과 FG 점수는 **사실상 무관**하다(상관계수 +0.01). '변동성의 위치' 와
'심리지수' 는 다른 지표다. 설명서에 이 점을 반드시 남긴다.
★ CNN 이 같은 날짜를 두 번 주는 경우가 있다 → 날짜 기준으로 중복 제거.
★ 공포지수는 **매수 신호 판정에 쓰지 않는다.** 참고 지표다.
★ CNN 등급 경계는 0~25 / 25~45 / 45~55 / 55~75 / 75~100. 10점 단위로
자르면 등급이 깨진다.

**한국 공포·탐욕** (`universe.py`)

```python
KR_FG_URL = "https://giuxbisydiqiapugqqmq.supabase.co/storage/v1/object/public/news-data/fear-greed.json"
KR_FG_HISTORY_URL = "https://stockhub.kr/api/fear-greed/history"
KR_FG_GITHUB_URL = "https://raw.githubusercontent.com/immanuelk1m/kospi-feargreedindex/main/assets/js/json/index.json"
```

★ **한국에는 공식 공포·탐욕 지수가 없다.** KRX 는 VKOSPI 등 변동성 지수만
  공표하고, 공포·탐욕은 전부 **민간 서비스가 각각 계산**한다.
  그래서 소스마다 값이 다르다 (Supabase 18 / feargree-api 27).
  **서로 다른 서비스의 값을 섞거나 평균내지 않는다.**
★ Supabase 는 현재값만 있고 **이력이 없다**. 이력은 stockhub 에서 따로 받는다.
  둘은 같은 백엔드 (같은 날짜 us 값 일치 확인).
★ stockhub 은 **평일만 갱신**한다. 주말에 값이 고정 → 스파크라인에 평평한 구간.
★ GitHub 이력은 **2개월 지연**. 현재값으로 쓰지 않고 통계 검증 전용.
★ 점수→등급 경계는 0-24/25-44/45-54/55-74/75-100 (GitHub 지수와 동일).
★ 인증 불필요. 공개 버킷이고 CORS 가 `*` 다.

**이력 등급** (`universe.py`)

```python
MIN_BARS_STD = 252   # 52주 이상 → standard (52주 저점 규칙, 검증됨)
MIN_BARS_NEW = 130   # 26주 이상 → new (가용 이력 저점, 미검증)
                     # 미만 → insufficient (매수 신호로 승격 안 함)
```

신규 상장 ETF 도 52주 저점 규칙으로 처리할 수 있다 — 슬라이스가
`bars[-252:]` 이므로 252봉이 없으면 자동으로 '가용 이력 전체' 가 된다.
**26주가 경계인 이유**: 주봉 RSI(14) 가 15주 최소 이력을 필요로 하고,
가상 "상장 1년 ETF" 백테스트에서 26주 이상이면 평균 +9.80% / 승률 75.3%
(10년 ETF 와 동일) 인 반면 6주 미만은 평균 -3.37% / 승률 17.9% 다.

**유니버스 선정 규칙** (`universe.py`)

한국 ETF 는 **테마 수 제한이 없다** (2026-10 사용자 결정).
같은 지수 계열이 여러 개 들어갈 수 있다 (S&P500 3개, 나스닥100 5개 등).
포트폴리오 편중 위험은 '한계' 절에 명시.

단 **커버드콜은 별도 테마로 분리**했다. 옵션 기반 수익 전략이라 52주 저점
기준이 지수가 아니라 전략 NAV 저점이고 상승 참여도가 낮다.
화면에서 주석을 단다 (`app.js` 의 `isCoveredCall`).

한국 ETF AUM 상위 45개를 전수 조사해 커버리지 못한 테마를 골랐다.
선택 시 제외한 후보와 사유는 `universe.py` 의 KR_ETFS 블록 주석에 있다:
  - 0080G0 KODEX 방산TOP10 — 방산이 이미 2개
  - 0167A0 SOL AI반도체TOP2플러스 — 147봉 = 미검증(new)
  - 0183J0 TIGER 미국우주테크 — 127봉 = insufficient, 신호 승격 불가
  - 364980 TIGER 2차전지TOP10 / 0098F0 KODEX 원자력SMR / 244580 KODEX 바이오
    — 각 테마가 이미 2개

**낙폭 버킷** (`universe.py` 의 `DEPTH_BUCKETS`) — 52주 고점 대비 낙폭 구간.
버킷 경계는 검증 결과(10년 백테스트)에 맞춰 정했다. 곡점은 30~35% 다.

```python
DEPTH_BUCKETS = [
    ("15% 미만",   0.0,  -15.0),
    ("15~20%",   -15.0, -20.0),
    ...
    ("40%+",     -40.0, -100.0),
]
DEPTH_SWEET_SPOT = "30~35%"
DEPTH_LOW_SAMPLE = 500
```

여기서 버킷을 고치면:
1. `fetch_etf.py` 의 `signal.depth_label` 이 바뀐다
2. `depth_analysis.py` 의 버킷별 성과가 다시 계산된다
3. `validate_data.py` 가 `depth_label` ↔ `from_high_pct` 일치를 검사한다

여기를 바꾸면:
1. `scripts/fetch_etf.py` 의 신호 판정이 따라 바뀐다
2. `scripts/backtest.py` 도 같은 값을 import 하므로 검증 결과가 따라 바뀐다
3. `scripts/validate_data.py` 가 `data/*.json` 의 `rules` 와 일치하는지 검사한다

**세 곳을 따로 고치면 검증이 설명과 어긋난다.**

## 알려진 함정 (실측해서 확인한 것)

1. **Yahoo 는 일반 HTTP 클라이언트를 429 로 막는다.**
   `curl_cffi` + `impersonate="chrome"` 만 통과한다. `requests` 로 바꾸지 말 것.

2. **Yahoo 메타의 `fiftyTwoWeekLow` 는 한국 ETF 에서 `0.0` 을 반환한다.**
   52주 저·고점은 일봉에서 직접 계산한다. (`fetch_etf.py` 의 `build_indicators`)

3. **52주 저점은 종가가 아니라 장중 저가다.**
   야후 meta 와 정확히 일치하는 쪽이 맞다 (SPY 629.28).
   종가로 계산하면 631.97 이 나온다.

4. **ETF 마다 상장일이 달라 봉 개수가 다르다.**
   백테스트에서 날짜 인덱스로 맞춰 접근하면 다른 날짜를 가리킨다.
   `portfolio_curve()` 는 날짜 문자열로만 처리한다.

5. **네이버 ETF 목록은 EUC-KR 인코딩이다.**
   `resp.content.decode('euc-kr')` 로 디코드해야 한글이 깨지지 않는다.

6. **백테스트 캐시(8MB)는 커밋하지 않는다.** `.gitignore` 에 있음.

7. **표본이 적은 구간을 지우지 않는다.**
   `depth_analysis.py` 는 n < 500 구간도 그대로 `data/depth.json` 에 쓴다.
   화면에 "저수표"로 표시해 사용자가 판단하게 하는 게 목적이다.
   표본을 걸러내면 편향이 숨겨진다.

8. **전반/후반 분할 기준은 고정 캘린저 날짜다.**
   신호일 중위로 나누면 표본 밀도(2022년 bear market)에 따라 자르게 된다.
   `depth_analysis.py` 의 `split_pivot` 는 전체 신호 구간의 캘린더 중위.

9. **주봉 RSI 매핑은 무목적이어야 한다.**
   주봉은 "그 주의 마지막 거래일" 에서 확정된다. 그래서 어떤 날짜 d 시점에
   쓸 수 있는 값은 **이미 지나간 주** 뿐이다.
   ```
   w_dates = [..., '10-09', '10-16', '10-19']
   d = '2026-10-19' → 쓸 수 있는 마지막 확정 주 = '10-16'
   ```
   정답은 `bisect_left(w_dates, d) - 1` 이다. `bisect_right` 를 쓰거나
   `j-1` 을 두 번 빼면 한 주씩 밀린다. 이 버그를 실제로 한 번 냈다.

10. **야후 일봉 배열의 마지막 봉은 실제 마지막 거래일보다 하루 밀린다.**
    meta 에는 오늘 거래분이 있지만 배열에는 없다. 그래서 `fetch_chart()` 가
    배열 끝에 meta 의 오늘 거래분을 **덧붙인다**. 붙이지 않으면 현재가가
    52주 저점 계산에서 빠지고 주봉 RSI 도 한 주 밀린다.

11. **국면을 1년 수익률로 판정하지 않는다.**
    "추세"가 아니라 "과거 대비" 다. 한국 KODEX 200 이 1년 +81.8% 여서
    "상승 국면" 으로 표시됐지만 실제로는 52주 고점 대비 -42.6%, 200일선 아래였다.
    `swing_regime()` (LT 20% 규칙) 을 쓴다.

12. **국면 판정은 날짜 기준이어야 한다.**
    `bear_flags[i]` 처럼 봉 인덱스로 접근하면 ETF 마다 상장일이 달라
    (XLC 는 2018-06) SPY 와 날짜가 어긋난다. `bench_regime_map()` 은
    날짜 → bool 딕셔너리를 반환한다.

13. **이름 span 이 아니라 "셀 기준" 으로 넘침을 재야 한다.**
    전체 목록 표의 고정 열에서 이름 span 의 `scrollWidth` 만 재면
    "잘림 0" 으로 통과해 버린다. 실제로는 span 이 `td` 내용 우측을
    넘어 **옆 컬럼 위로** 그려지고 있었다 (한국 67/67 최대 24px,
    미국 70/70 최대 19px).
    ```
    ✗ name.scrollWidth > name.clientWidth          // span 기준 → 놓침
    ✓ name.getBoundingClientRect().right
      > td.getBoundingClientRect().right - paddingRight   // 셀 기준 → 잡힘
    ```
    원인은 이름 폭을 px 로 고정하면서 티커(~40px)를 빼먹은 것.
    `td` 를 `display:flex` 로 만들어 이름이 남은 폭을 자동 배분하게
    해결했다 (`.c` = `flex:0 0 auto`, `.mute` = `flex:1 1 auto;min-width:0`).
    ★ `td` 가 flex 컨테이너가 되어도 `position:sticky` 는 유지된다 (실측).

14. **`overflow-x:auto` 안의 `position:sticky` 는 페이지가 아니라 그 컨테이너 기준이다.**
    `.table-wrap` 이 `overflow-x:auto` 라 CSS 규칙상 **`overflow-y` 도 `auto` 로 계산**된다
    (한 축이 `visible` 이 아니면 다른 축도 `visible` 유지 불가).
    그래서 `thead` 의 `position:sticky; top:0` 이 **먹히지 않는다** —
    기준점이 페이지가 아니라 `.table-wrap` 이 되고, 거기가 세로로 스크롤하지
    않으니까(높이 auto) 고정 효과 0. 실측: 스크롤 시 thead top 이 668 → -532 로 그냥 사라짐.
    ★ `border-collapse:collapse` + sticky `th` 는 Chrome 이 border 를 제자리에
      남긴다. `th` 의 `border-bottom` 이 헤더 **상단**에 잘못 그려지고(실측 670px)
      헤더 아래 구분선이 사라진다 → `border-bottom:none` +
      `box-shadow: inset 0 -1px 0 var(--line)` 로 대체.
    ★ 참고: sowt89/my-invest-analysis 는 `th{position:sticky;top:0}` 을 쓰는데
      **그 표도 가로 스크롤 컨테이너 안에 있다** → 실제로는 고정되지 않는다.
      같은 CSS 를 복사하면 안 된다.
    ★ `.card{overflow:hidden}` 도 sticky 기준점을 바꾼다. 카드 안에 있는
      sticky 는 카드를 기준으로 움직인다(카드는 안 스크롤되므로 무효).

15. **★ 전체 목록 표의 구조적 제약 ★**
    ```
    11열 유지  →  가로 스크롤 필요  →  표를 감싼 박스가 스크롤 컨테이너
                                     →  헤더를 화면에 고정할 수 없음
    5열로 축소  →  넘침 없음         →  박스가 스크롤 컨테이너가 아님
                                     →  헤더 화면 고정 가능 + 좌우 이동 0
    ```
    즉 **"11열 전부" 와 "헤더 화면 고정" 은 동시에 불가능**하다.
    ★ 실측(한국 390px, 첫 열 150px):
    ```
    가로스크롤 100px → '카테고리' 100% 가림, '현재가' 62% 잘림
    가로스크롤 200px → '현재가'·'저점대비' 100% 가림
    ```
    → **최종 선택: 11열 유지 + 페이지 스크롤 + 가로 스크롤 + 고정 열 없음**
      (첫 열까지 모두 같은 속도로 스크롤 → 헤더 제목과 값이 항상 정렬된다).
    ★ **헤더 첫 셀만 풀면 더 나빠진다** — 실측(scrollLeft=150, 한국):
    ```
    x=60  헤더 '카테고리'  /  본문 '종목명'   ← 거짓 라벨
    x=120 헤더 '현재가'    /  본문 '종목명'   ← 거짓 라벨
    ```
    → 첫 열을 일부만 고정하는 건 불가능하다. 전부 고정하거나 전부 풀어야 한다.
    ★ 대가로 명확히 감수하는 것 2가지:
      ① 가로 스크롤하면 종목명이 화면 밖으로 나간다 (행 식별은 왼쪽으로 되돌려야)
      ② 아래로 내려가면 헤더 제목이 안 보인다 (헤더는 페이지와 함께 스크롤)
    ★ 되돌리려면: 헤더 화면 고정이 필요하면 폰에서 5열로 줄여야 한다
      (`table-layout:fixed` + % 폭으로 넘침 0 → 실측 320/360/390/430 전부 가능).
      그러면 `.table-card{overflow:visible}` + `.table-scroll{overflow:visible}` +
      `thead th{top:55px}` 로 헤더가 **페이지 기준**으로 붙는다(실측: 스크롤 1500 후
      정확히 55px). `.card{overflow:hidden}` 을 풀어야 한다는 점도 잊지 말 것.
    ★ 다른 탭 표는 고정 열을 유지한다 (대부분 가로 스크롤이 없어 무의미,
      검증 탭만 197px 스크롤 + 첫 열 63px).

16. **앱형(페이지 스크롤 0) 레이아웃은 표를 작게 만든다 — 되돌렸다.**
    `position:sticky` 로 표 카드를 붙이려면 **containing block 이 카드보다 높아야** 한다.
    카드가 자기 자식(표)만큼만 높으면 붙을 여지가 0 이라 동작하지 않는다
    (실측: 카드 top 626 → 스크롤 700 후 -18, 안 붙음).
    `body[data-tab=all]{height:100dvh;overflow:hidden;display:flex}` 로 페이지 스크롤을
    0 으로 만들면 표 박스가 남은 높이를 채워 붙긴 하는데,
    **실제 폰 뷰포트(390×664)에서는 표 박스가 167px = 4행** 밖에 안 된다.
    (상단바 55 + 히어로 41 + 상태바 34 + 탭 47 + 필터 225 + 카드 chrome 58 = 460)
    → "아래로 스크롤이 안 된다" 는 오해가 생기고, 표가 2축으로 떠다닌다.
    ★ **앱형은 되돌렸다.** 현재는 페이지가 스크롤되고 표는 페이지 흐름에 있다.

17. **매수 탭 표는 헤더가 화면에 붙고, 전체 목록 표는 안 붙는다 — 이유가 다르다.**
    매수 탭 표는 `table-layout:fixed` + % 폭이라 **가로 스크롤이 없다**.
    그래서 `.buy-table{overflow:visible}` 로 스크롤 컨테이너를 없앨 수 있고,
    `thead th{top:55px}` 가 **페이지 기준**으로 붙는다 (실측: 스크롤 900px 후에도 55px).
    전체 목록 표는 11열이라 가로 스크롤이 필요해 헤더 고정이 불가능하다 (#15 참고).
    ★ `.table-wrap{overflow-x:auto}` 를 그대로 두면 sticky 기준점이 그 박스가 되어
      매수 탭 헤더도 붙지 않는다. `.buy-table{overflow:visible}` 을 빠뜨리지 말 것.
    ★ `.buy-table{padding:0}` — 카드 padding 과 이중으로 겹치면 폭이 32px 줄어
      폰에서 숫자 셀이 잘린다. `td{overflow:hidden}` 도 함께 필요하다.

## 탭 구조


```
한눈에        — 편집형 관심종목 · 국면·공포탐욕 · 오늘 신호 · 보유 익절 점검
신호          — 매수 타이밍 / 익절 타이밍 (서브탭)
탐색          — 전체 목록 70(미국)/67(한국)종목 · 검색·필터·정렬
시장          — 참고자료. 국면 · 공포·탐욕 · 벤치마크 · 공포지수↔신호 요약
더보기        — 검증 · 설명서 · 데이터 출처/백업
종목 상세     — 위치 · 닮은 과거 · 차트 · 관계 · 내 기록
```

★ **한눈에는 요약, 신호는 판단, 시장은 맥락.** 서로 섞지 않는다.
★ 해시 라우터: `#/home`, `#/signals?market=us&sub=buy`, `#/explore`,
  `#/market`, `#/more?sub=verify`, `#/etf/us/SPY/position`.
  라우터는 `js/app.js` 에 있고, 화면 조각은 `js/render-*.js` · `js/home.js` ·
  `js/detail.js` 가 맡는다. **새 화면을 추가하면 `VIEWS` 와 `routeHash()` 도 고친다.**
★ 상세 탭 전환은 `history.replaceState()` 로 처리한다 — 탭마다 히스토리가
  쌓이면 뒤로가기가 목록이 아니라 이전 탭으로 가서 답답하다.
★ `renderFearGreedSummary()` 는 `data/feargreed.json` 이 **나중에** 로드된다.
  `ensureAnalytics()` 가 끝난 뒤 `triggerRender()` 로 다시 그린다.
★ 첫 화면(한눈에)은 `etf_*.json` 만 받는다. backtest/depth/score/feargreed 는
  신호·시장·더보기 탭에 들어갈 때 `ensureAnalytics()` 가 지연 로드한다.
  상세의 analog/series/relations 도 그 탭을 열 때만 받는다.

## 상세 화면 데이터

| 파일 | 생성 | 내용 |
|---|---|---|
| `data/analog.json` | `scripts/analog.py` | 현재 상태(낙폭·RSI·MA200)와 같은 과거의 21/63/126일 후 분포 |
| `data/series_us.json` / `series_kr.json` | `scripts/series.py` | 10년 주봉 종가·고저·MA50/200·RSI |
| `data/relations.json` | `scripts/relations.py` | 최근 3년 일간 수익률 상관 상위 peer |
| `data/levels.json` | `scripts/levels.py` | 10년 주봉 swing pivot 기반 지지·저항 + 1/3/5/10년 가격 percentile |
| `data/chart_analog.json` | `scripts/similarity.py` | 26/52주 차트 모양 유사 구간 top 10 + 이후 4/13/26주 성과 |

★ analog 는 **미래 정보를 특징으로 쓰지 않는다.** t 시점 특징 → t+1부터 수익률.
★ 종목별 표본이 `MIN_N` 미만이면 유니버스 통계로 fallback 하고 `fallback`
  필드에 표시한다. 표본을 지우지 않는다.
★ 63일 창이 겹치므로 n 은 독립 표본 수가 아니다. caveat 를 화면에 남긴다.
★ 시가(open)는 10년 캐시에 없다. 캔들을 지어내지 않고 종가+고저+MA 를 그린다.
★ `levels.py` 는 주봉 pivot 을 **좌우 3봉 확인으로 확정된 것만** 쓴다.
  ATR 로 허용 폭을 정하고 최근성 가중 점수를 준다. 현재가 ±30% 안의
  가까운 레벨만 보여준다.
★ **지지·저항은 참고용이다.** 매수·매도 점수(`buy_score`)에 넣지 않는다.
  화면에도 "관찰된 가격대"라고 표시한다.
★ `similarity.py` 는 최근 26/52주 **로그수익률 곡선을 z-score 정규화**해
  피어슨 상관으로 비교한다. 닮은 구간 선택에는 그 시점까지의 종가만 쓰고,
  forward 수익률은 결과 측정에만 쓴다. 현재 window 와 겹치는 후보는 제외한다.
★ `chart_analog.json` 은 593KB 정도라 **토글을 처음 열 때 lazy load** 한다.
  `state.detail.analogMode` 가 `shape` 일 때만 `ensureChartAnalog()` 를 호출한다.

## 포트폴리오 저장

`localStorage` 키 **`etf-portfolio`** (테마 키 `etf-theme` 와 분리).

```jsonc
{ "version": 1, "holdings": { "us": { "SPY": { "addedAt": "2026-10-21" } } } }
```

- **보유 종목 코드만** 저장한다. 수량·매수가·거래이력은 저장하지 않는다.
  (익절 판정이 RSI·저점대비 % 기반이라 시세만으로 판단 가능)
- **시장별로 분리** 저장 — 미국/한국이 섞이면 안 된다.
- `loadPortfolio()` 는 `typeof localStorage` 가드 + `try/catch` + 스키마 검증.
  `couple-asset-manager` 의 `lib/storage.ts:22-46` 과 같은 패턴.
- 기기 간 동기화 없음 → `exportPortfolio()` / `importPortfolio()` 로 수동 백업.
- ★ 이 사이트는 서버가 없다. `data/etf_*.json` 이 서버 프록시 역할을 대체한다.
  (기존 `couple-asset-manager` 의 Yahoo API 프록시를 옮길 필요 없다)

## 접속 시 알림

`localStorage` 키 **`etf-alert-state`** (마지막 상태 스냅샷)와
**`etf-alert-log`** (알림 로그) 를 쓴다. 보유·관심 키와 분리한다.

- 서버가 없으므로 **푸시 알림은 보내지 못한다.** 접속할 때 `checkAlerts()` 가
  관심·보유 종목의 현재 상태를 지난 스냅샷과 비교해 알림을 만든다.
- 비교 항목: 매수 신호 진입/해제, 익절 RSI 도달, 저점 +10% 이내 진입,
  200일선 상·하향. 현재 상태가 없는 종목은 다음 접속의 기준선으로만 저장한다.
- 로그는 최근 50개만 유지하고, 같은 날짜·같은 종류는 id 로 중복 제거한다.
- 알림 문구에 **"접속할 때만 확인"** 을 반드시 남긴다. 실시간·푸시로 오해하면 안 된다.
- `checkAlerts()` 는 `loadMarket()` 에서 `triggerRender()` 전에 호출한다.

## 테마 상대 성과

`renderThemeFlow()` 는 ETF의 1·3개월 수익률 중위값으로 테마를 줄 세운다.
이것은 **가격 기반 상대 성과**이지 실제 자금 유입액(펀드 플로우)이 아니다.
화면에도 그렇게 명시한다. 테마별 신호 수는 오늘 원조건 충족 종목 수다.

## 검증 탭 접기

`setupVerifyFold()` 가 `#tab-verify` 의 카드 중 제목이 `낙폭…`, `연도별 알파…`,
`공포지수와…` 인 것을 기본 접는다. `hidden` 속성과 `etf-verify-open` 으로
펼침 상태를 기억한다. 검증 표 자체는 그대로 렌더되므로 데이터는 숨기지 않는다.

## 종목명 필드 (3개로 분리)

| 필드 | 내용 | 용도 |
|---|---|---|
| `name` | 미국=영문 실명칭, 한국=한글 종목명 | **표시** (표·카드 제목 아님, 아래 참조) |
| `label` | 한국어 라벨 (universe.py 정의) | **정렬·검색·카드 제목** |
| `official_name` | 실명칭 (한국은=name) | title(호버)·카드 2번째 줄 |

★ 카드는 **항상 `label`(한국어) 을 제목**으로 쓴다. 티커는 그 아래
  `코드 · 카테고리 · 테마` 메타 줄로 내린다. 카드의 `name` 은 표시용이고
  실제 카드 제목은 `label` 이다.
★ 공식 영문명(`official_name`)은 목록·카드에서 숨기고 **상세 헤더에서만**
  보여준다. 목록에 긴 영문 발행사명을 붙이면 이름보다 코드가 먼저 보인다.
★ 정렬 키는 수치 필드만 쓰므로 `name` 이 바뀌어도 영향 없다.
★ 한국 ETF 의 야후 longName 은 'Mirae Asset Maps Management - ...' 처럼
  발행사 법인명까지 붙고 띄쓰기가 깨진다 → 한국은 한글 이름 유지.

## 테마 필터

- 옵션은 **현재 시장 데이터에서 동적 생성** (`fillThemeOptions`).
  하드코딩하면 시장 전환 시 어긋난다.
- 테마는 **카테고리와 독립**. 같은 테마가 여러 카테고리에 걸칠 수 있다
  (한국 '방산' 은 테마(449450) + 해외지수(494840)).
  카테고리 선택에 종속시키면 반대 카테고리의 해당 테마가 빠진다.
- **검색 vs 테마 필터는 하나만 적용** (B 방식). 둘 다 좁히면 0건.

## 코드 관례

- 주석과 설명서는 **한국어**. 왜(why)를 쓴다.
- 프런트엔드는 **프레임워크 없음**. 바닐라 JS + 손으로 그린 SVG 차트.
- 파이썬은 `from __future__ import annotations` + 타입 힌트.
- 데이터는 JSON 을 git 에 커밋. DB 없음.
- 스크립트는 `python scripts/xxx.py` 로 직접 실행 가능해야 한다.

## 디자인 시스템

`styles.css` 끝의 **V3 리디자인** 블록이 시각 규칙의 기준이다.

- 폰트: Pretendard CDN 을 **비동기 `<link>` 로 주입**한다. 정적 `<link rel=stylesheet>` 로
  두면 CDN 이 느릴 때 파서·스크립트가 막혀 화면이 멈춘다(실측). 실패하면 시스템 폰트.
- 타입: 메타 12 / 보조 13 / 본문 15 / 카드 제목 17 / 섹션 21 / 화면 24~27.
  **12px 미만 금지** (차트 SVG 축만 11px 예외).
- 색: `--bg #eef1f5`, `--card #fff`, `--ink #191f28`, `--ink2 #4e5968`,
  `--ink3 #626d7a`, `--navy #172233`, `--gold #8a6508`, `--gold-bright #d0b06a`.
  `--ink3` 가 `#6b7684` 이면 bg 위에서 4.07:1 로 AA 미달이다. `#626d7a` 를 쓴다.
- 골드 텍스트는 `#8a6508` 만. `#d0b06a` 는 면·큰 강조에만 쓴다.
- 데스크톱은 중앙 1열(760px). `.card` 에 `max-width:760px;margin:auto`.
- 모바일(<=640)은 `.desktop-only` 표를 숨기고 `.mobile-only` 카드 목록을 보여준다.
  탐색·매수 표를 9~10px 로 줄여 7열을 밀어 넣지 않는다.
- 공통 카드 조각은 `js/ui.js` 의 `etfCardHtml()` / `signalPill()` /
  `etfIdentityHtml()` 을 쓴다.
- **종목명 우선**: 이름 15~17px/800~900, 티커 12px/600 `--ink3`.
  티커는 이름 아래 `코드 · 카테고리 · 테마` 메타 줄에 둔다.
  목록·카드에서 코드를 `<b>` 로 먼저 두지 않는다.
- 공식 영문명(`official_name`)은 목록에 쓰지 않고 상세 헤더에서만 보여준다.
- 모든 텍스트 대비 4.5:1 이상을 유지한다. 다크모드도 같다.
- **차트 SVG viewBox 폭은 실제 카드 콘텐츠 폭과 맞춘다.** `640×280` 고정 viewBox 를
  모바일 326px 카드에 넣으면 라벨 11px 가 실제 5.6px, 선 1.8px 가 0.9px 로 줄어든다.
  `chartWidth()` 가 모바일 `innerWidth-64`, 데스크톱 720 을 돌려준다.
- 모든 차트 선에 `vector-effect="non-scaling-stroke"` 를 준다.
- 차트 색은 `--chart-grid`, `--chart-close`, `--chart-ma50`, `--chart-ma200`,
  `--chart-band`, `--chart-support`, `--chart-resist` 토큰만 쓴다.
  ★ `--orange` 를 MA50 에 쓰면 리디자인 후 종가와 같은 네이비가 된다.
- 상세 차트는 기간 선택(1/3/5/10년) 하나만 둔다. 10년·2년을 세로로 쌓지 않는다.
- 지지·저항은 차트에 가까운 2+2만 표시하고, 가격 라벨은 19px 간격으로
  충돌을 피한다. 전체 레벨은 `자리` 탭 ladder 가 맡는다.
- 창 크기 변경 시 상세 화면이면 차트를 다시 그린다.

## 변경 후 반드시 할 것

```bash
python scripts/fetch_etf.py all
python scripts/validate_data.py
python scripts/backtest.py --refresh   # 백테스트 + 낙폭 + 점수 + 닮은 과거 + 차트 + 관계 + 공포지수
python scripts/cache_bust.py           # js/*.js · styles.css 해시 갱신
```

`validate_data.py` 가 실패하면 배포하지 않는다. 신호 플래그가 원시값과
안 맞으면(저점+10%/RSI 50 조건) 화면이 거짓말을 하게 된다.

## 배포

- `main` 에 push → GitHub Pages 가 자동 재배포 (저장소 Pages 설정: main / root)
- 데이터는 하루 1회(22:10 UTC) cron 이 갱신 (`update-data.yml`)
- `index.html` 의 스크립트 버전은 `cache_bust.py` 가 내용 해시로 바꾼다

## 도움 되는 명령

```bash
# 백테스트 결과만 다시 보기
python scripts/backtest.py

# 상세 화면 데이터만 다시 만들기
python scripts/analog.py
python scripts/series.py
python scripts/relations.py

# 특정 시장만 수집
python scripts/fetch_etf.py kr

# 로컬 미리보기
python -m http.server 8000
```
