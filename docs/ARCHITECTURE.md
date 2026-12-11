# Architecture

3 deployed pieces and 1 database, all on free tiers. Why each choice was made is in [DECISIONS.md](DECISIONS.md), commands in [../README.md](../README.md).

```mermaid
flowchart LR
  U[Reader] -->|browse, replay, guess, study| W[Next.js 16 on Vercel<br/>web/]
  U -->|/submit| W
  W -->|read calls, queue submissions,<br/>store study trials| DB[(Supabase Postgres<br/>callmoves_*)]
  GA[GitHub Actions worker<br/>every 15 min, 4 in parallel] -->|claim queued job| DB
  GA -->|audio| M[Modal GPU<br/>faster-whisper + pyannote]
  GA -->|1-minute bars| P[Massive API]
  GA -->|claims, novelty, names| C[Claude Sonnet 5.5]
  GA -->|publish CallOutput| DB
  GA -->|player MP3| HF[Hugging Face dataset]
  W -->|audio src| HF
```

## 1 call, end to end

| Step | Module | In | Out |
| --- | --- | --- | --- |
| Ingest | `ingest.py`, `gpu.py`, `docs.py`, `audio.py` | audio, release and prior documents (PDF or HTML), ticker, ETF, call start | `whisper_segments.json`, `diarization.json`, `bars.csv.gz`, `context.csv.gz`, document text |
| Align | `transcript.py`, `speakers.py` | segments, voices | `Segment`s on wall-clock time with role and name |
| Flag | `market.py` | stock and ETF bars | adjusted returns, flagged minutes grouped into price events |
| Extract | `claims.py`, `llm.py` | turns in the 5 min before a flag | `Claim`s with a verbatim quote (else dropped) |
| Judge | `novelty.py`, `estimates.py` | claims, release, prior quarter, consensus | novelty per claim, surprise vs consensus (`at_report` or `before_call` only) |
| Score | `score.py` | claims, events | top 5 `Moment`s graded high, medium or low |
| Publish | `run.py`, `publish.py` | `CallOutput` | `web/data/<id>.json` and the `callmoves_calls` row |

Steps from Align to Score are pure functions over the Pydantic models in `pipeline/callmoves/models.py`. The only network call inside them is Claude, through `llm.py`, cached per call in `llm_claims.json`, and the only side effect is a printed line when Claude fails and the rules extractor takes over.

## Web

- `src/lib/data.ts` is the only call data access: Supabase when `SUPABASE_URL` and `SUPABASE_ANON_KEY` are set, else `web/data/*.json`.
- Writes go through API routes with the service key on the server: `/api/calls` (POST queues a submission), `/api/study`, `/api/labels`. Rate limits and IP hashing live in `src/lib/request.ts`.
- Pages: `/` library, `/calls/[id]` replay, `/guess`, `/submit`, `/submit/status`, `/study`, `/study/results`, `/about` (method and glossary), `/label` (key only).
- `src/lib/types.ts` mirrors the subset of `models.py` the web reads.

## Research tools (not in the request path)

`eval.py` (precision against labels, cost stats), `timing.py` (price-blind timing study), `panel.py` (1,090-release price panel), `labels.py` (blind attribution labels). Results and logs are in the README Eval section.

## Changes since the October spec

| Spec | Now | Why |
| --- | --- | --- |
| FastAPI worker on Render | GitHub Actions cron worker | Free, no server to keep awake |
| WhisperX | faster-whisper large-v3 + pyannote community-1 on Modal | Claims are timed to the ASR segment holding the sentence, so word-level alignment added nothing the ranker uses |
| Submitter pastes audio, release and call start | Ticker and quarter, `resolve.py` finds the rest | Visitors do not know where call audio lives |
| Supabase Auth, login on every page | No login, rate-limited anonymous submit | Nothing private to protect, a login would stop expo visitors |
| Audio in Supabase Storage | Hugging Face dataset | 1 GB free cap |
| Polygon free tier | Massive (Polygon's new name), same key | Rename only |
| Precision at 3 against my own labels as the headline | Price-only panel plus a pre-registered timing test | Statement-level labels from news did not exist for 19 of 20 calls |
