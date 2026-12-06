// Blind labeling view (client component): the stock and ETF path around 1 flagged event, a price-only read of it
// (when the move starts, how much the ETF moved with it) and the sentences spoken before it, split at the move's
// start. j / k pick a sentence and Enter saves it, n / r / m / o save none, release, market or other, s skips and u
// goes back to the last saved flag (the keys are in KEYMAP.label, lib/keymap.ts).
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { LabelFlag } from "@/lib/labels";
import { clock, PAL } from "@/lib/format";
import { usePageKeys } from "@/lib/hotkeys";
import { setStored, useStored } from "@/lib/local";
import { KEYMAP } from "@/lib/keymap";

const KINDS = KEYMAP.label.filter((a) => ["none", "release", "market", "other"].includes(a.id));
const CONF = { 1: "guess", 2: "plausible", 3: "clear" } as const;
const GOAL = 30;                  // flags I aim to label for the report's human tier
const LAST = "cm_label_last";     // sessionStorage key of the last saved flag, for undo
const HELP = "cm_label_help";     // localStorage key, "0" once I hide the guide
// numbers only: bolding guidance words would echo CallMoves' claim extractor and nudge the blind answer
const NUM = /(\$?\d[\d,.]*\s?(?:%|percent|basis points|bps|billion|million|bn|mn|[bmk]\b)?)/gi;
const SPK: Record<string, [string, string]> = { Management: ["Mgmt", "bg-mark-bg text-mark"],
  Analyst: ["Analyst", "bg-rule text-muted"], Operator: ["Oper", "bg-rule text-faint"] };

/**
 * Returns the price-only read of a flag: when its move starts, the stock's and the ETF's % move over the flagged
 * minutes (from the close before the first one to the close of the last one), and the ETF's share of the move.
 */
function read(flag: LabelFlag) {
  const p = flag.path, start = new Date(flag.start).getTime();
  const last = new Date(flag.minutes[flag.minutes.length - 1]).getTime();
  const i0 = Math.max(0, p.findIndex((x) => new Date(x.ts).getTime() >= start) - 1);
  let i1 = p.findIndex((x) => new Date(x.ts).getTime() >= last);
  if (i1 < 0) i1 = p.length - 1;
  const stock = (p[i1].px / p[i0].px - 1) * 100, etf = (p[i1].etf_px / p[i0].etf_px - 1) * 100;
  const share = stock !== 0 ? etf / stock : 0;
  // etf_px is carried forward over minutes with no ETF trade, so an unchanged price says nothing
  return { start, stock, etf, share, stale: p[i1].etf_px === p[i0].etf_px };
}

/**
 * Wraps numbers and their units in bold, so a sentence with new figures stands out on a skim.
 */
function marked(text: string) {
  return text.split(NUM).map((part, i) => (i % 2 ? <b key={i} className="text-ink">{part}</b> : part));
}

/**
 * Formats ms relative to the move's start as -m:ss or +m:ss.
 */
