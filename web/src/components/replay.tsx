// Replay view for 1 call (client component): price chart, audio player, ranked
// moments and transcript on 1 shared cursor. Its keyboard shortcuts are listed in KEYMAP.replay (lib/keymap.ts),
// which also feeds the help dialog. The transcript follows the audio until the reader scrolls it, and the player
// keeps its speed and, per call, its last position in localStorage.
"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Bar, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { CallOutput, Moment, Segment } from "@/lib/types";
import { goingIn, type GuessInfo } from "@/lib/guess";
import {
  clock, dir, DIR_HEX, DIR_TEXT, mmss, money, PAL, pct, shortQuarter, shortSpeaker, SPILL_LABEL, TZ, WINDOW_MS,
} from "@/lib/format";
import Comps from "@/components/comps";
import { usePageKeys } from "@/lib/hotkeys";
import { ak } from "@/lib/keymap";
import { getStored, setStored, useStored } from "@/lib/local";
import { benchName, clip, momentLine, topMoment } from "@/lib/share";

const MAX_TICKS = 40;  // more search matches than this would fill the chart with ticks, so it shows none
const BEFORE_MS = 45 * 60_000; // chart window: 45 min before the call ...
const AFTER_MS = 30 * 60_000;  // ... to 30 min after it ends
const VOL_AXIS_MAX = 12;       // volume multiples above this are block prints, let them clip
const GUESS_COLS = "lg:grid-cols-[minmax(0,48rem)_minmax(0,24rem)]"; // guess card and the peers column beside it
const GLYPH = { up: "▲", down: "▼", flat: "" };
const MIN_RATE = 0.5, MAX_RATE = 2, RATE_STEP = 0.25; // playback speed range and step of < and >
const SEEK_S: Record<string, number> = { back: -5, fwd: 5, back30: -30, fwd30: 30 }; // seek shortcuts, in seconds
const SAVE_MS = 5000;          // the playback position is saved at most this often while playing
const RESUME_MIN_MS = 10_000;  // a saved position this close to the call start is not worth offering
const GLIDE_MS = 450;          // the chart cursor glides this long to a jump ...
const GLIDE_MIN_MS = 5000;     // ... of more than this, and snaps on playback ticks

type Point = { t: number; cum: number; vol_mult: number; flagged: boolean };

/**
 * Records a guess in the cm_guesses cookie (call id -> right) unless the call was guessed before, and returns whether
 * it counted plus the right and total counts. It lives outside the component because React's rules forbid writing
 * document.cookie during a component's own code.
 */
function recordGuess(id: string, right: boolean): { scored: boolean; k: number; n: number } {
  let prev: Record<string, boolean> = {};
  try {
    const raw: unknown = JSON.parse(decodeURIComponent(
      document.cookie.match(/(?:^|; )cm_guesses=([^;]*)/)?.[1] ?? "{}"));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) prev = raw as Record<string, boolean>;
  } catch { /* a malformed cookie starts the score over */ }
  const scored = !(id in prev);
  const s = scored ? { ...prev, [id]: right } : prev;
  document.cookie = `cm_guesses=${encodeURIComponent(JSON.stringify(s))}; path=/; max-age=31536000; samesite=lax`;
  return { scored, k: Object.values(s).filter(Boolean).length, n: Object.keys(s).length };
}

/**
 * Returns the scroll behavior for moving the page or the transcript: instant under prefers-reduced-motion.
 */
