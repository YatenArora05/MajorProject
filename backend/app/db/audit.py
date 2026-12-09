from typing import Any

SENSITIVE_AUDIT_KEYS = {
    "text",
    "page_text",
    "raw_text",
    "document_text",
    "extracted_text",
    "content",
    "quote",
    "evidence_quote",
    "embedding",
    "vector",
    "prompt",
    "document_contents",
}


def validate_audit_snapshot(value: Any, path: str = "audit payload") -> None:
    if isinstance(value, dict):
        for key, nested in value.items():
            normalized_key = str(key).strip().lower()
            if (
                normalized_key in SENSITIVE_AUDIT_KEYS
                or normalized_key.endswith(("_text", "_quote", "_embedding", "_content"))
                or normalized_key.startswith(("document_text", "page_text", "extracted_text"))
            ):
                raise ValueError(f"{path} must not contain document content or embeddings")
            validate_audit_snapshot(nested, f"{path}.{normalized_key}")
    elif isinstance(value, list):
        for index, nested in enumerate(value):
            validate_audit_snapshot(nested, f"{path}[{index}]")
