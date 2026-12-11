"""Worker for calls submitted on the website: claims the oldest queued row of callmoves_submissions, downloads its
audio and documents, runs ingest (transcription, bars, audio upload) and the pipeline, publishes the result to
callmoves_calls and marks the row done or failed. Runs on GitHub Actions (.github/workflows/worker.yml), 1 call
per run, or locally:

    python -m callmoves.worker            # needs SUPABASE_URL and SUPABASE_SERVICE_KEY, the other keys optional
    CALLMOVES_LLM=auto python -m callmoves.worker --batch calls.json   # owner-added calls, no queue, credits then plan

A batch file is a JSON array of rows shaped like callmoves_submissions (ticker, quarter, company, etf, call_start,
audio_url, release_url, prior_url). Only ticker, quarter and etf are needed: `resolve` finds the
rest. Batch calls skip the queue, so the GitHub worker never claims them, and land in
data/<ticker>_<quarter> under CALLMOVES_WORK like the committed calls.
"""
from __future__ import annotations

import argparse
import ipaddress
import json
import os
import socket
import subprocess
import sys
from datetime import UTC, date, datetime
from pathlib import Path

import httpx
from dotenv import load_dotenv

from . import ingest
from .docs import is_pdf, load_doc
from .market import ET
from .publish import db_client, publish
from .resolve import ResolveError, resolve, start_from_audio
from .run import run

TABLE = "callmoves_submissions"
MAX_AUDIO_MB = 400            # a 2-hour call at 128 kbps is about 115 MB
MAX_DOC_MB = 30
MIN_RELEASE_CHARS = 500       # a shorter extraction is an image-only PDF or a script-rendered page, not a release
DOC_SUFFIX = {"application/pdf": ".pdf", "text/html": ".html", "text/plain": ".txt"}
MAX_REDIRECTS = 5
UA = "CallMoves worker (github.com/sfjchen/callmoves)"


def public_https(url: httpx.URL) -> httpx.URL:
    """Returns url when it is https and every address its host resolves to is public, else raises. Submitted links
    are untrusted, and the runner holds the job's secrets, so neither a link nor a redirect may reach a private,
    loopback or link-local address such as the cloud metadata service."""
    if url.scheme != "https" or not url.host:
        raise ValueError(f"{url} is not an https URL")
    for *_, addr in socket.getaddrinfo(url.host, url.port or 443, proto=socket.IPPROTO_TCP):
        if not ipaddress.ip_address(addr[0]).is_global:
            raise ValueError(f"{url.host} resolves to a non-public address")
    return url


def download(url: str, dst: Path, max_mb: int) -> Path:
    """Streams url to dst with a size cap and returns the path. Redirects are followed by hand, at most
    MAX_REDIRECTS, so each hop gets the public_https check. A document's suffix comes from its content type, since
    docs.load_doc picks the parser by suffix and IR links often have none. SEC EDGAR refuses requests without a
    contact User-Agent, so sec.gov gets SEC_USER_AGENT. A file that starts with %PDF- is saved as .pdf whatever its
    content type, since hosts serve PDFs as application/octet-stream."""
    target = public_https(httpx.URL(url))
    with httpx.Client(timeout=120) as client:
        for _ in range(MAX_REDIRECTS + 1):
            sec = target.host.endswith("sec.gov") and os.environ.get("SEC_USER_AGENT")
            r = client.send(client.build_request("GET", target, headers={"User-Agent": sec or UA}), stream=True)
            if not r.is_redirect:
                break
            r.close()
            target = public_https(target.join(r.headers["location"]))
        else:
            raise ValueError(f"{url} redirects more than {MAX_REDIRECTS} times")
        try:
            r.raise_for_status()
            ctype = r.headers.get("content-type", "").split(";")[0].strip()
            if ctype in DOC_SUFFIX:
                dst = dst.with_suffix(DOC_SUFFIX[ctype])
            size = 0
            with dst.open("wb") as f:
                for chunk in r.iter_bytes(1 << 20):
                    size += len(chunk)
                    if size > max_mb << 20:
                        raise ValueError(f"{url} is over {max_mb} MB")
                    f.write(chunk)
        finally:
            r.close()
    if is_pdf(dst) and dst.suffix != ".pdf":
        dst = dst.replace(dst.with_suffix(".pdf"))
    return dst


