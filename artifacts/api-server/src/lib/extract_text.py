"""
Text extraction pipeline for QuestionIQ.

Usage:
    python extract_text.py <file_path>

Outputs a JSON object to stdout:
{
  "text": "<cleaned raw text>",
  "page_count": <int>,
  "source": "pdf" | "ocr" | "unknown",
  "error": null | "<message>"
}
"""

import sys
import json
import re
import os
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s %(message)s",
    stream=sys.stderr,
)
log = logging.getLogger("extract_text")


# ---------------------------------------------------------------------------
# Cleaning helpers
# ---------------------------------------------------------------------------

# Lines / patterns to strip from exam papers (boilerplate, headers, footers)
_BOILERPLATE_PATTERNS = [
    # University paper codes  e.g. BPLCK205B, BPLCKB205
    re.compile(r"^BPLCK\w*", re.I),
    # Degree exam declaration
    re.compile(r"(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth)\s+Semester", re.I),
    re.compile(r"Degree\s+Examination", re.I),
    re.compile(r"B\.\s*E\.?/B\.\s*Tech", re.I),
    # Time / marks / notes
    re.compile(r"^Time\s*:", re.I),
    re.compile(r"Max\.?\s*Marks", re.I),
    re.compile(r"Note\s*:.*answer\s+any", re.I),
    re.compile(r"Answer\s+any\s+(FIVE|FOUR|THREE|ALL)", re.I),
    re.compile(r"^M\s+L\s+C\b", re.I),          # column header row
    re.compile(r"M\s*:\s*Marks,?\s*L\s*:", re.I),
    # Page number lines e.g. "1 of 2", "* 2of2 *"
    re.compile(r"^\*?\s*\d+\s*of\s*\d+\s*\*?$"),
    # Module section headers (keep only for line-break purposes, strip the line itself)
    re.compile(r"^Module\s*[-–]\s*\d+", re.I),
    # VTU / university name lines
    re.compile(r"Visvesvaraya|Karnataka|University|College", re.I),
    # Subject title lines (common pattern: all caps or title-case with no verb)
    # Skip — too risky to strip
]

# Lines where >60% of characters are non-alphanumeric are considered garbage
_MIN_ALPHA_RATIO = 0.35


def _is_boilerplate(line: str) -> bool:
    """Return True if the line is exam boilerplate that should be removed."""
    stripped = line.strip()
    if not stripped:
        return False
    for pat in _BOILERPLATE_PATTERNS:
        if pat.search(stripped):
            return True
    return False


def _is_noise_line(line: str) -> bool:
    """Return True if the line is mostly OCR garbage (symbols, special chars)."""
    stripped = line.strip()
    if not stripped or len(stripped) < 4:
        return True
    alpha_num = sum(1 for c in stripped if c.isalnum())
    if len(stripped) > 8 and alpha_num / len(stripped) < _MIN_ALPHA_RATIO:
        return True
    return False


def _insert_question_breaks(text: str) -> str:
    """
    Insert explicit newlines before question markers so that the TypeScript
    parser can detect each question even when the PDF runs them together on
    one line or with minimal whitespace.

    Patterns handled:
      Q.1 a.  /  Q1.  /  Q.2 b)  /  Q 3 a.
      OR Q.X  (alternate question)
    """
    # Ensure "OR Q.N" gets its own line
    text = re.sub(
        r"(?<=[.!?])\s+OR\s+(Q\.?\s*\d+)",
        r"\nOR \1",
        text,
        flags=re.I,
    )
    # Ensure "Q.N" / "Q N" / "QN" starts on its own line when preceded by text
    text = re.sub(
        r"(?<=[a-z.!?,])\s+(Q\.?\s*\d+\s*[a-z]?\.?\s+(?=[A-Z]))",
        r"\n\1",
        text,
        flags=re.I,
    )
    return text


