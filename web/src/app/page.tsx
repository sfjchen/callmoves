// Library page: the landing hero (components/hero.tsx, hidden while a filter is on), then every processed call
// grouped by sector, as compact cards with the call's move against its sector ETF, the top moment and the call's
// themes. Filter by ticker, company, quarter or sector, or by 1 theme with the chips under the header, and sort by
// date or move size. j / k select a card, Enter opens it, / filters (LibraryKeys).
import type { Metadata } from "next";
import Link from "next/link";
import Hero from "@/components/hero";
import LibraryKeys from "@/components/library-keys";
import { listCalls } from "@/lib/data";
import { ak } from "@/lib/keymap";
import {
  clock, dir, DIR_HEX, DIR_TEXT, PAL, pct, SECTOR, shortQuarter, shortSpeaker, SPILL_LABEL, TZ,
} from "@/lib/format";
import type { CallSummary } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Call library | CallMoves" };

const SORTS = { date: "Newest", call: "Biggest call move", moment: "Biggest top moment" } as const;
type Sort = keyof typeof SORTS;

/**
 * Renders a small trend of the adjusted return over the call, last point marked and colored by its sign.
 */
function Sparkline({ pts }: { pts: number[] }) {
  if (pts.length < 2) return null;
  const W = 88, H = 26, PAD = 2;
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / (pts.length - 1);
  const y = (v: number) => H - PAD - ((v - lo) * (H - 2 * PAD)) / span;
  const last = pts[pts.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0" aria-hidden>
      <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke={PAL.rule} strokeDasharray="2 2" />
      <polyline points={pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
        fill="none" stroke={PAL.faint} strokeWidth={1.25} />
      <circle cx={x(pts.length - 1)} cy={y(last)} r={2.5} fill={DIR_HEX[dir(last)]} />
    </svg>
  );
}

/**
 * Renders 1 company as a card: its first call in the current sort (ticker, company and date, the call's move vs its
 * ETF with a sparkline, the top moment with its time, 5-minute move and quote, and up to 3 themes), then links to
 * the company's other calls, newest first, each with its call move.
 */
function CallCard({ c, more }: { c: CallSummary; more: CallSummary[] }) {
  const end = c.spark[c.spark.length - 1] ?? 0, top = c.top_moment;
  // a call with no trades recorded during it has no in-call bars, so its moments carry the move into the next session
  const closed = c.spark.length === 0;
  const date = new Date(c.call_start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ });
  return (
    <div className="card card-hover">
    <Link href={`/calls/${c.id}`} data-row className="block rounded-[inherit] p-3 sm:p-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-semibold tracking-tight">{c.ticker}</span>
            <span className="text-xs text-muted tabular whitespace-nowrap">{shortQuarter(c.quarter)} · {date}</span>
          </div>
          {c.company && <div className="text-xs text-muted truncate">{c.company}</div>}
        </div>
        <div className="text-right">
          {closed ? <div className="text-[11px] text-muted">no in-call trades<br />recorded</div> : <>
            <div className="flex items-center gap-1.5 justify-end">
              <Sparkline pts={c.spark} />
              <span className={`text-sm font-semibold tabular ${DIR_TEXT[dir(end)]}`}>{pct(end)}</span>
            </div>
            <div className="text-[11px] text-muted">call vs {c.etf ?? "sector"}</div>
          </>}
        </div>
      </div>
      {top ? (
        <div className="mt-2 border-t border-line pt-2">
          <div className="flex items-baseline gap-2 text-[11px] text-muted tabular">
            <span>Top moment {clock(top.ts)} ET</span>
            {top.speaker && <span className="truncate">{shortSpeaker(top.speaker, top.name)}</span>}
            <span className={`ml-auto shrink-0 text-sm font-semibold ${DIR_TEXT[dir(top.adj_ret_5m)]}`}>
              {pct(top.adj_ret_5m)}</span>
            <span className="shrink-0">{closed ? "by next session" : "in 5 min"}</span>
          </div>
          <p className="mt-0.5 text-sm leading-snug line-clamp-2">&ldquo;{top.quote}&rdquo;</p>
        </div>
      ) : (
        <p className="mt-2 border-t border-line pt-2 text-xs text-muted">No abnormal minute during the call.</p>
      )}
      {(c.themes?.length || top?.spillover) && (
        <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
          {c.themes?.map((t) => <span key={t} className="rounded bg-line/70 px-1.5 py-0.5">{t}</span>)}
          {top?.spillover && <span className="rounded border border-line px-1.5 py-0.5 text-muted">
            top moment: {SPILL_LABEL[top.spillover]}</span>}
        </div>
      )}
    </Link>
    {more.length > 0 && (
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3 py-2 text-xs sm:px-3.5">
        <span className="text-muted">Other calls</span>
        {more.map((m) => {
          const e = m.spark[m.spark.length - 1];
          return (
            <Link key={m.id} href={`/calls/${m.id}`}
              className="tap tabular rounded-full border border-line px-2 py-0.5 hover:border-accent">
              {shortQuarter(m.quarter)}{e != null && <span className={`ml-1 ${DIR_TEXT[dir(e)]}`}>{pct(e)}</span>}
            </Link>
          );
        })}
      </div>
    )}
    </div>
  );
}

/**
 * Renders the library: filter and sort controls, then 1 collapsible section per sector with its calls as cards,
 * 2 columns on wide screens and 1 on phones.
 */
