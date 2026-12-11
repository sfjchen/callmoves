# Decisions

Dated design decisions, newest first. Each says what changed and why, so an agent reads the reason instead of deciding again. Architecture is in [ARCHITECTURE.md](ARCHITECTURE.md).

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-10 | Drop the /study timed trials, the /label rater page and the auditor subagents. README becomes a short product page, methods move to `EVAL.md` | No testers or human labels came, so the pages only added code to maintain. The 2 model raters stay the label source |
| 2026-12-10 | Claude tags each claim's tone (positive, negative, neutral for its value), and the score multiplies by 1 when the tone matches the sign of the 5-minute adjusted move, 0.6 when neutral, 0.25 when it runs against it (`score.TONE_WEIGHT`, cached in `llm_tone.json`) | GS Q3-2026's top moment was a hedge ("there won't be bumps") before a +0.58% move, while the bullish lines just before it fit. Tone is read from the quote alone, never the price |
| 2026-12-10 | /submit needs only a ticker and quarter: the worker finds the audio on stockanalysis.com, the releases on EDGAR and the start in the release, else from the Quartr upload time | Visitors do not know where call audio lives, and 62 library calls came from these 2 sources |
| 2026-12-04 | A statement spoken after its price event began is graded at most medium (15 moments moved from high) | Prices may have shaped what was said |
| 2026-12-04 | Numbers match only within a unit: percent, basis points, magnitudes | "18 basis points" matched an "18%" sentence and read as old news |
| 2026-12-04 | The next-open reaction's adjusted move is stock minus benchmark over the same 2 prices | The compounded per-minute version did not equal the 2 numbers shown beside it |
| 2026-12-04 | The worker gives up on a submission after 3 attempts, and sniffs PDFs by their bytes | A job that always hangs was requeued every 6 h forever, a PDF served as octet-stream parsed as empty HTML |
| 2026-12-04 | Auditors as read-only subagents, data checks over every shipped call, Claude review on pull requests | An independent check found what the builder was confident about |
| 2026-11-22 | The headline claim is the price-only panel (prices move more during the call, 459 of 1,090 calls), not statement timing | The pre-registered timing test on 14 held-out calls found no statement-level signal, and the old rotate null rejected 14 of 100 random runs |
| 2026-11-22 | Next.js 16.4.6 | Security advisories in 16.0.0 to 16.4.4 |
| 2026-11-20 | Pre-register the held-out timing test before downloading those calls (`pipeline/labels/PREREG.md`) | 77 development calls tuned the thresholds and nulls, so only unseen calls can confirm anything |
| 2026-11-18 | Player audio on the public Hugging Face dataset `jchen04/callmoves-audio` | Supabase Storage's free 1 GB was nearly full after 45 calls, Vercel caps files at 100 MB |
| 2026-11-18 | Speaker names only with a verbatim introducing quote and a close match to the spoken name (`speakers.py`) | Claude guessed names from voices, and a wrong CEO name on a quote misattributes it |
| 2026-11-18 | Local ingest fails on a Modal error instead of falling back to the CPU | 1 call took 3.4 h on the laptop CPU, the GitHub runner keeps the fallback |
| 2026-11-17 | Owner calls bill API credits first, then the Claude Code subscription (`CALLMOVES_LLM=auto`), public submissions only the API key | No paid services, and the subscription is mine, not the public's |
| 2026-11-11 | Sector ETF stays the benchmark over a market model or a peer basket | No benchmark changed the eval, and the ETF is the one a reader can check on any chart |
| 2026-11-11 | No predictive model ships | A ridge model on claim features had mean Spearman -0.001 with the next 5 minutes, left out 1 call at a time |
| 2026-11-11 | `/guess` and the study baseline get a field-by-field stripped call cut at the top moment | The page source must hold nothing from after the cut, or the game and the baseline leak the answer |
| 2026-11-11 | Attribution labels from 3 blind raters (`pipeline/labels/PROTOCOL.md`) who never see CallMoves' moments | Labels written after seeing the ranking would grade the ranking against itself |
| 2026-11-10 | Supabase Postgres for calls, submissions, study trials and labels, row-level security on, writes only through the service role on the server | Public read of finished calls, nothing else reaches the browser |
| 2026-11-10 | Worker on GitHub Actions (cron every 15 min, 4 calls in parallel) instead of FastAPI on Render | Free, keys are repo secrets, no server to keep alive, a 6 h job limit is enough |
| 2026-11-10 | Transcription and diarization on a Modal GPU, falling back L4 -> A10 -> T4 | L4 capacity can be absent for hours, CPU diarization took 1 h per call |
| 2026-11-10 | No login: `/submit` is rate limited (3 an hour per IP hash, 20 a day across everyone) with a duplicate guard | Every reader is a reader, the only write is a queued job that costs $0.27 at the median |
| 2026-11-10 | Skip claims whose 5-minute window touches 9:25 to 9:35 ET | The opening auction moves every stock |
| 2026-11-09 | 1-minute bars from Massive (formerly Polygon) only, yfinance dropped for bars | yfinance keeps 30 days of 1-minute history and returned a 7.5M-share block print with no price move |
| 2026-11-05 | The 5-minute move is measured from the last close before the statement, adjusted = stock minus ETF | The 3 numbers on a moment card must reconcile |
| 2026-10-18 | Price first: flag abnormal minutes, then read only the 5 minutes before each | Reading the whole call surfaces what sounds important, not what moved, and leaves nothing to measure |
| 2026-10-18 | A claim must quote the transcript verbatim or it is dropped, in both extractors | An LLM paraphrase cannot be checked against the audio |
| 2026-10-18 | Claude output cached per call (`llm_claims.json`, keyed by transcript and documents) | Rescoring and CI run with no key and no cost |
| 2026-10-16 | Analysis steps are pure functions over the Pydantic models in `models.py`, I/O only in fetchers, `ingest.py` and `run.py` | The offline fixture and pytest are the agent's feedback loop |
| 2026-10-15 | Wording is "associated with", never "caused" | The data shows timing, not causation |