function motion(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/**
 * Subscribes to nothing: the mounted check in Replay never changes after hydration.
 */
function noSub(): () => void {
  return () => {};
}

/**
 * Returns the link to moment `rank` without the study parameters.
 */
function momentUrl(rank: number): string {
  return `${window.location.origin}${window.location.pathname}?m=${rank}`;
}

/**
 * Copies text, or shows it in a prompt where the clipboard is blocked. Resolves true when it reached the clipboard.
 */
function copyText(text: string): Promise<boolean> {
  // navigator.clipboard is undefined outside a secure context, such as plain http on a LAN address
  return (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard")))
    .then(() => true, () => {
      try { window.prompt("Copy this", text); } catch { /* embedded browsers without prompt() */ }
      return false;
    });
}

/**
 * Copies the link to moment `rank`.
 */
function copyLink(rank: number): Promise<boolean> {
  return copyText(momentUrl(rank));
}

/**
 * Renders the replay view: header, price chart, audio player, ranked moments and transcript. All times are in ms
 * since audio t=0, which is the call start minus audio_offset_ms, so wall clock = start + ms. `baseline` (study
 * condition) hides the moments panel, the scoring explanation and the numbered markers. `initialRank` (from a shared
 * ?m= link) is the moment selected on load. Search and the Q&A band come from the transcript alone, so they stay in
 * the baseline view. `guess` (?guess=1) gets a call cut at its top moment and hides what baseline hides until the
 * reader answers, then fetches the full call and shows it in place with the answer and a score kept in the
 * cm_guesses cookie (call id -> right), which /guess reads to skip calls already guessed.
 */
export default function Replay({ data: initial, baseline = false, initialRank, guess }: {
  data: CallOutput; baseline?: boolean; initialRank?: number;
  guess?: GuessInfo;
}) {
  const [full, setFull] = useState<CallOutput | null>(null); // the whole call, fetched once the guess is in
  const [result, setResult] = useState<({ right: boolean } & ReturnType<typeof recordGuess>) | null>(null);
  const [guessState, setGuessState] = useState<"ask" | "busy" | "error">("ask");
  const asking = useRef(false);
  const data = full ?? initial;
  const hide = baseline || (!!guess && !full);
  const offset = data.call.audio_offset_ms ?? 0;
  const start = useMemo(() => new Date(data.call.call_start).getTime() - offset, [data.call.call_start, offset]);
  const endMs = new Date(data.call_end).getTime() - start;
  const [cursorMs, setCursorMs] = useState(guess?.ms ??
    (data.moments.find((m) => m.rank === initialRank) ?? topMoment(data))?.t0_ms ?? offset);
  const [audioOk, setAudioOk] = useState<boolean | null>(null); // null until the HEAD check on the Supabase URL answers
  useEffect(() => {
    const url = data.call.audio_url;
    if (!url) return;
    fetch(url, { method: "HEAD" }).then((r) => setAudioOk(r.ok)).catch(() => setAudioOk(false));
  }, [data.call.audio_url]);
  const audioRef = useRef<HTMLAudioElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState(-1); // index into hits of the last hit jumped to, -1 before the first jump
  const router = useRouter();
  const [follow, setFollow] = useState(true); // the transcript scrolls to the active turn until the reader scrolls it
  const [resume, setResume] = useState<number | null>(null); // saved position (ms) on offer, null when none
  const [note, setNote] = useState("");       // short confirmation read out by the status region
  const lastSave = useRef(0);
  const posKey = `cm_pos_${data.summary.id}`;
  const rate = clamp(Math.round((Number(useStored("cm_rate")) || 1) / RATE_STEP) * RATE_STEP, MIN_RATE, MAX_RATE);
  // the first-visit "how to jump" hint, gone after the first jump. The server cannot read localStorage, so the hint
  // waits for the browser, else returning readers would see it flash on every load
  const mounted = useSyncExternalStore(noSub, () => true, () => false);
  const hintStored = useStored("cm_hint");
  const hintSeen = !mounted || hintStored !== null;
  // The chart's cursor line glides to a jump with an ease-out, so the eye follows it from the old spot to the new
  // one. Playback ticks and reduced-motion readers snap. Only the line glides: the transcript and cards use cursorMs.
  const [glideMs, setGlideMs] = useState(cursorMs);
  const glideFrom = useRef(cursorMs);
  useEffect(() => {
    const a = glideFrom.current, t0 = performance.now();
    const snap = Math.abs(cursorMs - a) < GLIDE_MIN_MS ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const step = (now: number) => {
      const k = snap ? 1 : Math.min(1, (now - t0) / GLIDE_MS), v = a + (cursorMs - a) * (1 - (1 - k) ** 3);
      glideFrom.current = v;
      setGlideMs(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cursorMs]);

  // Moves the cursor and, when the audio is more than 0.5 s off, the audio with it. Every seek is on purpose, so the
  // transcript follows again and a saved position is no longer offered.
  function seek(ms: number) {
    setCursorMs(ms);
    setFollow(true);
    setResume(null);
    if (!hintSeen) setStored("cm_hint", "1");
    const a = audioRef.current;
    if (a && Math.abs(a.currentTime * 1000 - ms) > 500) a.currentTime = ms / 1000;
  }

  // the bars' cumulative return starts at the first bar of the day, so the chart rebases it to 0 at its first
  // visible minute: the cursor and axis then read as the move since the chart's left edge, as the title says
  const points: Point[] = useMemo(() => {
    const vis = data.bars.filter((b) => {
      const t = new Date(b.ts).getTime() - start;
      return t >= offset - BEFORE_MS && t <= endMs + AFTER_MS;
    });
    const base = 1 + (vis[0]?.cum_adj_ret ?? 0);
    return vis.map((b) => ({
      t: new Date(b.ts).getTime() - start, cum: ((1 + b.cum_adj_ret) / base - 1) * 100, vol_mult: b.vol_mult,
      flagged: b.flagged,
    }));
  }, [data.bars, start, offset, endMs]);
  // a bar is stamped with its minute's start and closes 1 minute later, so readouts use the last bar closed by then,
  // which keeps the cursor value the same before and after a guess reveals the rest of the call
  const closedAt = useMemo(() => (t: number) => points.findLast((p) => p.t + 60_000 <= t) ?? points[0] ?? null,
    [points]);
  const cursorPoint = useMemo(() => closedAt(cursorMs), [closedAt, cursorMs]);
  const active = useMemo(() => activeSegment(data.segments, cursorMs), [data.segments, cursorMs]);
  const byTime = useMemo(() => [...data.moments].sort((a, b) => a.t0_ms - b.t0_ms), [data.moments]);
  // filtering waits for typing to pause, and 1 letter matches nearly every turn, so search starts at 2
  const q = useDeferredValue(query.trim().toLowerCase());
  const hits = useMemo(() => q.length < 2 ? [] : data.segments.filter((s) => s.text.toLowerCase().includes(q)),
    [data.segments, q]);
  // null: no Q&A band. Before a guess the band shows only if Q&A began before the cut, so its start does not leak.
  const qaMs = data.qa_start_ms != null && data.qa_start_ms < endMs &&
      !(guess && !full && data.qa_start_ms > guess.ms) ? data.qa_start_ms : null;
  const flaggedCount = data.bars.filter((b) => b.flagged).length;
  const est = (data.estimates ?? []).filter((e) => e.role === "reported");
  const lead = data.moments[0];
  const top = topMoment(data);
  // up to 2 turns in the 5 minutes before the top quote, so its lead-up reads in context
  const before = useMemo(() => top ? data.segments.filter((x) => x.seg_id < top.seg_id &&
      x.t0_ms >= top.t0_ms - 300_000).slice(-2) : [], [data.segments, top]);
  // built from the server's cut call (initial), so it holds only bars and consensus dated before the quote
  const cutAt = guess && !full ? guess.ms : null; // set while the chart still hides everything after the guess point
  const showComps = !!guess && !full && !!initial.context && initial.context.ts.length > 0;
  const chips = useMemo(() => guess ? goingIn(initial.call.ticker, guess, initial.bars,
    initial.estimates, new Date(initial.call.call_start).getTime() - BEFORE_MS) : [],
    [guess, initial.bars, initial.estimates, initial.call.ticker, initial.call.call_start]);
  const activeMoment = data.moments.find((m) => m.seg_id === active?.seg_id);
  const benchLabel = benchName(data);
  // The adjusted return of each stretch of the chart, so a reader sees where the day's move happened before reading
  // any single moment: from the first bar to the call start, the prepared remarks, the Q&A and the bars after it.
  const stretches = useMemo(() => {
    const at = (t: number) => closedAt(t) ?? points[0];
    const cuts: [string, number, number][] = [
      ["Before the call", points[0]?.t ?? 0, offset], ["Prepared remarks", offset, qaMs ?? endMs],
      ["Q&A", qaMs ?? endMs, endMs], ["After", endMs, (points[points.length - 1]?.t ?? 0) + 60_000],
    ];
    return cuts.filter(([, a, b]) => points.length > 1 && at(b).t > at(a).t)
      .map(([name, a, b]) => ({ name, ret: (1 + at(b).cum / 100) / (1 + at(a).cum / 100) - 1 }));
  }, [points, closedAt, offset, qaMs, endMs]);

  // Moves the cursor to a moment, keeps it in the URL as ?m=<rank> without a reload so the link can be shared, and
  // on phones where the panels stack scrolls to the transcript.
  function select(m: Moment) {
    seek(m.t0_ms);
    const u = new URL(window.location.href);
    u.searchParams.set("m", String(m.rank));
    window.history.replaceState(null, "", u);
    if (window.innerWidth < 1024) document.getElementById("transcript")?.scrollIntoView({ behavior: motion() });
  }

  // Moves the cursor, audio and transcript to search hit i, wrapping around at either end.
  function jump(i: number) {
    const n = hits.length;
    setHit((i + n) % n);
    seek(hits[(i + n) % n].t0_ms);
  }

  // Enter and Shift+Enter cycle the search hits, starting at the first or last. Esc clears the search, then leaves it.
  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (query) { setQuery(""); setHit(-1); } else e.currentTarget.blur();
      return;
    }
    if (e.key !== "Enter" || hits.length === 0) return;
    e.preventDefault();
    jump(hit < 0 ? (e.shiftKey ? -1 : 0) : hit + (e.shiftKey ? -1 : 1));
  }

  // Runs the shortcut with this id (KEYMAP.replay lists them) and returns whether it did anything, so a key with
  // nothing to act on keeps its browser default.
  function run(id: string, key: string): boolean {
    const a = audioRef.current;
    const idx = active ? data.segments.indexOf(active) : -1;
    const m = activeMoment ?? lead;
    const go = (ms: number | undefined) => {
      if (ms === undefined) return false;
      seek(ms);
      return true;
    };
    if (id in SEEK_S) {
      const to = (a ? a.currentTime * 1000 : cursorMs) + SEEK_S[id] * 1000;
      return go(clamp(to, 0, a && isFinite(a.duration) ? a.duration * 1000 : endMs));
    }
    switch (id) {
      case "moment-next": return go(byTime.find((x) => x.t0_ms > cursorMs)?.t0_ms);
      case "moment-prev": return go([...byTime].reverse().find((x) => x.t0_ms < cursorMs)?.t0_ms);
      case "rank": return go(data.moments.find((x) => x.rank === Number(key))?.t0_ms);
      case "turn-next": return go(data.segments[idx + 1]?.t0_ms);
      case "turn-prev": return go(data.segments[Math.max(0, idx - 1)]?.t0_ms);
      case "play":
        if (!a) return false;
        if (a.paused) a.play().catch(() => {}); else a.pause();
        return true;
      case "slower":
      case "faster": {
        const next = clamp(rate + (id === "faster" ? RATE_STEP : -RATE_STEP), MIN_RATE, MAX_RATE);
        if (next === rate) return false;
        setStored("cm_rate", String(next));
        return true;
      }
      case "search":
        searchRef.current?.focus();
        searchRef.current?.select();
        return !!searchRef.current;
      case "hit-next":
      case "hit-prev":
        if (!hits.length) return false;
        jump(id === "hit-next" ? hit + 1 : hit < 0 ? -1 : hit - 1);
        return true;
      case "mute":
        if (!a) return false;
        a.muted = !a.muted;
        return true;
      case "follow":
        setFollow((f) => !f);
        return true;
      case "copy":
        if (!m) return false;
        void copyLink(m.rank).then((ok) => ok && setNote(`Copied the link to moment ${m.rank}`));
        return true;
      case "library":
        if (baseline) return false;
        router.push("/");
        return true;
      default: return false;
    }
  }
  usePageKeys("replay", run);
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  // Applies the saved playback speed to the player, as the speed of this load and of the next ones.
  useEffect(() => {
    const a = audioRef.current;
    if (a) {
      a.defaultPlaybackRate = rate;
      a.playbackRate = rate;
    }
  }, [rate, audioOk]);

  // Clears the status message after a moment.
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 2500);
    return () => clearTimeout(t);
  }, [note]);

  // Offers the position saved for this call, unless a shared ?m= link or guess mode chose where to start.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const at = Number(getStored(posKey));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!hide && !sp.has("m") && !sp.has("guess") && at > offset + RESUME_MIN_MS) setResume(at);
  }, [posKey, hide, offset]);

  // Saves the playback position of a call that is not cut for a guess or the study.
  function savePos(a: HTMLAudioElement) {
    lastSave.current = Date.now();
    if (!hide) setStored(posKey, String(Math.round(a.currentTime * 1000)));
  }

  // Shows the call to the system media controls (lock screen, headset): play, pause, 5 s back and forward, and
  // previous and next moment. Each handler is set on its own because browsers differ in the actions they know.
  useEffect(() => {
    if (!audioOk || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const via = (id: string) => () => {
      runRef.current(id, "");
    };
    const handlers: [MediaSessionAction, () => void][] = [
      ["play", () => void audioRef.current?.play().catch(() => {})], ["pause", () => audioRef.current?.pause()],
      ["seekbackward", via("back")], ["seekforward", via("fwd")],
      ["previoustrack", via("moment-prev")], ["nexttrack", via("moment-next")],
    ];
    try {
      ms.metadata = new MediaMetadata({
        title: `${data.call.ticker} ${shortQuarter(data.call.quarter)} earnings call`, artist: "CallMoves",
      });
    } catch { /* no metadata support */ }
    for (const [name, f] of handlers) {
      try { ms.setActionHandler(name, f); } catch { /* this browser lacks the action */ }
    }
    return () => {
      for (const [name] of handlers) {
        try { ms.setActionHandler(name, null); } catch { /* this browser lacks the action */ }
      }
      try { ms.metadata = null; } catch { /* no metadata support */ }
    };
  }, [audioOk, data.call.ticker, data.call.quarter]);

  const noAudio = !data.call.audio_url || audioOk === false;

  // Fetches the full call, scores the guess unless this call was guessed before, and reveals the rest in place.
  async function answer(up: boolean) {
    if (asking.current) return; // a 2nd click before the re-render would score the call twice
    asking.current = true;
    setGuessState("busy");
    try {
      const r = await fetch(`/api/calls/${data.summary.id}`);
      if (!r.ok) throw new Error(`status ${r.status}`);
      const c = (await r.json()) as CallOutput;
      const right = up === c.moments[0].adj_ret_5m > 0;
      setResult({ right, ...recordGuess(c.summary.id, right) });
      setFull(c);
    } catch {
      asking.current = false;
      setGuessState("error");
    }
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div
        className={
          "lg:hidden sticky top-0 z-10 -mx-4 sm:-mx-6 -mt-5 mb-3 px-4 sm:px-6 py-1.5 bg-page/95 " +
          "border-b border-line text-xs tabular text-ink"
        }
      >
        {clock(new Date(start + cursorMs))} ET · {mmss(cursorMs - offset)}
        {cursorPoint && (
          <>
            {" "}· <span className={DIR_TEXT[dir(cursorPoint.cum / 100)]}>{pct(cursorPoint.cum / 100)}</span> ·{" "}
            {cursorPoint.vol_mult.toFixed(1)}x volume
          </>
        )}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl leading-tight">
          {data.call.ticker} <span className="text-muted">{shortQuarter(data.call.quarter)}</span>
        </h1>
        {data.call.company && <span className="text-sm text-muted">{data.call.company}</span>}
        <span className="text-sm text-muted tabular">
          {new Date(data.call.call_start).toLocaleDateString("en-US", { month: "short", day: "numeric",
            year: "numeric", timeZone: TZ })}, {clock(data.call.call_start)} to {clock(data.call_end)} ET
        </span>
        {est.length > 0 && (
          <span className="text-xs text-muted tabular">
            {est.map((e, i) => (
              <span key={e.metric} title={`Consensus as of ${new Date(e.as_of).toLocaleDateString("en-US",
                { month: "short", day: "numeric", timeZone: "UTC" })}${e.basis === "after_call" ?
                ", after the call, so it already reflects it. Display only, never scores a claim" : ""}`}>
                {i > 0 && " · "}{e.metric === "eps" ? "EPS" : "Revenue"}{" "}
                {e.actual != null && e.surprise_pct != null ? (
                  <span className={DIR_TEXT[dir(e.surprise_pct)]}>
                    {money(e, e.actual)} vs {money(e, e.consensus)} est {pct(e.surprise_pct, 1)}
                  </span>
                ) : `${money(e, e.consensus)} est`}
                {e.basis === "after_call" && "*"}
              </span>
            ))}
          </span>
        )}
        {est.some((e) => e.basis === "after_call") && (
          <p className="basis-full text-xs text-muted">
            * Consensus taken after the call, so it already reflects it. Shown for context, never used to score a
            claim.
          </p>
        )}
      </div>

      {guess && (
        <div className={`mt-3 mb-4 grid items-start gap-4 ${showComps ? GUESS_COLS : ""}`}>
        <section className="card max-w-3xl border-l-4 border-l-brand px-4 py-4 sm:px-6 sm:py-5"
          aria-label="Guess the move">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted tabular">
            Guess the move · {data.call.ticker} · {clock(new Date(start + guess.ms))} ET ·{" "}
            {shortSpeaker(guess.speaker, guess.name)}
          </p>
          <blockquote className="mt-2 border-l-2 border-line pl-3 text-base italic leading-snug text-ink">
            &ldquo;{clip(guess.quote.replace(/[.,;:]+$/, ""), 160)}&rdquo;
          </blockquote>
          {!result ? (
            <>
              <ul className="mt-3 flex flex-col gap-1.5 text-sm" aria-label="Going in">
                {chips.map((c) => (
                  <li key={c.label} className="grid grid-cols-[5.5rem_1fr] items-baseline gap-x-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted">{c.label}</span>
                    <span className={`tabular ${DIR_TEXT[c.tone]}`}>{c.text}</span>
                  </li>
                ))}
                <li className="text-xs text-muted">Is this better or worse than expected?</li>
              </ul>
              <p className="mt-3 text-xl font-semibold leading-snug">
                Over the next 5 minutes, did {data.call.ticker} beat or trail {guess.bench}?
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
                {([[true, "▲ Beat", "bg-up hover:bg-up/90"], [false, "▼ Trail", "bg-down hover:bg-down/90"]] as
                  const).map(([up, label, cls]) => (
                  <button key={label} onClick={() => answer(up)} disabled={guessState === "busy"}
                    className={`tap rounded-md px-4 py-3 text-lg font-semibold text-white disabled:opacity-50 ${cls}`}>
                    {label}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted" aria-live="polite">
                {guessState === "error" ? "Could not load the answer, try again." :
                  "The chart and transcript stop here."}</p>
            </>
          ) : (
            <div className="mt-3" aria-live="polite">
              <p className={`text-xl font-semibold ${result.right ? "text-up" : "text-down"}`}>
                {result.right ? "Right." : "Wrong."}{" "}
                <span className="text-ink">
                  {data.call.ticker} {lead.adj_ret_5m > 0 ? "beat" : "trailed"} {guess.bench} by{" "}
                  <span className={`tabular ${DIR_TEXT[dir(lead.adj_ret_5m)]}`}>
                    {GLYPH[dir(lead.adj_ret_5m)]} {(Math.abs(lead.adj_ret_5m) * 100).toFixed(2)}%</span>{" "}
                  over the next 5 minutes.
                </span>
              </p>
              <p className="mt-1 text-sm text-muted tabular">
                {result.scored ? "" : "Guessed before, so not scored. "}Score {result.k} of {result.n}.
              </p>
              <a href="/guess"
                className={"tap mt-3 inline-flex rounded-md bg-brand px-4 py-2 font-semibold text-white " +
                  "hover:bg-brand-dark"}>
                Next guess →</a>
            </div>
          )}
        </section>
        {showComps && initial.context && (
          <section className="card px-4 py-3" aria-label="Peers up to now">
            <Comps ctx={initial.context} ticker={initial.call.ticker} start={initial.call.call_start}
              end={initial.call_end} upTo />
          </section>
        )}
        </div>
      )}

      {!hide && (
        <section className="card mt-3 mb-4 px-4 py-4 sm:px-6" aria-label="Top moment">
          {top ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">Top moment</span>
                <span className={`text-2xl font-semibold ${DIR_TEXT[dir(top.adj_ret_5m)]}`}>
                  {GLYPH[dir(top.adj_ret_5m)]} {pct(top.adj_ret_5m)}</span>
                <span className="text-lg font-semibold">{clock(top.ts)} ET</span>
                <span className="text-sm text-muted">
                  vs {benchLabel} in 5 min on {top.vol_mult.toFixed(1)}x volume</span>
                {top.spillover === "sector" && <span className="rounded bg-highlight/60 px-1.5 text-xs text-ink">
                  Likely sector-wide: peers moved too</span>}
                {top.spillover === "company" && <span className="text-xs text-muted">stock moved alone</span>}
                {top.confidence === "low" && <span className="rounded bg-highlight/60 px-1.5 text-xs text-ink">
                  Low confidence</span>}
              </p>
              {before.length > 0 && (
                <div className="mt-2 space-y-0.5 text-sm text-muted" aria-label="Said just before">
                  <p className="text-xs font-semibold uppercase tracking-wide">Just before</p>
                  {before.map((x) => <p key={x.seg_id} className="leading-snug">
                    <span className="font-semibold">{shortSpeaker(x.speaker, x.name)}:</span> {clip(x.text, 200)}</p>)}
                </div>
              )}
              <p className="mt-2 text-sm font-semibold">{shortSpeaker(top.speaker, top.name)}</p>
              <blockquote className="mt-1 border-l-2 border-line pl-3 italic leading-snug">
                &ldquo;{clip(top.quote, 160)}&rdquo;
              </blockquote>
              <p className="mt-1 text-xs text-muted">Associated with the move, not proven to cause it. The words
                before it may matter as much.</p>
            </>
          ) : (
            <p className="text-sm text-muted">No minute cleared the abnormal-move threshold during the call.</p>
          )}
          {data.moments.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
              {data.moments.map((m) => (
                <button key={m.rank} onClick={() => select(m)} aria-keyshortcuts={String(m.rank)}
                  className={`tap tabular rounded-full border px-2 py-0.5 hover:bg-white ${active?.seg_id === m.seg_id ?
                    "border-mark bg-mark-bg font-semibold" : "border-line"}`}>
                  <span className="font-semibold text-mark">{m.rank}</span> {clock(m.ts)}{" "}
                  <span className={DIR_TEXT[dir(m.adj_ret_5m)]}>{pct(m.adj_ret_5m)}</span>
                </button>
              ))}
              {audioOk && top && (
                <button onClick={() => { select(top); void audioRef.current?.play(); }}
                  className="tap rounded-full bg-brand px-2.5 py-0.5 text-white">▶ Play #{top.rank}</button>
              )}
              <span className="hidden lg:inline ml-auto text-muted">Press <kbd>?</kbd> for keyboard shortcuts</span>
            </div>
          )}
          {!hintSeen && data.moments.length > 1 && (
            <p className="cm-hint mt-2 flex flex-wrap items-center gap-x-2 rounded bg-highlight/60 px-2 py-1 text-xs
              text-ink">
              <span><b>Try it:</b> click a numbered dot on the chart or a chip above to jump to that moment
                <span className="hidden lg:inline">, or press <kbd>1</kbd>-<kbd>{data.moments.length}</kbd></span>.
                Chart, transcript and audio follow.</span>
              <button onClick={() => setStored("cm_hint", "1")}
                className="tap ml-auto rounded px-1.5 underline underline-offset-2 hover:bg-surface">Got it</button>
            </p>
          )}
        </section>
      )}

      {data.open_reaction ? (
        <section className="card p-3 mb-4 text-sm">
          <div className="font-medium mb-1">
            No {data.call.ticker} trades while the call ran, so the reaction is read at the next open
          </div>
          <div className="tabular">
            {clock(data.open_reaction.from_ts)} ET last trade before the call to{" "}
            {clock(data.open_reaction.to_ts)} ET after the open:{" "}
            <span className={`font-medium ${DIR_TEXT[dir(data.open_reaction.adj_ret)]}`}>
              {pct(data.open_reaction.ret)}
            </span>{" "}
            vs {pct(data.open_reaction.etf_ret)} {data.call.etf}, {pct(data.open_reaction.adj_ret)} adjusted,{" "}
            {data.open_reaction.vol_mult.toFixed(1)}x volume
          </div>
          <div className="text-xs text-muted mt-1">
            Every statement shares this one move, so moments are ranked by novelty and kind only, all at low confidence.
          </div>
        </section>
      ) : (
        <section className="card p-3 mb-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 mb-1">
            <div className="text-sm font-medium">
              Return vs {benchLabel} (%, cumulative from{" "}
              {clock(new Date(start + (points[0]?.t ?? 0)))}) and volume multiple
            </div>
            <div className="hidden lg:block text-sm text-muted tabular">
              cursor {clock(new Date(start + cursorMs))} ET ({mmss(cursorMs - offset)} into call)
              {cursorPoint && <> · {pct(cursorPoint.cum / 100)} · {cursorPoint.vol_mult.toFixed(1)}x volume</>}
            </div>
          </div>
          {!hide && stretches.length > 1 && (
            <p className="mb-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted tabular"
              aria-label="Move by stretch">
              {stretches.map((x) => (
                <span key={x.name}>{x.name}{" "}
                  <span className={`font-semibold ${DIR_TEXT[dir(x.ret)]}`}>{pct(x.ret)}</span></span>
              ))}
              <span>vs {benchLabel}</span>
            </p>
          )}
          <div className="h-48 lg:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={points}
                margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                onClick={(s) => {
                  const p = s?.activeTooltipIndex != null ? points[Number(s.activeTooltipIndex)] : undefined;
                  if (p) seek(clamp(p.t, offset, endMs));
                }}
                style={{ cursor: "pointer" }}
                // mousemove unthrottled: a tap's compat mousemove sets the minute before its click reads it
                throttledEvents={["touchmove", "pointermove", "scroll", "wheel"]}
              >
                <XAxis
                  dataKey="t" type="number" scale="time"
                  domain={cutAt != null ? ["dataMin", endMs + AFTER_MS] : ["dataMin", "dataMax"]}
                  tickFormatter={(t: number) => clock(new Date(start + t))}
                  ticks={ticks(points, start, cutAt != null ? endMs + AFTER_MS : undefined)} fontSize={11}
                />
                <YAxis yAxisId="ret" tickFormatter={(v: number) => `${v.toFixed(1)}%`} fontSize={11} width={48} />
                <YAxis
                  yAxisId="vol" orientation="right" tickFormatter={(v: number) => `${v.toFixed(0)}x`} fontSize={11}
                  width={36} domain={[0, VOL_AXIS_MAX]} allowDataOverflow
                />
                <Tooltip
                  labelFormatter={(t) => `${clock(new Date(start + Number(t)))} ET`}
                  formatter={(v, name) => (
                    name === "cum"
                      ? [`${Number(v).toFixed(2)}%`, "adj. return"]
                      : [`${Number(v).toFixed(1)}x`, "volume"]
                  )}
                />
                <ReferenceArea yAxisId="ret" x1={offset} x2={endMs} fill={PAL.page} fillOpacity={0.9} />
                {qaMs != null && (
                  <ReferenceArea
                    yAxisId="ret" x1={qaMs} x2={endMs} fill={PAL.markBg} fillOpacity={0.9}
                    label={{ value: `Q&A ${clock(new Date(start + qaMs))}`, position: "insideTopLeft", fill: PAL.muted,
                      fontSize: 10 }}
                  />
                )}
                {qaMs != null && <ReferenceLine yAxisId="ret" x={qaMs} stroke={PAL.faint} strokeWidth={1} />}
                {data.moments.map((m) => (
                  <ReferenceArea
                    key={m.rank} yAxisId="ret" x1={m.t0_ms} x2={m.t0_ms + WINDOW_MS} fill={DIR_HEX[dir(m.adj_ret_5m)]}
                    fillOpacity={0.15}
                  />
                ))}
                <Bar yAxisId="vol" dataKey="vol_mult" fill={PAL.line} isAnimationActive={false} />
                <Line
                  yAxisId="ret" type="monotone" dataKey="cum" stroke={PAL.ink} strokeWidth={1.75} dot={false}
                  isAnimationActive={false}
                />
                {points.filter((p) => p.flagged).map((p) => (
                  <ReferenceDot key={p.t} yAxisId="ret" x={p.t} y={p.cum} r={4} fill={PAL.flag} stroke="none" />
                ))}
                {data.moments.map((m) => {
                  const p = nearest(points, m.t0_ms);
                  return p ? (
                    <ReferenceDot
                      key={m.rank} yAxisId="ret" x={p.t} y={p.cum} r={9} fill={PAL.mark} stroke={PAL.surface}
                      strokeWidth={1.5}
                      label={{ value: String(m.rank), fill: PAL.surface, fontSize: 10, fontWeight: 600 }}
                      onClick={() => seek(m.t0_ms)}
                    />
                  ) : null;
                })}
                {hits.length <= MAX_TICKS && hits.map((s, i) => (
                  <ReferenceLine
                    key={s.seg_id} yAxisId="vol" segment={[{ x: s.t0_ms, y: 0 }, { x: s.t0_ms, y: 1.5 }]}
                    stroke={i === hit ? PAL.ink : PAL.faint} strokeWidth={i === hit ? 2 : 1.25}
                  />
                ))}
                {activeMoment && !hide && (() => {
                  const p = nearest(points, activeMoment.t0_ms);
                  return p && <ReferenceDot key={`pulse-${activeMoment.rank}`} yAxisId="ret" x={p.t} y={p.cum} r={9}
                    fill="none" stroke={PAL.mark} strokeWidth={2} className="cm-pulse" />;
                })()}
                {cutAt != null && (
                  <ReferenceArea
                    yAxisId="ret" x1={cutAt} x2={endMs + AFTER_MS} fill={PAL.rule} fillOpacity={0.95}
                    label={{ value: "Hidden until you guess", position: "insideBottom", fill: PAL.muted, fontSize: 11 }}
                  />
                )}
                {cutAt != null && (
                  <ReferenceLine
                    yAxisId="ret" x={cutAt} stroke={PAL.brand} strokeWidth={2}
                    label={{ value: `You are here, ${clock(new Date(start + cutAt))}`, position: "insideTopLeft",
                      fill: PAL.brand, fontSize: 12, fontWeight: 600 }}
                  />
                )}
                {cutAt == null && <ReferenceLine yAxisId="ret" x={glideMs} stroke={PAL.ink} strokeDasharray="4 3" />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="text-xs text-muted mt-1">
            {hide ? "Grey band is the call" :
              "Grey band is the call, orange dots abnormal minutes, " +
                "numbered dots moments with their 5-min window shaded"}
            {hits.length > 0 && hits.length <= MAX_TICKS && ", grey ticks at the bottom search matches"}.
            {" "}Click or tap the chart to jump there.
          </div>
        </section>
      )}

      <section className="card mb-4 px-3 py-2.5" aria-label="Audio">
      {data.call.audio_url && audioOk && (
        <audio
          ref={audioRef} controls src={data.call.audio_url} className="mb-1 w-full" onError={() => setAudioOk(false)}
          aria-keyshortcuts={ak("play")} onPlay={() => setResume(null)} onPause={(e) => savePos(e.currentTarget)}
          onEnded={() => setStored(posKey, "0")}
          onTimeUpdate={(e) => {
            setCursorMs(Math.round(e.currentTarget.currentTime * 1000));
            if (Date.now() - lastSave.current >= SAVE_MS) savePos(e.currentTarget);
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {data.call.audio_url && audioOk === null && <span>Loading the audio.</span>}
        {noAudio && <span>Audio is unavailable, click the chart or transcript to move the cursor.</span>}
        {resume !== null && audioOk && (
          <button
            onClick={() => { seek(resume); void audioRef.current?.play().catch(() => {}); }}
            className="tap rounded-full border border-mark bg-surface px-2.5 py-0.5 text-ink tabular"
          >
            Resume at {mmss(resume - offset)}</button>
        )}
        {audioOk && (
          <span className="inline-flex items-center gap-1 tabular">
            Speed
            <button
              aria-label="Slower" title="Slower (<)" aria-keyshortcuts={ak("slower")} onClick={() => run("slower", "")}
              className="tap rounded border border-line px-2 hover:bg-surface">−</button>
            <output className="w-10 text-center text-ink">{rate}x</output>
            <button
              aria-label="Faster" title="Faster (>)" aria-keyshortcuts={ak("faster")} onClick={() => run("faster", "")}
              className="tap rounded border border-line px-2 hover:bg-surface">+</button>
          </span>
        )}
        <span role="status" className="ml-auto text-ink">{note}</span>
      </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {!hide && <section className="lg:col-span-2 card p-3">
          <h2 className="text-lg mb-1">Moments, ranked</h2>
          {data.moments.length === 0 ? (
            <p className="text-sm text-muted">
              No minute cleared the threshold during the call, {data.candidate_seg_ids.length} turns read.
            </p>
          ) : (
            <ol className="space-y-2">
              {data.moments.map((m) => (
                <MomentCard
                  key={m.rank} m={m} atOpen={!!data.open_reaction} active={active?.seg_id === m.seg_id}
                  onSelect={() => select(m)}
                  cite={`${data.call.ticker} ${data.call.quarter}, ${new Date(data.call.call_start)
                    .toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ })}, ` +
                    momentLine(data, m, Infinity)}
                />
              ))}
            </ol>
          )}
          {data.context && !data.open_reaction && (
            <Comps ctx={data.context} ticker={data.call.ticker} start={data.call.call_start} end={data.call_end}
              moment={activeMoment ?? lead} />
          )}
        </section>}

        <section className={`${hide ? "lg:col-span-5" : "lg:col-span-3"} card p-3`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2">
            <h2 id="transcript" className="text-lg">Transcript</h2>
            <input
              ref={searchRef} type="search" value={query} placeholder="Search the transcript ( / )"
              aria-label="Search the transcript" aria-keyshortcuts={ak("search")}
              onChange={(e) => { setQuery(e.target.value); setHit(-1); }} onKeyDown={onSearchKey}
              className="tap-min ml-auto w-48 rounded border border-line px-2 py-0.5 text-xs placeholder:text-faint"
            />
            {q.length >= 2 && <span className="flex items-center gap-1 text-xs text-muted tabular">
              <span aria-live="polite">{hits.length === 0 ? "no match" : hit >= 0 ? `${hit + 1} of ${hits.length}` :
                `${hits.length} match${hits.length === 1 ? "" : "es"}`}</span>
              {hits.length > 0 && <>
                <button
                  aria-label="Previous match" aria-keyshortcuts={ak("hit-prev")} onClick={() => run("hit-prev", "")}
                  className="tap rounded border border-line px-1.5 hover:bg-white">↑</button>
                <button aria-label="Next match" aria-keyshortcuts={ak("hit-next")} onClick={() => run("hit-next", "")}
                  className="tap rounded border border-line px-1.5 hover:bg-white">↓</button>
              </>}
            </span>}
          </div>
          <TranscriptList
            segments={data.segments} activeId={active?.seg_id ?? null}
            momentSegs={new Set(data.moments.map((m) => m.seg_id))}
            offset={offset} query={q.length < 2 ? "" : q} onSelect={(s) => seek(s.t0_ms)} follow={follow}
            onScroll={() => setFollow(false)} onFollow={() => setFollow(true)}
          />
        </section>
      </div>
      {!hide && <details className="mt-3 text-xs text-muted">
        <summary className="tap-min cursor-pointer w-fit underline underline-offset-2 hover:text-ink">
          How moments are found</summary>
        <ul className="mt-1 max-w-3xl space-y-0.5 tabular">
          <li>Price first: {flaggedCount} abnormal minutes → {data.candidate_seg_ids.length} turns spoken in the 5 min
            before them → {data.n_claims} claims ({data.llm_used ? "Claude" : "rule-based"}) →{" "}
            {data.moments.length}{" "}
            moments, 1 per price event.</li>
          <li>Abnormal = 1-minute return vs {benchLabel} far outside its trailing 20 minutes, or 3x volume with a
            0.2% move.{data.context?.benchmark !== "etf" && data.context?.r2 != null &&
              ` Betas fitted on the 3 sessions before the call, R² ${data.context.r2.toFixed(2)}.`}</li>
          <li>Score = novelty × kind × |5-min adjusted return| × volume multiple × closeness to the minute. An EPS or
            revenue figure over 1% off consensus counts as new.</li>
          <li>Each card counts the call&apos;s other 5-min windows (regular session, no opening auction) that moved
            as much. Moments are picked for big moves, so a low count is expected: it says how unusual, not why.</li>
          <li>&ldquo;Move began earlier&rdquo; means the price may have shaped the statement. Associations, not
            causes.</li>
          <li>What the tests support: call minutes are flagged far more often than ordinary minutes, so the moves
            are real. Across the library, statements do not land on moves more often than chance (the README has the
            test), so a moment shows a move and what was being said, not proof that the sentence moved the stock.</li>
          {data.stats?.gpu_usd != null && data.stats.claude_usd != null && <li>
            Processed {data.stats.audio_min} min of audio in{" "}
            {Math.round(((data.stats.ingest_s ?? 0) + (data.stats.claude_s ?? 0)) / 60)} min for $
            {(data.stats.gpu_usd + data.stats.claude_usd).toFixed(2)} (GPU ${data.stats.gpu_usd.toFixed(2)}, Claude $
            {data.stats.claude_usd.toFixed(2)}).</li>}
        </ul>
      </details>}
    </div>
  );
}

/**
 * Renders 1 ranked moment: rank, time, quote and adjusted return, with the evidence and a Copy link button shown only
 * while it is active. Low-confidence moments have a dashed border.
 */
function MomentCard({ m, atOpen, active, onSelect, cite }: {
  m: Moment; atOpen: boolean; active: boolean; onSelect: () => void; cite: string;
}) {
  const d = dir(m.adj_ret_5m);
  const [copied, setCopied] = useState<"" | "link" | "quote">("");
  return (
    <li className="relative">
      <button onClick={onSelect} className={`w-full text-left rounded-md border p-2.5 hover:bg-white ${active ?
        "cm-flash border-mark bg-white" : `border-line ${m.confidence === "low" ? "border-dashed" : ""}`}`}>
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-mark text-white
            font-semibold">{m.rank}</span>
          <span className="tabular">{clock(m.ts)} ET</span>
          <span className="rounded bg-line/70 px-1.5 py-0.5">{m.section === "qa" ? "Q&A" : "prepared"}</span>
          {m.spillover && <span className="rounded border border-line px-1.5 py-0.5">
            {SPILL_LABEL[m.spillover]}</span>}
          <span className={`ml-auto text-base font-semibold tabular ${DIR_TEXT[d]}`}>
            {GLYPH[d]} {pct(m.adj_ret_5m)}</span>
        </div>
        <p className="mt-1.5 text-sm leading-snug">&ldquo;{m.quote}&rdquo;</p>
        {active && (
          <div className="mt-2 space-y-0.5 text-xs text-muted tabular">
            {m.question && <p className="text-muted">
              <span className="font-medium">Analyst asked:</span> {m.question}</p>}
            <p>
              <span className="font-medium" title={m.speaker}>{m.name ?? shortSpeaker(m.speaker)}</span>, {m.vol_mult.toFixed(1)}x volume, adj.{" "}
              {atOpen ? "at next open" : "next 5 min"}: {pct(m.ret_5m)} raw vs{" "}
              {pct(m.bench_ret_5m ?? m.etf_ret_5m)}{" "}
              {m.bench_ret_5m != null && m.bench_ret_5m !== m.etf_ret_5m ? "benchmark" : "sector"}
              {m.peer_ret_5m != null && <>, peers {pct(m.peer_ret_5m)}</>}
            </p>
            <p>
              {m.novel ? "New" : `Already in the ${m.matched_doc === "release" ? "release" : "prior call"}`}
              {m.vs_consensus_pct != null && <>, <span className={DIR_TEXT[dir(m.vs_consensus_pct)]}>
                {pct(m.vs_consensus_pct, 1)} vs consensus</span></>}
              {m.nearest_flag_min >= 0 && `, abnormal minute ${m.nearest_flag_min === 0 ? "at" :
                `+${m.nearest_flag_min.toFixed(0)} min after`} the statement`}
            </p>
            {m.placebo_n != null && m.placebo_k != null && <p>
              {m.placebo_k === 0 ? `Bigger than all ${m.placebo_n} other 5-min windows of the call`
                : `${m.placebo_k} of ${m.placebo_n} other 5-min windows of the call moved as much`}</p>}
            <p>
              {m.pre_move && <span className="font-medium text-ink">Move began earlier. </span>}
              {m.confidence} confidence
            </p>
          </div>
        )}
      </button>
      {active && (
        <div className="absolute bottom-2.5 right-2.5 flex gap-3 text-xs">
          <button onClick={() => void copyText(`${cite} (${momentUrl(m.rank)})`).then((ok) => setCopied(ok ? "quote" : ""))}
            onBlur={() => setCopied("")} title="Copies a citable line for a note: time, move, speaker, quote and link"
            className="text-accent hover:underline underline-offset-2">
            {copied === "quote" ? "Copied" : "Copy citation"}</button>
          <button onClick={() => void copyLink(m.rank).then((ok) => setCopied(ok ? "link" : ""))}
            onBlur={() => setCopied("")} aria-keyshortcuts={ak("copy")}
            className="text-accent hover:underline underline-offset-2">
            {copied === "link" ? "Copied" : "Copy link"}</button>
        </div>
      )}
    </li>
  );
}

/**
 * Renders the transcript as clickable turns with their 5-min adjusted return. While `follow` is on it scrolls the
 * active turn to center. Wheel, touch or key scrolling of the list calls onScroll (the parent turns follow off), and
 * then a Follow playback button calls onFollow.
 */
function TranscriptList({ segments, activeId, momentSegs, offset, query, follow, onSelect, onScroll, onFollow }: {
  segments: Segment[]; activeId: number | null; momentSegs: Set<number>; offset: number; query: string;
  follow: boolean; onSelect: (s: Segment) => void; onScroll: () => void; onFollow: () => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);
  // Scrolls the list, not the page, so the chart stays in view.
  useEffect(() => {
    const list = listRef.current, el = activeRef.current;
    if (!follow || !list || !el) return;
    list.scrollTo({ top: el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2, behavior: motion() });
  }, [activeId, follow]);
  return (
    <div className="relative">
      <ol
        ref={listRef} className="relative max-h-[32rem] overflow-y-auto pr-1 space-y-1" onWheel={onScroll}
        onTouchMove={onScroll}
        onKeyDown={(e) => /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(e.key) && onScroll()}
        onPointerDown={(e) => e.target === e.currentTarget && onScroll()}
      >
        {segments.map((s) => {
          const isActive = s.seg_id === activeId;
          const ret = s.adj_ret_5m;
          return (
            <li key={s.seg_id} ref={isActive ? activeRef : undefined}>
              <button
                onClick={() => onSelect(s)}
                className={
                  "flex w-full gap-2 text-left rounded px-2 py-1.5 text-sm hover:bg-white " +
                  "focus-visible:-outline-offset-2 " +
                  (isActive ? "bg-white ring-1 ring-accent/40" : "")
                }
              >
                <span
                  className="w-12 shrink-0 text-right text-[11px] text-faint tabular leading-5"
                  title={ret != null ? "adjusted return over the next 5 min" : undefined}
                >
                  {ret != null ? pct(ret) : ""}
                </span>
                <span className="min-w-0">
                  <span className="text-xs text-muted tabular mr-2">{mmss(s.t0_ms - offset)}</span>
                  <span
                    className={
                      "text-xs font-medium mr-2 " +
                      (momentSegs.has(s.seg_id) ? "text-mark" : "text-ink")
                    }
                    title={s.name ? s.speaker : undefined}
                  >
                    {s.name ?? shortSpeaker(s.speaker)}
                  </span>
                  <span className="text-ink">{highlight(s.text, query)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {!follow && (
        <button
          onClick={onFollow} aria-keyshortcuts={ak("follow")}
          className="tap absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-ink px-3 py-1 text-xs text-white
            shadow"
        >
          Follow playback <kbd>f</kbd></button>
      )}
    </div>
  );
}

/**
 * Wraps every case-insensitive occurrence of q in a mark element.
 */
function highlight(text: string, q: string): React.ReactNode {
  if (!q) return text;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return parts.map((p, i) => (i % 2 ? <mark key={i} className="bg-highlight rounded-sm">{p}</mark> : p));
}

/**
 * Returns the last turn that starts at or before ms.
 */
function activeSegment(segments: Segment[], ms: number): Segment | null {
  let best: Segment | null = null;
  for (const s of segments) if (s.t0_ms <= ms) best = s; else break;
  return best;
}

/**
 * Returns the chart point closest in time to ms.
 */
function nearest(points: Point[], ms: number): Point | null {
  if (points.length === 0) return null;
  let best = points[0];
  for (const p of points) if (Math.abs(p.t - ms) < Math.abs(best.t - ms)) best = p;
  return best;
}

/**
 * Limits x to the range lo to hi.
 */
function clamp(x: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, x));
}

/**
 * Returns chart x ticks every 15 wall-clock minutes, up to the last point or, when given, to until.
 */
function ticks(points: Point[], start: number, until?: number): number[] {
  if (points.length === 0) return [];
  const step = 15 * 60_000;
  const first = Math.ceil((start + points[0].t) / step) * step - start;
  const out: number[] = [];
  for (let t = first; t <= (until ?? points[points.length - 1].t); t += step) out.push(t);
  return out;
}
