# Evaluation

Every number comes from a `stamp-run` log named next to it. Short version in the [README](../README.md).

What the tests support: prices move more once a call is under way, and nothing here shows which sentence did it. So a moment is a move plus what was being said, graded, never a cause.

## Prices move more during the call (459 of 1,090 calls, prices only)

`python -m callmoves.panel stats` needs no audio: every earnings release since 2024-12-02 of the library's tickers and their peers whose release states a call time (1,094 events on 138 tickers, `pipeline/panel/events.csv`), with 1-minute bars against SPY and the same clock hours of the 10 sessions before as controls. The plan (`pipeline/labels/PANEL.md`) was committed before any bar was fetched: 1 primary test, 3 secondary, and a result counts as a finding only when the 95% interval of all events and of both halves of the tickers excludes the null. 1,090 events have bars and 459 pass the rules that a price is under 10 minutes old and that 5 of the 10 control hours are usable (dropped: 321 of 422 pre-market calls, 5 of 164 in the regular session, 305 of 504 after hours). Log `callmoves-panel-stats-43d6428-20261210-1706.log`:

| Test (null) | All, 459 | Half A, 289 | Half B, 170 | Verdict |
| --- | --- | --- | --- | --- |
| In-call lift, primary (0) | 0.24 (0.16, 0.31) | 0.25 (0.15, 0.35) | 0.26 (0.10, 0.41) | finding |
| Call hour's move (release plus call) over an ordinary hour's (1) | 4.97 (4.20, 5.94) | 5.06 (4.05, 6.37) | 4.81 (3.78, 6.13) | finding |
| Share of control hours the call hour (release plus call) beats (0.5) | 0.84 (0.81, 0.87) | 0.82 (0.79, 0.86) | 0.87 (0.83, 0.91) | finding |
| EPS surprise tracks the pre-call move more than the in-call move (0) | 0.28 (0.13, 0.43) | 0.35 (0.16, 0.54) | 0.16 (-0.04, 0.34) | not shown |
| In-call move persists over the next session (0) | 0.12 (0.02, 0.23) | 0.08 (-0.04, 0.20) | 0.21 (0.04, 0.39) | not shown |

