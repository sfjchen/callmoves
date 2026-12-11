"""Finds what a submission left blank from its ticker and quarter alone: the call audio, the earnings release, the
prior quarter's release and the call's start.

    python -m callmoves.resolve MS Q3-2026      # prints what it finds, downloads nothing

- the audio: the stockanalysis.com transcripts page of the ticker lists every event with its date, title ("Q3 2026")
  and a Quartr audio file (`audioUrl:`), the source of most library calls.
- the releases: the EX-99.1 of the company's Item 2.02 8-K on SEC EDGAR filed nearest the call's day, and of the
  one filed a quarter earlier. EDGAR needs a contact User-Agent, SEC_USER_AGENT.
- the start: the call time stated in the release (`panel.call_time`), on the call's day. A release that states none
  leaves it to `start_from_audio`, which reads it off the Quartr file's upload time once the audio is downloaded.
  The pipeline then aligns the transcript to the operator's opening line.

Each step that fails raises ResolveError with a message the submitter sees on /submit/status.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import UTC, date, datetime, timedelta

import httpx
from dotenv import load_dotenv

from .docs import html_to_text
from .market import ET
from .panel import call_start, call_time

SA_URL = "https://stockanalysis.com/stocks/{}/transcripts/"
SEC_TICKERS = "https://www.sec.gov/files/company_tickers.json"
SEC_SUBS = "https://data.sec.gov/submissions/{}"
SEC_DOCS = "https://www.sec.gov/Archives/edgar/data/{}/{}/"
# a plain client header set: the page refuses requests that send none
BROWSER = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) "
           "Chrome/131.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml",
           "Accept-Language": "en-US,en;q=0.9"}
RETRIES, WAIT_S = 2, 5
DAYS_BEFORE, DAYS_AFTER = 3, 1           # an 8-K filed this many days before or after the call's day is its release
PRIOR_DAYS = (45, 130)                   # the prior quarter's release was filed this many days before
MAX_PAGES = 3                            # older EDGAR submission pages read when the recent list is too short
UPLOAD = re.compile(r"-(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)\.\w+(?:\?|$)")   # Quartr file names end in it
SLOT_MIN = 30                            # calls start on the hour or the half hour


class ResolveError(ValueError):
    """A source has nothing for the submitted call. The message is shown to the submitter as is."""


def _get(url: str) -> str:
    """Returns the body of url as text, retrying a rate limit or server error. sec.gov gets SEC_USER_AGENT, which
    EDGAR requires, and every other host plain browser headers."""
    sec = url.split("/")[2].endswith("sec.gov")
    if sec and not os.environ.get("SEC_USER_AGENT"):
        raise ResolveError("SEC_USER_AGENT is not set, so SEC EDGAR cannot be searched")
    headers = {"User-Agent": os.environ["SEC_USER_AGENT"]} if sec else BROWSER
    for attempt in range(RETRIES + 1):
        r = httpx.get(url, headers=headers, timeout=60, follow_redirects=True)
        if r.status_code not in (429, 500, 502, 503) or attempt == RETRIES:
            break
        time.sleep(WAIT_S)
    r.raise_for_status()
    return r.text


def find_audio(ticker: str, quarter: str) -> tuple[str | None, date]:
    """Returns the Quartr audio URL and day of the ticker's earnings call for quarter ("Q3-2026") from its
    stockanalysis.com transcripts page. The URL is None when the page lists the call without audio."""
    label = quarter.replace("-", " ")
    try:
        page = _get(SA_URL.format(ticker.lower()))
    except httpx.HTTPError as e:
        raise ResolveError(f"Could not find the call audio for {ticker} {quarter}: the transcripts page did not load "
                           f"({type(e).__name__})") from e
    # each event is a JavaScript object literal: {fiscalYear:2026,detailSlug:"...",eventDate:"...",eventTitle:...}
    for ev in page.split("{fiscalYear:")[1:]:
        title = re.search(r'eventTitle:"([^"]*)"', ev)
        day = re.search(r'eventDate:"(\d{4}-\d\d-\d\d)', ev)
        if title and day and title.group(1).strip() == label:
            audio = re.search(r'audioUrl:"(https://[^"]+)"', ev)
            return (audio.group(1).replace("\\u002F", "/") if audio else None), date.fromisoformat(day.group(1))
    raise ResolveError(f"Could not find the call audio for {ticker} {quarter}: no {label} call is listed for it")


def earnings_8ks(ticker: str, before: date) -> tuple[int, list[tuple[datetime, str]]]:
    """Returns the company's CIK and its Item 2.02 8-Ks as (accepted, accession), newest first. Older EDGAR pages
    are read, at most MAX_PAGES, until the list reaches back past `before`, since banks file so many notes that the
    recent list can cover only months."""
    ciks = {v["ticker"]: int(v["cik_str"]) for v in json.loads(_get(SEC_TICKERS)).values()}
    if ticker not in ciks:
        raise ResolveError(f"Could not find the earnings release for {ticker}: it files no reports with the SEC "
                           "(foreign companies file 6-Ks). Paste the release link under More details")
    cik = ciks[ticker]
    sub = json.loads(_get(SEC_SUBS.format(f"CIK{cik:010d}.json")))
    pages = [sub["filings"]["recent"]]
    for f in sub["filings"].get("files", [])[:MAX_PAGES]:
        if min(p["acceptanceDateTime"][-1][:10] for p in pages if p["acceptanceDateTime"]) <= before.isoformat():
            break
        pages.append(json.loads(_get(SEC_SUBS.format(f["name"]))))
    out = {(datetime.fromisoformat(a), acc)
           for p in pages for form, items, a, acc in zip(p["form"], p["items"], p["acceptanceDateTime"],
                                                          p["accessionNumber"], strict=True)
           if form == "8-K" and "2.02" in items}
    return cik, sorted(out, reverse=True)


def exhibit_url(cik: int, accession: str) -> str | None:
    """Returns the URL of a filing's EX-99.1 (else its first EX-99 document) from the filing's index page."""
    acc = accession.replace("-", "")
    page = _get(SEC_DOCS.format(cik, acc) + f"{accession}-index.htm")
    docs = []
    for row in page.split("<tr")[1:]:
        link = re.search(r'<a href="(/Archives/edgar/data/[^"]+\.html?)"', row)
        kind = re.search(r'<td scope="row">\s*(EX-99[.\d]*)\s*</td>\s*<td scope="row">\s*[\d,]*\s*</td>\s*$',
                         row.split("</tr>")[0])
        if link and kind:
            docs.append((kind.group(1) != "EX-99.1", "https://www.sec.gov" + link.group(1)))
    return min(docs)[1] if docs else None


def find_releases(ticker: str, quarter: str, day: date) -> tuple[str, str | None, datetime]:
    """Returns the release URL, the prior quarter's release URL (None when EDGAR has none) and the release's
    acceptance time for the call on `day`: the Item 2.02 8-K filed nearest `day`, from DAYS_BEFORE before to
    DAYS_AFTER after."""
    cik, fl = earnings_8ks(ticker, day - timedelta(days=PRIOR_DAYS[1] + DAYS_BEFORE))
    near = [f for f in fl if -DAYS_BEFORE <= (f[0].astimezone(ET).date() - day).days <= DAYS_AFTER]
    if not near:
        raise ResolveError(f"Could not find the earnings release for {ticker} {quarter}: SEC EDGAR has no earnings "
                           f"8-K filed near {day:%b %-d, %Y}")
    acc_at, acc = min(near, key=lambda f: abs((f[0].astimezone(ET).date() - day).days))
    url = exhibit_url(cik, acc)
    if not url:
        raise ResolveError(f"Could not find the earnings release for {ticker} {quarter}: its 8-K has no exhibit 99")
    prior = [f for f in fl if PRIOR_DAYS[0] <= (acc_at - f[0]).days <= PRIOR_DAYS[1]]
    return url, exhibit_url(cik, prior[0][1]) if prior else None, acc_at


def release_start(release_html: str, accepted: datetime, day: date) -> datetime | None:
    """Returns the call start stated in the release, moved onto the call's `day`, or None when it states none."""
    clock = call_time(html_to_text(release_html), accepted.astimezone(ET).date())
    if not clock:
        return None
    start = call_start(accepted, clock)[0]
    return start.replace(year=day.year, month=day.month, day=day.day)


