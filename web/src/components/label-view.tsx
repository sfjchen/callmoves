// Blind labeling view (client component): 1 plain question per flagged price event - which of the sentences said
// just before it most likely caused it. A click saves, n / m / s answer nothing, market or skip, j / k and Enter work
// from the keyboard, u reopens the last saved flag (the keys are in KEYMAP.label, lib/keymap.ts). Earlier sentences
// and the price chart stay folded away until asked for.
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { LabelFlag } from "@/lib/labels";
import { clock, PAL } from "@/lib/format";
import { usePageKeys } from "@/lib/hotkeys";

const CONF = { 1: "guess", 2: "plausible", 3: "clear" } as const;
const GOAL = 30;                  // flags I aim to label for the report's human tier
const LAST = "cm_label_last";     // sessionStorage key of the last saved flag, for undo
const RECENT_MS = 120_000;        // sentences from this long before the flag are shown first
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
export default function LabelView({ flag, k, done, offset, prior }: {
  flag: LabelFlag; k: string; done: number; offset: number;
  prior?: { choice: string; confidence: number; t_ms: number | null } | null;
}) {
  const router = useRouter();
  const pr = read(flag);
  const priorN = prior?.choice === "statement" ? flag.sentences.find((s) => s.t_ms === prior.t_ms)?.n : undefined;
  const [sel, setSel] = useState<number | null>(priorN ?? null);   // no preselection, so Enter never guesses for me
  const [conf, setConf] = useState<1 | 2 | 3>((prior?.confidence as 1 | 2 | 3) ?? 2);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [all, setAll] = useState(false);   // earlier sentences stay hidden until asked for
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
  const shown = all ? flag.sentences : flag.sentences.filter((s) => new Date(s.ts).getTime() >= pr.start - RECENT_MS);
  const btn = "tap rounded border border-line bg-white px-3 py-1.5 hover:border-brand disabled:opacity-50";
  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-baseline gap-x-3 mb-1">
        <h1 className="text-xl">{flag.ticker} · {flag.company}</h1>
        <span className="ml-auto text-sm text-muted tabular">{done} of {GOAL} done
          {offset > 0 && ` · ${offset} skipped`}</span>
      </div>
      <div className="h-1.5 rounded bg-rule mb-3" aria-hidden>
        <div className="h-1.5 rounded bg-brand" style={{ width: `${Math.min(100, (done / GOAL) * 100)}%` }} />
      </div>
      {prior && <p className="mb-2 text-sm text-mark">You answered this before. A new answer replaces it.</p>}
      <div className="card mb-2 px-4 py-3">
        <p className="text-lg">At <b className="tabular">{clock(flag.start)} ET</b> {flag.ticker} went{" "}
          <b className={pr.stock >= 0 ? "text-up" : "text-down"}>{pr.stock >= 0 ? "up" : "down"}{" "}
          {pct(pr.stock).replace(/^[+-]/, "")}</b> in a minute. <b>Click the sentence below that most likely
          caused it.</b></p>
        <p className="mt-1 text-sm text-muted">Counts - a new number, a guidance change, a surprising answer.
          Does not count - greetings, the legal disclaimer, thank-yous, repeating known results.</p>
        {etfSide && <p className="mt-1 text-sm text-down font-medium">Heads up - its sector fund {flag.etf} moved
          the same way ({pct(pr.etf)}), so this may be the whole market. If no sentence stands out, press
          Market.</p>}
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-sm">
        <button disabled={busy} onClick={() => send("none")} className={btn}><kbd>n</kbd> Nothing said caused it
        </button>
        <button disabled={busy} onClick={() => send("market")} className={btn}><kbd>m</kbd> Market moved too
        </button>
        <button disabled={busy} onClick={() => router.push(`${base}&o=${offset + 1}`)} className={btn}>
          <kbd>s</kbd> Not sure, skip</button>
        <span className="ml-auto text-xs text-muted">How sure?{" "}
          {([1, 2, 3] as const).map((c) => (
            <button key={c} onClick={(e) => { setConf(c); e.currentTarget.blur(); }} aria-keyshortcuts={String(c)}
              className={`tap ml-1 rounded px-1.5 py-0.5 ${conf === c ?
                "bg-brand text-white" : "border border-line"}`}><kbd>{c}</kbd> {CONF[c]}</button>
          ))}
        </span>
      </div>
      {err && <p className="text-sm text-down">{err}</p>}
      <ol ref={list} className="card divide-y divide-line">
        {!all && shown.length < flag.sentences.length && (
          <li><button onClick={() => setAll(true)} className="w-full px-2 py-1 text-left text-xs text-mark underline">
            Show {flag.sentences.length - shown.length} earlier sentences (rarely needed)</button></li>
        )}
        {shown.map((s, i) => {
          // the move happens inside the flagged minute, so only a sentence after that minute is surely too late
          const t = new Date(s.ts).getTime(), after = t >= pr.start + 60_000;
          const first = t >= pr.start && (i === 0 || new Date(shown[i - 1].ts).getTime() < pr.start);
          return (
            <li key={s.n} data-n={s.n}>
              {first && <div className="bg-rule px-2 py-0.5 text-xs text-down font-medium">
                {clock(flag.start)} ET - the price moves during these last lines</div>}
              <button disabled={busy} onClick={() => send("statement", s.n)}
                onMouseMove={() => sel !== s.n && setSel(s.n)}
                className={`flex w-full gap-2 px-2 py-2 text-left disabled:opacity-50
                  focus-visible:-outline-offset-2 ${s.n === sel ? "bg-mark-bg ring-1 ring-mark" : "hover:bg-white"}
                  ${after ? "opacity-60" : ""}`}>
                <span className="w-12 shrink-0 tabular text-xs leading-6 text-muted">{rel(t - pr.start)}</span>
                <span className={`h-5 w-14 shrink-0 rounded px-1 text-center text-xs leading-5 ${
                  SPK[s.speaker]?.[1] ?? ""}`}>{SPK[s.speaker]?.[0] ?? s.speaker}</span>
                <span>{marked(s.text)}</span>
              </button>
            </li>
          );
        })}
        {flag.sentences.length === 0 && <li className="p-2 text-sm text-muted">No speech in this window. Press n.
        </li>}
      </ol>
      <p className="mt-2 text-xs text-muted">Keys - <kbd>j</kbd> <kbd>k</kbd> move, <kbd>Enter</kbd> saves the
        highlighted sentence, <kbd>u</kbd> reopens the last one. Rare cases - <button className="underline"
        onClick={() => send("release")}>still reacting to the earnings release (r)</button>, <button
        className="underline" onClick={() => send("other")}>other (o)</button>.</p>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Price chart (optional)</summary>
        <PathChart flag={flag} start={pr.start}
          marks={flag.sentences.map((s) => ({ n: s.n, t: new Date(s.ts).getTime() }))} sel={sel} />
        <p className="mt-0.5 text-xs text-muted">Solid = {flag.ticker}, dashed = {flag.etf}, orange = the flagged
          minute, dots = sentences. {flag.etf} moved {pct(pr.etf)}{pr.stale ? " (no trades)" : ""}.</p>
      </details>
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
