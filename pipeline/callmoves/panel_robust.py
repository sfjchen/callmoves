"""
Exploratory robustness checks on the panel's in-call lift (post hoc, not part of the plan in labels/PANEL.md). Reads
panel/features.csv and prints the lift under finer clock cells and without the opening bins, the lift per session,
the effect in ratio units, and a within-event jump: the first 30 call minutes minus the last 30 waiting minutes of the
same company. Run: python -m callmoves.panel_robust panel/features.csv (about 2 min).
"""
import sys

import numpy as np
import pandas as pd

ET = "America/New_York"
BINS = list(range(-180, 90, 10)); KS = [k for k in BINS if k < 60]
f = pd.read_csv(sys.argv[1])
start = pd.to_datetime(f["call_start"], utc=True).dt.tz_convert(ET)
mins = start.dt.hour * 60 + start.dt.minute
gap = (start - pd.to_datetime(f["accepted"], utc=True)).dt.total_seconds() / 60
f = f.assign(day=start.dt.date, gap=gap, mins=mins)
f = f[~(f["thin"] | (f["ctl_days"] < 5))].copy()
print("events", len(f))

def long(f, cellfn, dropopen=False):
    """
    Returns 1 row per event and 10-minute bin with the log move ratio, in-call flag and the comparison cell from
    cellfn, dropping the 9:20 to 10:00 ET bins when dropopen is set.
    """
    rows = []
    for k in KS:
        age, clock = f["gap"] + k, f["mins"] + k
        use = (age >= 0) & (age < 240) & ~f["late_8k"] & f[f"ev_{k}"].notna() & (f[f"ct_{k}"] > 0)
        if dropopen:
            use &= ~((clock >= 560) & (clock < 600))
        d = pd.DataFrame({"ticker": f["ticker"], "day": f["day"], "ev": f.index, "k": k, "x": float(k >= 0),
                          "r": f[f"ev_{k}"] / f[f"ct_{k}"], "age": age // 10, "clock": clock,
                          "sess": (clock >= 570).astype(int) + (clock >= 960).astype(int)})[use]
        rows.append(d)
    L = pd.concat(rows); L["y"] = np.log1p(L["r"]); L["c"] = cellfn(L)
    return L

def lift(L, col="y"):
    """
    Returns the in-call coefficient of col with comparison-cell fixed effects.
    """
    g = L.groupby("c")
    x = L["x"] - g["x"].transform("mean"); y = L[col] - g[col].transform("mean")
    return float(x @ y / (x @ x)) if (x @ x) > 0 else np.nan

def boot(L, fn, by="ticker", n=400, seed=0):
    """
    Returns the 95% interval of fn over a cluster bootstrap by ticker or day.
    """
    rng = np.random.default_rng(seed)
    parts = [g for _, g in L.groupby(by)]
    sims = []
    for _ in range(n):
        idx = rng.integers(0, len(parts), len(parts))
        S = pd.concat([parts[i] for i in idx])
        sims.append(fn(S))
    return np.nanpercentile(sims, [2.5, 97.5])

base = lambda L: L["age"] * 3 + L["sess"]
variants = {
 "baseline (age x session)": (base, False),
 "age x 30-min clock bucket": (lambda L: L["age"] * 1000 + L["clock"] // 30, False),
 "age x 10-min clock bin (exact clock)": (lambda L: L["age"] * 10000 + L["clock"] // 10, False),
 "baseline, 9:20-10:00 bins dropped": (base, True),
}
for name, (cf, do) in variants.items():
    L = long(f, cf, do)
    lo, hi = boot(L, lift)
    lo2, hi2 = boot(L, lift, by="day")
    x = L["x"] - L.groupby("c")["x"].transform("mean")
    print(f"{name:40} lift {lift(L):+.3f} ticker CI ({lo:+.2f},{hi:+.2f}) day CI ({lo2:+.2f},{hi2:+.2f}) "
          f"bins in/wait {int(L['x'].sum())}/{int((1-L['x']).sum())} effective x var {float(x@x):.0f}")
L = long(f, base)
for s, nm in enumerate(["pre-market bins", "regular bins", "after-hours bins"]):
    S = L[L["sess"] == s]; lo, hi = boot(S, lift)
    print(f"  {nm:20} lift {lift(S):+.3f} ({lo:+.2f},{hi:+.2f}) n {len(S)}")
# effect size in ratio units
print("ratio-units lift (|ret|/control mean, in-call minus waiting within cell):", round(lift(L, "r"), 2),
      "waiting mean ratio", round(L[L.x == 0]["r"].mean(), 2), "median", round(L[L.x == 0]["r"].median(), 2),
      "in-call mean", round(L[L.x == 1]["r"].mean(), 2), "median", round(L[L.x == 1]["r"].median(), 2))
print("mean y waiting", round(L[L.x == 0]["y"].mean(), 3), "in-call", round(L[L.x == 1]["y"].mean(), 3),
      "sd y", round(L["y"].std(), 3))
# within-event paired jump at call start
def paired(L, pre=(-30, -20, -10), post=(0, 10, 20)):
    """
    Returns, per event with all 6 bins, the mean log ratio in the first 30 call minutes minus the last 30 waiting.
    """
    a = L[L.k.isin(pre)].groupby("ev")["y"].agg(["mean", "count"]); b = L[L.k.isin(post)].groupby("ev")["y"].agg(["mean", "count"])
    j = a.join(b, lsuffix="_a", rsuffix="_b", how="inner"); j = j[(j.count_a == len(pre)) & (j.count_b == len(post))]
    return j["mean_b"] - j["mean_a"]
for nm, sub in [("all", L), ("no open bins", long(f, base, True))] + [(n, L[L.ev.isin(f.index[(f.mins >= a) & (f.mins < b)])]) for n, a, b in
        [("pre-market calls", 0, 570), ("regular calls", 570, 960), ("after-hours calls", 960, 1440)]]:
    d = paired(sub)
    if len(d) < 10: print(nm, "n", len(d)); continue
    ev2t = f["ticker"]; dd = pd.DataFrame({"d": d, "ticker": ev2t.loc[d.index]})
    parts = [g["d"].to_numpy() for _, g in dd.groupby("ticker")]
    rng = np.random.default_rng(0)
    sims = [np.concatenate([parts[i] for i in rng.integers(0, len(parts), len(parts))]).mean() for _ in range(2000)]
    print(f"within-event, first 30 call min minus last 30 waiting min [{nm}]: n {len(d)} mean {d.mean():+.3f} "
          f"CI ({np.percentile(sims,2.5):+.2f},{np.percentile(sims,97.5):+.2f}) share>0 {float((d>0).mean()):.2f}")