def start_from_audio(audio_url: str, seconds: float, day: date | None = None) -> datetime | None:
    """Returns the call start implied by a Quartr file name, which carries its upload time in UTC: Quartr uploads a
    call 2 to 26 minutes after it ends, so the upload time less the recording's length, floored to the half hour,
    is the start of a call that began on the hour or half hour. None when the name has no upload time or the
    result falls off the call's `day`."""
    m = UPLOAD.search(audio_url)
    if not m:
        return None
    ended = datetime(*map(int, m.groups()), tzinfo=UTC).astimezone(ET) - timedelta(seconds=seconds)
    start = ended.replace(minute=ended.minute // SLOT_MIN * SLOT_MIN, second=0, microsecond=0)
    return start if day is None or start.date() == day else None


def resolve(sub: dict) -> dict:
    """Returns a copy of the submission with a blank audio_url, release_url, prior_url and call_start filled.
    `event_day` (ISO date) is added when the call's day is known, for `start_from_audio`. A call start that
    neither the release nor the audio gives stays blank, and the worker then fails the call with that message."""
    s = dict(sub)
    tk, q = s["ticker"], s["quarter"]
    day = datetime.fromisoformat(s["call_start"]).astimezone(ET).date() if s.get("call_start") else None
    if not s.get("audio_url") or not day:
        audio, sa_day = find_audio(tk, q) if not s.get("audio_url") or not s.get("release_url") else (None, None)
        if not s.get("audio_url"):
            if not audio:
                raise ResolveError(f"Could not find the call audio for {tk} {q}: the call is listed without audio")
            s["audio_url"] = audio
        day = day or sa_day
    if not day:
        raise ResolveError(f"Could not find the call date for {tk} {q}. Enter the call start under More details")
    s["event_day"] = day.isoformat()
    if not s.get("release_url") or not s.get("call_start"):
        try:
            url, prior, accepted = find_releases(tk, q, day)
        except ResolveError:
            if not s.get("release_url"):
                raise
            url, prior, accepted = None, None, None
        s["release_url"] = s.get("release_url") or url
        s["prior_url"] = s.get("prior_url") or prior
        if not s.get("call_start") and accepted and url:
            start = release_start(_get(url), accepted, day)
            s["call_start"] = start.isoformat() if start else None
    return s


def main(argv=None) -> int:
    """Prints what resolve finds for 1 ticker and quarter, or the error a submitter would see."""
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("ticker")
    ap.add_argument("quarter", help="like Q3-2026")
    a = ap.parse_args(argv)
    load_dotenv()
    try:
        s = resolve({"ticker": a.ticker.upper(), "quarter": a.quarter.upper()})
    except ResolveError as e:
        print(e, file=sys.stderr)
        return 1
    for k in ("event_day", "call_start", "audio_url", "release_url", "prior_url"):
        print(f"{k:12} {s.get(k) or '-'}")
    if not s.get("call_start"):
        print("call_start is read from the audio's upload time once the worker downloads it")
    return 0


if __name__ == "__main__":
    sys.exit(main())