The in-call lift is the test that separates the call from the release: 10-minute bins are scored log(1 + |return| / the controls' mean) and compared at equal time since the release and equal session, between companies already in their call and companies still waiting for theirs (432 events, 2,127 in-call bins, 2,420 waiting). Prices move more in the call than while waiting for it. It is an association with being in the call, since companies that hold their call sooner may differ, and by session only the regular session's interval excludes 0 (0.25, 0.14 to 0.39, against 0.22, -0.00 to 0.44 pre-market and 0.17, -0.03 to 0.36 after hours). Descriptive, no test: the median move is 3.39% from the prior close to the call start and 1.41% in the call hour, and the EPS surprise's rank correlation is 0.30 with the first and 0.02 with the second (their difference is the test not shown above).

## No statement-level timing signal (91 calls)

`python -m callmoves.timing data/*/` takes event minutes from the transcript alone and asks whether the next 5 minutes' move ranks higher after a claim than after the same claims placed elsewhere: shifted 6 to 15 minutes (`local`), laid at another call's positions (`cross`), or rotated inside their section (`rotate`). Mean per-call z with a 95% interval from a bootstrap over call days:

| Calls | local | cross | rotate | Log |
| --- | --- | --- | --- | --- |
| Development, 73 of 77 on the grid | +0.01 (-0.19, +0.23) | +0.03 (-0.21, +0.24) | +0.28 (-0.27, +0.74) | `callmoves-timing-dev-43d6428-20261210-1713.log` |
| Held out, 14, pre-registered (13 with events for local, 12 for cross and rotate) | +0.27 (-0.51, +0.92) | +0.13 (-0.40, +0.71) | -0.44 (-2.08, +0.95) | `callmoves-timing-heldout-43d6428-20261210-1714.log` |
| All 91, mixes both sets (87 on the grid) | +0.05 (-0.18, +0.28) | +0.02 (-0.21, +0.22) | +0.17 (-0.32, +0.64) | `callmoves-timing-all-43d6428-20261210-1711.log` |

The held-out test (`pipeline/labels/PREREG.md`, committed before those 14 calls were downloaded) predicted no effect, and its interval includes 0. What the test could see, in the best case where planted claims sit exactly on the moves: with 5% of each call's claims planted on its top-tenth minutes the development set gives +0.34 (+0.13, +0.56), with 2% it gives +0.15 (-0.06, +0.36), and 14 calls reject in 71 of 200 resamples at 5% and 157 of 200 at 10%. So, in that best case, the development set could have seen 1 claim in 20 lining up with a move, the 14 held-out calls alone would have caught 1 in 10 about 4 times in 5 (157 of 200), and anything rarer cannot be ruled out. On claims at random minutes the nulls reject in 5 (local), 2 (cross) and 14 (rotate) of 100 runs at p < 0.05 (`callmoves-timing-calibrate-43d6428-20261210-1712.log`), which is why rotate is shown only for continuity: the old headline, a sign test on it (46 of 75, p = 0.032, before (d67a079)), read the shape every call shares. With volume as the outcome the local null gives +0.18 (-0.06, +0.41) over all calls (`callmoves-timing-volume-all-43d6428-20261210-1716.log`) and +0.42 (-0.13, +0.83) held out (`callmoves-timing-heldout-volume-43d6428-20261210-1714.log`). The other 6 event families are secondary and none is claimed: on the held-out calls analyst answers (-0.73, -1.04 to -0.42), fast talk (-0.35, -0.88 to -0.06) and fillers (-0.35, -0.76 to -0.02) came out negative against the local null after +0.13, +0.04 and +0.02 on the development set, and guidance came out positive with volume as the outcome (+0.69, +0.09 to +1.25, p = 0.06 after correcting for the 7 families, cross null +0.30, -0.08 to +0.78).

The price side is real: in 24 calls with regular-session minutes, 3.37% of call minutes are flagged against 1.82% in the rest of the call day (ratio 1.9, 95% CI 1.1 to 2.8) and 0.52% over the same clock minutes of earlier sessions (ratio 6.4, 3.2 to 13.4, same development log). News coverage almost always attributes the move to the release, not to a statement on the call (19 of 20 calls checked), so news-drafted labels exist only for Apple FY26 Q4.

## Benchmarks

`market.py` can measure the stock against its sector ETF (`etf`, shipped), a market model fitted on the 3 sessions before the call (betas on SPY and the ETF, `market`), or the same plus an equal-weight peer basket (`peers`). `pipeline/data/<call>/context.csv.gz` holds the 1-minute bars of SPY, the peers and the cross-asset ETFs (TLT, UUP, HYG, GLD, USO) for every call, so all 3 run offline. Claims against the local null over all 91 calls (`timing data/*/ --benchmark <b>`):

| Benchmark | Mean z (95% CI) | Log |
| --- | --- | --- |
| etf | +0.05 (-0.18, +0.28) | `callmoves-timing-all-43d6428-20261210-1711.log` |
| market | +0.08 (-0.16, +0.32) | `callmoves-timing-market-all-43d6428-20261210-1714.log` |
| peers | +0.12 (-0.16, +0.39) | `callmoves-timing-peers-all-43d6428-20261210-1715.log` |

No benchmark changes the answer, so the ETF stays: it is the one a reader can check on any chart.

## Attribution labels

`pipeline/labels/PROTOCOL.md` defines the unit (123 flagged price events in 41 calls, frozen in `flags.json`) and 2 raters who never see CallMoves' moments or scores: `opus-blind` (Claude Opus, price table and 5 min of transcript), `agent-protocol` (Claude Sonnet agents following the protocol on richer packets, `labels packets`, answers in `agent_protocol.json`). Current report (`labels report`, log `callmoves-labels-report-2a7e15d-20261210-2006.log`):

| Tier | Labeled flags | Precision at 3 | Precision at 5 | Last sentence before the flagged minute, at 5 | Random sentence in the 5 min, at 5 |
| --- | --- | --- | --- | --- | --- |
| gold (squawk headline quotes a sentence within 2 min) | 2 | 0/2 | 0/2 | 0/2 | |
| silver (both model raters agree) | 55 | 0.64 (28/44) | 0.60 (31/52) | 0.73 (38/52) | 0.35 |

Cohen's kappa between the 2 model raters is 0.41 on all 123 flags. Both raters are Claude models, and silver is the 45% of flags where they agree, so these precisions say the shipped ranking agrees with 2 model readings, not that it is right. The ranking beats a random sentence from the 5 minutes before the flagged minute (0.35) but loses to the plain rule "the last sentence before the flagged minute" (0.73). The model raters favor the sentence nearest the move, so on these labels recency alone does better, and what the novelty and kind weights add is untested.

`labels align` checks the clock against 28 squawk headlines on X that quote a call sentence: in 12 calls they post at least 1.5 min after the sentence (median 4.0, none before it, log `callmoves-align-64f11f5-20261111-1612.log`), so no call's timing is off by more than the posting lag.

`eval data/*/ --predict` asks whether claim features predict the next 5 minutes: a ridge model, left out 1 call at a time. Over 87 calls its mean Spearman correlation with the realized move is -0.001, against -0.045 for trailing volatility and -0.044 for the score's ex-ante part (log `callmoves-predict-43d6428-20261210-1711.log`). Nothing predicts the move before it happens, so no prediction ships, and the moments stay a price-first reading.

## Cost and speed

Ingest and run write `stats.json` per call: GPU model and seconds (priced at Modal's list rate plus the container's memory and CPU), Claude tokens (priced at Sonnet 5.5 list rates) and wall time. Over the 73 of 91 calls with both GPU and Claude cost recorded (`eval data/*/ --stats`, log `callmoves-stats-2a7e15d-20261210-2006.log`):

| Per call | Median | Range |
| --- | --- | --- |
| Audio | 60.6 min | 37.4 to 87.9 |
| Processing (transcription, diarization, bars, claims) | 7.5 min | 3.8 to 100.8 |
| GPU (49 on an A10, 3 A10G, 20 L4, 1 T4) | $0.13 | $0.06 to $0.20 |
| Claude | $0.31 | $0.06 to $2.72 |
| Total | $0.45 | $0.12 to $2.89 |

The spec's target was a 60-minute call in under 15 minutes for under $2. The 73 calls cost $44.46 together at list prices, $9.03 of it the 2026-12-10 tone pass run through the CLI. Calls I added through the Claude Code CLI were not billed, and their Claude figure is the list-price equivalent of the tokens, which the CLI's own context inflates. A whole worker job, with the runner's setup, the downloads and the audio upload, took 10.2 min at the median (6.6 to 13.0, log `callmoves-worker-jobs-3564117-20261110-1837.log`). The call page shows its own line under "How it's scored".

## Limits

- Audio is used for transcription, voices and names only. CallMoves does not score tone of voice (pitch, pace, hesitation), and it does not read news or macro releases: SPY, rates, dollar, credit, gold and oil bars sit beside each call as context, not as inputs to the score. Nothing is trained, so more calls add test power, not accuracy.
- The timing test is exploratory on the 77 development calls (thresholds, speaker rules and the nulls were tuned there) and confirmatory only on the 14 held-out ones. Calls that share a day are resampled together, calls that share only a sector are not.
- The panel uses the scheduled call time and a fixed 60 minutes, not the real start and length, covers 2 years of large caps, and loses 58% of its events to the freshness and control-hour rules, nearly all outside the regular session. Its in-call lift compares different companies at the same time since the release.
- The call start is the operator's opening line ("welcome", "being recorded", hold messages skipped, `transcript.call_start_ms`), and `ingest --audio-offset` overrides it. All 45 Quartr recordings open on that line within 4.5 s, so `audio_offset_ms` is 0 for 42 calls, 110 for META, 180 for PNC and 4460 for DHR. No source gives the wall-clock time the operator started: stockanalysis.com has only the event date and releases give the scheduled time. The Quartr file name carries its upload time, for the first 20 calls 2.2 to 25.5 min (median 4.2) after the scheduled start plus the recording length, so an operator who started late started at most that late. A late start shifts every statement by that much.
- Before 9:30 and after 16:00 ET a sector ETF trades rarely, so its last price can be minutes old and its catch-up shows up as a stock-minus-ETF move in a later minute. Many calls start at 8:00 to 9:00 ET, so their first half runs in these thin pre-market bars.
- Semis and AI hardware calls use SMH as the sector ETF, which holds several of the same stocks (NVDA, TSM, AVGO among them), so part of a large holding's own move is subtracted out. Most of these calls run after the close, in thin extended-hours bars, so they count for no regular-session placebo windows. TSM and Kioxia (KXIAY, an OTC ADR) talk while the US market is closed, so their reaction is the next open.
- Calls are volatile: up to 40% of in-call minutes are flagged (HON, mostly pre-market), about 8% for the median call, so a statement can land near a flag by chance. That is why moments carry a grade and the wording is "associated with".
