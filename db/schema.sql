-- CallMoves tables in Supabase project nzviiorrlsdtwzvzodpg. The project holds unrelated tables, so every object
-- here carries the callmoves_ prefix. Idempotent: rerun with
--   supabase db query --remote=nzviiorrlsdtwzvzodpg --yes -f db/schema.sql

-- Processed calls. summary feeds the library, data is the full CallOutput the replay page reads.
create table if not exists public.callmoves_calls (
  id text primary key,
  ticker text not null,
  quarter text not null,
  company text,
  call_start timestamptz not null,
  summary jsonb not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.callmoves_calls enable row level security;
drop policy if exists "callmoves_calls public read" on public.callmoves_calls;
create policy "callmoves_calls public read" on public.callmoves_calls for select to anon, authenticated using (true);

-- Calls submitted from the web form, processed by the GitHub Actions worker. No policies: only the service role
-- (the web API route and the worker) reads or writes, so ip_hash and URLs never reach the browser directly.
create table if not exists public.callmoves_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ticker text not null check (ticker ~ '^[A-Z][A-Z.]{0,5}$'),
  quarter text not null check (quarter ~ '^Q[1-4]-20[0-9]{2}$'),
  company text check (char_length(company) <= 80),
  etf text not null check (etf ~ '^[A-Z]{2,5}$'),
  call_start timestamptz,
  audio_url text check (audio_url ~ '^https://' and char_length(audio_url) <= 500),
  release_url text check (release_url ~ '^https://' and char_length(release_url) <= 500),
  prior_url text check (prior_url ~ '^https://' and char_length(prior_url) <= 500),
  ip_hash text not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  error text,
  call_id text,
  started_at timestamptz,
  finished_at timestamptz
);
alter table public.callmoves_submissions enable row level security;
create index if not exists callmoves_submissions_ip on public.callmoves_submissions (ip_hash, created_at);
create index if not exists callmoves_submissions_status on public.callmoves_submissions (status, created_at);
-- At most 1 pending submission per call: the insert of a racing duplicate fails with 409, which /submit reports
-- as already queued.
create unique index if not exists callmoves_submissions_pending on public.callmoves_submissions (ticker, quarter)
  where status in ('queued', 'running');

alter table public.callmoves_submissions add column if not exists attempts int not null default 0;
-- A ticker and quarter are enough: the worker finds a blank call start, audio or release (resolve.py).
-- The https checks pass on null, so only the not-null constraints of the first schema go.
alter table public.callmoves_submissions alter column call_start drop not null;
alter table public.callmoves_submissions alter column audio_url drop not null;
alter table public.callmoves_submissions alter column release_url drop not null;

-- Claims the oldest queued submission for 1 worker run and counts the attempt. A run that died mid-job leaves a row
-- running, so rows running for over 6 hours (the GitHub Actions job limit) go back to the queue, or are marked
-- failed once they have used 3 attempts.
create or replace function public.callmoves_claim_submission() returns setof public.callmoves_submissions
language plpgsql security definer set search_path = public as $$
begin
  update callmoves_submissions
    set status = 'failed', error = 'gave up after 3 attempts', finished_at = now()
    where status = 'running' and started_at < now() - interval '6 hours' and attempts >= 3;
  update callmoves_submissions set status = 'queued', started_at = null
    where status = 'running' and started_at < now() - interval '6 hours';
  return query
    update callmoves_submissions set status = 'running', started_at = now(), attempts = attempts + 1
    where id = (select id from callmoves_submissions where status = 'queued'
                order by created_at limit 1 for update skip locked)
    returning *;
end $$;
revoke all on function public.callmoves_claim_submission() from public, anon, authenticated;
grant execute on function public.callmoves_claim_submission() to service_role;

-- Time-to-insight study trials (web /study): 1 row per timed trial, scored server-side against the gold minute (the
-- largest |sector-adjusted 5-minute move| in the call window). No policies: only the service role reads or writes, so
-- answers and ip_hash never reach the browser, and /study/results shows aggregates only.
create table if not exists public.callmoves_study (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  participant text not null,
  call_id text not null,
  condition text not null check (condition in ('callmoves', 'baseline')),
  seconds real not null,
  answer_clock text not null,
  answer_quote text check (char_length(answer_quote) <= 400),
  correct boolean not null,
  ip_hash text not null
);
alter table public.callmoves_study enable row level security;
create index if not exists callmoves_study_ip on public.callmoves_study (ip_hash, created_at);

-- Blind attribution labels: for 1 flagged price event (flag_id = "<call id>@<event start, ISO UTC>"), the
-- statement a rater says most plausibly moved the stock, or none / release / market / other. Raters: "user" (the
-- hidden /label page), "opus-blind" (Claude Opus on the same blind view), "agent-protocol" (a labeling agent
-- following pipeline/labels/PROTOCOL.md). Service role only, like submissions.
create table if not exists public.callmoves_labels (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  flag_id text not null check (char_length(flag_id) <= 80),
  call_id text not null check (char_length(call_id) <= 40),
  flag_ts timestamptz not null,
  rater text not null check (rater ~ '^[a-z0-9-]{2,40}$'),
  choice text not null check (choice in ('statement', 'none', 'release', 'market', 'other')),
  seg_id int,
  t_ms int,                -- audio position of the chosen sentence, set with seg_id
  confidence smallint not null default 2 check (confidence between 1 and 3),
  reason text check (char_length(reason) <= 500),
  unique (flag_id, rater),
  check ((choice = 'statement') = (seg_id is not null and t_ms is not null))
);
alter table public.callmoves_labels enable row level security;
