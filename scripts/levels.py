"""지지·저항 레벨 — ETF 상세의 '자리' 탭.

10년 주봉 고저에서 swing pivot 을 찾아 가까운 가격대를 군집화한다.
ATR 로 허용 폭을 정하고, 최근 터치일수록 높은 점수를 준다.

★ 참고용이다 ★
지지·저항은 확률이나 예측값이 아니다. 매수·매도 신호 점수에도 넣지 않는다.
화면에도 "관찰된 가격대"라고 명시한다.

用法:
    python scripts/levels.py
"""

from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from universe import MARKETS  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
OUT = DATA_DIR / "levels.json"

PIVOT_K = 3
MIN_WEEKS = 60
TOP_LEVELS = 6
MAX_DISTANCE_PCT = 30.0
RR_MAX_DISTANCE_PCT = 12.0
ATR_PERIOD = 14
ATR_TOL_MIN = 1.5
ATR_TOL_MAX = 3.0
POSITION_WINDOWS = [("w52", 52), ("w156", 156), ("w260", 260)]


def rnd(v, d=2):
    if v is None:
        return None
    return round(float(v), d)


def pct(a: float | None, b: float | None) -> float | None:
    if a is None or b is None or not a:
        return None
    return (b / a - 1.0) * 100.0


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def atr_pct(series: dict) -> float | None:
    highs = series.get("hi") or []
    lows = series.get("lo") or []
    closes = series.get("c") or []
    n = min(len(highs), len(lows), len(closes))
    if n < ATR_PERIOD + 2:
        return None
    trs = []
    for i in range(1, n):
        tr = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
        trs.append(tr)
    atr = sum(trs[-ATR_PERIOD:]) / ATR_PERIOD
    if not closes[-1]:
        return None
    return atr / closes[-1] * 100.0


def find_pivots(series: dict) -> list[dict]:
    highs = series.get("hi") or []
    lows = series.get("lo") or []
    dates = series.get("d") or []
    n = min(len(highs), len(lows), len(dates))
    pivots: list[dict] = []
    # 좌우 k봉을 모두 확인해야 확정된 pivot 이다 (마지막 k봉은 제외).
    for i in range(PIVOT_K, n - PIVOT_K):
        win_h = highs[i - PIVOT_K: i + PIVOT_K + 1]
        win_l = lows[i - PIVOT_K: i + PIVOT_K + 1]
        if highs[i] >= max(win_h) and highs[i] > max(win_h[:PIVOT_K] + win_h[PIVOT_K + 1:] or [highs[i]]):
            pivots.append({"price": highs[i], "date": dates[i], "index": i})
        elif lows[i] <= min(win_l) and lows[i] < min(win_l[:PIVOT_K] + win_l[PIVOT_K + 1:] or [lows[i]]):
            pivots.append({"price": lows[i], "date": dates[i], "index": i})
    return pivots


def cluster_pivots(pivots: list[dict], n_bars: int, tol_pct: float) -> list[dict]:
    if not pivots:
        return []
    ordered = sorted(pivots, key=lambda p: p["price"])
    tol = tol_pct / 100.0
    clusters: list[dict] = []
    for p in ordered:
        if not clusters:
            clusters.append({"price_sum": p["price"], "weight": 1.0, "touches": 1,
                             "last_date": p["date"], "last_index": p["index"]})
            continue
        cur = clusters[-1]
        mean = cur["price_sum"] / cur["weight"]
        if abs(p["price"] - mean) <= mean * tol:
            weight = cur["weight"] + 1.0
            cur["price_sum"] += p["price"]
            cur["weight"] = weight
            cur["touches"] += 1
            if p["index"] >= cur["last_index"]:
                cur["last_index"] = p["index"]
                cur["last_date"] = p["date"]
        else:
            clusters.append({"price_sum": p["price"], "weight": 1.0, "touches": 1,
                             "last_date": p["date"], "last_index": p["index"]})

    # 최근성 가중치: 최근 2년 안의 터치를 더 무겁게.
    out = []
    for c in clusters:
        age = max(0, n_bars - 1 - c["last_index"])
        recency = 1.0 / (1.0 + age / 104.0)
        raw = c["touches"] * recency
        out.append({
            "price": c["price_sum"] / c["weight"],
            "touches": c["touches"],
            "raw": raw,
            "last_date": c["last_date"],
        })
    max_raw = max(c["raw"] for c in out) or 1.0
    for c in out:
        c["score"] = round(100.0 * c["raw"] / max_raw, 1)
        c.pop("raw", None)
    return out


def percentile(values: list[float], price: float) -> float | None:
    if not values or price is None:
        return None
    return round(100.0 * sum(1 for v in values if v <= price) / len(values), 1)


