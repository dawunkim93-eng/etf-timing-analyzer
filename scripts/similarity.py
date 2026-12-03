"""차트 모양이 닮은 과거 — ETF 상세의 '닮은 과거' 탭.

최근 26주/52주 수익률 곡선을 z-score 로 정규화해 과거 window 와 비교하고,
상위 10개의 이후 4/13/26주 실제 수익률을 집계한다.

★ 미래 정보를 닮은 차트 선택에 쓰지 않는다 ★
window 비교는 그 시점까지의 종가만 쓴다. forward 수익률은 결과 측정에만 쓴다.
겹치는 window 와 생존 편향은 caveat 로 남긴다.

用法:
    python scripts/similarity.py
"""

from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
OUT = DATA_DIR / "chart_analog.json"

WINDOWS = [26, 52]
HORIZONS = [4, 13, 26]  # 주 단위 (약 1/3/6개월)
TOP_N = 10
MIN_CANDIDATES = 5
SHAPE_POINTS = 12


def rnd(v, d=2):
    if v is None:
        return None
    return round(float(v), d)


def pct(a: float | None, b: float | None) -> float | None:
    if a is None or b is None or not a:
        return None
    return (b / a - 1.0) * 100.0


def zscore(values: list[float]) -> list[float] | None:
    if len(values) < 2:
        return None
    mean = sum(values) / len(values)
    var = sum((v - mean) ** 2 for v in values) / len(values)
    if var <= 0:
        return None
    sd = math.sqrt(var)
    return [(v - mean) / sd for v in values]


def shape_of(closes: list[float], start: int, length: int) -> list[float] | None:
    """구간 시작 대비 누적 수익률(%) — 차트 모양 표시용."""
    if start < 0 or start + length > len(closes):
        return None
    base = closes[start]
    if not base:
        return None
    return [rnd(pct(base, closes[start + i]), 2) for i in range(length)]


def downsample(values: list[float], points: int = SHAPE_POINTS) -> list[float]:
    if len(values) <= points:
        return [rnd(v, 2) for v in values]
    out = []
    for i in range(points):
        idx = round(i * (len(values) - 1) / (points - 1))
        out.append(rnd(values[idx], 2))
    return out


def pearson(xs: list[float], ys: list[float]) -> float | None:
    n = len(xs)
    if n < 2 or n != len(ys):
        return None
    mx = sum(xs) / n
    my = sum(ys) / n
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    vx = sum((x - mx) ** 2 for x in xs)
    vy = sum((y - my) ** 2 for y in ys)
    if vx <= 0 or vy <= 0:
        return None
    return cov / math.sqrt(vx * vy)


def summarize(returns: list[float]) -> dict:
    if not returns:
        return {"n": 0, "win_pct": None, "avg_pct": None, "median_pct": None,
                "p25_pct": None, "p75_pct": None, "best_pct": None, "worst_pct": None}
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
    }


def analyze_window(series: dict, length: int) -> dict:
    closes = series.get("c") or []
    dates = series.get("d") or []
    n = len(closes)
    hmax = max(HORIZONS)
    if n < length + hmax + 2:
        return {"available": False, "reason": "이력 부족"}

    cur_start = n - length
    cur_shape = shape_of(closes, cur_start, length)
    cur_z = zscore([math.log(closes[cur_start + i] / closes[cur_start]) for i in range(length)])
    if not cur_shape or not cur_z:
        return {"available": False, "reason": "현재 구간 계산 불가"}

    # 후보 window 는 현재 window 와 겹치지 않고, forward 결과가 있는 것만.
    candidates = []
    for e in range(length - 1, n - length):
        if e + hmax >= n:
            continue
        start = e - length + 1
        if start < 0:
            continue
        z = zscore([math.log(closes[start + i] / closes[start]) for i in range(length)])
        if not z:
            continue
        sim = pearson(cur_z, z)
        if sim is None:
            continue
        shape = shape_of(closes, start, length)
        if not shape:
            continue
        candidates.append({
            "end_date": dates[e],
            "similarity": rnd(sim, 3),
            "shape": downsample(shape),
            "forward": {str(h): rnd(pct(closes[e], closes[e + h])) for h in HORIZONS},
        })

    candidates.sort(key=lambda x: x["similarity"], reverse=True)
    top = candidates[:TOP_N]
    if len(top) < MIN_CANDIDATES:
        return {"available": False, "reason": "유사 구간 부족"}

    stats = {
        str(h): summarize([m["forward"][str(h)] for m in top if m["forward"][str(h)] is not None])
        for h in HORIZONS
    }
    return {
        "available": True,
        "window_weeks": length,
        "current_shape": downsample(cur_shape),
        "matches": top,
        "stats": stats,
        "top_similarity": top[0]["similarity"] if top else None,
        "weak_match": bool(top and top[0]["similarity"] < 0.5),
    }


def main() -> None:
    out = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "method": "최근 26/52주 누적 로그수익률 z-score + 피어슨 상관, 상위 10개",
        "windows": WINDOWS,
        "horizons_weeks": HORIZONS,
        "top_n": TOP_N,
        "min_candidates": MIN_CANDIDATES,
        "caveats": [
            "차트 모양이 닮았다는 것은 미래가 같다는 뜻이 아니다.",
            "과거 window 가 겹쳐 표본이 독립적이지 않다.",
            "지금 살아있는 ETF 만 표본에 들어가 생존 편향이 있다.",
            "주봉 종가 기준이며, 4/13/26주 후 수익률은 거래비용·세금을 빼지 않았다.",
        ],
        "markets": {},
    }
    for market in ("us", "kr"):
        path = DATA_DIR / f"series_{market}.json"
        series_doc = json.loads(path.read_text(encoding="utf-8"))
        by_code = series_doc.get("by_code") or {}
        out_market: dict[str, dict] = {}
        for code, s in by_code.items():
            base = {
                "label": s.get("label") or code,
                "category": s.get("category"),
                "theme": s.get("theme"),
                "as_of": s.get("as_of"),
            }
            windows = {str(w): analyze_window(s, w) for w in WINDOWS}
            available = any(v.get("available") for v in windows.values())
            if not available:
                out_market[code] = {**base, "available": False,
                                    "reason": "유사 차트를 계산할 이력이 부족"}
                continue
            out_market[code] = {**base, "available": True, "windows": windows}
        out["markets"][market] = {"as_of": series_doc.get("as_of"), "by_code": out_market}
        print(f"  {market.upper()}: {len(out_market)}종목")
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  → {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