def process(sub: dict, root: Path) -> str:
    """Fills the submission's blank links and call start (`resolve`), builds the call folder, runs the pipeline,
    publishes it and returns the call id. A call start that only the audio gives is read off the Quartr file's
    upload time and the recording's length, measured with ffprobe."""
    sub = resolve(sub)
    call_id = f"{sub['ticker']}_{sub['quarter']}"
    folder = call_id.lower().replace("-", "_")   # the committed calls' folder style, e.g. wfc_q3_2026
    raw, out = root / "raw" / folder, root / "data" / folder
    raw.mkdir(parents=True, exist_ok=True)
    release = download(sub["release_url"], raw / "release.html", MAX_DOC_MB)   # documents first: they fail fast
    if len(load_doc(release).strip()) < MIN_RELEASE_CHARS:
        raise ValueError("the earnings release has no readable text (scanned PDF or page that needs JavaScript), "
                         "so every claim would look new")
    prior = download(sub["prior_url"], raw / "prior.html", MAX_DOC_MB) if sub.get("prior_url") else None
    audio = download(sub["audio_url"], raw / "call.audio", MAX_AUDIO_MB)
    if not sub.get("call_start"):
        secs = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                     str(audio)], capture_output=True, text=True, check=True).stdout)
        start = start_from_audio(sub["audio_url"], secs, date.fromisoformat(sub["event_day"]))
        if not start:
            raise ResolveError(f"Could not find the call start for {sub['ticker']} {sub['quarter']}: the release "
                               "states no call time. Enter it under More details")
        sub["call_start"] = start.isoformat()
    args = ["--ticker", sub["ticker"], "--quarter", sub["quarter"], "--etf", sub["etf"],
            "--call-start", datetime.fromisoformat(sub["call_start"]).astimezone(ET).isoformat(), "--audio", str(audio),
            "--release", str(release), "--upload", "--out", str(out)]
    if sub.get("company"):
        args += ["--company", sub["company"]]
    if prior:
        args += ["--prior", str(prior)]
    ingest.main(args)
    return publish(run(out))


def main() -> int:
    """Processes at most 1 queued submission, or every call in --batch. Exits 0 when the queue is empty or every
    call is done, 1 when one failed."""
    ap = argparse.ArgumentParser()
    ap.add_argument("--batch", type=Path, help="JSON array of calls to process locally, skipping the queue")
    args = ap.parse_args()
    load_dotenv()
    root = Path(os.environ.get("CALLMOVES_WORK", "work"))
    if args.batch:
        failed = 0
        for sub in json.loads(args.batch.read_text()):
            try:
                print(f"done {process(sub, root)}", flush=True)
            except Exception as e:  # noqa: BLE001 - 1 bad source must not stop the batch
                failed += 1
                print(f"failed {sub['ticker']} {sub['quarter']}: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
        return int(failed > 0)
    db = db_client()
    rows = db.rpc("callmoves_claim_submission").execute().data
    if not rows:
        print("queue empty")
        return 0
    sub = rows[0]
    print(f"processing {sub['ticker']} {sub['quarter']} ({sub['id']})", flush=True)
    try:
        call_id = process(sub, root)
    except Exception as e:  # noqa: BLE001 - any failure is recorded on the row, the submitter sees it on /submit
        print(f"failed: {e}", file=sys.stderr)
        # a resolver message is written for the submitter, any other error keeps its type for the owner
        msg = str(e) if isinstance(e, ResolveError) else f"{type(e).__name__}: {e}"
        try:
            db.table(TABLE).update({"finished_at": datetime.now(UTC).isoformat(), "status": "failed",
                                    "error": msg[:300]}).eq("id", sub["id"]).execute()
        except Exception as e2:  # noqa: BLE001 - the stale-row sweep in callmoves_claim_submission retires the row
            print(f"could not record the failure: {type(e2).__name__}: {e2}"[:300], file=sys.stderr)
        return 1
    db.table(TABLE).update({"finished_at": datetime.now(UTC).isoformat(), "status": "done", "call_id": call_id,
                            "error": None}).eq("id", sub["id"]).execute()
    print(f"done {call_id}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
