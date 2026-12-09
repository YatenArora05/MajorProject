from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.database import AuditLogCreate, CriterionCreate, CriterionResultCreate, UserCreate


def _criterion_payload(params_type: str = "numeric_threshold") -> dict[str, object]:
    return {
        "tender_id": uuid4(),
        "position": 1,
        "title": "Annual turnover",
        "type": params_type,
        "params": {"type": params_type, "years": 3},
    }


def test_criterion_params_are_discriminated_and_match_type() -> None:
    criterion = CriterionCreate.model_validate(_criterion_payload())
    assert criterion.params.type == "numeric_threshold"
    with pytest.raises(ValidationError):
        CriterionCreate.model_validate(_criterion_payload("date_validity"))
    with pytest.raises(ValidationError):
        CriterionCreate.model_validate({**_criterion_payload(), "type": "boolean_declaration"})


def test_result_schema_requires_complete_evidence() -> None:
    payload = {
        "evaluation_id": uuid4(),
        "criterion_id": uuid4(),
        "bidder_id": uuid4(),
        "verdict": "met",
        "evidence_document_id": uuid4(),
        "evidence_page": 2,
        "evidence_quote": "Exact text from the cited page.",
    }
    assert CriterionResultCreate.model_validate(payload).evidence_page == 2
    for field in ("evidence_document_id", "evidence_page", "evidence_quote"):
        incomplete = payload | {field: None}
        with pytest.raises(ValidationError):
            CriterionResultCreate.model_validate(incomplete)


def test_schema_types_match_check_constraint_values() -> None:
    user = UserCreate(email="admin@example.test", full_name="Admin", password_hash="bcrypt-hash", role="admin")
    assert user.role == "admin"
    with pytest.raises(ValidationError):
        UserCreate(email="bad@example.test", full_name="Bad", password_hash="hash", role="owner")


def test_audit_payload_rejects_document_text_and_embeddings() -> None:
    with pytest.raises(ValidationError, match="must not contain document content"):
        AuditLogCreate(action="update", entity_type="document", before={"page_text": "confidential"})
    with pytest.raises(ValidationError, match="must not contain document content"):
        AuditLogCreate(action="update", entity_type="chunk", after={"embedding": [0.1, 0.2]})
