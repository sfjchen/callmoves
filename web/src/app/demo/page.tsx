// Demo page ("How it works"): the whole story in 1 scroll for a first-time visitor and for the owner's live demo.
// Order: the problem as 3 tiles, 1 real example, the pipeline diagram, how CallMoves differs, ways in, the research
// numbers and a collapsed glossary. Short labels and big numbers, no paragraphs. /about redirects here, and other
// pages link to #differs.
import type { Metadata } from "next";
import Link from "next/link";
import Diagram from "@/components/diagram";
import { MiniChart } from "@/components/hero";
import { DEMO } from "@/lib/demo";
import { dir, DIR_TEXT, pct } from "@/lib/format";

export const metadata: Metadata = { title: "How it works | CallMoves" };

const PROBLEM: [string, string][] = [
  ["Transcript", "words, no price"], ["Chart", "price, no words"], ["CallMoves", "both on 1 clock"],
];

// The 4 strongest rows of the comparison. Cells read Yes, No, or a short qualifier, so the table works without color.
const TOOLS = ["Transcripts", "AI summaries", "Charting", "CallMoves"];
const DIFFS: [string, string[]][] = [
  ["Words and price on 1 clock", ["No", "No", "No", "Yes"]],
  ["Move measured against the sector ETF", ["No", "No", "Manual", "Yes"]],
  ["Starts from the price, not the words", ["No", "No", "Price only", "Yes"]],
  ["Verbatim quotes, checked", ["Full text", "Paraphrased", "No", "Yes"]],
];

const TRY: [string, string, string][] = [
  ["/guess", "Guess the move", "Beat or trail its sector?"],
  ["/", "Browse the library", "Real earnings calls"],
  ["/submit", "Submit a call", "Paste an audio link"],
];

// Numbers match the README logs rerun at 43d6428.
const STATS: [string, string][] = [
  ["+0.24", "price moves more in-call (432 calls)"],
  ["Not proven", "which sentence moved it"],
  ["0.73 vs 0.56", "last sentence beats the ranking"],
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

      <h2 id="differs" className="mt-10 text-2xl scroll-mt-4">Why it&apos;s different</h2>
      <div className="card mt-3 overflow-x-auto p-2" tabIndex={0} role="region"
        aria-label="How CallMoves differs, table">
        <table className="w-full min-w-[32rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="px-3 py-2 font-semibold">Feature</th>
              {TOOLS.map((t) => <th key={t} scope="col" className={`px-3 py-2 font-semibold ${t === "CallMoves" ?
                "bg-mark-bg" : ""}`}>{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {DIFFS.map(([f, cells]) => (
              <tr key={f} className="border-b border-rule last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-normal">{f}</th>
                {cells.map((c, i) => <td key={i} className={`px-3 py-2 ${i === 3 ? "bg-mark-bg font-semibold text-up" :
                  c === "No" ? "text-muted" : ""}`}>{c}</td>)}
              </tr>
            ))}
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
