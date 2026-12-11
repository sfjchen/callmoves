"""Pulls structured claims out of management's statements.

Uses Claude (structured output) when llm.backend() is set, otherwise a rule-based extractor,
so the pipeline and tests run offline. Both return the same Claim shape.
"""
from __future__ import annotations

import re
from datetime import timedelta
from typing import Literal

from pydantic import BaseModel

from . import llm
from .models import Claim, Segment

MANAGEMENT = re.compile(r"\b(ceo|cfo|coo|president|chief|founder|management)\b", re.IGNORECASE)
NUMBER = re.compile(
        r"(\$\s?\d[\d,.]*\s*(?:billion|million|thousand|bn|mn|[bmk](?![a-z]))?|\d[\d,.]*\s?%|"
        r"\b\d[\d,.]*\s*(?:basis points|bps|million|billion|customers|percent)\b)", re.IGNORECASE)
GUIDANCE = re.compile(
        r"\b(expect|expects|expecting|guidance|guide|outlook|raise|raising|raised|lower|lowering|forecast|anticipate|"
        r"target|for the full year|for fiscal|next quarter|fourth quarter|q4)\b", re.IGNORECASE)
METRIC_WORDS = ["revenue", "gross margin", "operating margin", "margin", "free cash flow", "cash flow", "net retention",
                "retention", "customers", "bookings", "arr", "eps", "earnings per share", "operating income",
                "headcount", "buyback", "guidance", "churn", "pipeline", "backlog", "pricing"]
PERIOD = re.compile(
        r"\b(Q[1-4]|fiscal (?:year )?20\d\d|FY ?20\d\d|full[- ]year|next quarter|fourth quarter|third quarter|"
        r"this quarter|20\d\d)\b", re.IGNORECASE)


def _claim_ts(seg: Segment, quote: str):
    """Wall-clock time of the sentence itself: turn time plus the offset of the ASR part that holds it."""
    if seg.ts is None:
        return None
    return seg.ts + timedelta(milliseconds=seg.time_of(quote) - seg.t0_ms)


def is_management(speaker: str) -> bool:
    """Returns whether the speaker label names a company officer."""
    return bool(MANAGEMENT.search(speaker))


def split_sentences(text: str) -> list[str]:
    """Splits text into stripped sentences at ., ! or ? followed by whitespace."""
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]


def extract_claims_rules(segments: list[Segment]) -> list[Claim]:
    """Extracts claims from management sentences that carry a number or guidance wording, with no API call. Rules
    cannot read tone, so every claim is neutral."""
    claims: list[Claim] = []
    for seg in segments:
        if not is_management(seg.speaker):
            continue
        for sent in split_sentences(seg.text):
            num = NUMBER.search(sent)
            guid = GUIDANCE.search(sent)
            if not num and not guid:
                continue
            low = sent.lower()
            metric = next((m for m in METRIC_WORDS if m in low), None)
            if metric is None and not num:
                continue
            if not num and len(sent.split()) < 8:   # "Now to guidance." is a transition, not a claim
                continue
            if guid:
                kind = "guidance"
            elif num:
                kind = "result"
            else:
                kind = "qualitative"
            per = PERIOD.search(sent)
            claims.append(Claim(
                claim_id=len(claims), seg_id=seg.seg_id, speaker=seg.speaker, quote=sent,
                metric=metric or "number", value=num.group(0).strip() if num else None,
                period=per.group(0) if per else None, kind=kind, tone="neutral", ts=_claim_ts(seg, sent),
            ))
    return claims


class _ClaimLLM(BaseModel):
    seg_id: int
    quote: str
    metric: str
    value: str | None = None
    period: str | None = None
    kind: Literal["guidance", "result", "qualitative"]
    tone: Literal["positive", "negative", "neutral"]


class _ClaimsLLM(BaseModel):
    claims: list[_ClaimLLM]


CHUNK_CHARS = 6000
TONE_BATCH = 40
TONE_RULE = (
    "what the statement implies for the company's value as an investor would read it: positive (better results, "
    "raised outlook, strong demand), negative (weaker results, lowered outlook, risks, cautions and hedges such as "
    "'there may be bumps ahead') or neutral (no lean either way, e.g. a fact restated without a direction)."
)

_SYSTEM = (
    "You extract financial claims from earnings-call speaker turns. A claim is one sentence that states a number, "
    "a change in guidance, or a material statement about the business (demand, pricing, margins, capital return, "
    "risk). Skip pleasantries, transitions and analysts' questions. For each claim return the seg_id of the turn it "
    "came from and `quote`, the sentence copied verbatim from that turn. kind is guidance, result or qualitative. "
    + "tone is " + TONE_RULE
)


def extract_claims(segments: list[Segment]) -> tuple[list[Claim], bool]:
    """Returns (claims, llm_used). With a Claude backend, Claude extracts the claims, 1 call per chunk of management
    turns, and a claim whose quote is not verbatim in its turn is dropped. Falls back to the rules if the API call
    fails (no credits, network)."""
    if llm.backend():
        try:
            by_id = {s.seg_id: s for s in segments}
            chunks: list[list[Segment]] = []
            size = 0
            for seg in (s for s in segments if is_management(s.speaker)):
                if not chunks or size + len(seg.text) > CHUNK_CHARS:
                    chunks.append([])
                    size = 0
                chunks[-1].append(seg)
                size += len(seg.text)
            claims: list[Claim] = []
            for chunk in chunks:
                body = "\n\n".join(f"[seg_id {s.seg_id}] {s.speaker}: {s.text}" for s in chunk)
                for c in llm.parse(_SYSTEM, body, _ClaimsLLM).claims:
                    seg = by_id.get(c.seg_id)
                    if seg is None or c.quote.strip() not in seg.text:   # quote must exist verbatim or it is dropped
                        continue
                    claims.append(Claim(claim_id=len(claims), seg_id=seg.seg_id, speaker=seg.speaker,
                                        quote=c.quote.strip(), metric=c.metric, value=c.value, period=c.period,
                                        kind=c.kind, tone=c.tone, ts=_claim_ts(seg, c.quote)))
            return claims, True
        except Exception as e:
            if llm.strict():   # an owner-added call publishes Claude's claims or nothing
                raise
            print(f"claude extraction failed, using rules: {str(e)[:160]}")
    return extract_claims_rules(segments), False


class ToneLabel(BaseModel):
    claim_id: int
    tone: Literal["positive", "negative", "neutral"]


class _TonesLLM(BaseModel):
    tones: list[ToneLabel]


TONE_SYSTEM = (
    "You label the tone of claims from an earnings call. For each numbered claim return its claim_id and tone, "
    + TONE_RULE + " Judge the sentence alone. You are not told how the stock moved."
)


def judge_tone(claims: list[Claim]) -> list[ToneLabel]:
    """Returns a tone label for every claim that has none (claims extracted before the schema carried tone), from
    Claude in batches of TONE_BATCH. Claude sees only the quote and its metric, never a price, so the label cannot
    lean on the move it is later compared with. A claim Claude skips stays untoned."""
    todo = [c for c in claims if c.tone is None]
    out: list[ToneLabel] = []
    for i in range(0, len(todo), TONE_BATCH):
        batch = todo[i:i + TONE_BATCH]
        ids = {c.claim_id for c in batch}
        body = "\n".join(f"[claim_id {c.claim_id}] ({c.metric}) {c.quote}" for c in batch)
        out += [t for t in llm.parse(TONE_SYSTEM, body, _TonesLLM, max_tokens=4000).tones if t.claim_id in ids]
    return out
