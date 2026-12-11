// Shared-link helpers for the replay page, its metadata and its preview image: which moment a ?m=<rank> link points
// at, and the 1-line summary of that moment the page description and the image both show.
import { clock, pct, shortSpeaker } from "./format";
import type { CallOutput, Moment } from "./types";

export const NO_MOMENT = "No minute cleared the abnormal-move threshold during the call.";

/**
 * Returns the moment the Top moment card shows: the best-ranked one where the stock moved apart from its peers and
 * the grade is not low, else rank 1. A sector-wide move says little about what this company said.
 */
export function topMoment(call: Pick<CallOutput, "moments">): Moment | undefined {
  return call.moments.find((x) => x.spillover !== "sector" && x.confidence !== "low") ?? call.moments[0];
}

/**
 * Returns the moment whose rank is the ?m= value, else the top moment, or undefined for a call without moments.
 */
export function sharedMoment(call: CallOutput, m: unknown): Moment | undefined {
  const rank = typeof m === "string" && /^\d{1,2}$/.test(m) ? Number(m) : 0;
  return call.moments.find((x) => x.rank === rank) ?? topMoment(call);
}

/**
 * Returns what a moment's move is measured against: the sector ETF, or the market or peers model when one is
 * shipped for the call.
 */
export function benchName(call: CallOutput): string {
  const b = call.context?.benchmark;
  return b === "market" ? "market model" : b === "peers" ? "peers model" : call.call.etf;
}

/**
 * Shortens a quote to at most n characters, cutting at the last word boundary (or mid-word when there is none) and
 * adding an ellipsis.
 */
export function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.lastIndexOf(" ", n - 3);
  return s.slice(0, cut > 0 ? cut : n - 3).replace(/[,;:.]$/, "") + "...";
}

/**
 * Summarizes a moment in 1 line: its time, the move vs the benchmark and the quote, cut to max characters.
 */
export function momentLine(call: CallOutput, m: Moment, max = 140): string {
  const when = call.open_reaction ? "at the next open" : "in 5 min";
  return `${clock(m.ts)} ET: ${pct(m.adj_ret_5m)} vs ${benchName(call)} ${when} after ` +
    `${shortSpeaker(m.speaker, m.name)} said "${clip(m.quote, max)}"`;
}
