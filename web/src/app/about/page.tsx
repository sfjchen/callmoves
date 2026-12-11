// About page: "How to read CallMoves" for a visitor who does not know finance. What the product does, how a call is
// processed, a glossary, and what it does not claim. Facts come from the README.
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "How to read CallMoves | CallMoves" };

const STEPS = [
  "Price first: find the minutes where the stock moved far more than its sector ETF (abnormal minutes).",
  "Take the 5 minutes of transcript before each one.",
  "Extract the claims made there, each with a verbatim quote. A quote that is not in the transcript is dropped.",
  "Check each claim's novelty against the earnings release: new, or already in it.",
  "Score the claims and keep the top 5 moments, graded high, medium or low confidence.",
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
 * Renders the about page: what CallMoves does, how a call is processed, the glossary and the limits of the claims.
 */
export default function About() {
  return (
    <div className="max-w-2xl text-sm leading-relaxed">
      <h1 className="text-2xl leading-tight mb-2">How to read CallMoves</h1>
      <p className="mb-1">
        CallMoves replays an hour-long earnings call on the stock&apos;s 1-minute prices.
      </p>
      <p className="mb-5">
        It shows when the stock moved, and what was being said just before.{" "}
        <Link href="/" className="text-accent underline underline-offset-2">Open the library</Link> or{" "}
        <a href="/guess" className="text-accent underline underline-offset-2">guess a move</a>.
      </p>

      <h2 id="differs" className="text-base mb-1 scroll-mt-4">How CallMoves differs</h2>
      <p className="mb-2">
        Transcript services (Bloomberg, FactSet, Seeking Alpha, Quartr) and AI summarizers give the words, and rank
        what sounds important. Charting gives the price. CallMoves ranks what was being said when the stock moved.</p>
      <div className="mb-5 overflow-x-auto" tabIndex={0} role="region" aria-label="How CallMoves differs, table">
        <table className="w-full min-w-[34rem] text-xs border-collapse">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="py-1 pr-2 font-semibold">Feature</th>
              {TOOLS.map((t) => <th key={t} scope="col" className={`py-1 px-2 font-semibold ${t === "CallMoves" ?
                "bg-mark-bg text-ink" : ""}`}>{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {DIFFS.map(([f, cells]) => (
              <tr key={f} className="border-b border-rule">
                <th scope="row" className="py-1 pr-2 text-left font-normal">{f}</th>
                {cells.map((c, i) => <td key={i} className={`py-1 px-2 ${i === 3 ? "bg-mark-bg font-semibold text-up" :
                  c === "No" ? "text-muted" : ""}`}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="text-base mb-1">How a call is processed</h2>
      <ol className="list-decimal pl-5 mb-5 space-y-0.5">
        {STEPS.map((s) => <li key={s}>{s}</li>)}
      </ol>

      <h2 className="text-base mb-1">Glossary</h2>
      <dl className="mb-5 space-y-1">
        {TERMS.map(([t, d]) => (
          <div key={t}><dt className="inline font-semibold">{t}.</dt> <dd className="inline">{d}</dd></div>
        ))}
      </dl>

      <h2 className="text-base mb-1">What it does not claim</h2>
      <ul className="list-disc pl-5 space-y-0.5">
        <li>A moment is &ldquo;associated with&rdquo; a statement, never caused by it.</li>
        <li>Prices move more during the call: of 459 calls that pass the price checks, 432 enter the in-call
          test, lift 0.24 (95% interval 0.16 to 0.31).</li>
        <li>No statement-level timing signal: on 14 pre-registered held-out calls the interval includes 0.</li>
        <li>Nothing here predicts a move before it happens.</li>
      </ul>
    </div>
  );
}
