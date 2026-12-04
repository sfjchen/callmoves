"""Reference documents: the earnings release (and optionally the prior quarter's) as plain text, from a PDF, an HTML
file or a text file."""
from __future__ import annotations

import html
import re
from pathlib import Path


def html_to_text(raw: str) -> str:
    """Flattens an HTML earnings release to plain text with the stdlib: block tags become line breaks, every other
    tag a space, so a table cell `$` next to `21,870` reads `$ 21,870`, which novelty already matches."""
    text = re.sub(r"<!--.*?-->", " ", raw, flags=re.DOTALL)
    text = re.sub(r"<(script|style|head)\b.*?</\1\s*>", " ", text, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r"<br\s*/?>|</(p|div|h[1-6]|li|tr|table|blockquote)\s*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text).replace("\xa0", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def is_pdf(path: Path) -> bool:
    """Returns whether the file starts with the PDF magic bytes, whatever its suffix says: a host may serve a PDF as
    application/octet-stream."""
    with path.open("rb") as f:
        return f.read(5) == b"%PDF-"


def load_doc(path: Path) -> str:
    """Reads a PDF, HTML or plain-text document as text, by suffix or, for a PDF under another suffix, by its magic
    bytes. NUL characters are dropped: some PDFs extract
    with them (W's prior transcript had 470), and Postgres text rejects them when a quote copied from the document
    is published."""
    suffix = ".pdf" if is_pdf(path) else path.suffix.lower()
    if suffix == ".pdf":
        from pypdf import PdfReader

        text = "\n".join((page.extract_text() or "") for page in PdfReader(str(path)).pages)
        text = re.sub(r"[ \t]+", " ", text)
        text = re.sub(r"\n{3,}", "\n\n", text).strip()   # blank runs collapsed
    elif suffix in (".html", ".htm"):
        text = html_to_text(path.read_text(errors="replace"))
    else:
        text = path.read_text()
    return text.replace("\x00", "")
