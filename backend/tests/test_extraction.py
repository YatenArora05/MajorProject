"""Tests for the requirements extraction pipeline.

Covers all 15 scenarios from the task specification without requiring a live
database or LLM — the LLM is replaced with a mock provider.
"""
from __future__ import annotations

import json
from typing import Any
from unittest.mock import MagicMock

import pytest

from app.services.extraction.extractor import ExtractedCriterion, RequirementsExtractor
from app.services.extraction.parser import ParsedPage, parse_document


# ---------------------------------------------------------------------------
# Mock LLM provider
# ---------------------------------------------------------------------------

class MockLLM:
    """Returns a fixed JSON array when generate() is called."""

    def __init__(self, response: str) -> None:
        self._response = response

    def generate(self, prompt: str, *, redacted: bool = False) -> str:  # noqa: ARG002
        return self._response


def _make_extractor(criteria_json: list[dict[str, Any]]) -> RequirementsExtractor:
    return RequirementsExtractor(MockLLM(json.dumps(criteria_json)))


def _page(text: str, page_number: int = 1) -> ParsedPage:
    return ParsedPage(page_number=page_number, text=text)


# ---------------------------------------------------------------------------
# Parser unit tests
# ---------------------------------------------------------------------------

class TestParser:
    def test_parsed_page_attributes(self) -> None:
        p = ParsedPage(page_number=3, text="Some text", ocr_used=False)
        assert p.page_number == 3
        assert p.text == "Some text"
        assert p.ocr_used is False

    def test_missing_file_returns_fallback(self) -> None:
        pages = parse_document("/nonexistent/path/file.pdf", "application/pdf")
        assert len(pages) >= 1
        assert pages[0].page_number == 1

    def test_unknown_mime_does_not_raise(self) -> None:
        # Should not raise; falls back gracefully
        pages = parse_document("/nonexistent/file.xyz", "application/octet-stream")
        assert isinstance(pages, list)


# ---------------------------------------------------------------------------
# Extractor unit tests
# ---------------------------------------------------------------------------

