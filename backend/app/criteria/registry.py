from collections.abc import Callable
from typing import Any

from app.schemas.criterion_params import (
    BooleanParams,
    DateParams,
    DocumentParams,
    GenericParams,
    NumericParams,
    ParamsBase,
)

Checker = Callable[..., Any]


def check_numeric_threshold(*args: Any, **kwargs: Any) -> Any:
    raise NotImplementedError("Numeric threshold evaluation is implemented by the evaluation service.")


def check_date_validity(*args: Any, **kwargs: Any) -> Any:
    raise NotImplementedError("Date validity evaluation is implemented by the evaluation service.")


def check_document_required(*args: Any, **kwargs: Any) -> Any:
    raise NotImplementedError("Document checks are implemented by the evaluation service.")


def check_boolean_declaration(*args: Any, **kwargs: Any) -> Any:
    raise NotImplementedError("Boolean declaration evaluation is implemented by the evaluation service.")


def check_descriptive(*args: Any, **kwargs: Any) -> Any:
    raise NotImplementedError("Descriptive evaluation is implemented by the evaluation service.")


CRITERION_TYPE_REGISTRY: dict[str, tuple[type[ParamsBase], Checker]] = {
    "numeric_threshold": (NumericParams, check_numeric_threshold),
    "date_validity": (DateParams, check_date_validity),
    "document_required": (DocumentParams, check_document_required),
    "boolean_declaration": (BooleanParams, check_boolean_declaration),
    "descriptive": (GenericParams, check_descriptive),
}


def register_criterion_type(name: str, params_model: type[ParamsBase], checker: Checker) -> None:
    """Register a code-defined criterion type without requiring a database enum migration."""
    if not name or name in CRITERION_TYPE_REGISTRY:
        raise ValueError(f"Criterion type is empty or already registered: {name!r}")
    CRITERION_TYPE_REGISTRY[name] = (params_model, checker)


__all__ = ["CRITERION_TYPE_REGISTRY", "Checker", "register_criterion_type"]
