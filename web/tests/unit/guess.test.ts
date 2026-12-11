// Guess-mode leak checks over every call JSON the site ships: the bars sent before a guess all close at or before the
// cut, the "Going in" chips use no after_call consensus and none of the top moment's post-cut return.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { barsBefore, cutMs, goingIn, knownEstimates } from "@/lib/guess";
import type { CallOutput } from "@/lib/types";

const DIR = join(__dirname, "../../data");
const calls = readdirSync(DIR).filter((f) => f.endsWith(".json"))
  .map((f) => [f, JSON.parse(readFileSync(join(DIR, f), "utf8")) as CallOutput] as const)
  .filter(([, c]) => c.moments.length > 0);

describe.each(calls)("%s guess cut", (_, c) => {
  const top = c.moments[0];
  const cut = cutMs(c, top);
  const bars = barsBefore(c.bars, cut);
  it("keeps only bars whose minute closed by the cut", () => {
    for (const b of bars) expect(new Date(b.ts).getTime() + 60_000).toBeLessThanOrEqual(cut);
    // and drops every bar from the cut minute on, so the chart never shows the move after the quote
    const dropped = c.bars.filter((b) => !bars.includes(b));
    for (const b of dropped) expect(new Date(b.ts).getTime() + 60_000).toBeGreaterThan(cut);
  });
  it("shows no after_call consensus and no post-cut return in its chips", () => {
    const g = { ms: top.t0_ms, quote: top.quote, speaker: top.speaker, bench: "XLF", novel: top.novel,
      matchedDoc: top.matched_doc, metric: top.metric, kind: top.kind };
    const text = goingIn(c.call.ticker, g, bars, c.estimates, 0).map((x) => x.text).join(" | ");
    const known = knownEstimates(c.estimates);
    for (const e of (c.estimates ?? []).filter((x) => x.basis === "after_call")) {
      expect(known).not.toContain(e);
      // a reported metric with only an after_call figure shows nothing, so its label never appears
      if (e.role === "reported" && !known.some((k) => k.role === e.role && k.metric === e.metric)) {
        expect(text).not.toContain(e.metric === "eps" ? "EPS" : "Revenue");
      }
    }
    // the headline carries dollar figures, so the return check reads only the price chip
    const px = goingIn(c.call.ticker, g, bars, c.estimates, 0).filter((x) => x.label === "So far")[0]?.text ?? "";
    expect(px).not.toContain((Math.abs(top.adj_ret_5m) * 100).toFixed(2));
  });
});
