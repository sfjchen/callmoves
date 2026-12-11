// About page: "How to read CallMoves" for a visitor who does not know finance. What the product does, how a call is
// processed, a glossary, and what it does not claim. Facts come from the README.
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "How to read CallMoves | CallMoves" };

const STEPS = [
  "Find the minutes where the stock moved far more than its sector ETF.",
  "Take the 5 minutes of transcript before each one.",
  "Extract claims, each with a verbatim quote (no match in the transcript, dropped).",
  "Check each claim against the earnings release: new, or already in it.",
  "Keep the top 5 moments, graded high, medium or low confidence.",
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

// How CallMoves differs from the tools a reader already has. Cells read Yes, No, or a short qualifier, so the
// table works without color or icons.
const TOOLS = ["Transcript services", "AI call summaries", "Charting", "CallMoves"];
const DIFFS: [string, string[]][] = [
  ["Words and price on 1 clock", ["No", "No", "No", "Yes"]],
  ["Move measured against the sector ETF", ["No", "No", "Manual", "Yes"]],
  ["Starts from the price, not the words", ["No", "No", "Price only", "Yes"]],
  ["Verbatim quotes, checked against the transcript", ["Full text", "Paraphrased", "No", "Yes"]],
  ["New vs already in the press release", ["No", "Sometimes", "No", "Yes"]],
  ["Confidence grade and stated limits", ["No", "No", "No", "Yes"]],
];

/**
 * Renders the about page: a short intro, how CallMoves differs, the 5 processing steps, the limits of the claims, and
 * the glossary collapsed at the bottom.
 */
export default function About() {
  return (
    <div className="mx-auto max-w-4xl text-[15px] leading-relaxed">
      <h1 className="mb-2 text-2xl leading-tight">How to read CallMoves</h1>
      <p className="mb-6">
        CallMoves replays an earnings call on the stock&apos;s 1-minute prices and shows what was said just before
        each abnormal move.{" "}
        <Link href="/" className="text-accent underline underline-offset-2">Open the library</Link> or{" "}
        <a href="/guess" className="text-accent underline underline-offset-2">guess a move</a>.
      </p>

      <h2 id="differs" className="mb-2 scroll-mt-4 text-lg">How CallMoves differs</h2>
      <p className="mb-3">
        Other tools give the words or the price. CallMoves ranks what was being said when the stock moved.</p>
      <div className="mb-8 overflow-x-auto" tabIndex={0} role="region" aria-label="How CallMoves differs, table">
        <table className="w-full min-w-[34rem] text-sm border-collapse">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="py-2 pr-3 font-semibold">Feature</th>
              {TOOLS.map((t) => <th key={t} scope="col" className={`py-2 px-3 font-semibold ${t === "CallMoves" ?
                "bg-mark-bg text-ink" : ""}`}>{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {DIFFS.map(([f, cells]) => (
              <tr key={f} className="border-b border-rule">
                <th scope="row" className="py-2 pr-3 text-left font-normal">{f}</th>
                {cells.map((c, i) => <td key={i} className={`py-2 px-3 ${i === 3 ? "bg-mark-bg font-semibold text-up" :
                  c === "No" ? "text-muted" : ""}`}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mb-2 text-lg">How a call is processed</h2>
      <ol className="mb-8 list-decimal space-y-1 pl-5">
        {STEPS.map((s) => <li key={s}>{s}</li>)}
      </ol>

      <h2 className="mb-2 text-lg">What it does not claim</h2>
      <ul className="mb-8 list-disc space-y-1 pl-5">
        <li>A moment is &ldquo;associated with&rdquo; a statement, never caused by it.</li>
        <li>Prices move more in the call than while waiting for it (lift 0.24, 95% interval 0.16 to 0.31,
          432 calls).</li>
        <li>No statement-level timing signal (14 pre-registered held-out calls, interval includes 0), and
          nothing predicts a move before it happens.</li>
      </ul>

      <details className="card px-4 py-3">
        <summary className="cursor-pointer font-semibold">Glossary</summary>
        <dl className="mt-3 space-y-1.5">
          {TERMS.map(([t, d]) => (
            <div key={t}><dt className="inline font-semibold">{t}.</dt> <dd className="inline">{d}</dd></div>
          ))}
        </dl>
      </details>
    </div>
  );
}
