// Submit page: a server-action form that queues a call for the worker and redirects to its status page, plus the
// latest submissions and their status.
// No login: submissions are rate-limited per IP in lib/submit.ts.
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TZ } from "@/lib/format";
import { ERRORS, ETFS, type ErrorCode, recentSubmissions, submitCall } from "@/lib/submit";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Submit a call | CallMoves" };

/**
 * Queues the form's call and redirects to its status page, or back with an error code, so a reload does not
 * resubmit.
 */
async function submit(fd: FormData) {
  "use server";
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const r = await submitCall(Object.fromEntries(fd), ip);
  redirect(r.ok ? `/submit/status?id=${r.id}` : `/submit?error=${r.code}`);
}

const STATUS = {
  queued: "text-muted", running: "text-accent", done: "text-up", failed: "text-down",
};
const SHOWN = 8; // submissions listed before the "Show all" fold
const INPUT = "tap-min w-full rounded border border-line px-2 py-1 placeholder:text-faint";

/**
 * Renders the submission form, any error notice, and the latest submissions with their status.
 */
export default async function Submit({ searchParams }: PageProps<"/submit">) {
  const sp = await searchParams;
  const code = typeof sp.error === "string" && Object.hasOwn(ERRORS, sp.error) ? (sp.error as ErrorCode) : null;
  const err = code && ERRORS[code][1];
  const subs = await recentSubmissions();
  const field = (name: string, label: string, ph: string, req = true, type = "text") => (
    <label className="block">
      <span className="text-muted">{label}{req ? "" : " (optional)"}</span>
      <input name={name} type={type} required={req} placeholder={ph} className={INPUT} />
    </label>
  );
  const table = (rows: typeof subs) => (
    <table className="w-full border-collapse">
      <tbody>
        {rows.map((s) => (
          <tr key={s.id} className="border-b border-rule">
            <td className="py-1.5 pr-4 font-semibold"><Link href={`/submit/status?id=${s.id}`}
              className="tap hover:underline underline-offset-2">{s.ticker}</Link></td>
            <td className="py-1.5 pr-4">{s.quarter}</td>
            <td className="py-1.5 pr-4 text-muted">{new Date(s.created_at).toLocaleString("en-US",
              { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET</td>
            <td className={`py-1.5 pr-4 ${STATUS[s.status]}`}>{s.status}</td>
            <td className="py-1.5">{s.call_id && s.status === "done" ? <Link className="tap text-accent underline"
              href={`/calls/${s.call_id}`}>replay</Link> :
              <span className="text-down">{s.error ?? ""}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className="mx-auto max-w-3xl text-sm">
      <h1 className="mb-2 text-2xl leading-tight">Submit a call</h1>
      <p className="text-muted mb-4">Enter a ticker and quarter. CallMoves finds the call audio and release.
        Results in about 25 minutes, up to 3 an hour.</p>
      {err && <p className="mb-3 rounded bg-down/5 px-3 py-2 text-down">{err}</p>}
      <form action={submit} className="card mb-8 grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
        {field("ticker", "Ticker", "WFC")}
        {field("quarter", "Quarter", "Q3-2026")}
        <details className="sm:col-span-2">
          <summary className="cursor-pointer font-semibold">More details</summary>
          <p className="mt-2 text-muted">Leave blank to have CallMoves find them.</p>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {field("audio_url", "Audio link (mp3, m4a or mpeg)", "https://...", false, "url")}
            {field("call_start", "Call start (US Eastern)", "", false, "datetime-local")}
            <div className="sm:col-span-2">
              {field("release_url", "Earnings release (PDF or HTML)", "https://...", false, "url")}
            </div>
            {field("company", "Company", "Filled from the ticker when known", false)}
            <label className="block">
              <span className="text-muted">Sector ETF (optional)</span>
              <select name="etf" className={INPUT}>
                <option value="">Auto from the ticker, else SPY</option>
                {ETFS.map((e) => <option key={e}>{e}</option>)}
              </select>
            </label>
            <div className="sm:col-span-2">
              {field("prior_url", "Prior-quarter release", "https://...", false, "url")}
            </div>
          </div>
        </details>
        <button
          className="tap justify-self-start rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark">
          Queue call</button>
      </form>
      <h2 className="font-semibold mb-1">Recent submissions</h2>
      {subs.length === 0 ? <p className="text-muted">None yet.</p> : (
        <>
          {table(subs.slice(0, SHOWN))}
          {subs.length > SHOWN && (
            <details className="mt-2">
              <summary className="cursor-pointer font-semibold text-accent">Show all {subs.length}</summary>
              {table(subs.slice(SHOWN))}
            </details>
          )}
        </>
      )}
    </div>
  );
}
