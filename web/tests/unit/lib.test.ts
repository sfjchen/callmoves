// Unit tests for the pure helpers the replay, share links, study and submit form depend on.
import { describe, expect, it } from "vitest";
import { clock, dir, mmss, pct, shortQuarter } from "@/lib/format";
import { goldTs, withinGold } from "@/lib/gold";
import { ak, KEYMAP } from "@/lib/keymap";
import { clip, sharedMoment, topMoment } from "@/lib/share";
import { easternToIso, invalid } from "@/lib/submit";
import type { CallOutput } from "@/lib/types";

describe("format", () => {
  it("signs percents and keeps negatives", () => {
    expect(pct(0.0123)).toBe("+1.23%");
    expect(pct(-0.005, 1)).toBe("-0.5%");
    expect(pct(0)).toBe("0.00%");
  });
  it("formats mm:ss and clamps negatives", () => {
    expect(mmss(61_499)).toBe("1:01");
    expect(mmss(-5_000)).toBe("0:00");
  });
  it("shows Eastern clock time on both sides of daylight saving", () => {
    expect(clock("2026-10-13T14:00:00Z")).toBe("10:00");   // EDT, UTC-4
    expect(clock("2026-12-01T15:00:00Z")).toBe("10:00");   // EST, UTC-5
  });
  it("treats moves under 0.10% as flat", () => {
    expect(dir(0.0009)).toBe("flat");
    expect(dir(-0.002)).toBe("down");
  });
  it("shortens quarter labels and passes others through", () => {
    expect(shortQuarter("Q3-2026")).toBe("Q3 '26");
    expect(shortQuarter("Q3-FY2026")).toBe("Q3 '26");
    expect(shortQuarter("H1-2026")).toBe("H1-2026");
  });
});

describe("submit validation", () => {
  const ok = {
    ticker: "WFC", quarter: "Q3-2026", etf: "XLF", call_start: "2026-10-13T10:00:00-04:00",
    audio_url: "https://example.com/a.mp3", release_url: "https://example.com/r.pdf", prior_url: "", company: "",
  };
  it("reads a datetime-local value as Eastern time, with the offset of that date", () => {
    expect(easternToIso("2026-10-13T10:00")).toBe("2026-10-13T10:00:00-04:00");
    expect(easternToIso("2026-12-01T10:00")).toBe("2026-12-01T10:00:00-05:00");
    expect(easternToIso("2026-10-13T10:00:00Z")).toBe("2026-10-13T10:00:00Z");
  });
  it("accepts a complete past call", () => expect(invalid(ok)).toBeNull());
  it("accepts a ticker and quarter alone", () =>
    expect(invalid({ ...ok, call_start: "", audio_url: "", release_url: "" })).toBeNull());
  it.each([
    ["ticker", { ticker: "wfc1" }], ["quarter", { quarter: "Q5-2026" }], ["etf", { etf: "QQQ" }],
    ["start", { call_start: "2026-10-13T10:00" }], ["future", { call_start: "2999-01-01T10:00:00Z" }],
    ["links", { audio_url: "http://example.com/a.mp3" }], ["links", { release_url: "javascript:alert(1)" }],
    ["links", { prior_url: "file:///etc/passwd" }], ["company", { company: "x".repeat(81) }],
  ])("rejects a bad %s", (code, patch) => expect(invalid({ ...ok, ...patch })).toBe(code));
});

describe("keymap", () => {
  it("never binds 1 key to 2 actions on the same page", () => {
    for (const page of ["library", "replay", "label"] as const) {
      const keys = [...KEYMAP.all, ...KEYMAP[page]].filter((a) => !a.doc).flatMap((a) => a.keys);
      expect(new Set(keys).size, page).toBe(keys.length);
    }
  });
  it("gives screen readers Shift for capital letters and nothing for chords", () => {
    expect(ak("hit-prev")).toBe("Shift+N");
    expect(ak("play")).toBe("Space p");
    expect(ak("library")).toBeUndefined();
  });
});

// Builds a call whose bars carry a cumulative adjusted return, 1 bar a minute from 10:00 ET.
function call(cum: number[], moments: Partial<CallOutput["moments"][number]>[] = []): CallOutput {
  const t0 = Date.parse("2026-10-13T14:00:00Z");
  const bars = cum.map((c, i) => ({ ts: new Date(t0 + i * 60_000).toISOString(), cum_adj_ret: c, vol_mult: 1,
    flagged: false }));
  return { call: { call_start: bars[0].ts, etf: "XLF" }, call_end: bars[bars.length - 1].ts, bars, moments,
  } as unknown as CallOutput;
}

describe("study gold minute", () => {
  it("picks the start of the largest 5-minute move inside the call", () => {
    const c = call([0, 0, 0, 0, 0, 0, 0, -0.01, -0.02, -0.02, -0.02, -0.02, -0.02]);
    expect(clock(goldTs(c)!)).toBe("10:03");
  });
  it("has no gold minute when no bar has a bar 5 minutes later", () => {
    expect(goldTs(call([0, 0.01, 0.02]))).toBeNull();
  });
  it("counts answers within 2 minutes as correct", () => {
    expect(withinGold("10:05", "10:03")).toBe(true);
    expect(withinGold("10:06", "10:03")).toBe(false);
  });
});

describe("share links", () => {
  const c = call([0], [{ rank: 1, quote: "a" }, { rank: 2, quote: "b" }]);
  it("follows ?m= to a ranked moment and falls back to the top one", () => {
    expect(sharedMoment(c, "2")?.quote).toBe("b");
    expect(sharedMoment(c, "9")?.quote).toBe("a");
    expect(sharedMoment(c, "<script>")?.quote).toBe("a");
  });
  it("puts a stock-alone, graded moment on the Top moment card over a sector-wide or low one", () => {
    const m = (rank: number, spillover: string, confidence: string) => ({ rank, spillover, confidence });
    const c = { moments: [m(1, "sector", "high"), m(2, "company", "low"), m(3, "mixed", "medium")] };
    expect(topMoment(c as unknown as CallOutput)?.rank).toBe(3);
    expect(topMoment({ moments: [m(1, "sector", "low")] } as unknown as CallOutput)?.rank).toBe(1);
    expect(topMoment({ moments: [] })).toBeUndefined();
  });
  it("clips quotes at a word boundary", () => {
    expect(clip("net interest income grew strongly", 20)).toBe("net interest...");
    expect(clip("short", 20)).toBe("short");
  });
});

describe("hashIp", () => {
  it("hashes only the /64 prefix of an IPv6 address", async () => {
    const { hashIp } = await import("@/lib/request");
    expect(hashIp("2001:db8:1:2:aaaa::1")).toBe(hashIp("2001:0db8:0001:0002:bbbb:cccc:dddd:eeee"));
    expect(hashIp("2001:db8:1:3::1")).not.toBe(hashIp("2001:db8:1:2::1"));
    expect(hashIp("1.2.3.4")).not.toBe(hashIp("1.2.3.5"));
  });
});
