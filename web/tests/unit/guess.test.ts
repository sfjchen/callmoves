// Guess-mode leak checks over every call JSON the site ships: the bars sent before a guess all close at or before the
// cut, the "Going in" chips use no after_call consensus and none of the top moment's post-cut return.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { barsBefore, contextBefore, cutMs, goingIn, guessOrder, knownEstimates } from "@/lib/guess";
import { topMoment } from "@/lib/share";
import type { CallOutput } from "@/lib/types";

const DIR = join(__dirname, "../../data");
const calls = readdirSync(DIR).filter((f) => f.endsWith(".json"))
  .map((f) => [f, JSON.parse(readFileSync(join(DIR, f), "utf8")) as CallOutput] as const)
  .filter(([, c]) => c.moments.length > 0);

describe.each(calls)("%s guess cut", (_, c) => {
  const top = topMoment(c)!;
  const cut = cutMs(c, top);
  it("cuts at the moment the library card shows, the one /guess picks the call by", () => {
    expect(c.summary.top_moment?.ts).toBe(top.ts);
  });
  const bars = barsBefore(c.bars, cut);
  it("keeps only bars whose minute closed by the cut", () => {
    for (const b of bars) expect(new Date(b.ts).getTime() + 60_000).toBeLessThanOrEqual(cut);
    // and drops every bar from the cut minute on, so the chart never shows the move after the quote
    const dropped = c.bars.filter((b) => !bars.includes(b));
    for (const b of dropped) expect(new Date(b.ts).getTime() + 60_000).toBeGreaterThan(cut);
  });
  it("cuts the comps context at the cut and drops the whole-call fit", () => {
    const x = contextBefore(c.context, cut);
    if (!x) return;
    for (const t of x.ts) expect(new Date(t).getTime() + 60_000).toBeLessThanOrEqual(cut);
    for (const s of x.series) expect(s.px.length).toBe(x.ts.length);
    expect(x.betas).toEqual({});
    expect(x.r2).toBeNull();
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

describe("guessOrder", () => {
  const eligible = calls.filter(([, c]) => !c.open_reaction && topMoment(c)!.adj_ret_5m !== 0)
    .map(([f, c]) => ({ id: f, up: topMoment(c)!.adj_ret_5m > 0 }));
  const order = guessOrder(eligible);
  const up = new Map(eligible.map((e) => [e.id, e.up]));
  it("serves every call once, the same way each time", () => {
    expect([...order].sort()).toEqual(eligible.map((e) => e.id).sort());
    expect(guessOrder(eligible)).toEqual(order);
  });
  it("mixes beat and trail: runs of 3 at most while both remain, spread to the end, not alternating", () => {
    const a = order.map((i) => up.get(i)!);
    let run = 1;
    a.forEach((v, i) => {
      run = i && v === a[i - 1] ? run + 1 : 1;
      const left = a.slice(i + 1);
      if (left.some((x) => x !== v)) expect(run).toBeLessThanOrEqual(3);
    });
    expect(a.some((v, i) => i > 1 && v === a[i - 1] && v === a[i - 2])).toBe(true);
    for (let i = 0; i + 4 <= 40; i++) expect(new Set(a.slice(i, i + 4)).size).toBe(2);
    // the last 10 still hold both answers when both exist, so the tail is not a free guess
    const ups = a.filter(Boolean).length;
    if (ups > 5 && a.length - ups > 5) expect(new Set(a.slice(-10)).size).toBe(2);
  });
});
