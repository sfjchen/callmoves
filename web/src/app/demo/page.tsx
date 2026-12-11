// Demo page ("How it works"): the whole story in 1 scroll for a first-time visitor and for the owner's live demo.
// Order: the problem as 3 tiles, the narrated demo video (#video), 1 real example, the pipeline diagram, the 3 core
// steps with figures (#core), how CallMoves differs, ways in, the research numbers, the design choices by area (Under
// the hood, #tech) and a collapsed glossary. Short labels and big numbers, no paragraphs. /about redirects here, and
// other pages link to #differs.
import type { Metadata } from "next";
import Link from "next/link";
import Diagram from "@/components/diagram";
import { MiniChart } from "@/components/hero";
import { DEMO } from "@/lib/demo";
import { dir, DIR_TEXT, PAL, pct } from "@/lib/format";

export const metadata: Metadata = { title: "How it works | CallMoves" };

// The narrated demo video and its poster, on the public Hugging Face dataset that holds the call audio.
const VIDEO = "https://huggingface.co/datasets/jchen04/callmoves-audio/resolve/main/demo/callmoves-demo";

const PROBLEM: [string, string][] = [
  ["Transcript", "words, no price"], ["Chart", "price, no words"], ["CallMoves", "both on 1 clock"],
];

// The 4 strongest rows of the comparison. Cells read Yes, No, or a short qualifier, so the table works without color.
// The tools people use today to follow an earnings call: [kind, examples, what it gives, what it misses].
const ALTS: [string, string, string, string][] = [
  ["Terminals", "Bloomberg, FactSet", "Transcript, chart and news", "Separate screens, lined up by hand"],
  ["Earnings apps", "Quartr, Seeking Alpha", "Call audio with the transcript",
    "No minute-by-minute price beside the words"],
  ["AI summaries", "AlphaSense, ChatGPT", "What sounded important",
    "Not what the market reacted to, often paraphrased"],
  ["Charts", "TradingView, Yahoo Finance", "The price, minute by minute", "Not what was said at that minute"],
];

const TRY: [string, string, string][] = [
  ["/guess", "Guess the move", "Beat or trail its sector?"],
  ["/", "Browse the library", "Real earnings calls"],
  ["/submit", "Submit a call", "Paste an audio link"],
];

// The 3 core steps' figures. Speaker lanes are an illustration of diarization output, not a real call's turns.
const LANES: [string, string, [number, number][]][] = [
  ["Operator", PAL.faint, [[0, 6], [118, 124], [196, 202]]],
  ["CEO", PAL.mark, [[6, 70], [150, 176]]],
  ["CFO", PAL.brand, [[70, 118], [208, 240]]],
  ["Analyst", "#006cb8", [[124, 150], [176, 196], [202, 208]]],
];

/**
 * Draws diarization as speaker lanes: who spoke when, on the call's clock.
 */
function SpeakersFig() {
  return (
    <svg viewBox="0 0 300 120" className="block w-full h-auto" aria-hidden>
      {LANES.map(([who, c, segs], i) => (
        <g key={who}>
          <text x={0} y={22 + i * 26} fontSize={11} fill={PAL.muted}>{who}</text>
          <line x1={56} x2={296} y1={18 + i * 26} y2={18 + i * 26} stroke={PAL.rule} />
          {segs.map(([a, b]) => <rect key={a} x={56 + a} y={11 + i * 26} width={b - a} height={14} rx={3}
            fill={c} />)}
        </g>
      ))}
    </svg>
  );
}

/**
 * Draws price matching on the real Wells Fargo minutes around 10:31: the move vs XLF, the flagged minute and the
 * shaded 5 minutes of talk before it.
 */
function PriceFig() {
  const pts = DEMO.bp.slice(20, 42), f = DEMO.flag - 20, lo = Math.min(...pts), hi = Math.max(...pts);
  const x = (i: number) => 6 + (i * 288) / (pts.length - 1), y = (v: number) => 8 + ((hi - v) * 96) / (hi - lo);
  return (
    <svg viewBox="0 0 300 120" className="block w-full h-auto" aria-hidden>
      <rect x={x(f - 5)} y={0} width={x(f) - x(f - 5)} height={112} fill={PAL.markBg} />
      <text x={x(f - 5) + 3} y={118} fontSize={10} fill={PAL.mark}>5 min of talk</text>
      <polyline points={pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} fill="none"
        stroke={PAL.ink} strokeWidth={1.75} strokeLinejoin="round" />
      <circle cx={x(f)} cy={y(pts[f])} r={5} fill={PAL.flag} />
      <line x1={x(f)} x2={x(f)} y1={14} y2={y(pts[f]) - 6} stroke={PAL.flag} strokeDasharray="2 2" />
      <text x={x(f) + 4} y={10} fontSize={10} fill={PAL.flag}>abnormal minute</text>
    </svg>
  );
}

