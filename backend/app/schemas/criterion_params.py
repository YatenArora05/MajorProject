from typing import Annotated, Literal, TypeAlias

from pydantic import BaseModel, ConfigDict, Field


class ParamsBase(BaseModel):
    model_config = ConfigDict(extra="forbid")


class NumericParams(ParamsBase):
    type: Literal["numeric_threshold"]
    years: int | None = Field(default=None, ge=0)
    average: Literal["annual", "monthly", "total"] | None = None
    evidence: list[str] = Field(default_factory=list)
    not_applicable_if: str | None = None
    preference: bool = False
    derived_value_formula: str | None = None


class DateParams(ParamsBase):
    type: Literal["date_validity"]
    validity_days: int | None = Field(default=None, ge=0)
    valid_on: str | None = None
    evidence: list[str] = Field(default_factory=list)
    not_applicable_if: str | None = None


class DocumentParams(ParamsBase):
    type: Literal["document_required"]
    evidence: list[str] = Field(default_factory=list)
    not_applicable_if: str | None = None
    document_names: list[str] = Field(default_factory=list)


class BooleanParams(ParamsBase):
    type: Literal["boolean_declaration"]
    preference: bool = False
    evidence: list[str] = Field(default_factory=list)
    not_applicable_if: str | None = None


class GenericParams(ParamsBase):
    type: Literal["descriptive"]
    evidence: list[str] = Field(default_factory=list)
    not_applicable_if: str | None = None
    preference: bool = False
    derived_value_formula: str | None = None


CriterionParams: TypeAlias = Annotated[
    NumericParams | DateParams | DocumentParams | BooleanParams | GenericParams,
    Field(discriminator="type"),
]

__all__ = [
    "BooleanParams", "CriterionParams", "DateParams", "DocumentParams", "GenericParams",
    "NumericParams", "ParamsBase",
]
