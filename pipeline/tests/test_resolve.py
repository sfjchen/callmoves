"""Tests for resolve.py on pages recorded from stockanalysis.com and SEC EDGAR for Bank of America's Q3 2026 call
(tests/resolve_fixtures), so they need no network."""
from datetime import date
from pathlib import Path

import pytest

from callmoves import resolve, worker
from callmoves.resolve import ResolveError

FIX = Path(__file__).parent / "resolve_fixtures"
EDGAR = "https://www.sec.gov/Archives/edgar/data/70858/"
PAGES = {
    "https://stockanalysis.com/stocks/bac/transcripts/": "sa_bac.html",
    resolve.SEC_TICKERS: "company_tickers.json",
    "https://data.sec.gov/submissions/CIK0000070858.json": "bac_submissions.json",
    EDGAR + "000007085826000481/0000070858-26-000481-index.htm": "0000070858-26-000481-index.htm",
    EDGAR + "000007085826000353/0000070858-26-000353-index.htm": "0000070858-26-000353-index.htm",
    EDGAR + "000007085826000481/bac09302026ex991.htm": "bac_release.htm",
}


@pytest.fixture
def pages(monkeypatch):
    """Serves the recorded pages in place of the network and fails on any other URL."""
    def get(url: str) -> str:
        if url not in PAGES:
            pytest.fail(f"unexpected fetch {url}")
        return (FIX / PAGES[url]).read_text()
    monkeypatch.setattr(resolve, "_get", get)


def test_a_ticker_and_quarter_resolve_to_the_audio_both_releases_and_the_stated_start(pages):
    s = resolve.resolve({"ticker": "BAC", "quarter": "Q3-2026"})
    assert s["audio_url"].startswith("https://files.quartr.com/audio-files/058d825a3b46a79d3407546f66b6d2aa-2026-10-14")
    assert s["release_url"] == EDGAR + "000007085826000481/bac09302026ex991.htm"
    assert s["prior_url"] == EDGAR + "000007085826000353/bac06302026ex991.htm"
    assert s["call_start"] == "2026-10-14T08:30:00-04:00"
    assert s["event_day"] == "2026-10-14"


def test_given_fields_are_kept_and_only_the_blanks_are_looked_up(pages):
    s = resolve.resolve({"ticker": "BAC", "quarter": "Q3-2026", "audio_url": "https://example.com/a.mp3",
                         "call_start": "2026-10-14T08:31:00-04:00"})
    assert s["audio_url"] == "https://example.com/a.mp3" and s["call_start"] == "2026-10-14T08:31:00-04:00"
    assert s["release_url"].endswith("bac09302026ex991.htm")


def test_a_quarter_with_no_listed_call_fails_with_a_message_for_the_submitter(pages):
    with pytest.raises(ResolveError, match="^Could not find the call audio for BAC Q1-2027"):
        resolve.resolve({"ticker": "BAC", "quarter": "Q1-2027"})


def test_a_call_with_no_earnings_8k_near_its_day_fails_on_the_release(pages):
    with pytest.raises(ResolveError, match="^Could not find the earnings release for BAC Q3-2026: .* Dec 9, 2026"):
        resolve.find_releases("BAC", "Q3-2026", date(2026, 12, 9))


def test_a_company_that_files_no_8k_fails_on_the_release(pages):
    with pytest.raises(ResolveError, match="files no reports with the SEC"):
        resolve.earnings_8ks("TSM", date(2026, 1, 1))


def test_the_start_is_read_off_the_quartr_upload_time_less_the_recording():
    url = "https://files.quartr.com/audio-files/058d-2026-10-14-14-01-38.mpeg?ref=U0E="
    # uploaded 10:01:38 ET after an 83-minute recording: ended 8:38, so the call began at 8:30
    assert resolve.start_from_audio(url, 83 * 60).isoformat() == "2026-10-14T08:30:00-04:00"
    assert resolve.start_from_audio(url, 83 * 60, date(2026, 10, 15)) is None
    assert resolve.start_from_audio("https://example.com/call.mp3", 60) is None


def test_the_worker_stores_a_resolver_message_without_the_error_type(monkeypatch):
    saved = {}

    class Table:
        def update(self, row): saved.update(row); return self
        def eq(self, *_): return self
        def execute(self): return None

    class Rpc:
        def execute(self): return type("R", (), {"data": [{"id": "1", "ticker": "X", "quarter": "Q1-2026"}]})()

    class DB:
        def rpc(self, _): return Rpc()
        def table(self, _): return Table()

    monkeypatch.setattr(worker, "db_client", lambda: DB())
    monkeypatch.setattr(worker, "process", lambda *_: (_ for _ in ()).throw(ResolveError("Could not find it")))
    monkeypatch.setattr(worker, "load_dotenv", lambda: None)
    monkeypatch.setattr(worker.sys, "argv", ["worker"])
    assert worker.main() == 1
    assert saved["status"] == "failed" and saved["error"] == "Could not find it"
