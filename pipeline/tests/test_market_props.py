"""Property tests on market.adjusted_returns, forward_window and open_reaction over generated price frames."""
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd
from hypothesis import given, settings
from hypothesis import strategies as st

from callmoves import market

ET = timezone(timedelta(hours=-4))
T0 = datetime(2026, 10, 13, 10, 0, tzinfo=ET)
CFG = settings(max_examples=50, deadline=None)
rets = st.lists(st.floats(-0.02, 0.02), min_size=30, max_size=60)


def frame(stock_rets, etf_rets, shift_min=0) -> pd.DataFrame:
    """Builds minute bars whose stock and ETF prices follow the given per-minute returns."""
    n = min(len(stock_rets), len(etf_rets))
    return pd.DataFrame({
        "ts": [T0 + timedelta(minutes=shift_min + i) for i in range(n)],
        "px": 100 * np.cumprod(1 + np.array(stock_rets[:n])), "etf_px": 50 * np.cumprod(1 + np.array(etf_rets[:n])),
        "vol": np.full(n, 10000.0)})


@CFG
@given(rets, rets)
def test_adjusted_return_is_stock_minus_etf_each_minute(s, e):
    df = frame(s, e)
    out = market.adjusted_returns(df)
    want = df["px"].pct_change().fillna(0) - df["etf_px"].pct_change().fillna(0)
    assert np.allclose(out["adj_ret"], want, atol=1e-12)


@CFG
@given(rets, rets, st.integers(1, 25))
def test_forward_window_adjusted_return_is_stock_minus_benchmark(s, e, k):
    out = market.adjusted_returns(frame(s, e))
    w = market.forward_window(out, T0 + timedelta(minutes=k, seconds=17))
    assert np.isclose(w["adj_ret"], w["ret"] - w["bench_ret"], atol=1e-12) and w["bench_ret"] == w["etf_ret"]


@CFG
@given(st.lists(st.floats(-0.02, 0.02), min_size=30, max_size=60), st.floats(0.5, 2.0))
def test_open_reaction_adjusted_return_is_stock_minus_etf(e, beta):
    df = frame([beta * r for r in e], e)
    gap = df.copy()
    gap["ts"] = gap["ts"] + timedelta(days=1)
    both = pd.concat([df, gap], ignore_index=True)
    both["vol_mult"] = 1.0
    r = market.open_reaction(both, df["ts"].iloc[-1] + timedelta(hours=1), df["ts"].iloc[-1] + timedelta(hours=2))
    assert r is not None and np.isclose(r["adj_ret"], r["ret"] - r["etf_ret"], atol=1e-12)


@CFG
@given(rets, st.floats(0.5, 2.0), st.integers(-5, 5))
def test_constant_ratio_pair_is_never_flagged_and_flags_ignore_a_time_shift(s, ratio, shift):
    df = frame(s, s)
    df["px"] = df["etf_px"] * ratio
    assert not market.flag_abnormal(market.adjusted_returns(df))["flagged"].any()
    noisy = frame(s, list(reversed(s)))
    flags = market.flag_abnormal(market.adjusted_returns(noisy))["flagged"].tolist()
    moved = market.flag_abnormal(market.adjusted_returns(frame(s, list(reversed(s)), shift_min=shift * 1440)))
    assert moved["flagged"].tolist() == flags
