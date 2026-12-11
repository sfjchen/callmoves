# CallMoves

Earnings call market-reaction dashboard. Spec: `~/Desktop/CS 146S/project/spec/`. Owner: Jonathan Chen (sfjchen). Current state, keys, data provenance and backlog: `CLAUDE.local.md` (gitignored, read it first).

## Layout
- `pipeline/` Python 3.12. `callmoves/` has 1 module per step: `transcript.py` (load, align, ASR), `market.py` (Massive bars, adjusted returns, abnormal minutes), `claims.py`, `novelty.py`, `llm.py` (shared Claude call), `score.py`, `estimates.py` (analyst consensus, claim vs consensus), `run.py` (CLI, fills `CallOutput.summary`), `ingest.py` (audio + release + bars -> call folder), `audio.py` (MP3 transcode, Hugging Face dataset upload), `gpu.py` (Modal GPU transcription and diarization), `docs.py` (PDF/HTML to text), `eval.py` (precision@k vs hand labels), `timing.py` (price-blind timing study over all calls: 3 nulls, day-cluster bootstrap, planted-signal power, flag-rate calibration; `labels/PREREG.md` freezes its held-out test), `speakers.py` (names voices from the call's own introductions), `labels.py` (blind attribution labels: `labels report|packets|align`), `resolve.py` (finds a submission's audio on stockanalysis.com, releases on EDGAR and call start from a ticker and quarter: `python -m callmoves.resolve MS Q3-2026`), `panel.py` (price-only panel of every release with a stated call time: `panel/events.csv`, `panel/features.csv`, bars cached in gitignored `out/panel/`, plan and result in `labels/PANEL.md`). Real calls live in `data/<ticker>_<quarter>/`. `fixtures/acme_q3_2026/` is a fictional call with planted moves, `fixtures/make_bars.py` regenerates its bars. Tests in `tests/`.
- `web/` Next.js 16, TypeScript, Tailwind, Recharts. `src/lib/data.ts` is the only call data access: Supabase `callmoves_calls` when `SUPABASE_URL` and `SUPABASE_ANON_KEY` are set (Vercel), else `web/data/*.json`. `src/lib/submit.ts` queues submissions and `src/lib/study.ts` stores study trials (service key, IP rate limit, shared helpers in `request.ts`). `study-state.ts` is the browser-side study state, `gold.ts` the study's gold minute. `share.ts` picks the `?m=<rank>` moment for shared links. Keyboard shortcuts: `keymap.ts` is the 1 key map (handlers and the `?` help dialog in `components/shortcuts.tsx` both read it), `hotkeys.ts` the guarded listener with the off switch, `local.ts` the localStorage helpers (`cm_keys`, `cm_rate`, `cm_hint`, `cm_pos_<id>`). Pages: `/` library (`?theme=` filters by 1 theme), `/calls/[id]` replay view (`?m=` selects a moment, `?guess=1` cuts the call at its top moment and asks which way it went), `/guess` (random unguessed call in guess mode, cookie `cm_guesses`), `/submit`, `/submit/status?id=` (polls 1 submission), `/study`, `/study/results`, `/about` (how to read it, glossary), `/label?k=` (hidden blind-rater page). API: `/api/calls` (GET list, POST submit), `/api/calls/[id]`, `/api/calls/[id]/moments`, `/api/calls/[id]/og` (preview PNG), `/api/submissions/[id]` (public status fields), `/api/study` (POST trial), `/api/labels` (POST label, key only).
- `db/schema.sql` Supabase tables (prefix `callmoves_`, the project holds unrelated tables). `pipeline/callmoves/worker.py` + `.github/workflows/worker.yml` process the submission queue on GitHub Actions, keys are repo secrets. `publish.py` upserts a call.

## Commands
```bash
cd pipeline && .venv/bin/python -m pytest -q                                   # offline, about 5 s
cd pipeline && .venv/bin/python -m ruff check callmoves tests
cd pipeline && .venv/bin/python -m callmoves.run fixtures/acme_q3_2026 --out ../web/data
cd pipeline && .venv/bin/python -m callmoves.timing data/*/ --power 14                   # timing study, about 1 min
cd web && npm run dev                                                           # localhost:3000
cd web && npm run type-check && npm run lint && npm test                        # vitest: lib helpers + every web/data call
cd web && npm run build && npm run e2e                                          # Playwright smoke + axe on next start
```

## Docs and auditors
- `docs/ARCHITECTURE.md` (diagram, 1 call end to end, changes since the spec) and `docs/DECISIONS.md` (dated decisions with the reason). Add a row there for any decision that changes behavior.
- Project subagents in `.claude/agents/`: `pipeline-auditor` after a pipeline change, `claims-auditor` before README numbers or a deliverable go out, `ui-auditor` before a demo or after a web deploy. All read-only.

## Hard rules
- Raw audio and PDFs go in `pipeline/raw/` (gitignored). Player audio is mono 48 kbps MP3, uploaded by `ingest --upload` to the public HF dataset `jchen04/callmoves-audio` (all calls since 2026-11-18, the Supabase bucket is retired), never committed or deployed.
- Never commit `.env`, audio files or `pipeline/out/`. Do not weaken `.gitignore`.
- Calls I add myself and demo work run on my plan's monthly API credits first, then my Claude subscription, never on the GitHub worker: `CALLMOVES_LLM=auto python -m callmoves.worker --batch calls.json` (or `run`) bills `ANTHROPIC_API_KEY` until it reports no credit, then sends every later `llm.parse` through `claude -p` with the key stripped (`CALLMOVES_LLM=cli` skips the credits). A failed Claude step stops the call instead of publishing rule-based claims. Public `/submit` jobs on the GitHub worker use only the API key, never the subscription.
- No paid services. Keys live in `pipeline/.env` (list in `README.md`). Never print their values.
- No look-ahead: an `after_call` consensus is display only, never scores a claim.
- A claim must quote the transcript verbatim or it is dropped. Keep that check in both extractors.
- Analysis steps (align, flags, claims, novelty, score) take and return the Pydantic models in `models.py`, with no I/O except the Claude call in `llm.py`. Fetching and file I/O stay in `market.py` fetchers, `estimates.py`, `ingest.py`, `run.py`. Web types in `src/lib/types.ts` are the subset of the models the web reads: rename or remove a model field there too.

## Conventions
- Python: type hints, Pydantic v2 models, pandas for the math, no notebooks, ruff clean. Tests on synthetic series, never on API calls.
- Web: strict TypeScript, `@/` imports, server components read data, client components are `replay.tsx`, `shortcuts.tsx`, `library-keys.tsx`, `study-bar.tsx`, `study-home.tsx`, `submit-status.tsx`, `comps.tsx` and `label-view.tsx`. A new shortcut goes in `keymap.ts` first, never in an ad-hoc keydown listener.
- Colors: Stanford identity palette. Class names use the `@theme` tokens in `web/src/app/globals.css`, SVG charts and the OG image use the same hex values from `PAL` in `web/src/lib/format.ts`. Keep shared values in sync, no raw Tailwind palette classes.
- Numbers in docs and UI as numerals.
