"""데이터 무결성 검사.

배포 전에 반드시 돌린다. 화면이 깨진 상태로 올라가는 걸 막는 것이 목적이다.
여기서 실패하면 워크플로가 멈추고 기존 데이터가 그대로 남는다.

用法:
    python scripts/validate_data.py
"""

from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from universe import (  # noqa: E402
    BARS_FOR_52W,
    DEPTH_SWEET_SPOT,
    FG_HISTORY_DAYS,
    FG_RATINGS,
    MARKETS,
    MIN_BARS_NEW,
    MIN_BARS_STD,
    SCORE_DEPTH_POINTS,
    SCORE_MAX,
    SCORE_RSI_POINTS,
    buy_score,
    score_parts,
    REGIME_METHOD,
    REGIME_THRESHOLD,
    RSI_PERIOD,
    RSI_TIMEFRAME,
    SIGNAL_LOW_FROM_52W,
    SIGNAL_RSI_MAX,
    depth_bucket,
)

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
KST = timezone(timedelta(hours=9))

# 데이터가 이 시간보다 오래되면 경고. 갱신은 하루 1회이므로
# 24시간 + 한 번 걸러도 정상 범위로 보이게 30시간을 넘길 때만 경고한다.
STALE_HOURS = 30

errors: list[str] = []
warnings: list[str] = []
data_cache: dict = {}


def err(msg: str) -> None:
    errors.append(msg)


def warn(msg: str) -> None:
    warnings.append(msg)


def check_number(value, field: str, where: str, lo=None, hi=None) -> None:
    if value is None:
        return
    if not isinstance(value, (int, float)):
        err(f"{where}: {field} 가 숫자가 아님 ({value!r})")
        return
    if math.isnan(value) or math.isinf(value):
        err(f"{where}: {field} 이 NaN/Inf ({value!r})")
        return
    if lo is not None and value < lo:
        err(f"{where}: {field}={value} 가 하한({lo}) 아래")
    if hi is not None and value > hi:
        err(f"{where}: {field}={value} 가 상한({hi}) 위")