// Median 10-minute move in units of a normal move, panel log callmoves-panel-robust-43d6428-20261210-1716.
const RATIO: [string, number, string][] = [["Waiting for the call", 2.35, PAL.faint], ["During the call", 3.62,
  PAL.brand]];

/**
 * Draws the panel result as 2 bars: the median move while companies wait for their call and once it is under way.
 */
function StatsFig() {
  return (
    <svg viewBox="0 0 300 120" className="block w-full h-auto" aria-hidden>
      {RATIO.map(([l, v, c], i) => (
        <g key={l}>
          <text x={0} y={22 + i * 50} fontSize={11} fill={PAL.muted}>{l}</text>
          <rect x={0} y={28 + i * 50} width={(v / 4) * 250} height={18} rx={3} fill={c} />
          <text x={(v / 4) * 250 + 6} y={42 + i * 50} fontSize={13} fontWeight={600} fill={PAL.ink}>
            {v.toFixed(1)}x</text>
        </g>
      ))}
      <text x={0} y={116} fontSize={10} fill={PAL.muted}>Median 10-min move, as a multiple of a normal one</text>
    </svg>
  );
}

// The 3 core steps: [title, what it does, figure, 2 facts].
const CORE: [string, string, () => React.ReactElement, [string, string]][] = [
  ["Who said what, when", "Diarization puts every word on the clock with its speaker.", SpeakersFig,
    ["Whisper large-v3 stamps every word", "pyannote splits voices, names only from verbatim introductions"]],
  ["Match it to the price", "Each minute's move vs the sector ETF, then the talk just before.", PriceFig,
    ["1-minute bars, stock minus its sector ETF", "Flags minutes far outside the trailing normal"]],
  ["Test it with statistics", "Does call talk move prices? Measured, not assumed.", StatsFig,
    ["459 calls, plan committed before any data", "70% of companies move more once their call starts"]],
];

// Numbers match the README logs rerun at 43d6428.
const STATS: [string, string][] = [
  ["+0.24", "price moves more in-call (432 calls)"],
  ["Not proven", "which sentence moved it"],
  ["0.73 vs 0.56", "last sentence beats the ranking"],
];

// Architecture and design choices for "Under the hood", from docs/DECISIONS.md: [area, tagline, [choice, why][]].
const TECH: [string, string, [string, string][]][] = [
  ["Method", "What counts as a moment", [
    ["Price first, then the words", "Reading the whole call finds what sounds important, not what moved"],
    ["Only the 5 minutes before a flagged minute", "Keeps every claim tied to a measured move"],
    ["Move = stock minus its sector ETF", "Removes market and sector swings, and any reader can check the ETF"],
    ["Verbatim quotes or dropped", "A paraphrase cannot be checked against the audio"],
    ["Novelty vs the release and last quarter", "Old news cannot explain a new move"],
    ["Skip 9:25 to 9:35 ET", "The opening auction moves every stock"],
    ["Pre-move statements graded at most medium", "The price may have shaped what was said"],
  ]],
  ["Data", "Where the inputs come from", [
    ["Whisper large-v3 + pyannote on a Modal GPU", "Word times and speakers, the CPU took 1 h a call"],
    ["GPU falls back L4, A10, T4", "L4 capacity can vanish for hours"],
    ["1-minute bars from Massive (Polygon)", "yfinance keeps 30 days and showed a bogus block print"],
    ["Names only with a verbatim introduction", "A wrong CEO name misattributes a quote"],
    ["Audio on a public Hugging Face dataset", "Free storage past Supabase's 1 GB"],
  ]],
  ["System", "How a call gets processed and served", [
    ["Next.js 16 on Vercel", "Server-rendered pages, fast first load"],
    ["Worker on GitHub Actions, every 15 min, 4 at once", "Free, keys stay as repo secrets, no server to babysit"],
    ["Supabase Postgres, row-level security on", "Public reads finished calls, writes only on the server"],
    ["No login, 3 submits an hour per visitor", "$0.27 a call at the median, at most 20 calls a day"],
    ["Claude output cached per call", "Reruns and CI cost nothing and need no key"],
    ["Pure functions over typed models", "Offline fixture and tests are the feedback loop"],
  ]],
  ["Evaluation", "How the claims were tested", [
    ["Price-only panel, plan committed first", "459 of 1,090 calls, no tuning after seeing results"],
    ["14 held-out calls, pre-registered", "77 development calls tuned the thresholds"],
    ["Blind raters never see CallMoves' picks", "Labels can't grade the ranking against itself"],
    ["Simple baselines beside every score", "The last sentence before a move beats the ranking"],
    ["No predictive model ships", "A ridge model scored -0.001 on the next 5 minutes"],
  ]],
  ["Quality", "How it stays correct", [
    ["Guess mode gets data cut at the moment", "The page source must not leak the answer"],
    ["109 pipeline, 302 unit, 19 browser tests in CI", "Every shipped call JSON is checked too"],
    ["Accessibility checks (axe) on the 5 main pages", "No serious WCAG 2.1 AA violations, full keyboard use"],
    ["AI review on every PR, auditor agents before a release",
      "An independent check catches what the builder misses"],
  ]],
];

