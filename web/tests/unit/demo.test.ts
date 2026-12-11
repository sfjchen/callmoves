// Checks that the landing hero's mini replay (lib/demo.ts) shows the real Wells Fargo figures from the shipped JSON.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO } from "@/lib/demo";
import { clock } from "@/lib/format";
import type { CallOutput } from "@/lib/types";

const c = JSON.parse(readFileSync(join(__dirname, `../../data/${DEMO.id}.json`), "utf8")) as CallOutput;
const top = c.moments.find((m) => m.rank === DEMO.rank)!;

describe("hero demo", () => {
  it("matches the call's top moment", () => {
    expect(top.adj_ret_5m).toBeCloseTo(DEMO.adj, 9);
    expect(top.vol_mult).toBeCloseTo(DEMO.vol, 9);
    expect(top.quote).toContain(DEMO.quote);
    expect(top.speaker).toBe(DEMO.speaker);
    expect(clock(top.ts)).toBe(DEMO.time);
    expect(c.call.etf).toBe(DEMO.etf);
  });
  it("draws the first hour's bars, flagged at the top moment", () => {
    const start = new Date(c.call.call_start).getTime();
    const hour = c.bars.filter((b) => {
      const t = new Date(b.ts).getTime() - start;
      return t >= 0 && t < 3_600_000;
    });
    expect(hour.map((b) => Math.round(b.cum_adj_ret * 1e5) / 10)).toEqual(DEMO.bp);
    expect(hour[DEMO.flag].flagged).toBe(true);
    expect(clock(hour[DEMO.flag].ts)).toBe(DEMO.time);
  });
});
