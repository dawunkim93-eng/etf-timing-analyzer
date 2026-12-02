"""종목별 '닮은 과거' — 현재와 비슷한 국면에서 그 뒤 어떻게 움직였나.

화면 ETF 상세의 '닮은 과거' 탭이 쓴다. 손으로 숫자를 적지 않고
10년 일봉 캐시에서 다시 계산한다.

방법
----
시점 t 에서 알 수 있는 값만 쓴다.
  - 52주 고점 대비 낙폭 버킷 (universe.DEPTH_BUCKETS)
  - 주봉 RSI(14) 버킷
  - 200일선 위/아래

그 상태와 같은 과거 날을 모아 t+1 종가부터 21/63/126거래일 뒤
수익률을 잰다. 미래 데이터를 특징으로 쓰지 않는다(look-ahead 없음).

★ 표본이 적으면 지우지 않는다 ★
종목별 표본 n 이 MIN_N 미만이면 유니버스 전체의 같은 상태 통계로
fallback 하고 화면에 fallback=true 를 넘긴다. 그래도 부족하면
시장 전체 통계로 내려가고 fallback_level 로 표시한다.

★ 겹치는 구간 ★
63일 창이 주 단위로 겹친다. 그래서 n 이 곧 독립 표본 수는 아니다.
이 한계는 caveats 에 남기고 화면에서도 그대로 보여준다.

用法:
    python scripts/analog.py
"""

from __future__ import annotations

import json
import sys
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from backtest import weekly_rsi_map  # noqa: E402
from universe import DEPTH_BUCKETS, MARKETS, depth_bucket  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
US_CACHE = DATA_DIR / ".backtest_cache.json"
KR_CACHE = DATA_DIR / ".kr_cache.json"
OUT = DATA_DIR / "analog.json"

HORIZONS = [21, 63, 126]
WINDOW_52W = 252
MA_LONG = 200
MIN_N = 20
RSI_BUCKETS = [
    ("≤30", float("-inf"), 30.0),
    ("30~40", 30.0, 40.0),
    ("40~50", 40.0, 50.0),
    ("50~60", 50.0, 60.0),
    ("60+", 60.0, float("inf")),
]
MA_SIDES = ("위", "아래")


def rnd(v, d=2):
    if v is None:
        return None
    return round(float(v), d)


def pct(a: float, b: float) -> float | None:
    if not a:
        return None
    return (b / a - 1.0) * 100.0


def rolling_min_max(values: list[float], window: int) -> tuple[list[float | None], list[float | None]]:
    """각 시점에서 끝나는 window 개 값의 최소·최대 (O(n))."""
    mins: list[float | None] = [None] * len(values)
    maxs: list[float | None] = [None] * len(values)
    minq: deque[int] = deque()
    maxq: deque[int] = deque()
    for i, v in enumerate(values):
        while minq and values[minq[-1]] >= v:
            minq.pop()
        minq.append(i)
        while maxq and values[maxq[-1]] <= v:
            maxq.pop()
        maxq.append(i)
        while minq and minq[0] <= i - window:
            minq.popleft()
        while maxq and maxq[0] <= i - window:
            maxq.popleft()
        if i >= window - 1:
            mins[i] = values[minq[0]]
            maxs[i] = values[maxq[0]]
    return mins, maxs


