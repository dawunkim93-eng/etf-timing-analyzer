"""종목별 주봉 시계열 — ETF 상세 차트용.

10년 일봉 캐시를 ISO 주 단위로 묶어 주봉 종가·고가·저가, 주봉 RSI,
MA50/200 을 만든다. 화면은 ETF 상세에 들어갈 때만 이 파일을 받는다.

★ 시가(open)는 캐시에 없다 ★
일봉 캐시는 종가·고가·저가만 저장한다. 시가를 지어내지 않고
'주봉 종가 + 고저 범위'를 그린다. 캔들은 쓰지 않는다.

用法:
    python scripts/series.py
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from backtest import rsi_series  # noqa: E402
from universe import MARKETS  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
US_CACHE = DATA_DIR / ".backtest_cache.json"
KR_CACHE = DATA_DIR / ".kr_cache.json"


def rnd(v, d=2):
    if v is None:
        return None
    return round(float(v), d)


def sma_series(values: list[float], n: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    total = 0.0
    for i, v in enumerate(values):
        total += v
        if i >= n:
            total -= values[i - n]
        if i >= n - 1:
            out[i] = total / n
    return out


def to_weekly_ohlc(bars: list[dict]) -> list[dict]:
    """일봉 → 주봉. 주 안의 고가·저가를 유지하고 마지막 종가를 쓴다."""
    import datetime as dt

    weeks: dict[tuple[int, int], dict] = {}
    for b in bars:
        d = dt.date.fromisoformat(b["d"])
        key = d.isocalendar()[:2]
        row = weeks.get(key)
        if row is None:
            weeks[key] = {"d": b["d"], "c": b["c"], "lo": b["lo"], "hi": b["hi"]}
        else:
            row["d"] = b["d"]
            row["c"] = b["c"]
            row["lo"] = min(row["lo"], b["lo"])
            row["hi"] = max(row["hi"], b["hi"])
    return [weeks[k] for k in sorted(weeks)]


def build_one(bars: list[dict]) -> dict:
    weekly = to_weekly_ohlc(bars)
    closes = [b["c"] for b in weekly]
    rsi = rsi_series(closes, 14)
    ma50 = sma_series(closes, 50)
    ma200 = sma_series(closes, 200)
    return {
        "d": [b["d"] for b in weekly],
        "c": [rnd(v) for v in closes],
        "lo": [rnd(b["lo"]) for b in weekly],
        "hi": [rnd(b["hi"]) for b in weekly],
        "ma50": [rnd(v) for v in ma50],
        "ma200": [rnd(v) for v in ma200],
        "rsi": [rnd(v, 1) for v in rsi],
    }


def load_market_bars(market: str) -> dict[str, list[dict]]:
    if market == "us":
        raw = json.loads(US_CACHE.read_text(encoding="utf-8"))
        return {code: rec["bars"] for code, rec in raw.items() if rec.get("bars")}
    raw = json.loads(KR_CACHE.read_text(encoding="utf-8"))
    return {code: bars for code, bars in raw.items() if bars}


def main() -> None:
    for market in ("us", "kr"):
        bars_by_code = load_market_bars(market)
        rows = {
            c: {"label": n, "category": cat, "theme": th}
            for c, n, cat, th in MARKETS[market]["etfs"]  # type: ignore[index]
        }
        by_code: dict[str, dict] = {}
        as_of = None
        for code, meta in rows.items():
            bars = bars_by_code.get(code)
            if not bars:
                continue
            as_of = max(as_of or bars[-1]["d"], bars[-1]["d"])
            one = build_one(bars)
            one.update(meta)
            one["as_of"] = bars[-1]["d"]
            by_code[code] = one
        out = {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "market": market,
            "as_of": as_of,
            "timeframe": "weekly",
            "note": "주봉 종가·고가·저가. 시가는 캐시에 없어 그리지 않는다.",
            "by_code": by_code,
        }
        path = DATA_DIR / f"series_{market}.json"
        path.write_text(
            json.dumps(out, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        print(f"  {market.upper()}: {len(by_code)}종목 → {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
