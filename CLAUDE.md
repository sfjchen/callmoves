# CallMoves

Earnings call replay: 1-minute prices vs the sector ETF, abnormal minutes, and what was said before each. Owner: Jonathan Chen (sfjchen). Local state, keys and data provenance: `CLAUDE.local.md` (gitignored, read it first).

## Map
- `pipeline/callmoves/`: 1 module per step. `ingest.py` (audio, release, bars -> call folder), `gpu.py` (Modal transcription and diarization), `transcript.py` + `speakers.py` (align, roles, names), `market.py` (bars, flags), `claims.py` + `llm.py` (Claude extraction, tone), `novelty.py`, `estimates.py`, `score.py`, `run.py`, `publish.py`, `worker.py` (submission queue), `resolve.py` (finds audio, releases and start from a ticker and quarter). Research only: `timing.py`, `panel.py`, `labels.py`, `eval.py`. Calls in `pipeline/data/<ticker>_<quarter>/`, fictional fixture in `fixtures/acme_q3_2026/`.
- `web/`: Next.js 16. `src/lib/data.ts` is the only call data access (Supabase, else `web/data/*.json`). Pages: `/` library, `/calls/[id]` replay (`?m=`, `?guess=1`), `/guess`, `/submit`, `/demo` (How it works). Keyboard shortcuts start in `src/lib/keymap.ts`.
- `db/schema.sql` (tables prefixed `callmoves_`), `.github/workflows/worker.yml` (queue worker), `docs/` (architecture, dated decisions, eval with log names).

## Commands
```bash
cd pipeline && .venv/bin/python -m pytest -q && .venv/bin/ruff check .
cd web && npm run type-check && npm run lint && npm test && npm run build && npm run e2e
```

## Hard rules
- Never commit `.env`, audio, PDFs (`pipeline/raw/`) or `pipeline/out/`. Never print key values.
- No look-ahead: an `after_call` consensus is display only. A claim must quote the transcript verbatim or it is dropped.
- Wording is "associated with", never "caused".
- Analysis steps take and return the Pydantic models in `models.py`, with no I/O except Claude in `llm.py`. `web/src/lib/types.ts` mirrors the fields the web reads.
- Calls I add myself run with `CALLMOVES_LLM=cli` (Claude Code login), never on the GitHub worker. Public `/submit` jobs use only the API key.
- Deploy only from a clean checkout of `origin/main`. Add a `docs/DECISIONS.md` row for any behavior change, and cite numbers only from `stamp-run` logs in `docs/EVAL.md`.
- Stanford palette tokens only (`globals.css`, `PAL` in `format.ts`). Numbers as numerals.
