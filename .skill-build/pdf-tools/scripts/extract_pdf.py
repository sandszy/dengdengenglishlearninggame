#!/usr/bin/env python3
"""Extract text and metadata from PDFs with pypdf."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

try:
    from pypdf import PdfReader
except ImportError:
    print(
        "Missing dependency: pypdf. Install it with `python3 -m pip install pypdf`.",
        file=sys.stderr,
    )
    sys.exit(2)


def clean_metadata(raw_metadata):
    metadata = {}
    for key, value in (raw_metadata or {}).items():
        clean_key = str(key).lstrip("/")
        metadata[clean_key] = str(value)
    return metadata


def extract_pages(reader: PdfReader, page_number: int | None):
    if page_number is None:
        pages = enumerate(reader.pages, start=1)
    else:
        if page_number < 1 or page_number > len(reader.pages):
            raise ValueError(
                f"Page {page_number} is out of range for a {len(reader.pages)}-page PDF."
            )
        pages = [(page_number, reader.pages[page_number - 1])]

    results = []
    for number, page in pages:
        text = page.extract_text() or ""
        results.append({"page": number, "text": text.strip()})
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", help="Path to the PDF file")
    parser.add_argument("--page", type=int, help="1-based page number to extract")
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit structured JSON with metadata and per-page text",
    )
    args = parser.parse_args()

    pdf_path = Path(args.pdf).expanduser()
    if not pdf_path.exists():
        print(f"File not found: {pdf_path}", file=sys.stderr)
        sys.exit(1)

    reader = PdfReader(str(pdf_path))
    pages = extract_pages(reader, args.page)
    payload = {
        "path": str(pdf_path),
        "page_count": len(reader.pages),
        "metadata": clean_metadata(reader.metadata),
        "pages": pages,
    }

    if args.json:
        json.dump(payload, sys.stdout, ensure_ascii=False, indent=2)
        sys.stdout.write("\n")
        return

    print(f"Path: {payload['path']}")
    print(f"Pages: {payload['page_count']}")
    if payload["metadata"]:
        print("Metadata:")
        for key, value in payload["metadata"].items():
            print(f"- {key}: {value}")

    print("Text:")
    for page in payload["pages"]:
        print(f"\n--- Page {page['page']} ---")
        print(page["text"])


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