def analyze(series: dict, etf: dict) -> dict:
    label = series.get("label") or etf.get("label") or etf.get("name") or etf.get("code")
    base = {
        "label": label,
        "category": series.get("category") or etf.get("category"),
        "theme": series.get("theme") or etf.get("theme"),
    }
    closes = series.get("c") or []
    dates = series.get("d") or []
    if len(closes) < MIN_WEEKS:
        return {**base, "available": False, "reason": "주봉 이력 부족", "as_of": dates[-1] if dates else None}

    price = etf.get("price") or closes[-1]
    tol = atr_pct(series)
    tol_pct = max(ATR_TOL_MIN, min(ATR_TOL_MAX, (tol or ATR_TOL_MIN) * 0.75))
    pivots = find_pivots(series)
    clusters = cluster_pivots(pivots, len(closes), tol_pct)

    supports = []
    resistances = []
    for c in clusters:
        d = pct(price, c["price"])
        if d is None or abs(d) > MAX_DISTANCE_PCT:
            continue
        row = {
            "price": rnd(c["price"]),
            "distance_pct": rnd(d),
            "touches": c["touches"],
            "score": c["score"],
            "last_date": c["last_date"],
        }
        if c["price"] < price:
            supports.append(row)
        elif c["price"] > price:
            resistances.append(row)

    # 가까운 자리부터 보여준다. 강도(score)는 별도 표시한다.
    supports.sort(key=lambda x: abs(x["distance_pct"]))
    resistances.sort(key=lambda x: abs(x["distance_pct"]))
    supports = supports[:TOP_LEVELS]
    resistances = resistances[:TOP_LEVELS]

    refs = []
    for kind, field, name in (
        ("52w_high", "high_52w", "52주 고점"),
        ("52w_low", "low_52w", "52주 저점"),
        ("ma50", "ma50", "MA50"),
        ("ma200", "ma200", "MA200"),
    ):
        v = etf.get(field)
        if isinstance(v, (int, float)):
            refs.append({"kind": kind, "label": name, "price": rnd(v), "distance_pct": rnd(pct(price, v))})

    nearest_s = supports[0] if supports else None
    nearest_r = resistances[0] if resistances else None
    rr = None
    if nearest_s and nearest_r:
        if (abs(nearest_s["distance_pct"]) <= RR_MAX_DISTANCE_PCT
                and abs(nearest_r["distance_pct"]) <= RR_MAX_DISTANCE_PCT):
            up = nearest_r["price"] - price
            down = price - nearest_s["price"]
            rr = round(up / down, 2) if down else None

    position = {}
    for key, window in POSITION_WINDOWS:
        vals = closes[-window:] if len(closes) >= window else None
        position[key] = percentile(vals, price) if vals else None
    position["all"] = percentile(closes, price)

    return {
        **base,
        "available": True,
        "as_of": dates[-1] if dates else None,
        "price": rnd(price),
        "atr_pct": rnd(tol),
        "tolerance_pct": rnd(tol_pct),
        "supports": supports,
        "resistances": resistances,
        "references": refs,
        "nearest_support": nearest_s,
        "nearest_resistance": nearest_r,
        "risk_reward": rr,
        "position": position,
    }


def main() -> None:
    out = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "method": "주봉 swing pivot(좌우 3봉) + ATR 허용폭 군집 + 최근성 가중",
        "timeframe": "weekly",
        "pivot_k": PIVOT_K,
        "min_weeks": MIN_WEEKS,
        "top_levels": TOP_LEVELS,
        "max_distance_pct": MAX_DISTANCE_PCT,
        "rr_max_distance_pct": RR_MAX_DISTANCE_PCT,
        "caveats": [
            "지지·저항은 관찰된 가격대이며 확률이나 예측값이 아니다.",
            "주봉 pivot 기준이라 단기 일봉의 미세한 레벨은 반영하지 않는다.",
            "거래량은 쓰지 않았다. 터치 횟수와 최근성만 반영한다.",
            f"현재가 ±{MAX_DISTANCE_PCT:.0f}% 안의 가까운 레벨만 보여준다.",
            "매수·매도 신호 점수에는 반영하지 않는다.",
        ],
        "markets": {},
    }
    for market in ("us", "kr"):
        series_path = DATA_DIR / f"series_{market}.json"
        etf_path = DATA_DIR / f"etf_{market}.json"
        series = load_json(series_path)
        etfs = load_json(etf_path)
        by_series = series.get("by_code") or {}
        by_code: dict[str, dict] = {}
        as_of = None
        for e in etfs.get("etfs") or []:
            code = e.get("code")
            s = by_series.get(code)
            if not s:
                by_code[code] = {
                    "label": e.get("label") or e.get("name") or code,
                    "category": e.get("category"),
                    "theme": e.get("theme"),
                    "available": False,
                    "reason": "주봉 시계열 없음",
                }
                continue
            as_of = max(as_of or s.get("as_of") or "", s.get("as_of") or "")
            by_code[code] = analyze(s, e)
        out["markets"][market] = {"as_of": as_of, "by_code": by_code}
        print(f"  {market.upper()}: {len(by_code)}종목")
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  → {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