def clean_text(raw: str) -> str:
    """Remove noise, normalize spacing, and return clean text."""
    # Collapse carriage returns
    text = raw.replace("\r\n", "\n").replace("\r", "\n")

    # Strip non-printable control characters except newlines and tabs
    text = re.sub(r"[^\x09\x0A\x20-\x7E\u00A0-\uFFFF]", " ", text)

    # Remove repeated punctuation/symbol runs (e.g. ".....", "-----", "=====")
    text = re.sub(r"([!\"#$%&'()*+,\-./:;<=>?@\[\\\]^_`{|}~])\1{3,}", r"\1", text)

    # Condense multiple blank lines into one
    text = re.sub(r"\n{3,}", "\n\n", text)

    # Process line-by-line: remove boilerplate and noise lines
    clean_lines = []
    for line in text.split("\n"):
        normalized = re.sub(r"[ \t]+", " ", line).strip()
        if _is_boilerplate(normalized):
            # Replace with blank line so parser sees a break
            clean_lines.append("")
            continue
        if _is_noise_line(normalized):
            continue
        clean_lines.append(normalized)

    text = "\n".join(clean_lines)

    # Insert question-boundary newlines so the TS parser can detect questions
    text = _insert_question_breaks(text)

    # Final collapse of extra blank lines
    text = re.sub(r"\n{3,}", "\n\n", text)

    return text.strip()


# ---------------------------------------------------------------------------
# PDF extraction
# ---------------------------------------------------------------------------

def extract_from_pdf(file_path: str) -> dict:
    try:
        import pdfplumber
    except ImportError:
        log.error("pdfplumber is not installed")
        return {"text": "", "page_count": 0, "source": "pdf", "error": "pdfplumber not installed"}

    pages_text = []
    page_count = 0

    try:
        with pdfplumber.open(file_path) as pdf:
            page_count = len(pdf.pages)
            log.info(f"PDF has {page_count} page(s)")
            for i, page in enumerate(pdf.pages):
                raw = page.extract_text(x_tolerance=3, y_tolerance=3) or ""
                if raw.strip():
                    pages_text.append(f"[Page {i + 1}]\n{raw}")
                    log.info(f"  Page {i + 1}: extracted {len(raw)} chars")
                else:
                    log.warning(f"  Page {i + 1}: no text found (may need OCR)")
    except Exception as exc:
        log.error(f"pdfplumber error: {exc}")
        return {"text": "", "page_count": page_count, "source": "pdf", "error": str(exc)}

    combined = "\n\n".join(pages_text)
    return {
        "text": clean_text(combined),
        "page_count": page_count,
        "source": "pdf",
        "error": None,
    }


# ---------------------------------------------------------------------------
# Image / OCR extraction
# ---------------------------------------------------------------------------

def extract_from_image(file_path: str) -> dict:
    try:
        import pytesseract
        from PIL import Image, ImageFilter, ImageEnhance
    except ImportError as exc:
        log.error(f"OCR dependency missing: {exc}")
        return {"text": "", "page_count": 1, "source": "ocr", "error": str(exc)}

    try:
        image = Image.open(file_path)

        # Convert to greyscale and enhance contrast for better OCR accuracy
        image = image.convert("L")
        image = ImageEnhance.Contrast(image).enhance(2.0)
        image = image.filter(ImageFilter.SHARPEN)

        log.info(f"Running Tesseract OCR on {os.path.basename(file_path)} ({image.size})")

        # Use page segmentation mode 6 (uniform block of text) as default
        custom_config = r"--oem 3 --psm 6"
        raw = pytesseract.image_to_string(image, config=custom_config)

        log.info(f"OCR produced {len(raw)} chars")
        return {
            "text": clean_text(raw),
            "page_count": 1,
            "source": "ocr",
            "error": None,
        }
    except Exception as exc:
        log.error(f"pytesseract error: {exc}")
        return {"text": "", "page_count": 1, "source": "ocr", "error": str(exc)}


# ---------------------------------------------------------------------------
# Multi-page image (TIFF) extraction
# ---------------------------------------------------------------------------