def validate_market(market: str) -> None:
    path = DATA_DIR / f"etf_{market}.json"
    if not path.exists():
        err(f"{path.name} 없음")
        return

    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        err(f"{path.name}: JSON 파싱 실패 ({exc})")
        return
    data_cache[market] = data

    where = path.name

    # --- 최상위 필드 ---
    for key in ("updated_at", "market", "etfs", "benchmark", "regime", "rules"):
        if key not in data:
            err(f"{where}: 최상위 필드 '{key}' 없음")

    if data.get("market") != market:
        err(f"{where}: market 값이 '{data.get('market')}' — '{market}' 이어야 함")

    # --- 갱신 신선도 ---
    upd = data.get("updated_at")
    if upd:
        try:
            ts = datetime.strptime(upd, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
            age_h = (datetime.now(timezone.utc) - ts).total_seconds() / 3600
            if age_h > STALE_HOURS:
                warn(f"{where}: 데이터가 {age_h:.1f} 시간 전 — 갱신 확인 필요")
        except ValueError:
            err(f"{where}: updated_at 형식 오류 ({upd!r})")

    # --- 국면 ---
    if data.get("regime") not in ("bull", "bear", None):
        err(f"{where}: regime 값이 '{data.get('regime')}' — bull/bear/None 이어야 함")

    bench = data.get("benchmark") or {}
    for key in ("ticker", "price", "ret_12m", "regime", "regime_since",
                "regime_dd", "regime_method"):
        if key not in bench:
            err(f"{where}: benchmark 에 '{key}' 없음")
    if bench.get("regime") not in ("bull", "bear"):
        err(f"{where}: benchmark.regime={bench.get('regime')!r} — bull/bear 이어야 함")
    if bench.get("regime_method") != REGIME_METHOD:
        err(f"{where}: benchmark.regime_method={bench.get('regime_method')!r} ≠ {REGIME_METHOD}")
    since = bench.get("regime_since")
    bdate = bench.get("date")
    if since and bdate and since > bdate:
        err(f"{where}: regime_since({since}) 가 데이터 날짜({bdate}) 보다 미래")
    # LT 규칙이면 지수 이력이 충분해야 한다 (전체 경로가 필요)
    if REGIME_METHOD == "lt20":
        bars_n = bench.get("regime_index_bars")
        if not isinstance(bars_n, int) or bars_n < 1000:
            err(f"{where}: LT 규칙인데 국면 판정용 지수 이력이 {bars_n}봉 — 1000봉 이상 필요")

    # --- 규칙 상수 일치 ---
    rules = data.get("rules") or {}
    if rules.get("low_from_52w") != SIGNAL_LOW_FROM_52W:
        err(f"{where}: rules.low_from_52w={rules.get('low_from_52w')} ≠ {SIGNAL_LOW_FROM_52W}")
    if rules.get("rsi_max") != SIGNAL_RSI_MAX:
        err(f"{where}: rules.rsi_max={rules.get('rsi_max')} ≠ {SIGNAL_RSI_MAX}")
    if rules.get("rsi_timeframe") != RSI_TIMEFRAME:
        err(f"{where}: rules.rsi_timeframe={rules.get('rsi_timeframe')} ≠ {RSI_TIMEFRAME}")
    if rules.get("rsi_period") != RSI_PERIOD:
        err(f"{where}: rules.rsi_period={rules.get('rsi_period')} ≠ {RSI_PERIOD}")
    if rules.get("regime_method") != REGIME_METHOD:
        err(f"{where}: rules.regime_method={rules.get('regime_method')} ≠ {REGIME_METHOD}")
    if rules.get("regime_threshold") != REGIME_THRESHOLD:
        err(f"{where}: rules.regime_threshold={rules.get('regime_threshold')} ≠ {REGIME_THRESHOLD}")
    if rules.get("min_bars_std") != MIN_BARS_STD:
        err(f"{where}: rules.min_bars_std={rules.get('min_bars_std')} ≠ {MIN_BARS_STD}")
    if rules.get("min_bars_new") != MIN_BARS_NEW:
        err(f"{where}: rules.min_bars_new={rules.get('min_bars_new')} ≠ {MIN_BARS_NEW}")
    # 매수 점수 규칙 — 화면이 쓰는 값과 데이터의 rules 가 같아야 한다
    if rules.get("score_max") != SCORE_MAX:
        err(f"{where}: rules.score_max={rules.get('score_max')} ≠ {SCORE_MAX}")
    if rules.get("score_depth_points") != SCORE_DEPTH_POINTS:
        err(f"{where}: rules.score_depth_points 가 universe.py 와 다름")
    if rules.get("score_rsi_points") != [[hi, p] for hi, p in SCORE_RSI_POINTS]:
        err(f"{where}: rules.score_rsi_points 가 universe.py 와 다름")

    # --- 종목 ---
    etfs = data.get("etfs") or []
    expected = len(MARKETS[market]["etfs"])  # type: ignore[index]
    if len(etfs) < expected * 0.8:
        err(f"{where}: 종목 {len(etfs)}개 — 정의된 {expected}개 중 80% 미만")

    seen: set[str] = set()
    for e in etfs:
        code = e.get("code", "?")
        w = f"{where}:{code}"
        if code in seen:
            err(f"{w}: ticker 중복")
        seen.add(code)

        for key in ("name", "category", "theme", "price", "change_pct",
                    "low_52w", "high_52w", "from_low_pct", "rsi", "ma200", "signal"):
            if key not in e:
                err(f"{w}: 필드 '{key}' 없음")

        check_number(e.get("price"), "price", w, lo=0)
        check_number(e.get("change_pct"), "change_pct", w, lo=-100, hi=100)
        check_number(e.get("low_52w"), "low_52w", w, lo=0)
        check_number(e.get("high_52w"), "high_52w", w, lo=0)
        check_number(e.get("from_low_pct"), "from_low_pct", w, lo=-100, hi=1000)
        check_number(e.get("from_high_pct"), "from_high_pct", w, lo=-100, hi=1000)
        check_number(e.get("rsi"), "rsi", w, lo=0, hi=100)
        check_number(e.get("ma50"), "ma50", w, lo=0)
        check_number(e.get("ma200"), "ma200", w, lo=0)

        # 저점이 고점보다 높으면 데이터 오류
        lo52, hi52 = e.get("low_52w"), e.get("high_52w")
        if isinstance(lo52, (int, float)) and isinstance(hi52, (int, float)) and lo52 > hi52:
            err(f"{w}: 52주 저점({lo52}) > 고점({hi52})")

        # 현재가가 저점보다 아래면 안 된다
        px = e.get("price")
        if isinstance(px, (int, float)) and isinstance(lo52, (int, float)) and px < lo52 * 0.98:
            err(f"{w}: 현재가({px}) 가 52주 저점({lo52}) 아래")

        # 신호 플래그가 원시값과 일치해야 한다
        sig = e.get("signal") or {}
        low_pct, rsi = e.get("from_low_pct"), e.get("rsi")
        expect_raw = (
            low_pct is not None and rsi is not None
            and low_pct <= SIGNAL_LOW_FROM_52W and rsi <= SIGNAL_RSI_MAX
        )
        if sig.get("raw_pass") != expect_raw:
            err(f"{w}: signal.raw_pass={sig.get('raw_pass')} 인데 "
                f"계산값은 {expect_raw} (저점+{low_pct}%, RSI {rsi})")
        expect_reg = expect_raw and data.get("regime") == "bear"
        if sig.get("regime_pass") != expect_reg:
            err(f"{w}: signal.regime_pass={sig.get('regime_pass')} 인데 계산값은 {expect_reg}")

        # --- 매수 점수 정합성 ---
        # 점수는 신호일 때만 의미가 있다. 원시값에서 다시 계산해 비교한다.
        depth_label, rsi_v = sig.get("depth_label"), e.get("rsi")
        expect_score = buy_score(depth_label, rsi_v) if expect_raw else None
        if sig.get("score") != expect_score:
            err(f"{w}: signal.score={sig.get('score')} 인데 계산값은 {expect_score} "
                f"(낙폭 {depth_label}, RSI {rsi_v})")
        parts = sig.get("score_parts")
        if expect_raw:
            expect_parts = score_parts(depth_label, rsi_v)
            if parts != expect_parts:
                err(f"{w}: signal.score_parts={parts} 인데 계산값은 {expect_parts}")
            elif sum(parts.values()) != sig.get("score"):
                err(f"{w}: score_parts 합({sum(parts.values())}) ≠ score({sig.get('score')})")
            else:
                for k, v in parts.items():
                    if not isinstance(v, int) or v < 0:
                        err(f"{w}: score_parts.{k}={v} 가 0 이상 정수가 아님")
                if not 0 <= (sig.get("score") or 0) <= SCORE_MAX:
                    err(f"{w}: score={sig.get('score')} 가 0~{SCORE_MAX} 범위 밖")
        elif parts is not None:
            err(f"{w}: 비신호인데 score_parts 가 있음 ({parts})")

        # --- RSI (주봉) 정합성 ---
        check_number(e.get("rsi"), "rsi", w, lo=0, hi=100)
        check_number(e.get("rsi_daily"), "rsi_daily", w, lo=0, hi=100)
        base = e.get("rsi_weekly_date")
        etf_date = e.get("date")
        if not base:
            err(f"{w}: rsi_weekly_date 없음 (주봉 기준일이 필수)")
        elif etf_date and base > etf_date:
            # ★ 미래정보 검사 ★
            err(f"{w}: rsi_weekly_date({base}) 가 데이터 날짜({etf_date}) 보다 미래")
        if e.get("rsi_timeframe") != RSI_TIMEFRAME:
            err(f"{w}: rsi_timeframe={e.get('rsi_timeframe')} ≠ {RSI_TIMEFRAME}")
        # 주봉 기준일은 요일이 금요일이어야 (주봉 = 주의 마지막 거래일)
        if base:
            import datetime as _dt
            try:
                bd = _dt.date.fromisoformat(base)
                if bd.weekday() != 4:   # 4 = 금요일
                    warn(f"{w}: 주봉 기준일 {base} 가 금요일이 아님 (휴장일 경우 가능)")
            except ValueError:
                err(f"{w}: rsi_weekly_date 형식 오류 ({base!r})")

        # --- 이력 등급 정합성 ---
        level = e.get("history_level")
        nbars = e.get("bars_count")
        if level not in ("standard", "new", "insufficient"):
            err(f"{w}: history_level={level!r} — standard/new/insufficient 이어야 함")
        elif isinstance(nbars, int):
            expect = (
                "standard" if nbars >= MIN_BARS_STD
                else "new" if nbars >= MIN_BARS_NEW
                else "insufficient"
            )
            if level != expect:
                err(f"{w}: history_level={level!r} 인데 봉 {nbars}개면 {expect!r} 이어야 함")
        if e.get("is_full_52w") != (isinstance(nbars, int) and nbars >= BARS_FOR_52W):
            err(f"{w}: is_full_52w 불일치 (봉 {nbars})")
        if not isinstance(e.get("history_weeks"), int) or e["history_weeks"] < 0:
            err(f"{w}: history_weeks 이상한 값 ({e.get('history_weeks')})")
        if not isinstance(e.get("low_ref_weeks"), int) or e["low_ref_weeks"] < 0:
            err(f"{w}: low_ref_weeks 이상한 값 ({e.get('low_ref_weeks')})")

        # 신호의 검증 여부 — standard 인데 verified=False 면 오류
        if level == "standard" and sig.get("verified") is not True:
            err(f"{w}: standard 등급인데 signal.verified={sig.get('verified')}")
        if level == "insufficient" and sig.get("raw_pass"):
            err(f"{w}: 이력부족(insufficient)인데 매수 신호가 TRUE — 승격되면 안 됨")

        # 낙폭 버킷 — from_high_pct 와 일치해야 한다
        expect_bucket = depth_bucket(e.get("from_high_pct"))
        if sig.get("depth_label") != expect_bucket:
            err(f"{w}: signal.depth_label={sig.get('depth_label')!r} 인데 "
                f"계산값은 {expect_bucket!r} (고점대비 {e.get('from_high_pct')}%)")
        if sig.get("depth_sweet_spot") != (expect_bucket == DEPTH_SWEET_SPOT):
            err(f"{w}: signal.depth_sweet_spot 불일치")

        # 스파크라인 길이
        spark = e.get("spark")
        if not isinstance(spark, list) or len(spark) < 2:
            err(f"{w}: spark 데이터 부족")

    print(f"  {market.upper()}: {len(etfs)}종목 · 국면 {data.get('regime')} · "
          f"raw_pass {sum(1 for e in etfs if (e.get('signal') or {}).get('raw_pass'))} · "
          f"regime_pass {sum(1 for e in etfs if (e.get('signal') or {}).get('regime_pass'))}")


def validate_derived() -> None:
    """상세 화면용 파생 데이터 — analog / series / relations."""
    # --- 닮은 과거 ---
    analog_path = DATA_DIR / "analog.json"
    if not analog_path.exists():
        err("analog.json 없음 — scripts/analog.py 를 실행하세요")
    else:
        try:
            analog = json.loads(analog_path.read_text(encoding="utf-8"))
            horizons = [str(h) for h in analog.get("horizons") or []]
            for market in ("us", "kr"):
                block = (analog.get("markets") or {}).get(market) or {}
                by_code = block.get("by_code") or {}
                etfs = (data_cache.get(market) or {}).get("etfs") or []
                if len(by_code) < len(etfs) * 0.8:
                    warn(f"analog.json {market.upper()}: {len(by_code)}종목 — 정의 {len(etfs)}종목의 80% 미만")
                for code, rec in by_code.items():
                    if not rec.get("available"):
                        continue
                    w = f"analog.json:{market}:{code}"
                    if not rec.get("as_of"):
                        err(f"{w}: as_of 없음")
                    stats = rec.get("stats") or {}
                    for h in horizons:
                        s = stats.get(h)
                        if not isinstance(s, dict):
                            err(f"{w}: stats[{h}] 없음")
                            continue
                        n = s.get("n")
                        if not isinstance(n, int) or n < 0:
                            err(f"{w}: stats[{h}].n 이상 ({n!r})")
                        wp = s.get("win_pct")
                        if wp is not None and not (0 <= wp <= 100):
                            err(f"{w}: stats[{h}].win_pct 범위 밖 ({wp!r})")
            print("  ANALOG: 검사 완료")
        except Exception as exc:  # noqa: BLE001
            err(f"analog.json: 파싱 실패 ({exc})")

    # --- 주봉 시계열 ---
    for market in ("us", "kr"):
        path = DATA_DIR / f"series_{market}.json"
        if not path.exists():
            err(f"{path.name} 없음 — scripts/series.py 를 실행하세요")
            continue
        try:
            series = json.loads(path.read_text(encoding="utf-8"))
            by_code = series.get("by_code") or {}
            for code, rec in by_code.items():
                w = f"{path.name}:{code}"
                dates = rec.get("d") or []
                closes = rec.get("c") or []
                lows = rec.get("lo") or []
                highs = rec.get("hi") or []
                n = len(dates)
                if n < 2:
                    err(f"{w}: 주봉 데이터 부족")
                    continue
                if not (len(closes) == len(lows) == len(highs) == n):
                    err(f"{w}: d/c/lo/hi 길이 불일치")
                    continue
                if dates != sorted(dates):
                    err(f"{w}: 날짜가 정렬되지 않음")
                for i in range(n):
                    lo, c, hi = lows[i], closes[i], highs[i]
                    if not (lo <= c <= hi):
                        err(f"{w}: {dates[i]} 저가({lo}) ≤ 종가({c}) ≤ 고가({hi}) 위반")
                        break
            print(f"  SERIES {market.upper()}: {len(by_code)}종목 검사 완료")
        except Exception as exc:  # noqa: BLE001
            err(f"{path.name}: 파싱 실패 ({exc})")

    # --- 관계 ---
    rel_path = DATA_DIR / "relations.json"
    if not rel_path.exists():
        err("relations.json 없음 — scripts/relations.py 를 실행하세요")
    else:
        try:
            rel = json.loads(rel_path.read_text(encoding="utf-8"))
            for market in ("us", "kr"):
                by_code = ((rel.get("markets") or {}).get(market) or {}).get("by_code") or {}
                for code, rec in by_code.items():
                    w = f"relations.json:{market}:{code}"
                    peers = rec.get("peers")
                    if not isinstance(peers, list):
                        err(f"{w}: peers 가 리스트가 아님")
                        continue
                    for p in peers:
                        corr = p.get("corr")
                        if not isinstance(corr, (int, float)) or not (-1 <= corr <= 1):
                            err(f"{w}: 상관계수 범위 밖 ({corr!r})")
                            break
            print("  RELATIONS: 검사 완료")
        except Exception as exc:  # noqa: BLE001
            err(f"relations.json: 파싱 실패 ({exc})")

    # --- 지지·저항(자리) ---
    levels_path = DATA_DIR / "levels.json"
    if not levels_path.exists():
        err("levels.json 없음 — scripts/levels.py 를 실행하세요")
    else:
        try:
            levels_doc = json.loads(levels_path.read_text(encoding="utf-8"))
            for market in ("us", "kr"):
                by_code = ((levels_doc.get("markets") or {}).get(market) or {}).get("by_code") or {}
                for code, rec in by_code.items():
                    if not rec.get("available"):
                        continue
                    w = f"levels.json:{market}:{code}"
                    price = rec.get("price")
                    check_number(price, "price", w, lo=0)
                    for name in ("supports", "resistances"):
                        items = rec.get(name)
                        if not isinstance(items, list):
                            err(f"{w}: {name} 가 리스트가 아님")
                            continue
                        for lv in items:
                            p = lv.get("price")
                            d = lv.get("distance_pct")
                            check_number(p, f"{name}.price", w, lo=0)
                            if isinstance(p, (int, float)) and isinstance(price, (int, float)):
                                if name == "supports" and p >= price:
                                    err(f"{w}: 지지({p})가 현재가({price}) 이상")
                                if name == "resistances" and p <= price:
                                    err(f"{w}: 저항({p})가 현재가({price}) 이하")
                            if not isinstance(d, (int, float)):
                                err(f"{w}: {name}.distance_pct 숫자 아님 ({d!r})")
                            elif name == "supports" and d >= 0:
                                err(f"{w}: 지지 distance_pct 부호 이상 ({d})")
                            elif name == "resistances" and d <= 0:
                                err(f"{w}: 저항 distance_pct 부호 이상 ({d})")
                            sc = lv.get("score")
                            if not isinstance(sc, (int, float)) or not (0 <= sc <= 100):
                                err(f"{w}: {name}.score 범위 밖 ({sc!r})")
                    pos = rec.get("position") or {}
                    for k, v in pos.items():
                        if v is not None and not (0 <= v <= 100):
                            err(f"{w}: position.{k} 범위 밖 ({v})")
            print("  LEVELS: 검사 완료")
        except Exception as exc:  # noqa: BLE001
            err(f"levels.json: 파싱 실패 ({exc})")

    # --- 차트 닮은 과거 ---
    ca_path = DATA_DIR / "chart_analog.json"
    if not ca_path.exists():
        err("chart_analog.json 없음 — scripts/similarity.py 를 실행하세요")
    else:
        try:
            ca = json.loads(ca_path.read_text(encoding="utf-8"))
            horizons = [str(h) for h in ca.get("horizons_weeks") or []]
            for market in ("us", "kr"):
                by_code = ((ca.get("markets") or {}).get(market) or {}).get("by_code") or {}
                for code, rec in by_code.items():
                    if not rec.get("available"):
                        continue
                    w = f"chart_analog.json:{market}:{code}"
                    windows = rec.get("windows") or {}
                    for wkey, win in windows.items():
                        if not win.get("available"):
                            continue
                        ww = f"{w}:{wkey}"
                        top = win.get("top_similarity")
                        if top is not None and not (-1 <= top <= 1):
                            err(f"{ww}: top_similarity 범위 밖 ({top})")
                        stats = win.get("stats") or {}
                        for h in horizons:
                            st = stats.get(h)
                            if not isinstance(st, dict):
                                err(f"{ww}: stats[{h}] 없음")
                                continue
                            n = st.get("n")
                            if not isinstance(n, int) or n <= 0:
                                err(f"{ww}: stats[{h}].n 이상 ({n!r})")
                            wp = st.get("win_pct")
                            if wp is not None and not (0 <= wp <= 100):
                                err(f"{ww}: stats[{h}].win_pct 범위 밖 ({wp!r})")
                        for m in win.get("matches") or []:
                            sim = m.get("similarity")
                            if not isinstance(sim, (int, float)) or not (-1 <= sim <= 1):
                                err(f"{ww}: match.similarity 범위 밖 ({sim!r})")
                                break
            print("  CHART_ANALOG: 검사 완료")
        except Exception as exc:  # noqa: BLE001
            err(f"chart_analog.json: 파싱 실패 ({exc})")


def main() -> None:
    print("데이터 무결성 검사")
    for market in ("us", "kr"):
        validate_market(market)
    validate_derived()

    # Fear & Greed — 외부 API 의존이라 실패해도 검증 실패로 만들지 않는다.
    for market in ("us", "kr"):
        fg = (data_cache.get(market) or {}).get("fear_greed")
        if not fg:
            warn(f"{market.upper()}: fear_greed 데이터 없음 — 카드 미표시")
            continue
        score = fg.get("score")
        if not isinstance(score, (int, float)) or not (0 <= score <= 100):
            err(f"{market.upper()}: fear_greed.score={score!r} — 0~100 이어야 함")
        valid_ratings = {r for r, _ in FG_RATINGS}
        if fg.get("rating") not in valid_ratings:
            err(f"{market.upper()}: fear_greed.rating={fg.get('rating')!r} — {valid_ratings} 중 하나")
        hist = fg.get("history") or []
        if len(hist) > FG_HISTORY_DAYS:
            err(f"{market.upper()}: fear_greed.history {len(hist)}일 — {FG_HISTORY_DAYS}일 초과")
        days = [h.get("d") for h in hist]
        if len(set(days)) != len(days):
            err(f"{market.upper()}: fear_greed.history 에 중복 날짜")
        for h in hist:
            v = h.get("y")
            if not isinstance(v, (int, float)) or not (0 <= v <= 100):
                err(f"{market.upper()}: fear_greed.history 값 이상 ({v!r})")
                break
        comps = fg.get("components") or []
        if len(comps) != 8:
            warn(f"{market.upper()}: fear_greed 구성요소 {len(comps)}개 (보통 8개)")
        for c in comps:
            v = c.get("score")
            if not isinstance(v, (int, float)) or not (0 <= v <= 100):
                err(f"{market.upper()}: 구성요소 {c.get('label')} 점수 이상 ({v!r})")
                break
        # 한국 공포·탐욕 (한국 시장만)
        if market == "kr":
            kfg = (data_cache.get(market) or {}).get("kr_fear_greed")
            if not kfg:
                warn("KR: kr_fear_greed 데이터 없음 — 카드 미표시")
            else:
                kscore = kfg.get("score")
                if not isinstance(kscore, (int, float)) or not (0 <= kscore <= 100):
                    err(f"KR: kr_fear_greed.score={kscore!r} — 0~100 이어야 함")
                if not kfg.get("rating_ko"):
                    err("KR: kr_fear_greed.rating_ko 없음")
                kcomps = kfg.get("components") or []
                if len(kcomps) != 5:
                    warn(f"KR: kr_fear_greed 구성요소 {len(kcomps)}개 (보통 5개)")
                for c in kcomps:
                    v = c.get("score")
                    if not isinstance(v, (int, float)) or not (0 <= v <= 100):
                        err(f"KR: 구성요소 {c.get('label')} 점수 이상 ({v!r})")
                        break
                khist = (data_cache.get(market) or {}).get("kr_fg_history") or []
                if len(khist) > 30:
                    err(f"KR: kr_fg_history {len(khist)}일 — 30일 초과")
                kdays = [h.get("d") for h in khist]
                if len(set(kdays)) != len(kdays):
                    err("KR: kr_fg_history 에 중복 날짜")
                for h in khist:
                    v = h.get("y")
                    if not isinstance(v, (int, float)) or not (0 <= v <= 100):
                        err(f"KR: kr_fg_history 값 이상 ({v!r})")
                        break

        vix = (data_cache.get(market) or {}).get("vix")
        if vix:
            cur = vix.get("current")
            if not isinstance(cur, (int, float)) or cur < 0:
                err(f"{market.upper()}: vix.current 이상 ({cur!r})")
            r = vix.get("ratio_52w")
            if r is not None and not (0 <= r <= 200):
                err(f"{market.upper()}: vix.ratio_52w 범위 밖 ({r!r})")

    # history
    hist_path = DATA_DIR / "history.json"
    if hist_path.exists():
        try:
            hist = json.loads(hist_path.read_text(encoding="utf-8"))
            if not isinstance(hist, dict):
                err("history.json: 최상위가 객체가 아님")
            else:
                for day, rec in hist.items():
                    if not isinstance(rec, dict):
                        err(f"history.json: {day} 기록이 객체가 아님")
                    elif "m" not in rec:
                        err(f"history.json: {day} 에 'm' 없음")
                print(f"  HISTORY: {len(hist)}일 기록")
        except Exception as exc:  # noqa: BLE001
            err(f"history.json: 파싱 실패 ({exc})")

    for w in warnings:
        print(f"  [경고] {w}")
    if errors:
        print(f"\n[실패] {len(errors)}건")
        for e in errors:
            print(f"  ✗ {e}")
        sys.exit(1)
    print("\n[통과] 데이터 무결성 이상 없음")


if __name__ == "__main__":
    main()