export default async function Library({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  const sort: Sort = String(sp.sort) in SORTS ? (String(sp.sort) as Sort) : "date";
  const needle = q.toLowerCase();
  const all = await listCalls();
  const theme = String(sp.theme ?? "");
  const calls = all.filter((c) => (!theme || c.themes?.includes(theme)) &&
    [c.ticker, c.company ?? "", c.quarter, SECTOR[c.etf ?? ""] ?? ""].some((f) => f.toLowerCase().includes(needle)));
  const themes = new Map<string, number>();
  for (const c of all) for (const t of c.themes ?? []) themes.set(t, (themes.get(t) ?? 0) + 1);
  // a chip link keeps the search and sort, and the active chip clears the theme
  const href = (t: string) => `/?${new URLSearchParams({ ...(q && { q }), ...(sort !== "date" && { sort }),
    ...(t !== theme && { theme: t }) })}`;
  const key = (c: CallSummary) => sort === "call" ? -Math.abs(c.spark[c.spark.length - 1] ?? 0)
    : sort === "moment" ? -Math.abs(c.top_moment?.adj_ret_5m ?? 0) : -new Date(c.call_start).getTime();
  // sector -> ticker -> calls: a company's calls share 1 card, led by its first call in the sort
  const groups = new Map<string, Map<string, CallSummary[]>>();
  for (const c of [...calls].sort((a, b) => key(a) - key(b))) {
    const g = SECTOR[c.etf ?? ""] ?? "Other", byCo = groups.get(g) ?? new Map<string, CallSummary[]>();
    byCo.set(c.ticker, [...(byCo.get(c.ticker) ?? []), c]);
    groups.set(g, byCo);
  }
  const newest = (a: CallSummary, b: CallSummary) => +new Date(b.call_start) - +new Date(a.call_start);
  const ordered = [...groups.entries()].map(([g, byCo]) => [g, [...byCo.values()]] as const)
    .sort((a, b) => b[1].flat().length - a[1].flat().length || a[0].localeCompare(b[0]));
  // the hero holds the page's h1, so with a filter on (no hero) the library title takes it
  const hero = !q && !theme, Title = hero ? "h2" : "h1";
  return (
    <div className="mx-auto max-w-6xl">
      <LibraryKeys />
      {hero && <Hero n={all.length} />}
      <div id="library" className="scroll-mt-4 flex flex-wrap items-end gap-x-4 gap-y-2 mb-4">
        <div className="mr-auto">
          <Title className="text-xl leading-tight">Call library</Title>
          <p className="text-sm text-muted">
            {all.length} earnings calls. Each card shows the stock&rsquo;s move against its sector ETF over the call
            and the statement just before its biggest abnormal minute.{" "}
            <Link href="/demo" className="text-accent underline underline-offset-2">How to read CallMoves</Link>
          </p>
        </div>
        <form className="flex flex-wrap gap-2 text-sm w-full sm:w-auto">
          <input
            type="search" name="q" defaultValue={q} placeholder="Ticker, company or sector"
            className={"tap-min min-w-0 basis-full sm:basis-auto sm:w-64 rounded border border-line bg-white px-2 " +
              "py-1 placeholder:text-faint"}
            aria-label="Filter calls" aria-keyshortcuts={ak("search")}
          />
          <select name="sort" defaultValue={sort} aria-label="Sort calls"
            className="tap-min rounded border border-line bg-white px-2 py-1">
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {theme && <input type="hidden" name="theme" value={theme} />}
          <button className="tap rounded bg-brand px-3 py-1 text-white hover:bg-brand-dark">Apply</button>
        </form>
      </div>
      <nav className="-mt-2 mb-4 flex flex-wrap gap-1.5 text-xs" aria-label="Filter by theme">
        {[...themes].sort((a, b) => b[1] - a[1]).map(([t, n]) => (
          <Link key={t} href={href(t)} aria-current={t === theme || undefined}
            className={`tap tabular rounded-full border px-2 py-0.5 hover:bg-white ${t === theme ?
              "border-brand bg-white text-ink" : "border-line text-muted"}`}>
            {t} <span className="ml-1 text-faint">{n}</span>{t === theme && " ×"}</Link>
        ))}
      </nav>
      {calls.length === 0 ? (
        <p className="text-muted">{all.length === 0 ? "No processed calls yet." :
          `No call matches${q ? ` "${q}"` : ""}${theme ? ` with theme ${theme}` : ""}.`}</p>
      ) : ordered.map(([sector, cos]) => (
        <details key={sector} open className="mb-5 group">
          <summary className="tap-min flex cursor-pointer items-center gap-2 border-b border-line pb-1 mb-2.5
            list-none [&::-webkit-details-marker]:hidden">
            <span className="text-muted text-xs w-3 transition-transform group-open:rotate-90">▸</span>
            <h2 className="text-base">{sector}</h2>
            <span className="text-xs text-muted tabular">
              {cos.flat().length} {cos.flat().length === 1 ? "call" : "calls"}
              {cos.length < cos.flat().length && ` · ${cos.length} ${cos.length === 1 ? "company" : "companies"}`}
              {cos[0][0].etf && ` · vs ${cos[0][0].etf}`}
            </span>
          </summary>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {cos.map(([c, ...rest]) => <CallCard key={c.ticker} c={c} more={rest.sort(newest)} />)}
          </div>
        </details>
      ))}
    </div>
  );
}
