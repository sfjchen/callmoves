// Demo page: the 5-minute tour the owner follows live at the expo, and any visitor can follow alone. Each step is
// 1 thing to say in plain words, 1 line of proof, and a button that opens that part of the site in a new tab, so the
// tour stays open. The how-it-works diagram and the research results come last, for visitors who ask.
import type { Metadata } from "next";
import Link from "next/link";
import Diagram from "@/components/diagram";
import { COST, DEMO } from "@/lib/demo";
import { pct } from "@/lib/format";

export const metadata: Metadata = { title: "Demo | CallMoves" };

type Step = { say: string; proof: string; href: string; cta: string };

const STEPS: Step[] = [
  {
    say: "An earnings call is an hour of talk, and the stock moves while it happens.",
    proof: "Transcripts give you the words. Charts give you the price. Nothing lines them up, so nobody can say " +
      "which sentence the market reacted to.",
    href: "/", cta: "See the library",
  },
  {
    say: "CallMoves puts the words and the price on 1 clock.",
    proof: `Wells Fargo, ${DEMO.time} ET: management guides markets income "slightly below 2 billion". In the next ` +
      `5 minutes WFC goes ${pct(DEMO.adj)} against the bank ETF, on ${DEMO.vol.toFixed(1)}x normal volume.`,
    href: `/calls/${DEMO.id}?m=1`, cta: "Replay that moment",
  },
  {
    say: "It starts from the price, not the words.",
    proof: "It flags the minutes where the stock moved far more than its sector, then reads the 5 minutes of talk " +
      "before each one. Every quote is checked word for word against the transcript.",
    href: "/about#differs", cta: "How it differs",
  },
  {
    say: "Try it yourself: guess the move.",
    proof: "The call plays up to a real moment and stops. Did the stock beat or trail its sector next? The page " +
      "holds no data from after that minute until you answer.",
    href: "/guess", cta: "Guess the move",
  },
  {
    say: "Any call works.",
    proof: `Paste an audio link and the worker transcribes, pulls prices and ranks the moments: ${COST.usd} and ` +
      `${COST.min} minutes per call (median).`,
    href: "/submit", cta: "Submit a call",
  },
];

// What the research says, plainly. Numbers match the README logs rerun at 43d6428.
const FINDINGS: [string, string][] = [
  ["Prices move more during the call", "Across 432 calls, prices moved more once the call began than while " +
    "waiting for it: lift 0.24 (95% interval 0.16 to 0.31)."],
  ["Which sentence did it is not proven", "On 14 calls held out in advance, the claim timing test includes 0. So a " +
    "moment is shown as associated with a statement, never caused by it."],
  ["A simple rule is hard to beat", "Against 2 model raters, the last sentence before the move " +
    "scores 0.73 and the ranking 0.56. So the site shows the whole 5-minute window, not 1 pick."],
];

/**
 * Renders the demo tour: the 5 numbered steps with their buttons, the how-it-works diagram and the findings.
 */
export default function Demo() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl leading-tight">See what was said right before the stock moved.</h1>
      <p className="mt-2 text-base text-muted">A 5-minute tour. Each button opens that part of the site in a new tab.</p>

      <ol className="mt-6 grid gap-3">
        {STEPS.map((s, i) => (
          <li key={s.say} className="card grid items-center gap-3 p-4 sm:grid-cols-[3rem_minmax(0,1fr)_12rem]">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-brand text-lg font-semibold text-white"
              aria-hidden>{i + 1}</span>
            <div>
              <h2 className="text-lg leading-snug">{s.say}</h2>
              <p className="mt-1 text-sm text-muted leading-relaxed">{s.proof}</p>
            </div>
            <a href={s.href} target="_blank" rel="noopener"
              className="tap rounded-md bg-accent px-4 py-2.5 text-center text-sm font-semibold text-white
                hover:bg-accent-dark">{s.cta} &rarr;</a>
          </li>
        ))}
      </ol>

      <h2 id="how" className="mt-10 text-2xl scroll-mt-4">How it works</h2>
      <p className="mt-1 text-sm text-muted">Price first, words second. Teal steps handle the words, blue the price,
        red are Claude.</p>
      <div className="card mt-3 p-4"><Diagram /></div>

      <h2 className="mt-10 text-2xl">What the research shows</h2>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {FINDINGS.map(([h, d]) => (
          <div key={h} className="card p-4">
            <h3 className="text-base font-semibold leading-snug">{h}</h3>
            <p className="mt-1 text-sm text-muted leading-relaxed">{d}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted">
        Built solo for CS 146S with Claude Code, Codex and Devin. 109 pipeline tests, 302 unit tests, 19 browser
        checks with accessibility audits. <Link href="/about" className="text-accent underline underline-offset-2">
        How to read CallMoves</Link>.</p>
    </div>
  );
}
