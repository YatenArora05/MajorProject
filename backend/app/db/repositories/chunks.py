from uuid import UUID

from pgvector.sqlalchemy import Vector
from sqlalchemy import bindparam, cast, select, text
from sqlalchemy.orm import Session

from app.db.models import Bidder, Chunk, Document


def add_chunk(
    session: Session,
    *,
    tender_id: UUID,
    document_id: UUID,
    page_number: int,
    content: str,
    embedding: list[float],
    tokens: int | None,
    bidder_id: UUID | None = None,
) -> Chunk:
    """Add a vector only after verifying its owning tender and bidder boundary."""
    if tender_id is None or not str(tender_id).strip():
        raise ValueError("tender_id is required when writing a vector.")
    if len(embedding) != 1024:
        raise ValueError("embedding must contain exactly 1024 values.")
    document = session.get(Document, document_id)
    if document is None:
        raise ValueError("document_id does not identify an existing document.")
    if bidder_id is None:
        if document.owner_type != "tender" or document.tender_id != tender_id:
            raise ValueError("Tender chunks must reference a document owned by the same tender.")
    else:
        bidder = session.scalar(
            select(Bidder).where(Bidder.id == bidder_id, Bidder.tender_id == tender_id)
        )
        if bidder is None or document.owner_type != "bidder" or document.bidder_id != bidder_id:
            raise ValueError("Bidder chunks must reference a bidder and document owned by the same tender/bidder.")
    chunk = Chunk(
        tender_id=tender_id,
        bidder_id=bidder_id,
        document_id=document_id,
        page_number=page_number,
        text=content,
        embedding=embedding,
        tokens=tokens,
    )
    session.add(chunk)
    return chunk


def search_chunks(
    session: Session,
    tender_id: UUID,
    bidder_id: UUID,
    query_embedding: list[float],
    k: int,
) -> list[Chunk]:
    """Search only a single bidder's chunks within a required tender boundary."""
    if tender_id is None or not str(tender_id).strip():
        raise ValueError("tender_id is required for a tenant-scoped vector search.")
    if bidder_id is None or not str(bidder_id).strip():
        raise ValueError("bidder_id is required for a bidder-scoped vector search.")
    if len(query_embedding) != 1024:
        raise ValueError("query_embedding must contain exactly 1024 values.")
    if k < 1:
        raise ValueError("k must be greater than zero.")

    session.execute(text("SET LOCAL hnsw.iterative_scan = relaxed_order"))
    vector = cast(bindparam("query_embedding", value=query_embedding), Vector(1024))
    statement = (
        select(Chunk)
        .where(Chunk.tender_id == tender_id, Chunk.bidder_id == bidder_id)
        .order_by(Chunk.embedding.cosine_distance(vector))
        .limit(k)
    )
    return list(session.scalars(statement).all())
