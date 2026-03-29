---
name: pdf-tools
description: Extract text, inspect metadata, and assess parser requirements for PDF files. Use when Codex needs to read a PDF, pull page text into another format, inspect document structure, or explain why a local environment cannot yet parse a PDF and what dependency or fallback is needed.
---

# PDF Tools

## Overview

Use the bundled script first when a local Python environment has `pypdf` available. Fall back to environment inspection and a concise explanation when the machine does not yet have a usable PDF parser.

## Quick Start

Run the extractor script for straightforward text and metadata tasks:

```bash
python3 scripts/extract_pdf.py /path/to/file.pdf
python3 scripts/extract_pdf.py /path/to/file.pdf --page 3
python3 scripts/extract_pdf.py /path/to/file.pdf --json
```

Use the JSON mode when another tool or script needs structured output.

## Workflow

1. Confirm the target PDF path.
2. Try `python3 scripts/extract_pdf.py ...`.
3. If the script reports a missing `pypdf` dependency, inspect the environment and decide whether to install `pypdf` or ask the user for another source format.
4. If extraction succeeds, summarize the relevant text instead of dumping the full document unless the user explicitly wants raw output.
5. If page text is empty or obviously image-only, explain that OCR is still required; this skill does not bundle OCR.

## Output Rules

- Prefer page-scoped extraction when the user only needs a section.
- Report parser limitations plainly.
- Distinguish text PDFs from scanned PDFs; do not imply OCR succeeded when it did not.
- When the environment is missing a parser, name the dependency directly: `pypdf`.
- Keep answers short and actionable.

## Limits

- This skill handles text extraction and metadata inspection.
- This skill does not perform OCR.
- This skill does not preserve tables or layout semantics beyond page text order.

## References

Read [references/tooling.md](references/tooling.md) when:

- the script fails because `pypdf` is missing
- the PDF appears scanned or image-only
- you need to explain which local tool to install and why

## Scripts

Use [scripts/extract_pdf.py](scripts/extract_pdf.py) for routine extraction. It supports:

- full-document text extraction
- single-page extraction
- metadata inspection
- JSON output for downstream processing
