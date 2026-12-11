// Landing hero above the library (server component, no client JS): the value prop in 1 line, a looping mini replay
// of the Wells Fargo Q3 2026 top moment drawn with CSS animation only (the line draws in, the abnormal minute
// pulses, the quote spoken before it slides in), 3 stat chips and the ways in (replay, guess, how it works, and the
// study, about 5 minutes per /study). The animation runs only when the reader allows motion, pauses on hover or
// focus, and stops with the "Pause" checkbox (WCAG 2.2.2).
import Link from "next/link";
import { COST, DEMO } from "@/lib/demo";
import { dir, DIR_TEXT, PAL, pct } from "@/lib/format";

const W = 300, H = 96, PAD = 6;

/**
 * Renders the mini replay chart: the first hour of the call's return vs its ETF in 2 halves split at the abnormal
 * minute, so the line can stop there while the minute pulses, then the shaded 5-minute window and the numbered dot.
 */
function MiniChart() {
  const n = DEMO.bp.length, lo = Math.min(...DEMO.bp), hi = Math.max(...DEMO.bp);
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / (n - 1);
  const y = (v: number) => PAD + ((hi - v) * (H - 2 * PAD)) / (hi - lo);
  const pts = (a: number, b: number) => DEMO.bp.slice(a, b + 1)
    .map((v, i) => `${x(a + i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const f = DEMO.flag, fx = x(f), fy = y(DEMO.bp[f]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto" aria-hidden>
      <rect className="hero-win" x={fx} y={0} width={x(f + 5) - fx} height={H} fill={PAL.down} fillOpacity={0.12} />
      <polyline className="hero-a" pathLength={1} points={pts(0, f)} fill="none" stroke={PAL.ink} strokeWidth={1.75}
        strokeLinejoin="round" />
      <polyline className="hero-b" pathLength={1} points={pts(f, n - 1)} fill="none" stroke={PAL.ink}
        strokeWidth={1.75} strokeLinejoin="round" />
      <circle className="hero-ring" cx={fx} cy={fy} r={6} fill="none" stroke={PAL.flag} strokeWidth={2} />
      <g className="hero-dot">
        <circle cx={fx} cy={fy} r={7} fill={PAL.mark} stroke={PAL.surface} strokeWidth={1.5} />
        <text x={fx} y={fy + 3.5} textAnchor="middle" fontSize={9.5} fontWeight={600} fill={PAL.surface}>1</text>
      </g>
    </svg>
  );
}

/**
 * Renders the hero: headline, the competitor contrast in 1 line, stat chips and CTAs on the left, the animated mini
 * replay with its quote card on the right (stacked on phones). n is the number of calls in the library.
 */
export default function Hero({ n }: { n: number }) {
  const d = dir(DEMO.adj);
  return (
    <section className="hero card mb-5 grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,400px)] md:items-center"
      aria-labelledby="hero-title">
      <div>
        <h1 id="hero-title" className="text-2xl sm:text-[1.7rem] leading-tight">
          See what was said right before the stock moved.</h1>
        <p className="mt-1.5 text-sm text-muted max-w-xl">
          Transcripts give you the words and charts give you the price. CallMoves puts them on 1 clock: it starts
          from the stock&rsquo;s sector-adjusted price, flags the abnormal minutes, and shows the verbatim quote
          spoken in the 5 minutes before each.</p>
        <ul className="mt-2.5 flex flex-wrap gap-1.5 text-xs tabular" aria-label="CallMoves at a glance">
          <li className="rounded-full bg-mark-bg px-2.5 py-1 text-ink"><b>{n}</b> real earnings calls</li>
          <li className="rounded-full bg-mark-bg px-2.5 py-1 text-ink">
            <b>{COST.usd}</b> and <b>{COST.min} min</b> per call (median)</li>
          <li className="rounded-full bg-mark-bg px-2.5 py-1 text-ink"><b>Price first</b>, then the words</li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Link href={`/calls/${DEMO.id}?m=${DEMO.rank}`}
            className="tap rounded-full bg-brand px-3.5 py-1.5 font-semibold text-white hover:bg-brand-dark">
            ▶ Replay the top moment</Link>
          <a href="/guess" className="tap rounded-full border border-brand px-3.5 py-1.5 text-brand hover:bg-page">
            Guess the move</a>
          <Link href="/about#differs" className="tap rounded-full px-2 py-1.5 text-accent underline underline-offset-2">
            How it works</Link>
          <Link href="/study" className="tap rounded-full px-2 py-1.5 text-muted underline underline-offset-2
            hover:text-ink">Try the 5-minute study</Link>
        </div>
      </div>
      <figure className="hero-demo relative rounded-md border border-rule bg-surface p-2.5">
        <figcaption className="flex items-baseline gap-2 text-[11px] text-muted tabular">
          <span><b className="text-ink">{DEMO.ticker}</b> vs {DEMO.etf}, 10:00 to 11:00 ET</span>
          <label className="tap ml-auto -my-2 inline-flex cursor-pointer items-center gap-1">
            <input type="checkbox" className="hero-pause accent-brand" /> Pause</label>
        </figcaption>
        <MiniChart />
        <blockquote className="hero-quote mt-1.5 rounded border-l-4 border-mark bg-page px-2.5 py-1.5 text-sm">
          <div className="text-[11px] text-muted tabular">{DEMO.time} ET · {DEMO.speaker}, Q&amp;A</div>
          <p className="leading-snug">&ldquo;&hellip;{DEMO.quote}&rdquo;</p>
          <div className="mt-0.5 text-xs tabular">
            <span className={`font-semibold ${DIR_TEXT[d]}`}>▼ {pct(DEMO.adj)}</span> vs {DEMO.etf} in 5 min ·{" "}
            <b>{DEMO.vol.toFixed(1)}x</b> volume</div>
        </blockquote>
      </figure>
    </section>
  );
}
