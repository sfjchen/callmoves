"""Scores claims and ranks them into moments: score = novelty x kind x tone fit x size of the move over the next 5
minutes x volume spike x closeness to a flagged minute, at most 1 moment per price event."""
from __future__ import annotations

import math
from datetime import datetime, timedelta

import pandas as pd

from .market import (
    ET,
    WINDOW_MIN,
    flag_events,
    forward_window,
    minute_of,
    minutes_to_nearest_flag,
)
from .models import Claim, Moment, Segment
from .transcript import qa_start_ms

STALE_WEIGHT = 0.25
TIMING_SCALE_MIN = 3.0
VOL_CAP = 10.0   # a single block print without a price move should not dominate the score
CONSENSUS_GAP = 0.01   # a figure this far from consensus moves the stock even when the release printed it first
KIND_WEIGHT = {"guidance": 1.0, "result": 0.8, "qualitative": 0.5}   # numbers are checkable, tone is not
QUESTION_CHARS = 400   # analyst questions shown on a card are cut to this length
OPEN_MIN = 9 * 60 + 30   # 9:30 ET, the regular-session open
CLOSE_MIN = 16 * 60      # 16:00 ET, its close
PLACEBO_MIN_N = 8        # fewer other 5-minute windows than this cannot show how unusual a move is
TONE_WEIGHT = {True: 1.0, None: 0.6, False: 0.25}   # tone with the move, neutral or untoned, tone against it
OPEN_SETTLE_MIN = 5      # the opening auction prices everything since the prior close, so these minutes are not
                         # tied to 1 statement


def timing_weight(minutes_to_flag: float) -> float:
    """Returns 1 at a flagged minute, decaying exponentially with distance, 0.1 when no flag follows."""
    if math.isinf(minutes_to_flag):
        return 0.1
    return math.exp(-minutes_to_flag / TIMING_SCALE_MIN)


def confidence(novel: bool, adj_ret: float, vol_mult: float, minutes_to_flag: float, pre_move: bool = False) -> str:
    """How much to trust the association. Attribution is uncertain by nature, so the top label is 'high', never
    'certain'. A pre_move statement (the price event began before its minute) is capped at 'medium', since prices
    may have shaped what was said."""
    if novel and abs(adj_ret) >= 0.004 and vol_mult >= 3 and minutes_to_flag <= 2 and not pre_move:
        return "high"
    if novel and abs(adj_ret) >= 0.002 and minutes_to_flag <= 5:
        return "medium"
    return "low"


SPILL_MIN = 0.0015   # a peer move under 0.15% is flat


def spillover(ret: float, peer_ret: float | None) -> str | None:
    """Did peers move with the stock: "sector" when the peer index went the same way by at least half the stock's
    move, "company" when it stayed flat or went the other way, "mixed" in between, None without peers or when the
    stock itself barely moved."""
    if peer_ret is None or abs(ret) < SPILL_MIN:
        return None
    if peer_ret * ret > 0 and abs(peer_ret) >= max(SPILL_MIN, abs(ret) / 2):
        return "sector"
    if abs(peer_ret) < SPILL_MIN or peer_ret * ret < 0 or abs(peer_ret) <= abs(ret) / 4:
        return "company"
    return "mixed"


def tone_match(tone: str | None, adj_ret: float) -> bool | None:
    """Returns True when a positive claim precedes a rise or a negative one a fall, False when the tone runs against
    the move, None for a neutral or untoned claim or a flat move. A hedge before a rally is a poor explanation of
    the rally, even when it was the last thing said."""
    if tone not in ("positive", "negative") or adj_ret == 0:
        return None
    return (tone == "positive") == (adj_ret > 0)


def market_relevant(claim: Claim) -> bool:
    """New information, or an EPS or revenue figure that beats or misses consensus by more than 1%."""
    return bool(claim.novel) or abs(claim.vs_consensus_pct or 0.0) > CONSENSUS_GAP


def touches_open(ts: datetime) -> bool:
    """True when a 5-minute window starting at ts touches the first OPEN_SETTLE_MIN minutes of the regular session,
    where the opening auction prices everything since the prior close."""
    et = ts.astimezone(ET)
    return OPEN_MIN - WINDOW_MIN <= et.hour * 60 + et.minute < OPEN_MIN + OPEN_SETTLE_MIN