function rel(ms: number): string {
  const a = Math.abs(Math.round(ms / 1000));
  return `${ms < 0 ? "-" : "+"}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

/**
 * Renders the price read, the chart, the split sentence list and the answer buttons for 1 flag, and posts the
 * answer. `prior` is my earlier answer when I came back to a saved flag, `offset` how many flags I skipped.
 */
export default function LabelView({ flag, k, done, total, offset, prior }: {
  flag: LabelFlag; k: string; done: number; total: number; offset: number;
  prior?: { choice: string; confidence: number; t_ms: number | null } | null;
}) {
  const router = useRouter();
  const pr = read(flag);
  const priorN = prior?.choice === "statement" ? flag.sentences.find((s) => s.t_ms === prior.t_ms)?.n : undefined;
  const [sel, setSel] = useState<number | null>(priorN ?? null);   // no preselection, so Enter never guesses for me
  const [conf, setConf] = useState<1 | 2 | 3>((prior?.confidence as 1 | 2 | 3) ?? 2);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const help = useStored(HELP) !== "0";   // the guide shows until I hide it, remembered across visits
  const list = useRef<HTMLOListElement>(null);
  const base = `/label?k=${encodeURIComponent(k)}`;

  useEffect(() => {
    list.current?.querySelector(`[data-n="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  // Saves the answer, remembers the flag for undo, then serves the next unlabeled flag at the same skip offset.
  async function send(choice: string, n?: number) {
    if (busy) return;
    setBusy(true);
    const res = await fetch("/api/labels", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ k, flag_id: flag.id, choice, n, confidence: conf }),
    }).catch(() => null);
    if (!res?.ok) { setErr("Could not save, try again."); setBusy(false); return; }
    sessionStorage.setItem(LAST, flag.id);
    const next = offset ? `${base}&o=${offset}` : base;
    if (location.pathname + location.search === next) router.refresh();
    else router.replace(next);
  }

  // Handles 1 labeling key and returns true when it did something, so the browser does not also scroll.
  usePageKeys("label", (id, key) => {
    const ns = flag.sentences.map((s) => s.n), i = sel === null ? -1 : ns.indexOf(sel);
    const o = offset ? `&o=${offset}` : "";
    if (id === "conf") setConf(Number(key) as 1 | 2 | 3);
    else if (id === "sel-next") { if (i >= ns.length - 1) return false; setSel(ns[i + 1]); }
    else if (id === "sel-prev") { if (i === 0 || !ns.length) return false; setSel(ns[i < 0 ? ns.length - 1 : i - 1]); }
    else if (id === "pick") { if (sel === null) return false; void send("statement", sel); }
    else if (id === "skip") router.push(`${base}&o=${offset + 1}`);
    else if (id === "undo") {
      const last = sessionStorage.getItem(LAST);
      if (!last || last === flag.id) return false;
      router.push(`${base}&f=${encodeURIComponent(last)}${o}`);
    } else void send(id);
    return true;
  });

  const etfSide = !pr.stale && pr.share >= 0.5;
  const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-baseline gap-x-3 mb-1">
        <h1 className="text-xl">Which statement moved {flag.ticker}?</h1>
        <span className="text-sm text-muted tabular">{flag.company} · vs {flag.etf}</span>
        <span className="ml-auto text-xs text-muted tabular">{done} labeled · goal {GOAL} · {total} in all
          {offset > 0 && ` · ${offset} skipped`}</span>
      </div>
      <div className="h-1 rounded bg-rule mb-2" aria-hidden>
        <div className="h-1 rounded bg-brand" style={{ width: `${Math.min(100, (done / GOAL) * 100)}%` }} />
      </div>
      {prior && <p className="mb-2 text-sm text-mark">Saved before as {prior.choice}, confidence {prior.confidence}.
        A new answer replaces it.</p>}
      <div className="card mb-2 px-3 py-2 text-sm flex flex-wrap gap-x-5 gap-y-1">
        <span>Flagged minute <b className="tabular">{clock(flag.start)} ET</b></span>
        <span className="tabular">{flag.ticker} <b>{pct(pr.stock)}</b> · {flag.etf} {pct(pr.etf)} over the
          shaded minutes</span>
        <span className={etfSide ? "text-down font-medium" : "text-muted"}>
          {pr.stale ? `No ${flag.etf} trades in these minutes, so it cannot tell market from company`
            : `${flag.etf} moved ${Math.round(Math.abs(pr.share) * 100)}% as much, ${pr.share >= 0 ? "same" :
              "opposite"} way${etfSide ? " (half or more: protocol says m unless 1 sentence broke away)" : ""}`}
        </span>
      </div>
      <PathChart flag={flag} start={pr.start}
        marks={flag.sentences.map((s) => ({ n: s.n, t: new Date(s.ts).getTime() }))} sel={sel} />
      <p className="mt-0.5 text-xs text-muted">Solid = {flag.ticker}, dashed = {flag.etf}, orange band = flagged
        minutes, teal dots = sentences, teal dashed line = the selected sentence.</p>
      <div className="my-2 flex flex-wrap items-center gap-1.5 text-sm">
        <button disabled={busy || sel === null} onClick={() => sel !== null && send("statement", sel)}
          className="tap rounded bg-brand px-2 py-1 text-white disabled:opacity-50"><kbd>Enter</kbd> Selected
          sentence</button>
        {KINDS.map((x) => (
          <button key={x.id} disabled={busy} onClick={() => send(x.id)} aria-keyshortcuts={x.keys[0]}
            className="tap rounded border border-line bg-white px-2 py-1 hover:border-brand disabled:opacity-50">
            <kbd>{x.keys[0]}</kbd> {x.text}</button>
        ))}
        <span className="ml-auto text-xs text-muted">confidence{" "}
          {([1, 2, 3] as const).map((c) => (
            <button key={c} onClick={(e) => { setConf(c); e.currentTarget.blur(); }} aria-keyshortcuts={String(c)}
              className={`tap ml-1 rounded px-1.5 py-0.5 ${conf === c ?
              "bg-brand text-white" : "border border-line"}`}><kbd>{c}</kbd> {CONF[c]}</button>
          ))}
        </span>
      </div>
      {err && <p className="text-sm text-down">{err}</p>}
      <div className="flex flex-wrap items-baseline gap-x-3 text-xs text-muted mb-1">
        <span><kbd>j</kbd>/<kbd>k</kbd> select · <kbd>Enter</kbd> save · <kbd>s</kbd> skip · <kbd>u</kbd> back ·
          click a sentence to save it</span>
        <button className="underline ml-auto" onClick={() => setStored(HELP, help ? "0" : "1")}>
          {help ? "Hide the guide" : "Show the guide"}</button>
      </div>
      {help && (
        <div className="card mb-2 grid gap-x-6 gap-y-1 px-3 py-2 text-sm md:grid-cols-2">
          <div>
            <p className="font-medium mb-0.5">Decide in this order (about 30 s)</p>
            <ol className="list-decimal pl-5 space-y-0.5">
              <li>Top line: {flag.etf} moved half as much or more the same way? Press <b>m</b>, unless 1 sentence
                clearly broke the stock away.</li>
              <li>Read the 1 to 2 minutes above the grey bar. The cause is almost always there.</li>
              <li>Pick new, specific news: a guidance number or change, a figure the release did not have, a
                surprising Q&amp;A answer. Bold marks the numbers.</li>
              <li>Welcome, safe harbor, thanks and restating the release are not causes. Nothing fits: <b>n</b>.</li>
              <li>Call just opened and nothing fits: <b>r</b> (still reacting to the release).</li>
            </ol>
          </div>
          <div>
            <p className="font-medium mb-0.5">Answers and keys</p>
            <ul className="space-y-0.5">
              <li><kbd>j</kbd> <kbd>k</kbd> pick a sentence, <kbd>Enter</kbd> saves it (or click it)</li>
              <li><kbd>n</kbd> none · <kbd>r</kbd> release · <kbd>m</kbd> market or sector · <kbd>o</kbd> other</li>
              <li>Confidence first: <kbd>1</kbd> guess · <kbd>2</kbd> plausible (default) · <kbd>3</kbd> clear.
                Torn between 2 sentences: pick 1, press 1.</li>
              <li><kbd>s</kbd> skip for now · <kbd>u</kbd> reopen the last saved flag to change it</li>
              <li>Every answer saves at once. Stop any time, {GOAL} is enough for the report.</li>
            </ul>
          </div>
        </div>
      )}
      <ol ref={list} className="card divide-y divide-line max-h-[50vh] overflow-y-auto">
        {flag.sentences.map((s, i) => {
          // the move happens inside the flagged minute, so only a sentence after that minute is surely too late
          const t = new Date(s.ts).getTime(), after = t >= pr.start + 60_000;
          const first = t >= pr.start && (i === 0 || new Date(flag.sentences[i - 1].ts).getTime() < pr.start);
          return (
            <li key={s.n} data-n={s.n}>
              {first && <div className="bg-rule px-2 py-0.5 text-xs text-down font-medium">
                Flagged minute {clock(flag.start)} ET starts · the move happens somewhere in this minute</div>}
              <button disabled={busy} onClick={() => send("statement", s.n)}
                onMouseMove={() => sel !== s.n && setSel(s.n)}
                className={`flex w-full gap-2 px-2 py-1.5 text-left text-sm disabled:opacity-50
                  focus-visible:-outline-offset-2 ${s.n === sel ? "bg-mark-bg ring-1 ring-mark" : "hover:bg-white"}
                  ${after ? "opacity-60" : ""}`}>
                <span className="w-12 shrink-0 tabular text-xs leading-5 text-muted">{rel(t - pr.start)}</span>
                <span className={`h-5 w-14 shrink-0 rounded px-1 text-center text-xs leading-5 ${
                  SPK[s.speaker]?.[1] ?? ""}`}>{SPK[s.speaker]?.[0] ?? s.speaker}</span>
                <span>{marked(s.text)}</span>
              </button>
            </li>
          );
        })}
        {flag.sentences.length === 0 && <li className="p-2 text-sm text-muted">No speech in this window.</li>}
      </ol>
    </div>
  );
}

