// Study page: explains the timed task and hands each visitor 2 trials, 1 per condition, on 2 different real calls.
import type { Metadata } from "next";
import StudyHome from "@/components/study-home";
import { studyCalls } from "@/lib/study";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Time to insight study | CallMoves" };

/**
 * Renders the task description and the trial list for this browser.
 */
export default async function Study() {
  const ids = await studyCalls();
  return (
    <div className="mx-auto max-w-xl text-sm">
      <h1 className="mb-2 text-2xl leading-tight">Time to insight study</h1>
      <p className="text-muted mb-4">
        Each trial opens an earnings call replay. Find when the stock&apos;s biggest 5-minute move during the call began
        (clock time, ET) and the statement said just before it. The timer runs from Start to Submit. 2 trials, about 5
        minutes in all.
      </p>
      {ids.length < 2 ? <p className="text-muted">The study needs at least 2 calls in the library.</p>
        : <StudyHome ids={ids} />}
    </div>
  );
}