def rolling_mean(values: list[float], window: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    total = 0.0
    for i, v in enumerate(values):
        total += v
        if i >= window:
            total -= values[i - window]
        if i >= window - 1:
            out[i] = total / window
    return out


def rsi_bucket(rsi: float | None) -> str | None:
    if rsi is None:
        return None
    for label, lo, hi in RSI_BUCKETS:
        if lo < rsi <= hi:
            return label
    return "60+"


def summarize(returns: list[float]) -> dict:
    if not returns:
        return {
            "n": 0,
            "win_pct": None,
            "avg_pct": None,
            "median_pct": None,
            "p25_pct": None,
            "p75_pct": None,
            "best_pct": None,
            "worst_pct": None,
            "low_sample": True,
        }
    ordered = sorted(returns)
    n = len(ordered)

    def q(p: float) -> float:
        if n == 1:
            return ordered[0]
        pos = (n - 1) * p
        lo = int(pos)
        hi = min(lo + 1, n - 1)
        frac = pos - lo
        return ordered[lo] * (1 - frac) + ordered[hi] * frac

    return {
        "n": n,
        "win_pct": rnd(100.0 * sum(1 for r in ordered if r > 0) / n, 1),
        "avg_pct": rnd(sum(ordered) / n),
        "median_pct": rnd(q(0.5)),
        "p25_pct": rnd(q(0.25)),
        "p75_pct": rnd(q(0.75)),
        "best_pct": rnd(ordered[-1]),
        "worst_pct": rnd(ordered[0]),
        "low_sample": n < MIN_N,
    }


def load_market_bars(market: str) -> dict[str, list[dict]]:
    """market → {code: bars} (10년 일봉 캐시)."""
    if market == "us":
        raw = json.loads(US_CACHE.read_text(encoding="utf-8"))
        return {code: rec["bars"] for code, rec in raw.items() if rec.get("bars")}
    raw = json.loads(KR_CACHE.read_text(encoding="utf-8"))
    return {code: bars for code, bars in raw.items() if bars}


def analyze_one(bars: list[dict], meta: dict) -> dict | None:
    if len(bars) < WINDOW_52W + 2:
        return {
            "available": False,
            "reason": "52주 이력 부족",
            "as_of": bars[-1]["d"] if bars else None,
            "label": meta["label"],
            "category": meta["category"],
            "theme": meta["theme"],
        }

    dates = [b["d"] for b in bars]
    closes = [b["c"] for b in bars]
    highs = [b["hi"] for b in bars]
    lows = [b["lo"] for b in bars]
    rsi_map = weekly_rsi_map(bars)
    rsi_values = [rsi_map.get(d) for d in dates]
    mins, maxs = rolling_min_max(closes, WINDOW_52W)
    ma200 = rolling_mean(closes, MA_LONG)

    # 날짜별 상태와 그 날의 인덱스
    state_by_day: list[tuple[str, str, str] | None] = [None] * len(bars)
    for i in range(WINDOW_52W - 1, len(bars)):
        hi52 = maxs[i]
        close = closes[i]
        rsi = rsi_values[i]
        ma = ma200[i]
        if hi52 is None or rsi is None or ma is None:
            continue
        from_high = pct(hi52, close)
        db = depth_bucket(from_high)
        rb = rsi_bucket(rsi)
        if rb is None:
            continue
        ms = "위" if close >= ma else "아래"
        state_by_day[i] = (db, rb, ms)

    # 상태→인덱스 그룹
    groups: dict[tuple[str, str, str], list[int]] = {}
    for i, st in enumerate(state_by_day):
        if st is not None:
            groups.setdefault(st, []).append(i)

    last_i = len(bars) - 1
    current_state = state_by_day[last_i]
    if current_state is None:
        return {
            "available": False,
            "reason": "현재 상태 계산 불가",
            "as_of": dates[-1],
            "label": meta["label"],
            "category": meta["category"],
            "theme": meta["theme"],
        }

    # 종목별 현재 상태 통계
    idxs = groups.get(current_state, [])
    stats: dict[str, dict] = {}
    for h in HORIZONS:
        rets = []
        for i in idxs:
            j = i + h
            if j < len(bars):
                r = pct(closes[i], closes[j])
                if r is not None:
                    rets.append(r)
        stats[str(h)] = summarize(rets)

    return {
        "available": True,
        "as_of": dates[-1],
        "price": rnd(closes[-1]),
        "from_high_pct": rnd(pct(maxs[last_i], closes[-1])),
        "from_low_pct": rnd(pct(mins[last_i], closes[-1])),
        "rsi_weekly": rnd(rsi_values[last_i], 1),
        "ma200_side": current_state[2],
        "current": {
            "depth_bucket": current_state[0],
            "rsi_bucket": current_state[1],
            "ma200_side": current_state[2],
            "key": f"{current_state[0]}|{current_state[1]}|{current_state[2]}",
        },
        "stats": stats,
        "fallback": None,
        "label": meta["label"],
        "category": meta["category"],
        "theme": meta["theme"],
    }


def build_market(market: str) -> dict:
    bars_by_code = load_market_bars(market)
    rows = {row["code"]: row for row in (
        {"code": c, "label": n, "category": cat, "theme": th}
        for c, n, cat, th in MARKETS[market]["etfs"]  # type: ignore[index]
    )}
    by_code: dict[str, dict] = {}
    all_groups: dict[str, dict[str, list[float]]] = {}
    as_of = None

    # 1차: 종목별 상태·그룹 수집
    per_code_groups: dict[str, dict[str, list[int]]] = {}
    per_code_bars: dict[str, list[dict]] = {}
    for code, meta in rows.items():
        bars = bars_by_code.get(code)
        if not bars:
            by_code[code] = {
                "available": False,
                "reason": "10년 캐시 없음",
                "label": meta["label"],
                "category": meta["category"],
                "theme": meta["theme"],
            }
            continue
        as_of = max(as_of or bars[-1]["d"], bars[-1]["d"])
        per_code_bars[code] = bars
        # 그룹만 다시 계산 (analyze_one 과 중복이지만 메모리를 아낀다)
        dates = [b["d"] for b in bars]
        closes = [b["c"] for b in bars]
        rsi_map = weekly_rsi_map(bars)
        rsi_values = [rsi_map.get(d) for d in dates]
        _, maxs = rolling_min_max(closes, WINDOW_52W)
        ma200 = rolling_mean(closes, MA_LONG)
        groups: dict[tuple[str, str, str], list[int]] = {}
        for i in range(WINDOW_52W - 1, len(bars)):
            if maxs[i] is None or rsi_values[i] is None or ma200[i] is None:
                continue
            db = depth_bucket(pct(maxs[i], closes[i]))
            rb = rsi_bucket(rsi_values[i])
            if rb is None:
                continue
            ms = "위" if closes[i] >= ma200[i] else "아래"
            groups.setdefault((db, rb, ms), []).append(i)
        per_code_groups[code] = groups
        for (db, rb, ms), idxs in groups.items():
            key = f"{db}|{rb}|{ms}"
            bucket = all_groups.setdefault(key, {str(h): [] for h in HORIZONS})
            for h in HORIZONS:
                for i in idxs:
                    j = i + h
                    if j < len(bars):
                        r = pct(closes[i], closes[j])
                        if r is not None:
                            bucket[str(h)].append(r)

    # 유니버스 통계
    universe: dict[str, dict] = {}
    for key, by_h in all_groups.items():
        universe[key] = {
            str(h): summarize(by_h[str(h)])
            for h in HORIZONS
        }
    universe_all = {
        str(h): summarize(
            [r for key in all_groups for r in all_groups[key][str(h)]]
        )
        for h in HORIZONS
    }

    # 2차: 종목별 현재 상태 + fallback
    for code, meta in rows.items():
        bars = per_code_bars.get(code)
        if not bars:
            continue
        one = analyze_one(bars, meta)
        if not one or not one.get("available"):
            by_code[code] = one or {
                "available": False,
                "label": meta["label"],
                "category": meta["category"],
                "theme": meta["theme"],
            }
            continue
        key = one["current"]["key"]
        uni = universe.get(key)
        merged: dict[str, dict] = {}
        fallback_level = None
        for h in HORIZONS:
            hs = str(h)
            s = one["stats"][hs]
            if s["n"] >= MIN_N:
                merged[hs] = s
            elif uni and uni[hs]["n"] > 0:
                merged[hs] = {**uni[hs], "fallback_from": "universe"}
                fallback_level = "universe"
            else:
                merged[hs] = {**universe_all[hs], "fallback_from": "market_all"}
                fallback_level = "market_all"
        one["stats"] = merged
        one["fallback"] = fallback_level
        one["universe_stats"] = uni
        by_code[code] = one

    return {
        "as_of": as_of,
        "by_code": by_code,
        "universe": universe,
        "universe_all": universe_all,
    }


def main() -> None:
    out = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "method": "52주 고점 대비 낙폭 버킷 + 주봉 RSI 버킷 + 200일선 위/아래",
        "horizons": HORIZONS,
        "min_n": MIN_N,
        "window_52w": WINDOW_52W,
        "features": {
            "depth_buckets": [b[0] for b in DEPTH_BUCKETS],
            "rsi_buckets": [b[0] for b in RSI_BUCKETS],
            "ma200_sides": list(MA_SIDES),
        },
        "caveats": [
            "forward 구간(63일)이 주 단위로 겹쳐 n 은 독립 표본 수가 아니다.",
            "지금 살아있는 ETF 로 돌아간 표본이라 상장폐지된 ETF 가 빠져 있다(생존 편향).",
            "거래비용·세금·환율을 반영하지 않았다.",
            "종목별 표본이 적으면 유니버스 통계로 fallback 하며 fallback 필드에 표시한다.",
        ],
        "markets": {},
    }
    for market in ("us", "kr"):
        print(f"  {market.upper()} 닮은 과거 계산")
        out["markets"][market] = build_market(market)
        print(f"    → {len(out['markets'][market]['by_code'])}종목")
    OUT.write_text(
        json.dumps(out, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"  → {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