/**
 * Renders the stock and ETF paths as % from the window's first close, each close at its minute's end, volume
 * multiples as bars, the flagged minutes as a shaded band with a line at the move's start, a tick per sentence and a
 * line at the selected one.
 */
function PathChart({ flag, start, marks, sel }: {
  flag: LabelFlag; start: number; marks: { n: number; t: number }[]; sel: number | null;
}) {
  const W = 800, H = 200, PAD = 28;
  const p = flag.path;
  if (p.length < 2) return null;
  const t = p.map((x) => new Date(x.ts).getTime() + 60_000);   // a bar's price is its close, at the minute's end
  const s = p.map((x) => (x.px / p[0].px - 1) * 100), e = p.map((x) => (x.etf_px / p[0].etf_px - 1) * 100);
  const lo = Math.min(...s, ...e), hi = Math.max(...s, ...e), span = hi - lo || 1;
  const x = (v: number) => PAD + ((v - t[0]) * (W - 2 * PAD)) / (t[t.length - 1] - t[0] || 1);
  const y = (v: number) => 8 + ((hi - v) * (H - 48)) / span;
  const line = (vs: number[]) => vs.map((v, i) => `${x(t[i]).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = new Date(flag.minutes[flag.minutes.length - 1]).getTime() + 60_000;
  const cur = marks.find((m) => m.n === sel);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="card w-full" role="img" aria-label="price path around the flag">
      <rect x={x(start)} width={Math.max(2, x(last) - x(start))} y={0} height={H - 30} fill={PAL.flag} opacity={0.15} />
      <line x1={x(start)} x2={x(start)} y1={0} y2={H - 30} stroke={PAL.flag} strokeWidth={1.5} />
      {p.map((v, i) => (
        <rect key={i} x={x(t[i] - 30_000) - 3} width={6} y={H - 30 - Math.min(10, v.vol_mult) * 4}
          height={Math.min(10, v.vol_mult) * 4} fill={PAL.line} />
      ))}
      <polyline points={line(e)} fill="none" stroke={PAL.faint} strokeWidth={1.25} strokeDasharray="4 3" />
      <polyline points={line(s)} fill="none" stroke={PAL.ink} strokeWidth={2} />
      {marks.filter((m) => m.t >= t[0] && m.t <= t[t.length - 1]).map((m) => (
        <circle key={m.n} cx={x(m.t)} cy={H - 25} r={2} fill={m.t < start ? PAL.mark : PAL.line} />
      ))}
      {cur && cur.t >= t[0] && <line x1={x(cur.t)} x2={x(cur.t)} y1={0} y2={H - 22} stroke={PAL.mark}
        strokeWidth={1.5} strokeDasharray="3 2" />}
      {t.filter((v) => new Date(v).getUTCMinutes() % 5 === 0).map((v) => (
        <text key={v} x={x(v)} y={H - 6} fontSize={11} textAnchor="middle" fill={PAL.faint}>{clock(new Date(v))}</text>
      ))}
      <text x={PAD} y={14} fontSize={11} fill={PAL.ink}>{flag.ticker} {s[s.length - 1] >= 0 ? "+" : ""}
        {s[s.length - 1].toFixed(2)}%</text>
      <text x={PAD + 110} y={14} fontSize={11} fill={PAL.faint}>{flag.etf} (dashed) {e[e.length - 1] >= 0 ? "+" : ""}
        {e[e.length - 1].toFixed(2)}%</text>
    </svg>
  );
}
