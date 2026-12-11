# CallMoves

**When did the stock move during the earnings call, and what was being said?**

CallMoves replays an earnings call on the stock's 1-minute price chart. It flags the minutes where the stock broke from its sector, and shows who was speaking and what they said just before. Transcript, audio and chart play on 1 cursor.

- **Live:** https://callmoves.sfjc.dev. 92 calls, 89 companies, 11 sector ETFs.
- **Demo video (3 min):** on [How it works](https://callmoves.sfjc.dev/demo#video).
- **Guess the move:** hear a call up to its biggest moment, then guess which way the stock went. The page holds no data from after that moment until you answer.
- **Submit a call:** enter a ticker and quarter. CallMoves finds the audio, the press release and the call start on its own.

## Why it's different

Terminals, earnings apps, AI summaries and charts each give you a piece: the transcript, the audio, a summary, or the price. None lines up the words with the minute-by-minute move. Summaries surface what sounds important. CallMoves starts from what the market reacted to.

## How it works

1. **Who said what, when (diarization).** faster-whisper large-v3 puts a timestamp on every word, and pyannote splits the voices, both on a Modal GPU. Roles come from the call's shape (operator, prepared remarks, Q&A). Names come only from the call's own introductions: Claude maps each voice to the person the operator introduced, and a name is kept only with a verbatim quote of that introduction.
2. **Match it to the price.** Each minute's stock return minus its sector ETF's return, flagged when it is far outside the trailing normal or volume spikes with a real move. The turns from the 5 minutes before each flagged minute become candidates.
3. **Rank what was said.** Claude pulls out claims with verbatim quotes. A quote not found in the transcript is dropped. Each claim is checked against the press release and the prior quarter, so a number already public can't explain a move. Score = novelty x claim type x tone fit (does the claim's tone match the move's direction) x move size x volume x closeness. The top 5 become graded moments, worded "associated with", never "caused".
4. **Test it with statistics.** A price-only panel of 1,090 earnings releases, with its plan committed before any data was fetched.

## What the research shows

- **Prices move about 1.5x more during the call than while waiting for it.** Median 10-minute move 3.6x normal in the call vs 2.4x before it, 432 calls.
- **Which single sentence moved the price is not proven.** A pre-registered test on 14 held-out calls found no sentence-level timing signal.
- **The last sentence before the move matches 2 model raters 73% of the time,** vs 60% for the ranking. So each moment shows the whole 5-minute window, not 1 pick.

Methods, logs and limits: [docs/EVAL.md](docs/EVAL.md).

## Built with

- **Pipeline:** Python 3.12 and Pydantic. Steps from alignment to scoring are pure functions over typed models.
- **Web:** Next.js 16, TypeScript and Tailwind on Vercel.
- **Data:** Supabase Postgres. Audio in a Hugging Face dataset. 1-minute bars from Massive (formerly Polygon). Releases from SEC EDGAR.
- **Worker:** submissions run on GitHub Actions, up to 4 in parallel.
- **Cost:** $0.45 and 7.5 min of processing per 60-minute call at the median.

Architecture and design choices: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DECISIONS.md](docs/DECISIONS.md).

## Run it

Needs Python 3.12+ and Node 22+. Every call in `pipeline/data/` ships with its prices and cached Claude output, so a rerun needs no keys.

```bash
cd pipeline && python3 -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/python -m pytest -q
.venv/bin/python -m callmoves.run fixtures/acme_q3_2026 --out ../web/data

cd ../web && npm install && npm run dev   # http://localhost:3000
npm test && npm run build && npm run e2e
```

Keys for new calls go in `pipeline/.env`, all optional (names in `.env.example`): Anthropic, Massive, Alpha Vantage (consensus), Hugging Face, Supabase, Modal and an SEC contact string.