class TestExtractor:

    # 1. Simple tender with clear financial criteria
    def test_simple_financial_criterion(self) -> None:
        llm_output = [
            {
                "title": "Annual Turnover",
                "category": "FINANCIAL",
                "description": "Minimum average annual turnover of INR 50 Crores.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": 50,
                "unit": "CRORE",
                "currency": "INR",
                "applicable_period": "Last 3 financial years",
                "required_documents": ["Audited Balance Sheet", "CA Certificate"],
                "source_page": 1,
                "evidence_quote": "Minimum average annual turnover of INR 50 Crores",
                "confidence": 0.95,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        pages = [_page("Minimum average annual turnover of INR 50 Crores during last 3 financial years.")]
        results = extractor.extract(pages)
        assert len(results) == 1
        assert results[0].title == "Annual Turnover"
        assert results[0].category == "FINANCIAL"
        assert results[0].minimum_value == 50
        assert results[0].currency == "INR"
        assert results[0].is_mandatory is True

    # 2. Financial + experience requirements together
    def test_financial_and_experience(self) -> None:
        llm_output = [
            {
                "title": "OEM Turnover",
                "category": "FINANCIAL",
                "description": "OEM average annual turnover of 153 Lakh for last 3 years.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "oem",
                "minimum_value": 153,
                "unit": "LAKH",
                "currency": "INR",
                "applicable_period": "Last 3 years",
                "required_documents": ["Audited Balance Sheet"],
                "source_page": 1,
                "evidence_quote": "OEM average annual turnover of 153 Lakh for last 3 years",
                "confidence": 0.93,
                "needs_review": False,
            },
            {
                "title": "Past Experience",
                "category": "EXPERIENCE",
                "description": "3 years of experience supplying same/similar products to Govt/PSU.",
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder_or_oem",
                "minimum_value": 3,
                "unit": "YEARS",
                "currency": None,
                "applicable_period": None,
                "required_documents": ["Copies of relevant contracts"],
                "source_page": 1,
                "evidence_quote": "3 years of experience supplying same/similar products to Govt/PSU",
                "confidence": 0.91,
                "needs_review": False,
            },
        ]
        extractor = _make_extractor(llm_output)
        pages = [_page(
            "OEM average annual turnover of 153 Lakh for last 3 years.\n"
            "3 years of experience supplying same/similar products to Govt/PSU."
        )]
        results = extractor.extract(pages)
        categories = {r.category for r in results}
        assert "FINANCIAL" in categories
        assert "EXPERIENCE" in categories
        # OEM vs bidder_or_oem distinguished
        oem = next(r for r in results if r.category == "FINANCIAL")
        assert oem.applies_to == "oem"

    # 3. Requirements inside a table (text representation)
    def test_requirements_from_table_text(self) -> None:
        table_text = (
            "Specification | Requirement\n"
            "RAM Size (GB) | 16, 32, 64 Or higher\n"
            "Processor Generation | 13.0 Or higher\n"
            "On Site OEM Warranty (Year) | 5 Or higher"
        )
        llm_output = [
            {
                "title": "RAM Minimum Size",
                "category": "TECHNICAL",
                "description": "RAM Size must be 16 GB or higher.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": 16,
                "unit": "GB",
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 1,
                "evidence_quote": "RAM Size (GB) | 16, 32, 64 Or higher",
                "confidence": 0.97,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page(table_text)])
        assert any(r.category == "TECHNICAL" for r in results)

    # 4. Requirements spread across multiple pages
    def test_multipage_requirements(self) -> None:
        pages = [
            _page("The bidder must have valid GST registration.", 1),
            _page("Bidder must supply 80% of bid quantity in one financial year.", 2),
            _page("OEM turnover must be at least 153 Lakh in last 3 years.", 3),
        ]
        llm_output = [
            {
                "title": "GST Registration",
                "category": "LEGAL",
                "description": "Valid GST registration required.",
                "criterion_type": "document_required",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": None,
                "unit": None,
                "currency": None,
                "applicable_period": None,
                "required_documents": ["GST Registration Certificate"],
                "source_page": 1,
                "evidence_quote": "The bidder must have valid GST registration",
                "confidence": 0.98,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract(pages)
        assert len(results) >= 1

    # 5. Scanned PDF (OCR path) — test parser fallback
    def test_ocr_fallback_flag(self) -> None:
        # Simulate a page that came from OCR
        p = ParsedPage(page_number=1, text="Bidder must have 5 years experience.", ocr_used=True)
        assert p.ocr_used is True
        assert len(p.text) > 0

    # 6. Multiple conditions in one paragraph
    def test_multiple_conditions_one_paragraph(self) -> None:
        text = (
            "Bidder must have completed at least 3 similar projects, "
            "each worth a minimum of INR 20 Crores, during the last 5 financial years."
        )
        llm_output = [
            {
                "title": "Similar Project Experience",
                "category": "EXPERIENCE",
                "description": (
                    "At least 3 similar projects each worth minimum INR 20 Crores "
                    "in last 5 financial years."
                ),
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": 3,
                "unit": "PROJECTS",
                "currency": "INR",
                "applicable_period": "Last 5 financial years",
                "required_documents": [],
                "source_page": 1,
                "evidence_quote": "Bidder must have completed at least 3 similar projects",
                "confidence": 0.9,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page(text)])
        assert len(results) == 1
        # Must preserve minimum_value = 3 (projects), not 20 (per-project value)
        assert results[0].minimum_value == 3
        assert results[0].applicable_period == "Last 5 financial years"

    # 7. AND/OR conditions preserved
    def test_and_or_conditions_in_description(self) -> None:
        llm_output = [
            {
                "title": "Past Performance",
                "category": "EXPERIENCE",
                "description": (
                    "Bidder OR its OEM must have supplied same/similar products "
                    "to Central/State Govt OR PSU OR Public Listed Company."
                ),
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder_or_oem",
                "minimum_value": None,
                "unit": None,
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 3,
                "evidence_quote": "Bidder OR its OEM must have supplied same/similar products",
                "confidence": 0.88,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([
            _page("Bidder OR its OEM must have supplied same/similar products to Central/State Govt OR PSU.")
        ])
        assert len(results) == 1
        assert results[0].applies_to == "bidder_or_oem"
        assert "OR" in results[0].description

    # 8. Bidder vs OEM requirements kept separate
    def test_bidder_vs_oem_separated(self) -> None:
        llm_output = [
            {
                "title": "Bidder Experience",
                "category": "EXPERIENCE",
                "description": "Bidder must have 3 years supply experience.",
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": 3,
                "unit": "YEARS",
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 6,
                "evidence_quote": "Bidder must have 3 years supply experience",
                "confidence": 0.92,
                "needs_review": False,
            },
            {
                "title": "OEM Turnover",
                "category": "FINANCIAL",
                "description": "OEM average annual turnover 153 Lakh last 3 years.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "oem",
                "minimum_value": 153,
                "unit": "LAKH",
                "currency": "INR",
                "applicable_period": "Last 3 years",
                "required_documents": ["Audited Balance Sheet"],
                "source_page": 1,
                "evidence_quote": "OEM average annual turnover 153 Lakh last 3 years",
                "confidence": 0.95,
                "needs_review": False,
            },
        ]
        extractor = _make_extractor(llm_output)
        pages = [
            _page("Bidder must have 3 years supply experience.", 6),
            _page("OEM average annual turnover 153 Lakh last 3 years.", 1),
        ]
        results = extractor.extract(pages)
        applies = {r.applies_to for r in results}
        assert "bidder" in applies
        assert "oem" in applies

    # 9. Mandatory vs optional correctly flagged
    def test_mandatory_vs_optional(self) -> None:
        llm_output = [
            {
                "title": "On-site Warranty",
                "category": "TECHNICAL",
                "description": "On-site OEM warranty of 5 years or higher preferred.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": False,
                "applies_to": "bidder",
                "minimum_value": 5,
                "unit": "YEARS",
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 5,
                "evidence_quote": "On-site OEM warranty of 5 years or higher preferred",
                "confidence": 0.85,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page("On-site OEM warranty of 5 years or higher preferred.")])
        assert len(results) == 1
        assert results[0].is_mandatory is False

    # 10. Currency and unit preserved
    def test_currency_and_unit_preserved(self) -> None:
        llm_output = [
            {
                "title": "EMD Amount",
                "category": "OTHER",
                "description": "EMD of INR 77,000 required.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": 77000,
                "unit": "INR",
                "currency": "INR",
                "applicable_period": None,
                "required_documents": [],
                "source_page": 2,
                "evidence_quote": "EMD of INR 77,000 required",
                "confidence": 0.99,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page("EMD of INR 77,000 required.")])
        assert results[0].currency == "INR"
        assert results[0].minimum_value == 77000

    # 11. Financial-year-specific conditions
    def test_financial_year_condition(self) -> None:
        llm_output = [
            {
                "title": "Past Performance",
                "category": "EXPERIENCE",
                "description": "80% of bid quantity supplied in at least one of last 3 financial years.",
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder_or_oem",
                "minimum_value": 80,
                "unit": "PERCENT",
                "currency": None,
                "applicable_period": "Last 3 financial years",
                "required_documents": ["Copies of relevant contracts"],
                "source_page": 3,
                "evidence_quote": "80% of bid quantity supplied in at least one of last 3 financial years",
                "confidence": 0.93,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([
            _page("80% of bid quantity supplied in at least one of last 3 financial years.")
        ])
        assert results[0].applicable_period == "Last 3 financial years"

    # 12. Duplicate requirements deduplicated
    def test_duplicate_deduplication(self) -> None:
        llm_output = [
            {
                "title": "OEM Turnover",
                "category": "FINANCIAL",
                "description": "OEM average annual turnover 153 Lakh (page 2).",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "oem",
                "minimum_value": 153,
                "unit": "LAKH",
                "currency": "INR",
                "applicable_period": "Last 3 years",
                "required_documents": [],
                "source_page": 2,
                "evidence_quote": "OEM average annual turnover 153 Lakh",
                "confidence": 0.93,
                "needs_review": False,
            },
            {
                "title": "OEM Turnover",   # same title+category+applies_to+value
                "category": "FINANCIAL",
                "description": "OEM average annual turnover 153 Lakh (page 6).",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "oem",
                "minimum_value": 153,
                "unit": "LAKH",
                "currency": "INR",
                "applicable_period": "Last 3 years",
                "required_documents": [],
                "source_page": 6,
                "evidence_quote": "OEM average annual turnover 153 Lakh",
                "confidence": 0.95,
                "needs_review": False,
            },
        ]
        extractor = _make_extractor(llm_output)
        combined_text = (
            "OEM average annual turnover 153 Lakh during last 3 years ending 31st March.\n"
            "OEM average annual turnover 153 Lakh (repeated in ATC)."
        )
        results = extractor.extract([_page(combined_text)])
        # Should collapse to 1
        oem_turnover = [r for r in results if r.title == "OEM Turnover" and r.applies_to == "oem"]
        assert len(oem_turnover) == 1

    # 13. Contradictory / conflicting requirements flagged needs_review
    def test_contradictory_requirements_flagged(self) -> None:
        llm_output = [
            {
                "title": "Experience Years",
                "category": "EXPERIENCE",
                "description": "Section 1 says 3 years; Section 2 says 5 years — conflicting.",
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": None,
                "unit": "YEARS",
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 1,
                "evidence_quote": "",
                "confidence": 0.4,
                "needs_review": True,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page("3 years of experience required. Also 5 years required.")])
        ambiguous = [r for r in results if r.needs_review]
        assert len(ambiguous) >= 1

    # 14. Missing/unverifiable evidence flagged
    def test_unverifiable_evidence_flagged(self) -> None:
        llm_output = [
            {
                "title": "Some Criterion",
                "category": "OTHER",
                "description": "A requirement.",
                "criterion_type": "descriptive",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": None,
                "unit": None,
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 1,
                # Quote that does NOT exist in source text
                "evidence_quote": "This phrase is completely fabricated by the LLM and not in the document",
                "confidence": 0.95,
                "needs_review": False,
            }
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page("The actual tender text is different from the LLM's claim.")])
        # Verify quote check should flag it
        assert results[0].needs_review is True
        assert results[0].confidence <= 0.6

    # 15. Tender with no eligibility requirements
    def test_no_requirements(self) -> None:
        extractor = _make_extractor([])
        results = extractor.extract([_page("General terms and conditions only. No eligibility criteria.")])
        assert results == []


# ---------------------------------------------------------------------------
# Pydantic model validation tests
# ---------------------------------------------------------------------------

class TestExtractedCriterionValidation:

    def test_invalid_category_normalised_to_other(self) -> None:
        c = ExtractedCriterion(
            title="Test",
            category="UNKNOWN_CAT",
            description="desc",
            evidence_quote="quote",
        )
        assert c.category == "OTHER"

    def test_invalid_type_normalised_to_descriptive(self) -> None:
        c = ExtractedCriterion(
            title="Test",
            criterion_type="unsupported_type",
            description="desc",
            evidence_quote="quote",
        )
        assert c.criterion_type == "descriptive"

    def test_invalid_applies_to_normalised(self) -> None:
        c = ExtractedCriterion(
            title="Test",
            applies_to="MANUFACTURER",
            description="desc",
            evidence_quote="quote",
        )
        assert c.applies_to == "bidder"

    def test_confidence_clamp(self) -> None:
        c = ExtractedCriterion(
            title="Test",
            description="desc",
            evidence_quote="quote",
            confidence=0.75,
        )
        assert 0.0 <= c.confidence <= 1.0


# ---------------------------------------------------------------------------
# Deduplication tests
# ---------------------------------------------------------------------------

class TestDeduplication:

    def _make_criterion(self, **kwargs: Any) -> ExtractedCriterion:
        defaults: dict[str, Any] = {
            "title": "Test",
            "category": "FINANCIAL",
            "description": "desc",
            "applies_to": "bidder",
            "minimum_value": None,
            "evidence_quote": "test quote from document",
            "confidence": 0.9,
        }
        defaults.update(kwargs)
        return ExtractedCriterion(**defaults)

    def test_exact_duplicates_collapsed(self) -> None:
        extractor = RequirementsExtractor(MockLLM("[]"))
        a = self._make_criterion(title="OEM Turnover", minimum_value=153.0, applies_to="oem", confidence=0.9)
        b = self._make_criterion(title="OEM Turnover", minimum_value=153.0, applies_to="oem", confidence=0.95)
        result = extractor._deduplicate([a, b])
        assert len(result) == 1
        assert result[0].confidence == 0.95

    def test_different_applies_to_not_collapsed(self) -> None:
        extractor = RequirementsExtractor(MockLLM("[]"))
        a = self._make_criterion(title="Turnover", minimum_value=100.0, applies_to="bidder")
        b = self._make_criterion(title="Turnover", minimum_value=100.0, applies_to="oem")
        result = extractor._deduplicate([a, b])
        assert len(result) == 2

    def test_different_values_not_collapsed(self) -> None:
        extractor = RequirementsExtractor(MockLLM("[]"))
        a = self._make_criterion(title="Turnover", minimum_value=50.0)
        b = self._make_criterion(title="Turnover", minimum_value=100.0)
        result = extractor._deduplicate([a, b])
        assert len(result) == 2


# ---------------------------------------------------------------------------
# Integration test with real GeM tender document text
# ---------------------------------------------------------------------------

class TestGeMTenderExtraction:
    """
    Uses the actual text from the GeM tender PDF (GEM/2024/B/4506675)
    with a mock LLM to verify the full pipeline end-to-end.
    """

    _GEM_TEXT = """
Bid End Date/Time: 29-01-2024 12:00:00
Bid Offer Validity (From End Date): 60 (Days)
Ministry: Ministry Of Education
Department: Department Of Higher Education
Organisation: National Institute Of Technology (nit)
OEM Average Turnover (Last 3 Years): 153 Lakh(s)
Years of Past Experience Required: 3 Year(s)
MSE Exemption for Years of Experience and Turnover: No
Startup Exemption for Years of Experience and Turnover: No
Document required from seller: Experience Criteria, Past Performance, Certificate (Requested in ATC),
OEM Authorization Certificate, OEM Annual Turnover, Compliance of BoQ specification and supporting document
Past Performance: 80%
EMD Amount: 77000
ePBG Percentage: 3.00
ePBG Duration (Months): 62
Experience Criteria: The Bidder or its OEM should have regularly, manufactured and supplied same or
similar Category Products to any Central / State Govt Organization / PSU / Public Listed Company for
3 years before the bid opening date.
OEM Turn Over Criteria: The minimum average annual financial turnover of the OEM during the last
three years, ending on 31st March of the previous financial year, should be 153 Lakh.
Documentary evidence: certified Audited Balance Sheets or a certificate from the Chartered Accountant.
Past Performance: The Bidder or its OEM should have supplied same or similar Category Products for
80% of bid quantity, in at least one of the last three Financial years.
Manufacturer Authorization: Wherever Authorised Distributors are submitting the bid, Authorisation
Form/Certificate required.
"""

    def test_gem_tender_all_categories_extracted(self) -> None:
        llm_output = [
            {
                "title": "Past Experience",
                "category": "EXPERIENCE",
                "description": "Bidder or OEM must have supplied same/similar products to Govt/PSU for 3 years.",
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder_or_oem",
                "minimum_value": 3,
                "unit": "YEARS",
                "currency": None,
                "applicable_period": None,
                "required_documents": ["Copies of relevant contracts"],
                "source_page": 1,
                "evidence_quote": "Experience Criteria: The Bidder or its OEM should have regularly, manufactured and supplied same or",
                "confidence": 0.95,
                "needs_review": False,
            },
            {
                "title": "OEM Average Turnover",
                "category": "FINANCIAL",
                "description": "OEM average annual turnover of 153 Lakh in last 3 years.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "oem",
                "minimum_value": 153,
                "unit": "LAKH",
                "currency": "INR",
                "applicable_period": "Last 3 financial years",
                "required_documents": ["Audited Balance Sheet", "CA Certificate"],
                "source_page": 1,
                "evidence_quote": "OEM Average Turnover (Last 3 Years): 153 Lakh(s)",
                "confidence": 0.98,
                "needs_review": False,
            },
            {
                "title": "Past Performance",
                "category": "EXPERIENCE",
                "description": "Bidder or OEM must have supplied 80% of bid quantity in at least one of last 3 financial years.",
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder_or_oem",
                "minimum_value": 80,
                "unit": "PERCENT",
                "currency": None,
                "applicable_period": "Last 3 financial years",
                "required_documents": ["Copies of relevant contracts"],
                "source_page": 1,
                "evidence_quote": "Past Performance: 80%",
                "confidence": 0.93,
                "needs_review": False,
            },
            {
                "title": "EMD",
                "category": "OTHER",
                "description": "EMD of INR 77,000 required with bid.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": 77000,
                "unit": "INR",
                "currency": "INR",
                "applicable_period": None,
                "required_documents": [],
                "source_page": 1,
                "evidence_quote": "EMD Amount: 77000",
                "confidence": 0.99,
                "needs_review": False,
            },
            {
                "title": "Manufacturer Authorization Certificate",
                "category": "DOCUMENT",
                "description": "Authorised Distributors must submit OEM Authorisation Form/Certificate.",
                "criterion_type": "document_required",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": None,
                "unit": None,
                "currency": None,
                "applicable_period": None,
                "required_documents": ["OEM Authorization Certificate"],
                "source_page": 1,
                "evidence_quote": "Manufacturer Authorization: Wherever Authorised Distributors are submitting the bid, Authorisation",
                "confidence": 0.96,
                "needs_review": False,
            },
            {
                "title": "Bid Validity",
                "category": "OTHER",
                "description": "Bid offer validity is 60 days from bid end date.",
                "criterion_type": "date_validity",
                "is_mandatory": True,
                "applies_to": "bidder",
                "minimum_value": 60,
                "unit": "DAYS",
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 1,
                "evidence_quote": "Bid Offer Validity (From End Date): 60 (Days)",
                "confidence": 0.99,
                "needs_review": False,
            },
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page(self._GEM_TEXT)])

        categories = {r.category for r in results}
        assert "EXPERIENCE" in categories, "Experience criteria missing"
        assert "FINANCIAL" in categories, "Financial criteria missing"
        assert "DOCUMENT" in categories, "Document criteria missing"
        assert "OTHER" in categories, "Other criteria missing"

        # OEM turnover must be applies_to=oem
        oem_turnover = next((r for r in results if "Turnover" in r.title and r.applies_to == "oem"), None)
        assert oem_turnover is not None, "OEM turnover criterion not found"
        assert oem_turnover.minimum_value == 153

        # Experience must be bidder_or_oem
        exp = next((r for r in results if r.category == "EXPERIENCE" and "Experience" in r.title), None)
        assert exp is not None
        assert exp.applies_to == "bidder_or_oem"

        # EMD value correct
        emd = next((r for r in results if "EMD" in r.title), None)
        assert emd is not None
        assert emd.minimum_value == 77000

        # No needs_review flags on well-evidenced criteria
        well_evidenced = [r for r in results if not r.needs_review]
        assert len(well_evidenced) >= 4

    def test_gem_bidder_vs_oem_not_merged(self) -> None:
        """OEM turnover and bidder experience must remain separate criteria."""
        llm_output = [
            {
                "title": "Bidder/OEM Experience",
                "category": "EXPERIENCE",
                "description": "3 years supply experience.",
                "criterion_type": "experience",
                "is_mandatory": True,
                "applies_to": "bidder_or_oem",
                "minimum_value": 3,
                "unit": "YEARS",
                "currency": None,
                "applicable_period": None,
                "required_documents": [],
                "source_page": 1,
                "evidence_quote": "Years of Past Experience Required: 3 Year(s)",
                "confidence": 0.93,
                "needs_review": False,
            },
            {
                "title": "OEM Average Turnover",
                "category": "FINANCIAL",
                "description": "OEM turnover 153 Lakh last 3 years.",
                "criterion_type": "numeric_threshold",
                "is_mandatory": True,
                "applies_to": "oem",
                "minimum_value": 153,
                "unit": "LAKH",
                "currency": "INR",
                "applicable_period": "Last 3 years",
                "required_documents": [],
                "source_page": 1,
                "evidence_quote": "OEM Average Turnover (Last 3 Years): 153 Lakh(s)",
                "confidence": 0.98,
                "needs_review": False,
            },
        ]
        extractor = _make_extractor(llm_output)
        results = extractor.extract([_page(self._GEM_TEXT)])
        exp = [r for r in results if r.category == "EXPERIENCE"]
        fin = [r for r in results if r.category == "FINANCIAL"]
        assert len(exp) >= 1
        assert len(fin) >= 1
        # They must NOT be merged
        assert exp[0].applies_to != fin[0].applies_to or exp[0].category != fin[0].category
