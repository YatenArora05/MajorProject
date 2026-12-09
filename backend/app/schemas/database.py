from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, create_model, model_validator

from app.db.audit import validate_audit_snapshot
from app.schemas.criterion_params import CriterionParams, ParamsBase

Verdict = Literal["met", "not_met", "partial", "needs_review", "not_applicable"]
CriterionType = Literal["numeric_threshold", "date_validity", "document_required", "boolean_declaration", "descriptive"]


class CreateBase(BaseModel):
    model_config = ConfigDict(extra="forbid")


class UpdateBase(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ReadBase(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")


class CriterionSchemaBase(BaseModel):
    @model_validator(mode="after")
    def params_type_matches(self) -> "CriterionSchemaBase":
        criterion_type = getattr(self, "type", None)
        params = getattr(self, "params", None)
        if criterion_type is not None and params is not None and params.type != criterion_type:
            raise ValueError("criterion.params.type must match criterion.type")
        return self


class ResultSchemaBase(BaseModel):
    @model_validator(mode="after")
    def evidence_is_complete(self) -> "ResultSchemaBase":
        if getattr(self, "verdict", None) is not None:
            missing = [
                field
                for field in ("evidence_document_id", "evidence_page", "evidence_quote")
                if getattr(self, field, None) is None
            ]
            if missing:
                raise ValueError("Every verdict requires evidence document, page, and exact quote")
        return self


class AuditCreateBase(CreateBase):
    @model_validator(mode="before")
    @classmethod
    def audit_payload_excludes_document_content(cls, values: Any) -> Any:
        if isinstance(values, dict):
            validate_audit_snapshot(values.get("before"), "before")
            validate_audit_snapshot(values.get("after"), "after")
        return values


class AuditUpdateBase(UpdateBase):
    @model_validator(mode="before")
    @classmethod
    def audit_payload_excludes_document_content(cls, values: Any) -> Any:
        if isinstance(values, dict):
            validate_audit_snapshot(values.get("before"), "before")
            validate_audit_snapshot(values.get("after"), "after")
        return values


class AuditReadBase(ReadBase):
    @model_validator(mode="after")
    def audit_payload_excludes_document_content(self) -> "AuditReadBase":
        validate_audit_snapshot(self.before, "before")
        validate_audit_snapshot(self.after, "after")
        return self


# (annotation, default, required-on-create). Read models are generated from the
# same field definitions, while updates accept partial patches.
FieldSpec = tuple[Any, Any, bool]
OPTIONAL: Any = None
EMPTY_LIST = Field(default_factory=list)
EMPTY_DICT = Field(default_factory=dict)

SCHEMA_FIELDS: dict[str, dict[str, FieldSpec]] = {
    "User": {
        "email": (str, ..., True), "full_name": (str, ..., True), "password_hash": (str, ..., True),
        "role": (Literal["admin", "evaluator"], "evaluator", False), "is_active": (bool, True, False),
    },
    "Tender": {
        "bid_number": (str, ..., True), "title": (str, ..., True), "bid_date": (date | None, OPTIONAL, False),
        "bid_end_at": (datetime | None, OPTIONAL, False), "bid_opening_at": (datetime | None, OPTIONAL, False),
        "offer_validity_days": (int | None, OPTIONAL, False), "bid_type": (str | None, OPTIONAL, False),
        "evaluation_method": (str | None, OPTIONAL, False), "ra_enabled": (bool | None, OPTIONAL, False),
        "inspection_required": (bool | None, OPTIONAL, False), "clarification_days": (int | None, OPTIONAL, False),
        "ministry": (str | None, OPTIONAL, False), "department": (str | None, OPTIONAL, False),
        "organisation": (str | None, OPTIONAL, False), "office": (str | None, OPTIONAL, False),
        "emd_amount": (Decimal | None, OPTIONAL, False), "epbg_percent": (Decimal | None, OPTIONAL, False),
        "epbg_months": (int | None, OPTIONAL, False), "advisory_bank": (str | None, OPTIONAL, False),
        "beneficiary": (str | None, OPTIONAL, False), "mii_preference": (bool | None, OPTIONAL, False),
        "mse_preference": (bool | None, OPTIONAL, False),
        "status": (Literal["draft", "criteria_review", "criteria_locked", "bids_uploaded", "evaluating", "done"], "draft", False),
        "circular_document_id": (UUID | None, OPTIONAL, False), "raw_extra": (dict[str, Any], EMPTY_DICT, False),
        "created_by": (UUID | None, OPTIONAL, False),
    },
    "TenderItem": {
        "tender_id": (UUID, ..., True), "category": (str | None, OPTIONAL, False),
        "quantity": (Decimal | None, OPTIONAL, False), "class1_local_content_pct": (Decimal | None, OPTIONAL, False),
        "class2_local_content_pct": (Decimal | None, OPTIONAL, False),
    },
    "Consignee": {
        "tender_id": (UUID, ..., True), "name": (str, ..., True), "address": (str | None, OPTIONAL, False),
        "pincode": (str | None, OPTIONAL, False), "quantity": (Decimal | None, OPTIONAL, False),
        "delivery_days": (int | None, OPTIONAL, False),
    },
    "Criterion": {
        "tender_id": (UUID, ..., True), "position": (int, ..., True), "code": (str | None, OPTIONAL, False),
        "title": (str, ..., True), "description": (str | None, OPTIONAL, False), "group_name": (str | None, OPTIONAL, False),
        "type": (CriterionType, ..., True), "operator": (str | None, OPTIONAL, False),
        "threshold_value": (Decimal | None, OPTIONAL, False), "unit": (str | None, OPTIONAL, False),
        "is_mandatory": (bool, True, False), "applies_to": (Literal["bidder", "oem", "bidder_or_oem"], "bidder", False),
        "exemptions": (list[Any], EMPTY_LIST, False), "params": (CriterionParams, ..., True),
        "source_page": (int | None, OPTIONAL, False), "source_quote": (str | None, OPTIONAL, False),
        "locked": (bool, False, False), "embedding": (list[float] | None, OPTIONAL, False),
    },
    "SpecRequirement": {
        "tender_item_id": (UUID, ..., True), "section": (str | None, OPTIONAL, False), "name": (str, ..., True),
        "allowed_values": (Any, EMPTY_LIST, False),
        "comparison_mode": (Literal["exact", "in_list", "numeric_gte", "ordered_gte", "boolean"], ..., True),
        "or_higher": (bool, False, False), "unit": (str | None, OPTIONAL, False), "is_mandatory": (bool, True, False),
        "source_page": (int | None, OPTIONAL, False), "embedding": (list[float] | None, OPTIONAL, False),
    },
    "RequiredDocument": {
        "tender_id": (UUID, ..., True), "name": (str, ..., True), "linked_criterion_id": (UUID | None, OPTIONAL, False),
        "is_mandatory": (bool, True, False),
    },
    "Bidder": {
        "tender_id": (UUID, ..., True), "company_name": (str, ..., True), "contact_email": (str | None, OPTIONAL, False),
        "contact_phone": (str | None, OPTIONAL, False), "is_oem": (bool | None, OPTIONAL, False),
        "is_mse": (bool, False, False), "is_startup": (bool, False, False),
        "status": (Literal["created", "uploaded", "processing", "ready", "failed"], "created", False),
    },
    "Submission": {
        "bidder_id": (UUID, ..., True), "original_zip_name": (str, ..., True), "sha256": (str, ..., True),
        "status": (Literal["uploaded", "extracting", "parsing", "indexing", "ready", "failed"], "uploaded", False),
        "error_message": (str | None, OPTIONAL, False), "total_files": (int, 0, False), "parsed_files": (int, 0, False),
    },
    "Document": {
        "owner_type": (Literal["tender", "bidder"], ..., True), "tender_id": (UUID | None, OPTIONAL, False),
        "bidder_id": (UUID | None, OPTIONAL, False), "submission_id": (UUID | None, OPTIONAL, False),
        "filename": (str, ..., True), "path_in_zip": (str | None, OPTIONAL, False), "stored_path": (str, ..., True),
        "mime": (str | None, OPTIONAL, False), "doc_type_guess": (str | None, OPTIONAL, False),
        "status": (Literal["uploaded", "parsing", "parsed", "failed"], "uploaded", False),
        "page_count": (int | None, OPTIONAL, False), "sha256": (str | None, OPTIONAL, False),
    },
    "DocumentPage": {
        "document_id": (UUID, ..., True), "page_number": (int, ..., True), "text": (str, ..., True), "ocr_used": (bool, False, False),
    },
    "Chunk": {
        "tender_id": (UUID, ..., True), "bidder_id": (UUID | None, OPTIONAL, False),
        "document_id": (UUID, ..., True), "page_number": (int, ..., True), "text": (str, ..., True),
        "embedding": (list[float], ..., True), "tokens": (int | None, OPTIONAL, False),
    },
    "Evaluation": {
        "tender_id": (UUID, ..., True), "status": (Literal["queued", "running", "completed", "failed"], "queued", False),
        "started_at": (datetime | None, OPTIONAL, False), "finished_at": (datetime | None, OPTIONAL, False),
        "provider": (str | None, OPTIONAL, False), "model": (str | None, OPTIONAL, False),
        "privacy_mode": (str | None, OPTIONAL, False), "tokens_in": (int | None, OPTIONAL, False),
        "tokens_out": (int | None, OPTIONAL, False), "created_by": (UUID | None, OPTIONAL, False),
    },
    "CriterionResult": {
        "evaluation_id": (UUID, ..., True), "criterion_id": (UUID, ..., True), "bidder_id": (UUID, ..., True),
        "verdict": (Verdict, ..., True), "extracted_value": (str | None, OPTIONAL, False),
        "computed_value": (str | None, OPTIONAL, False), "reasoning": (str | None, OPTIONAL, False),
        "confidence": (float | None, OPTIONAL, False), "evidence_document_id": (UUID | None, ..., True),
        "evidence_page": (int | None, ..., True), "evidence_quote": (str | None, ..., True),
        "retrieved_chunk_ids": (list[UUID], EMPTY_LIST, False), "overridden_by": (UUID | None, OPTIONAL, False),
        "override_verdict": (Verdict | None, OPTIONAL, False), "override_reason": (str | None, OPTIONAL, False),
        "overridden_at": (datetime | None, OPTIONAL, False),
    },
    "SpecResult": {
        "evaluation_id": (UUID, ..., True), "spec_requirement_id": (UUID, ..., True), "bidder_id": (UUID, ..., True),
        "offered_value": (str | None, OPTIONAL, False), "verdict": (Verdict, ..., True),
        "reasoning": (str | None, OPTIONAL, False), "confidence": (float | None, OPTIONAL, False),
        "evidence_document_id": (UUID | None, ..., True), "evidence_page": (int | None, ..., True),
        "evidence_quote": (str | None, ..., True), "retrieved_chunk_ids": (list[UUID], EMPTY_LIST, False),
        "overridden_by": (UUID | None, OPTIONAL, False), "override_verdict": (Verdict | None, OPTIONAL, False),
        "override_reason": (str | None, OPTIONAL, False), "overridden_at": (datetime | None, OPTIONAL, False),
    },
    "AuditLog": {
        "user_id": (UUID | None, OPTIONAL, False), "action": (str, ..., True), "entity_type": (str, ..., True),
        "entity_id": (UUID | None, OPTIONAL, False), "before": (dict[str, Any] | None, OPTIONAL, False),
        "after": (dict[str, Any] | None, OPTIONAL, False), "ip": (str | None, OPTIONAL, False),
        "timestamp": (datetime | None, OPTIONAL, False),
    },
}

READ_EXCLUDE: dict[str, set[str]] = {"User": {"password_hash"}}
RESULT_MODELS = {"CriterionResult", "SpecResult"}


def _write_fields(fields: dict[str, FieldSpec], *, partial: bool) -> dict[str, tuple[Any, Any]]:
    generated: dict[str, tuple[Any, Any]] = {}
    for name, (annotation, default, required) in fields.items():
        if partial:
            generated[name] = (annotation | None, None)
        else:
            generated[name] = (annotation, ... if required else default)
    return generated


def _read_fields(name: str, fields: dict[str, FieldSpec]) -> dict[str, tuple[Any, Any]]:
    output: dict[str, tuple[Any, Any]] = {
        "id": (UUID, ...),
        "created_at": (datetime, ...),
        "updated_at": (datetime, ...),
    }
    if name == "AuditLog":
        output.pop("created_at")
        output.pop("updated_at")
    for field_name, (annotation, default, _required) in fields.items():
        if field_name in READ_EXCLUDE.get(name, set()):
            continue
        output[field_name] = (annotation, ... if default is OPTIONAL or default is ... else default)
    return output


for _model_name, _fields in SCHEMA_FIELDS.items():
    _create_base = AuditCreateBase if _model_name == "AuditLog" else CriterionSchemaBase if _model_name == "Criterion" else ResultSchemaBase if _model_name in RESULT_MODELS else CreateBase
    _update_base = AuditUpdateBase if _model_name == "AuditLog" else CriterionSchemaBase if _model_name == "Criterion" else ResultSchemaBase if _model_name in RESULT_MODELS else UpdateBase
    _read_base = AuditReadBase if _model_name == "AuditLog" else CriterionSchemaBase if _model_name == "Criterion" else ResultSchemaBase if _model_name in RESULT_MODELS else ReadBase
    globals()[f"{_model_name}Create"] = create_model(
        f"{_model_name}Create", __base__=_create_base, **_write_fields(_fields, partial=False)
    )
    globals()[f"{_model_name}Update"] = create_model(
        f"{_model_name}Update", __base__=_update_base, **_write_fields(_fields, partial=True)
    )
    globals()[f"{_model_name}Read"] = create_model(
        f"{_model_name}Read", __base__=_read_base, **_read_fields(_model_name, _fields)
    )

__all__ = [f"{name}{operation}" for name in SCHEMA_FIELDS for operation in ("Create", "Update", "Read")] + [
    "CriterionType", "Verdict", "SCHEMA_FIELDS",
]
