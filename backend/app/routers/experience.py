"""Experience-only review of bidder PDFs grouped in an uploaded ZIP archive."""
from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from app.config import get_settings
from app.services.llm.factory import create_llm_provider
from app.services.extraction.experience import MAX_ARCHIVE_BYTES, iter_experience_results, open_bid_archive

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/experience", tags=["experience"])


def _sse(event: str, payload: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


@router.post("/stream")
async def evaluate_experience(file: UploadFile = File(...)) -> StreamingResponse:
    """Upload one bidder-folder ZIP and stream rows as each bidder is scanned."""
    if not (file.filename or "").lower().endswith(".zip"):
        raise HTTPException(status_code=415, detail="Upload a ZIP archive of bidder folders.")
    contents = await file.read(MAX_ARCHIVE_BYTES + 1)
    try:
        archive, backing_stream = open_bid_archive(contents)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    settings = get_settings()
    if settings.privacy_mode == "redacted":
        archive.close()
        backing_stream.close()
        raise HTTPException(
            status_code=503,
            detail="Experience extraction needs source dates, products, buyers, and quantities. Set PRIVACY_MODE=local to analyze the documents with Ollama.",
        )
    try:
        llm = create_llm_provider(settings)
    except ValueError as exc:
        archive.close()
        backing_stream.close()
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    def events() -> Iterator[str]:
        total = sum(
            1 for item in archive.infolist()
            if not item.is_dir() and "/" in item.filename.replace("\\", "/")
            and item.filename.lower().endswith(".pdf")
        )
        yield _sse("started", {"documents": total, "message": "Indexing PDF pages and retrieving contract-linked product, buyer, date, and quantity evidence with BM25; each bidder is streamed as soon as its review is complete."})
        count = 0
        try:
            for evidence in iter_experience_results(archive, llm):
                count += 1
                yield _sse("result", evidence.as_dict())
                yield _sse("progress", {"completed": count})
            yield _sse("done", {"total": count})
        except Exception as exc:
            logger.exception("Bidder experience scan failed")
            yield _sse("error", {"detail": str(exc) or "Could not scan the bidder archive."})
        finally:
            archive.close()
            backing_stream.close()

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
