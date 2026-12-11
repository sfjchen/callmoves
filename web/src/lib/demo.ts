// Real figures the landing hero shows: the first hour of the Wells Fargo Q3 2026 call (web/data/WFC_Q3-2026.json)
// and the per-call cost and speed medians from the README's "Cost and speed" table. tests/unit/demo.test.ts checks
// the call figures against the JSON, so a rerun that changes them fails the tests instead of showing stale numbers.

// The call, its sector ETF and its top moment, as the hero's mini replay draws them.
export const DEMO = {
  id: "WFC_Q3-2026", ticker: "WFC", etf: "XLF", rank: 1,
  // cum_adj_ret in basis points (0.01%) for the bars 10:00 to 10:59 ET, 1 per minute
  bp: [
    -105.4, -112.9, -95.5, -139.1, -152.3, -175.9, -179.1, -173.1, -163.6, -129.9, -125.8, -108.2, -124.3, -126.1,
    -123.3, -129.2, -96.0, -112.3, -122.1, -129.4, -131.4, -118.6, -109.8, -109.2, -109.8, -106.3, -100.7, -109.6,
    -114.2, -113.6, -110.0, -160.2, -169.6, -164.4, -161.4, -175.5, -156.2, -136.7, -145.6, -133.4, -141.3, -133.1,
    -104.4, -104.8, -94.5, -85.0, -93.5, -91.1, -95.3, -105.3, -102.2, -91.6, -62.7, -54.5, 14.6, -13.6, -19.4, -33.9,
    -19.1, -16.5,
  ],
  flag: 31,              // index of the top moment's abnormal minute, 10:31 ET
  time: "10:31",
  speaker: "Management",
  quote: "our best guess is on the markets NII that it'll be slightly below 2 billion, call it one eight ish.",
  adj: -0.006629834254143763, // adj_ret_5m, the 5-minute move vs XLF
  vol: 6.53532612403436,      // vol_mult
} as const;

// docs/EVAL.md "Cost and speed": medians over the 73 of 91 calls with both GPU and Claude cost recorded
// (callmoves-stats-2a7e15d-20261210-2006.log).
export const COST = { usd: "$0.45", min: "7.5" } as const;
