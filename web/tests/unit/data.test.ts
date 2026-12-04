// Checks every call JSON the site ships (web/data/*.json, the fallback when Supabase is unset and the source the
// publish step upserts): moments ranked 1..n, the 3 numbers on a card reconcile, quotes come from the transcript.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CallOutput } from "@/lib/types";

const DIR = join(__dirname, "../../data");
const calls = readdirSync(DIR).filter((f) => f.endsWith(".json"))
  .map((f) => [f, JSON.parse(readFileSync(join(DIR, f), "utf8")) as CallOutput] as const);

describe.each(calls)("%s", (_, c) => {
  it("ranks its moments 1 to n", () => {
    expect(c.moments.map((m) => m.rank)).toEqual(c.moments.map((_, i) => i + 1));
  });
  it("shows an adjusted move equal to the stock's move minus its benchmark's", () => {
    for (const m of c.moments) {
      const bench = c.open_reaction ? c.open_reaction.etf_ret : (m.bench_ret_5m ?? m.etf_ret_5m);
      expect(m.ret_5m - bench).toBeCloseTo(m.adj_ret_5m, 6);
    }
  });
  it("quotes only words spoken in the moment's turn", () => {
    const text = new Map(c.segments.map((s) => [s.seg_id, s.text.replace(/\s+/g, " ")]));
    for (const m of c.moments) expect(text.get(m.seg_id)).toContain(m.quote.replace(/\s+/g, " "));
  });
});
