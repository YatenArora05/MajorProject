"""Document parser: extracts text page-by-page from PDF and DOCX files.

Supports:
  - Text-based PDFs via PyMuPDF (fitz)
  - Scanned PDFs via Tesseract OCR (gracefully skipped when not installed)
  - DOCX files via python-docx

Returns a list of ParsedPage objects, each carrying the page number and
plain text.  Page numbers are 1-based throughout the system.
"""
from __future__ import annotations

import logging
import os
from dataclasses import dataclass

logger = logging.getLogger(__name__)

# Minimum characters on a page before we fall back to OCR
_OCR_FALLBACK_THRESHOLD = 50


@dataclass
class ParsedPage:
    page_number: int   # 1-based
    text: str
    ocr_used: bool = False


def parse_document(stored_path: str, mime: str | None) -> list[ParsedPage]:
    """
    Parse a file on disk and return one ParsedPage per page.

    Args:
        stored_path: Absolute path to the stored file.
        mime:        MIME type hint (e.g. 'application/pdf', 'application/vnd.openxmlformats…').

    Returns:
        List of ParsedPage, guaranteed non-empty when file is readable.
    """
    lower = (stored_path or "").lower()
    if lower.endswith(".pdf") or mime == "application/pdf":
        return _parse_pdf(stored_path)
    if lower.endswith(".docx") or "wordprocessingml" in (mime or ""):
        return _parse_docx(stored_path)
    if lower.endswith(".doc"):
        # Fallback: treat as binary, return empty with a warning
        logger.warning("Legacy .doc format is not natively supported: %s", stored_path)
        return [ParsedPage(page_number=1, text="[Legacy .doc file — manual review required]")]
    # Unknown type: attempt PDF parser as last resort
    logger.warning("Unknown MIME type %r for %s — attempting PDF parse", mime, stored_path)
    return _parse_pdf(stored_path)


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------

def _parse_pdf(path: str) -> list[ParsedPage]:
    try:
        import fitz  # PyMuPDF
    except ImportError:
        logger.error("PyMuPDF is not installed. Run: pip install PyMuPDF")
        return [ParsedPage(page_number=1, text="[PyMuPDF not installed]")]

    pages: list[ParsedPage] = []
    try:
        doc = fitz.open(path)
    except Exception:
        logger.exception("Failed to open PDF: %s", path)
        return [ParsedPage(page_number=1, text="[Could not open PDF]")]

    for i, page in enumerate(doc, start=1):
        text = page.get_text("text")  # type: ignore[attr-defined]
        ocr_used = False

        if len(text.strip()) < _OCR_FALLBACK_THRESHOLD:
            ocr_text = _ocr_page(page)
            if ocr_text and len(ocr_text.strip()) > len(text.strip()):
                text = ocr_text
                ocr_used = True

        pages.append(ParsedPage(page_number=i, text=text.strip(), ocr_used=ocr_used))

    doc.close()
    return pages if pages else [ParsedPage(page_number=1, text="[Empty PDF]")]


def _ocr_page(page: object) -> str:
    """Render one PDF page to an image and run Tesseract on it."""
    try:
        import pytesseract
        from PIL import Image
        import io
    except ImportError:
        logger.debug("pytesseract or Pillow not installed; skipping OCR")
        return ""

    try:
        # Render at 2x resolution for better OCR accuracy
        mat = page.get_pixmap(matrix=page.fitz.Matrix(2, 2))  # type: ignore[attr-defined]
        img_bytes = mat.tobytes("png")
        img = Image.open(io.BytesIO(img_bytes))
        return pytesseract.image_to_string(img, lang="eng")
    except Exception:
        logger.debug("OCR failed for page", exc_info=True)
        return ""


# ---------------------------------------------------------------------------
# DOCX
# ---------------------------------------------------------------------------

def _parse_docx(path: str) -> list[ParsedPage]:
    try:
        from docx import Document as DocxDocument
    except ImportError:
        logger.error("python-docx is not installed. Run: pip install python-docx")
        return [ParsedPage(page_number=1, text="[python-docx not installed]")]

    try:
        doc = DocxDocument(path)
    except Exception:
        logger.exception("Failed to open DOCX: %s", path)
        return [ParsedPage(page_number=1, text="[Could not open DOCX]")]

    # DOCX has no native page boundary — split roughly every 50 paragraphs
    all_paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]

    # Also extract text from tables
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                if cell.text.strip():
                    all_paragraphs.append(cell.text.strip())

    if not all_paragraphs:
        return [ParsedPage(page_number=1, text="[Empty DOCX]")]

    chunk_size = 50
    pages: list[ParsedPage] = []
    for page_num, start in enumerate(range(0, len(all_paragraphs), chunk_size), start=1):
        chunk_text = "\n".join(all_paragraphs[start : start + chunk_size])
        pages.append(ParsedPage(page_number=page_num, text=chunk_text))

    return pages


__all__ = ["ParsedPage", "parse_document"]