const TERMS: [string, string][] = [
  ["Earnings call", "The call where a company's managers present results and answer " +
    "analysts' questions, about 1 hour."],
  ["Sector ETF", "A fund that tracks the stock's sector, such as XLF (financials) or " +
    "SMH (semiconductors). The stock is measured against it."],
  ["Sector-adjusted return", "The stock's return minus the sector ETF's return over the same time."],
  ["Abnormal minute", "A minute where the adjusted return is far outside its recent normal, " +
    "or volume spikes with a real move."],
  ["Volume multiple", "Shares traded in a minute divided by the usual amount, so 3.0x is 3 times normal."],
  ["Moment", "An abnormal minute plus what was said in the 5 minutes before it."],
  ["Confidence grade", "High, medium or low: how well the evidence supports linking that statement to the move."],
  ["Novel vs in the release", "Whether a claim adds something new or repeats what the earnings release already said."],
  ["Consensus and est*", "Analysts' average forecast. An asterisk means it was taken after the " +
    "call, so it is shown only and never scores a claim."],
  ["Peers moved too / stock alone / peers partly", "Whether similar stocks moved the same way in that minute, which " +
    "points to the sector rather than this company."],
  ["Pre-move", "A move already under way before the statement was spoken."],
  ["Next-open reaction", "For calls held while the US market is closed, the move at the next market open."],
];


/**
 * Renders the page: title, problem tiles, the example card, the diagram, the comparison, the ways in, the stat tiles
 * and the collapsed glossary.
 */
