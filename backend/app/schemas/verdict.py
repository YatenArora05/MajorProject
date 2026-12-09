from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints


NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class VerdictEvidence(BaseModel):
    document: NonEmptyText
    page: int = Field(ge=1)
    quote: NonEmptyText


class ComplianceVerdict(BaseModel):
    status: str
    evidence: list[VerdictEvidence] = Field(min_length=1)