def extract_from_multipage_image(file_path: str) -> dict:
    try:
        import pytesseract
        from PIL import Image, ImageFilter, ImageEnhance
    except ImportError as exc:
        return {"text": "", "page_count": 1, "source": "ocr", "error": str(exc)}

    try:
        image = Image.open(file_path)
        pages_text = []
        page_count = 0

        while True:
            frame = image.copy().convert("L")
            frame = ImageEnhance.Contrast(frame).enhance(2.0)
            frame = frame.filter(ImageFilter.SHARPEN)

            raw = pytesseract.image_to_string(frame, config=r"--oem 3 --psm 6")
            page_count += 1
            if raw.strip():
                pages_text.append(f"[Page {page_count}]\n{raw}")
                log.info(f"  Frame {page_count}: {len(raw)} chars")

            try:
                image.seek(image.tell() + 1)
            except EOFError:
                break

        combined = "\n\n".join(pages_text)
        return {
            "text": clean_text(combined),
            "page_count": page_count,
            "source": "ocr",
            "error": None,
        }
    except Exception as exc:
        log.error(f"Multi-page image error: {exc}")
        return {"text": "", "page_count": 1, "source": "ocr", "error": str(exc)}


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
TIFF_EXTENSIONS = {".tif", ".tiff"}


def extract_text(file_path: str) -> dict:
    """
    Extract and clean text from a PDF or image file.
    """
    if not os.path.isfile(file_path):
        msg = f"File not found: {file_path}"
        log.error(msg)
        return {"text": "", "page_count": 0, "source": "unknown", "error": msg}

    ext = os.path.splitext(file_path)[1].lower()
    log.info(f"Extracting text from {os.path.basename(file_path)} (ext={ext})")

    if ext == ".pdf":
        result = extract_from_pdf(file_path)
        # Fallback: if pdfplumber found no text, try rasterising pages via OCR
        if not result["text"] and result["error"] is None:
            log.warning("PDF has no selectable text — attempting OCR fallback")
            result = _pdf_ocr_fallback(file_path)
        return result

    if ext in TIFF_EXTENSIONS:
        return extract_from_multipage_image(file_path)

    if ext in IMAGE_EXTENSIONS:
        return extract_from_image(file_path)

    # Attempt plain-text read for unknown types
    log.warning(f"Unknown extension '{ext}', trying plain-text read")
    try:
        with open(file_path, "r", encoding="utf-8", errors="replace") as fh:
            raw = fh.read()
        return {"text": clean_text(raw), "page_count": 1, "source": "unknown", "error": None}
    except Exception as exc:
        return {"text": "", "page_count": 0, "source": "unknown", "error": str(exc)}


def _pdf_ocr_fallback(file_path: str) -> dict:
    """Convert each page of a PDF to an image and run OCR on it."""
    try:
        import pdfplumber
        from PIL import Image
        import pytesseract

        with pdfplumber.open(file_path) as pdf:
            page_count = len(pdf.pages)
            texts = []
            for i, page in enumerate(pdf.pages):
                img = page.to_image(resolution=200).original
                raw = pytesseract.image_to_string(img, config=r"--oem 3 --psm 6")
                if raw.strip():
                    texts.append(f"[Page {i + 1}]\n{raw}")
                    log.info(f"  OCR fallback page {i + 1}: {len(raw)} chars")

        return {
            "text": clean_text("\n\n".join(texts)),
            "page_count": page_count,
            "source": "ocr",
            "error": None,
        }
    except Exception as exc:
        log.error(f"PDF OCR fallback error: {exc}")
        return {"text": "", "page_count": 0, "source": "ocr", "error": str(exc)}


# ---------------------------------------------------------------------------
# CLI entry point (called by Node.js via subprocess)
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"text": "", "page_count": 0, "source": "unknown", "error": "No file path provided"}))
        sys.exit(1)

    file_path = sys.argv[1]
    result = extract_text(file_path)
    print(json.dumps(result, ensure_ascii=False))