export default function Demo() {
  const d = dir(DEMO.adj);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl leading-tight">See what was said right before the stock moved.</h1>
      <p className="mt-2 text-lg text-muted">Price first. Then the words behind it.</p>

      <ul className="mt-6 grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]" aria-label="The problem">
        {PROBLEM.flatMap(([h, d2], i) => [
          ...(i ? [<li key={`a${i}`} aria-hidden className="text-center text-2xl text-muted">
            <span className="sm:hidden">↓</span><span className="hidden sm:inline">→</span></li>] : []),
          <li key={h} className={`card p-4 text-center ${i === 2 ? "border-brand bg-mark-bg" : ""}`}>
            <div className="text-xl font-semibold">{h}</div>
            <div className="text-sm text-muted">{d2}</div>
          </li>,
        ])}
      </ul>

      <h2 id="video" className="mt-10 text-2xl scroll-mt-4">Watch the demo <span className="text-base font-normal
        text-muted">3 min</span></h2>
      <div className="card mt-3 overflow-hidden">
        <video controls preload="none" playsInline poster={`${VIDEO}-poster.jpg`} className="block aspect-video w-full
          bg-ink">
          <source src={`${VIDEO}.mp4`} type="video/mp4" />
          <track kind="captions" src="/callmoves-demo.vtt" srcLang="en" label="English" default />
        </video>
      </div>

      <h2 className="mt-10 text-2xl">An example</h2>
      <section className="hero-demo card mt-3 grid gap-4 p-4 sm:p-5 md:grid-cols-2 md:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted tabular">
            Wells Fargo · {DEMO.time} ET · {DEMO.speaker}</p>
          <p className={`mt-1 text-4xl font-semibold tabular ${DIR_TEXT[d]}`}>▼ {pct(DEMO.adj)}</p>
          <p className="text-sm text-muted">vs {DEMO.etf} in 5 min</p>
          <p className="mt-2 text-4xl font-semibold tabular">{DEMO.vol.toFixed(1)}x</p>
          <p className="text-sm text-muted">normal volume</p>
          <blockquote className="mt-3 border-l-4 border-mark pl-3 italic leading-snug">
            &ldquo;&hellip;slightly below 2 billion, call it one eight ish.&rdquo;
          </blockquote>
          <Link href={`/calls/${DEMO.id}?m=${DEMO.rank}`}
            className="tap mt-4 inline-flex rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark">
            Replay this moment →</Link>
        </div>
        <figure>
          <figcaption className="flex items-baseline gap-2 text-xs text-muted tabular">
            <span>{DEMO.ticker} vs {DEMO.etf}, 10:00 to 11:00 ET</span>
            <label className="tap ml-auto -my-2 inline-flex cursor-pointer items-center gap-1">
              <input type="checkbox" className="hero-pause accent-brand" /> Pause</label>
          </figcaption>
          <MiniChart />
        </figure>
      </section>

      <h2 id="how" className="mt-10 text-2xl scroll-mt-4">How it works</h2>
      <p className="mt-1 text-sm text-muted">Price first, words second. Teal is words, blue price, red Claude.</p>
      <div className="card mt-3 overflow-x-auto p-4" tabIndex={0} role="region" aria-label="How it works, diagram">
        <div className="min-w-[40rem]"><Diagram /></div>
      </div>

      <h2 id="core" className="mt-10 text-2xl scroll-mt-4">The 3 core steps</h2>
      <ol className="mt-3 grid gap-3 md:grid-cols-3">
        {CORE.map(([h, what, Fig, facts], i) => (
          <li key={h} className="card flex flex-col p-4">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold
                text-white" aria-hidden>{i + 1}</span>
              <h3 className="text-lg font-semibold leading-tight">{h}</h3>
            </div>
            <p className="mt-1 text-sm text-muted">{what}</p>
            <div className="my-3"><Fig /></div>
            <ul className="mt-auto space-y-1 text-sm">
              {facts.map((f) => <li key={f} className="border-l-2 border-line pl-2">{f}</li>)}
            </ul>
          </li>
        ))}
      </ol>

      <h2 id="differs" className="mt-10 text-2xl scroll-mt-4">Why it&apos;s different</h2>
      <p className="mt-1 text-sm text-muted">Compared with what people use today to follow a call.</p>
      <div className="card mt-3 overflow-x-auto p-2" tabIndex={0} role="region"
        aria-label="CallMoves compared with other tools, table">
        <table className="w-full min-w-[30rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              {["Today", "Gives you", "Misses"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">
                {h}</th>)}
            </tr>
          </thead>
          <tbody>
            {ALTS.map(([k, ex, gives, misses]) => (
              <tr key={k} className="border-b border-rule">
                <th scope="row" className="px-3 py-2 text-left align-top">
                  <span className="font-semibold">{k}</span>
                  <span className="block text-xs font-normal text-muted">{ex}</span>
                </th>
                <td className="px-3 py-2 align-top">{gives}</td>
                <td className="px-3 py-2 align-top text-down">{misses}</td>
              </tr>
            ))}
            <tr className="bg-mark-bg">
              <th scope="row" className="px-3 py-2.5 text-left font-semibold text-brand">CallMoves</th>
              <td className="px-3 py-2.5 font-semibold">Words, audio and price on 1 clock</td>
              <td className="px-3 py-2.5 font-semibold text-up">Ranks what was said when the stock moved, quotes
                checked word for word</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2 className="mt-10 text-2xl">Try it</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {TRY.map(([href, h, sub]) => (
          <a key={href} href={href} className="card card-hover tap block p-5 text-center">
            <span className="block text-lg font-semibold text-brand">{h} →</span>
            <span className="text-sm text-muted">{sub}</span>
          </a>
        ))}
      </div>

      <h2 className="mt-10 text-2xl">What the research shows</h2>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {STATS.map(([n, l]) => (
          <div key={n} className="card p-5 text-center">
            <div className="text-3xl font-semibold tabular">{n}</div>
            <div className="mt-1 text-sm text-muted">{l}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">So moments are &ldquo;associated with&rdquo; a statement, never
        &ldquo;caused&rdquo;.</p>

      <h2 id="tech" className="mt-10 text-2xl scroll-mt-4">Under the hood</h2>
      <p className="mt-1 text-sm text-muted">Architecture and design choices, each with why. Open any area.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {TECH.map(([area, tag, rows]) => (
          <details key={area} className="card group px-4 py-3">
            <summary className="flex cursor-pointer list-none items-baseline gap-2
              [&::-webkit-details-marker]:hidden">
              <span className="font-semibold">{area}</span>
              <span className="text-sm text-muted">{tag}</span>
              <span className="ml-auto text-muted group-open:rotate-90 transition-transform" aria-hidden>
                &rsaquo;</span>
            </summary>
            <ul className="mt-3 space-y-2 text-[15px]">
              {rows.map(([c, why]) => (
                <li key={c}>
                  <span className="font-semibold">{c}</span>
                  <span className="block text-sm text-muted">{why}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>

      <details className="card mt-8 px-4 py-3">
        <summary className="cursor-pointer font-semibold">Glossary</summary>
        <dl className="mt-3 space-y-1.5 text-[15px]">
          {TERMS.map(([t, d2]) => (
            <div key={t}><dt className="inline font-semibold">{t}.</dt> <dd className="inline">{d2}</dd></div>
          ))}
        </dl>
      </details>
    </div>
  );
}
