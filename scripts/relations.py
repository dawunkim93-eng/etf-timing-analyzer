"""종목 간 관계 — ETF 상세의 '관계' 탭.

같은 기간 일간 수익률의 상관계수를 구해 종목마다 상위 peer 를 저장한다.
10년 캐시를 쓰되, 기본은 최근 3년(756거래일)이다. 오래된 관계보다
지금 같이 움직이는 종목을 보여주는 게 목적이기 때문이다.

用法:
    python scripts/relations.py
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from universe import MARKETS  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
US_CACHE = DATA_DIR / ".backtest_cache.json"
KR_CACHE = DATA_DIR / ".kr_cache.json"
OUT = DATA_DIR / "relations.json"

WINDOW_DAYS = 756
MIN_OVERLAP = 120
TOP_N = 5


def rnd(v, d=3):
    if v is None:
        return None
    return round(float(v), d)


def load_market_bars(market: str) -> dict[str, list[dict]]:
    if market == "us":
        raw = json.loads(US_CACHE.read_text(encoding="utf-8"))
        return {code: rec["bars"] for code, rec in raw.items() if rec.get("bars")}
    raw = json.loads(KR_CACHE.read_text(encoding="utf-8"))
    return {code: bars for code, bars in raw.items() if bars}


def return_map(bars: list[dict]) -> dict[str, float]:
    """최근 WINDOW_DAYS 구간의 날짜→일간 수익률."""
    tail = bars[-WINDOW_DAYS - 1:]
    out: dict[str, float] = {}
    for prev, cur in zip(tail, tail[1:]):
        if prev["c"]:
            out[cur["d"]] = cur["c"] / prev["c"] - 1.0
    return out


def pearson(xs: list[float], ys: list[float]) -> float | None:
    n = len(xs)
    if n < 2:
        return None
    mx = sum(xs) / n
    my = sum(ys) / n
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    vx = sum((x - mx) ** 2 for x in xs)
    vy = sum((y - my) ** 2 for y in ys)
    if vx <= 0 or vy <= 0:
        return None
    return cov / (vx ** 0.5 * vy ** 0.5)


def main() -> None:
    out = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "window_days": WINDOW_DAYS,
        "min_overlap": MIN_OVERLAP,
        "top_n": TOP_N,
        "method": "일간 수익률 피어슨 상관. 최근 3년, 겹치는 날짜만 사용.",
        "caveats": [
            "상관은 인과가 아니며, 시장 전체가 같이 움직이면 값이 높게 나온다.",
            "최근 3년 기준이라 오래된 관계는 반영하지 않는다.",
        ],
        "markets": {},
    }
    for market in ("us", "kr"):
        bars_by_code = load_market_bars(market)
        rows = {
            c: {"label": n, "category": cat, "theme": th}
            for c, n, cat, th in MARKETS[market]["etfs"]  # type: ignore[index]
        }
        rets = {
            code: return_map(bars)
            for code, bars in bars_by_code.items()
            if code in rows and bars
        }
        codes = sorted(rets)
        by_code: dict[str, dict] = {}
        as_of = None
        for code in codes:
            bars = bars_by_code[code]
            as_of = max(as_of or bars[-1]["d"], bars[-1]["d"])
            peers = []
            for other in codes:
                if other == code:
                    continue
                common = sorted(set(rets[code]) & set(rets[other]))
                if len(common) < MIN_OVERLAP:
                    continue
                corr = pearson(
                    [rets[code][d] for d in common],
                    [rets[other][d] for d in common],
                )
                if corr is None:
                    continue
                peers.append({
                    "code": other,
                    "corr": rnd(corr),
                    "n": len(common),
                    "label": rows[other]["label"],
                    "category": rows[other]["category"],
                    "theme": rows[other]["theme"],
                })
            peers.sort(key=lambda p: p["corr"], reverse=True)
            by_code[code] = {
                "as_of": bars[-1]["d"],
                "label": rows[code]["label"],
                "category": rows[code]["category"],
                "theme": rows[code]["theme"],
                "peers": peers[:TOP_N],
            }
        out["markets"][market] = {"as_of": as_of, "by_code": by_code}
        print(f"  {market.upper()}: {len(by_code)}종목")
    OUT.write_text(
        json.dumps(out, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"  → {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
