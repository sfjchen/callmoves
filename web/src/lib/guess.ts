// Guess-mode helpers: where the call is cut, which bars and consensus figures may reach the browser before the guess,
// and the "Going in" chips that tell a reader what the market already knew. Everything here uses only data dated
// before the cut, so none of it can leak the answer.
import type { Bar, CallOutput, Context, Estimate, Moment } from "@/lib/types";
import { clock, dir, money, pct } from "@/lib/format";

const MIN_MS = 60_000;
const MAX_RUN = 3; // most calls in a row /guess serves with the same answer

export type GuessInfo = {
  ms: number; quote: string; speaker: string; name?: string | null; bench: string;
  // pre-call facts of the top moment: its novelty against the release and prior call, and what it claims about
  novel: boolean; matchedDoc: string | null; metric?: string; kind?: string;
};

export type Chip = { label: string; text: string; tone: "up" | "down" | "flat" };

/**
 * Returns the wall-clock time in ms of the top moment's start, the instant the guess-mode call is cut.
 */
export function cutMs(call: CallOutput, top: Moment): number {
  return new Date(call.call.call_start).getTime() - (call.call.audio_offset_ms ?? 0) + top.t0_ms;
}

/**
 * Returns the bars whose 1-minute interval closed at or before the cut, so none covers a minute after the quote.
 */
export function barsBefore(bars: Bar[], cut: number): Bar[] {
  return bars.filter((b) => new Date(b.ts).getTime() + MIN_MS <= cut);
}

/**
 * Returns the consensus figures safe to show before a guess: only those fixed with the report or before the call,
 * never an after_call one, which already reflects the call.
 */
export function knownEstimates(est: Estimate[] | undefined): Estimate[] {
  return (est ?? []).filter((e) => e.basis !== "after_call");
}

/**
 * Builds the "Going in" chips from the guess facts, the bars before the cut and the known consensus: the headline
 * against consensus, the stock's move against its benchmark so far, and whether the quote is news. Chips with no
 * data are left out. fromMs is the chart's first minute, 45 min before the call.
 */
export function goingIn(ticker: string, g: GuessInfo, bars: Bar[], est: Estimate[] | undefined,
  fromMs: number): Chip[] {
  const out: Chip[] = [];
  const beats = knownEstimates(est).filter((e) => e.role === "reported" && e.actual != null && e.surprise_pct != null);
  if (beats.length) {
    const d0 = dir(beats[0].surprise_pct!); // a beat on 1 figure and a miss on the other shows neutral
    out.push({ label: "Headline", tone: beats.every((e) => dir(e.surprise_pct!) === d0) ? d0 : "flat",
      text: beats.map((e) => {
      const s = e.surprise_pct!;
      return `${e.metric === "eps" ? "EPS" : "Revenue"} ${money(e, e.actual!)} vs ${money(e, e.consensus)} est, ` +
        `${s > 0 ? "beat" : s < 0 ? "missed" : "in line"} ${(Math.abs(s) * 100).toFixed(1)}%`;
    }).join(" · ") });
  }
  // the same window and compounding as the chart, so the chip matches the line the reader sees
  const vis = bars.filter((b) => new Date(b.ts).getTime() >= fromMs);
  if (vis.length > 1) {
    const move = (1 + vis[vis.length - 1].cum_adj_ret) / (1 + vis[0].cum_adj_ret) - 1;
    out.push({ label: "So far", tone: dir(move),
      text: `${ticker} ${pct(move, 1)} vs ${g.bench} since ${clock(vis[0].ts)} ET` });
  }
  const news = g.novel ? "New vs the release" :
    g.matchedDoc === "prior_call" ? "Already said on the last call" : "Already in the release";
  const about = [g.metric, g.kind].filter(Boolean).join(", ");
  out.push({ label: "This line", tone: "flat", text: [news, about].filter(Boolean).join(" · ") });
  return out;
}

/**
 * Returns the call's peer and ETF prices cut like the bars: only grid minutes that closed by the cut, with the betas
 * and r2 dropped since they were fitted over the whole call.
 */
export function contextBefore(ctx: Context | null | undefined, cut: number): Context | null {
  if (!ctx) return null;
  const keep = ctx.ts.map((t) => new Date(t).getTime() + MIN_MS <= cut);
  return { ts: ctx.ts.filter((_, i) => keep[i]), benchmark: ctx.benchmark, betas: {}, r2: null,
    series: ctx.series.map((s) => ({ sym: s.sym, role: s.role, px: s.px.filter((_, i) => keep[i]) })) };
}

/**
 * Returns a seeded pseudo-random generator (mulberry32) giving floats in [0, 1).
 */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns the ids in the fixed order /guess serves them: sorted ids split by answer and shuffled with a fixed seed,
 * then each slot draws beat or trail with odds equal to what remains of each, so both answers stay spread to the end
 * instead of 1 running out early. A run of 3 of the same answer forces the other, so every 4 in a row hold both
 * answers while both remain. The draw is random, not a strict alternation, so the order gives nothing away.
 */
export function guessOrder(calls: { id: string; up: boolean }[]): string[] {
  const rand = rng(146);
  const sorted = [...calls].sort((a, b) => a.id.localeCompare(b.id));
  const side = (up: boolean) => {
    const a = sorted.filter((c) => c.up === up);
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pools = { up: side(true), down: side(false) };
  const out: string[] = [];
  let last: boolean | null = null, run = 0;
  while (pools.up.length || pools.down.length) {
    const forced: boolean | null = run >= MAX_RUN && last != null && pools[last ? "down" : "up"].length ? !last : null;
    const up: boolean = forced ?? (!pools.down.length || (pools.up.length > 0 &&
      rand() < pools.up.length / (pools.up.length + pools.down.length)));
    out.push(pools[up ? "up" : "down"].shift()!.id);
    run = up === last ? run + 1 : 1;
    last = up;
  }
  return out;
}
