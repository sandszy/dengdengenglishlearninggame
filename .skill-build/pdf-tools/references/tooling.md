# PDF Tooling Notes

## Choose the path

- Use `scripts/extract_pdf.py` first for text PDFs.
- If it fails with `Missing dependency: pypdf`, install `pypdf` if the user wants local parsing.
- If the extracted text is blank, treat the file as likely scanned and explain that OCR is required.

## What this skill is good at

- Reading plain text PDFs
- Pulling page-scoped excerpts
- Returning structured metadata and text for downstream processing

## What this skill does not solve

- OCR for scanned image PDFs
- Faithful table reconstruction
- Layout-preserving export

## Minimal install guidance

Use:

```bash
python3 -m pip install pypdf
```

If network or sandbox restrictions block installation, explain that limitation and ask whether to proceed with an approved install or use another source format.