def rank_moments(claims: list[Claim], segments: list[Segment], bars: pd.DataFrame, top_n: int = 5,
                 reaction: dict | None = None) -> list[Moment]:
    """Top claims, at most 1 per price event: a claim belongs to the event of the first flag in its 5-minute
    window, and the best-scoring claim wins it. A claim spoken after its event's first flagged minute is marked
    pre_move, since prices may have moved first and shaped what was said. Claims with no flag ahead keep 1 per
    5-minute window, since overlapping windows measure the same move, and claims under an open reaction (which all
    share 1 move) dedupe by minute. Claims whose 5-minute window
    touches the first OPEN_SETTLE_MIN minutes of the regular session are skipped: a 9:30 call's opening remarks
    would otherwise win on the opening auction's move. A Q&A moment carries the latest analyst question before it,
    since the market may be reacting to the exchange, not the answer alone. A claim whose tone runs against its
    move scores TONE_WEIGHT[False] of one that matches it, a neutral one TONE_WEIGHT[None]."""
    seg_by_id = {s.seg_id: s for s in segments}
    qa_ms = qa_start_ms(segments)
    ev = flag_events(bars) if not reaction else None
    scored = []
    for c in claims:
        # with an open reaction (stock closed during the call) every claim shares that one move and has no timing
        w = reaction or forward_window(bars, c.ts)
        dist = float("inf") if reaction else minutes_to_nearest_flag(bars, c.ts)
        novelty = 1.0 if market_relevant(c) else STALE_WEIGHT
        fit = tone_match(c.tone, w["adj_ret"])
        scored.append((novelty * KIND_WEIGHT[c.kind] * TONE_WEIGHT[fit] * abs(w["adj_ret"])
                       * min(VOL_CAP, max(1.0, w["vol_mult"])) * timing_weight(dist), c, w, dist, fit))
    scored.sort(key=lambda x: x[0], reverse=True)
    moments = []
    seen: set = set()
    for score, c, w, dist, fit in scored:
        if not reaction and touches_open(c.ts):
            continue
        minute = minute_of(c.ts)
        key, pre_move = ("minute", minute), False
        if ev is not None and not math.isinf(dist):
            hit = ev[ev["ts"] >= minute].iloc[0]
            key, pre_move = ("event", int(hit["event"])), bool(hit["start"] < minute)
        elif not reaction:
            key = ("window", c.ts)
            if any(k[0] == "window" and abs(c.ts - k[1]) < timedelta(minutes=WINDOW_MIN) for k in seen):
                continue
        if key in seen:
            continue
        seen.add(key)
        seg = seg_by_id[c.seg_id]
        in_qa = qa_ms is not None and seg.t0_ms >= qa_ms
        asked = [s for s in segments if in_qa and qa_ms <= s.t0_ms < seg.t0_ms and "Analyst" in s.speaker]
        moments.append(Moment(
            rank=len(moments) + 1, claim_id=c.claim_id, seg_id=c.seg_id, ts=c.ts, t0_ms=seg.time_of(c.quote),
            speaker=c.speaker, name=seg.name, quote=c.quote, metric=c.metric, kind=c.kind, tone=c.tone,
            tone_match=fit, novel=bool(c.novel),
            matched_doc=c.matched_doc, matched_text=c.matched_text, adj_ret_5m=w["adj_ret"], ret_5m=w["ret"],
            etf_ret_5m=w["etf_ret"], bench_ret_5m=w.get("bench_ret"),
            spy_ret_5m=w.get("spy_ret"), peer_ret_5m=w.get("peer_ret"),
            spillover=None if reaction else spillover(w["ret"], w.get("peer_ret")), vol_mult=w["vol_mult"],
            nearest_flag_min=(dist if not math.isinf(dist) else -1.0),
            vs_consensus_pct=c.vs_consensus_pct, consensus_role=c.consensus_role, pre_move=pre_move,
            section="qa" if in_qa else "prepared", question=asked[-1].text[:QUESTION_CHARS] if asked else None,
            score=score,
            confidence="low" if reaction else
                confidence(market_relevant(c), w["adj_ret"], w["vol_mult"], dist, pre_move),
        ))
        if len(moments) == top_n:
            break
    return moments


def library_top(moments: list[Moment]) -> Moment | None:
    """Returns the moment a library card shows: the first one that is not a sector-wide move and not graded low,
    else the first moment. Rank order stays as scored. The web's topMoment() in share.ts applies the same rule, so
    the library card, the replay's Top moment and the /guess cut all use 1 moment."""
    keep = next((m for m in moments if m.spillover != "sector" and m.confidence != "low"), None)
    return keep or (moments[0] if moments else None)


def with_placebo(moments: list[Moment], bars: pd.DataFrame, start: datetime, end: datetime) -> list[Moment]:
    """Returns copies of the moments with placebo_n, the number of the call's other 5-minute windows, and
    placebo_k, how many of them moved at least as much (|adjusted return|) as the moment's. The windows tile the call
    from the moment's minute in 5-minute steps, so they do not overlap it or each other. Only regular-session windows
    with a trade count: a pre- or after-market window is measured from a stale bar, and one touching the opening
    auction prices the whole night. Fewer than PLACEBO_MIN_N windows give None, too few to say how unusual a move is.
    Moments are picked for big moves, so a low count is expected by design: it says how unusual, not why."""
    ts = pd.to_datetime(bars["ts"])
    out = []
    for m in moments:
        t0 = minute_of(m.ts)
        step = timedelta(minutes=WINDOW_MIN)
        lo, hi = -int((t0 - minute_of(start)) / step), int((end - t0) / step)
        pool = []
        for k in range(lo, hi + 1):
            t = t0 + k * step
            et = t.astimezone(ET)
            if k == 0 or touches_open(t) or not OPEN_MIN <= et.hour * 60 + et.minute <= CLOSE_MIN - WINDOW_MIN:
                continue
            if ((ts >= t) & (ts < t + step)).any():
                pool.append(abs(forward_window(bars, t)["adj_ret"]))
        ok = len(pool) >= PLACEBO_MIN_N
        out.append(m.model_copy(update={"placebo_n": len(pool) if ok else None,
                                        "placebo_k": sum(r >= abs(m.adj_ret_5m) for r in pool) if ok else None}))
    return out
