"""In-memory BM25 RAG retrieval for tender and bidder transaction PDFs."""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from typing import Protocol


class EvidenceChunk(Protocol):
    source_file: str
    page: int
    text: str
    score: int
    retrieval_group: str | None
    retrieval_score: float


_TOKEN = re.compile(r"[a-z0-9]+", re.IGNORECASE)
_CONTRACT_ID = re.compile(r"\bGEMC[-\s]*[A-Z0-9-]{8,}\b", re.IGNORECASE)
_CONTRACT_ANCHOR = re.compile(r"\bcontract\s*(?:no|number)\b|\bGEMC[-\s]*[A-Z0-9-]{8,}\b", re.IGNORECASE)
_OFFER_PAGE = re.compile(
    r"\b(?:brand|make)\s*(?:(?:&|and)\s*model|/\s*model|name)?\s*[:|]|product name|make/model|model\s*[:|]|"
    r"offered (?:make|brand|product)|technical compliance",
    re.IGNORECASE,
)
_EXPLICIT_OFFER = re.compile(
    r"make\s*(?:&|and)\s*model|compliance of BOQ|buyer additional terms and conditions|"
    r"offered (?:make|brand|product)|technical compliance",
    re.IGNORECASE,
)
_RELATIONSHIP_PAGE = re.compile(
    r"manufacturer authorization certificate|authorization letter|authori[sz]ed (?:dealer|reseller|partner)|"
    r"OEM authori[sz]ation|channel partner|reseller agreement|dealership certificate",
    re.IGNORECASE,
)
_MSE_PAGE = re.compile(r"udyam registration certificate|udyam registration number", re.IGNORECASE)
_ITEM_PAGE = re.compile(
    r"product specification for|product name\s*[:|]|OEM selling as|ordered quantity|"
    r"item description\s+category name",
    re.IGNORECASE,
)
_QUANTITY_PAGE = re.compile(
    r"\b\d{1,7}\s*(?:pieces|pcs|units|unit|nos?)\b|ordered quantity|"
    r"consignee detail.*quantity|quantity.*unit price",
    re.IGNORECASE,
)
_YEAR = re.compile(
    r"(?:generated\s*date|contract\s*date|invoice\s*date)[^0-9]{0,30}"
    r"(?:(?:\d{1,2}[-/][A-Za-z]{3,9}[-/])|(?:\d{1,2}[/-]\d{1,2}[/-]))?((?:19|20)\d{2})",
    re.I,
)

_STOP = set("""a an and are as at be been by for from has have in into is it of on or that the this to was were with
company tender bid document documents details page pages name address rupees india via per""".split())

_QUERIES = {
    "contract": "contract number contract no GEMC generated date contract date purchase order work order supply order invoice CRAC buyer organisation seller supplier",
    "product": "product name product specification item description brand make model offered model same similar product desktop computer server GPU workstation processor quantity ordered",
    "delivery": "ordered quantity consignee delivery date supplied delivered accepted invoice buyer seller supplier contract value",
}


def _tokens(text: str) -> list[str]:
    return [term for term in _TOKEN.findall(text.casefold()) if len(term) > 1 and term not in _STOP]


def _bm25(pages: list[EvidenceChunk], query: str) -> list[float]:
    documents = [_tokens(page.text) for page in pages]
    if not documents:
        return []
    query_terms = set(_tokens(query))
    if not query_terms:
        return [0.0] * len(documents)
    frequencies = [Counter(document) for document in documents]
    document_frequency: Counter[str] = Counter()
    for counts in frequencies:
        document_frequency.update(counts.keys())
    average_length = sum(map(len, documents)) / max(1, len(documents))
    total = len(documents)
    scores: list[float] = []
    for counts, document in zip(frequencies, documents):
        length = len(document)
        score = 0.0
        for term in query_terms:
            tf = counts.get(term, 0)
            if not tf:
                continue
            df = document_frequency[term]
            inverse_frequency = math.log(1 + (total - df + 0.5) / (df + 0.5))
            denominator = tf + 1.5 * (0.25 + 0.75 * length / max(1.0, average_length))
            score += inverse_frequency * (tf * 2.5) / denominator
        scores.append(score)
    return scores


def _groups(pages: list[EvidenceChunk]) -> list[tuple[str, list[EvidenceChunk]]]:
    by_file: dict[str, list[EvidenceChunk]] = defaultdict(list)
    contract_chunks: dict[str, dict[tuple[str, int], EvidenceChunk]] = defaultdict(dict)
    for page in pages:
        by_file[page.source_file].append(page)
        for raw_id in _CONTRACT_ID.findall(page.text):
            identifier = re.sub(r"\s+", "", raw_id).upper()
            contract_chunks[identifier][(page.source_file, page.page)] = page

    for source_file, file_pages in by_file.items():
        ordered = sorted(file_pages, key=lambda page: page.page)
        anchors: list[tuple[int, str]] = []
        for page in ordered:
            if not _CONTRACT_ANCHOR.search(page.text):
                continue
            ids = _CONTRACT_ID.findall(page.text)
            identifier = re.sub(r"\s+", "", ids[0]).upper() if ids else f"page-{page.page}"
            if anchors and anchors[-1][1] == identifier:
                continue
            anchors.append((page.page, identifier))
        for index, (start, identifier) in enumerate(anchors):
            end = anchors[index + 1][0] if index + 1 < len(anchors) else float("inf")
            for page in ordered:
                if start <= page.page < end:
                    contract_chunks[identifier][(page.source_file, page.page)] = page
    return [
        (f"contract {identifier}", sorted(chunks.values(), key=lambda page: (page.source_file.casefold(), page.page)))
        for identifier, chunks in contract_chunks.items()
        if chunks
    ]


def retrieve_evidence_pages(
    pages: list[EvidenceChunk],
    max_pages: int = 12,
    opening_date: str | None = None,
) -> list[EvidenceChunk]:
    """Retrieve offer and transaction chunks, keeping contract evidence linked by source/page range."""
    usable = [
        page for page in pages
        if page.score >= 1 and not _MSE_PAGE.search(page.text)
    ]
    if not usable:
        return []

    contract_scores = _bm25(usable, _QUERIES["contract"])
    product_query = _QUERIES["product"]
    offer_pages = [page for page in usable if _OFFER_PAGE.search(page.text)]
    if offer_pages:
        offer_terms = Counter(
            term for page in sorted(offer_pages, key=lambda item: item.score, reverse=True)[:3]
            for term in _tokens(page.text)
        )
        common_query_terms = set(_tokens(product_query))
        distinctive = [term for term, _ in offer_terms.most_common() if term not in common_query_terms][:10]
        product_query += " " + " ".join(distinctive)
    product_scores = _bm25(usable, product_query)
    delivery_scores = _bm25(usable, _QUERIES["delivery"])
    rank = {
        id(page): (contract_scores[index], product_scores[index], delivery_scores[index])
        for index, page in enumerate(usable)
    }

    selected: dict[tuple[str, int], EvidenceChunk] = {}

    def add(page: EvidenceChunk, group: str, score: float) -> None:
        key = (page.source_file, page.page)
        page.retrieval_group = group
        page.retrieval_score = score
        selected[key] = page

    explicit_offer_pages = sorted(
        (page for page in offer_pages if _EXPLICIT_OFFER.search(page.text)),
        key=lambda page: rank[id(page)][1] + page.score + (100 if re.search(r"make\s*(?:&|and)\s*model", page.text, re.I) else 0),
        reverse=True,
    )
    for page in explicit_offer_pages[:1]:
        add(page, "offered make/product", rank[id(page)][1])
    for page in sorted(offer_pages, key=lambda p: rank[id(p)][1], reverse=True):
        if (page.source_file, page.page) not in selected:
            add(page, "offered make/product", rank[id(page)][1])
        if sum(1 for item in selected.values() if item.retrieval_group == "offered make/product") >= 2:
            break
    relationship_pages = [page for page in usable if _RELATIONSHIP_PAGE.search(page.text)]
    if relationship_pages:
        relationship = max(relationship_pages, key=lambda p: rank[id(p)][0] + rank[id(p)][1])
        add(relationship, "bidder/OEM relationship", rank[id(relationship)][0] + rank[id(relationship)][1])

    ranked_groups: list[tuple[float, str, list[EvidenceChunk]]] = []
    for label, group_pages in _groups(usable):
        dated_headers = [
            page for page in group_pages
            if _CONTRACT_ANCHOR.search(page.text) and _YEAR.search(page.text)
        ]
        anchors = dated_headers or [page for page in group_pages if _CONTRACT_ANCHOR.search(page.text)]
        anchor = max(anchors or group_pages, key=lambda p: rank[id(p)][0] + p.score * 0.05)
        # Explicit line-item and quantity evidence outranks generic terms pages.
        product_page = max(
            group_pages,
            key=lambda p: rank[id(p)][1] + (12 if _ITEM_PAGE.search(p.text) else 0),
        )
        quantity_page = max(
            group_pages,
            key=lambda p: rank[id(p)][2] + (14 if _QUANTITY_PAGE.search(p.text) else 0),
        )
        group_score = (
            rank[id(anchor)][0]
            + rank[id(product_page)][1]
            + rank[id(quantity_page)][2]
            + (12 if _ITEM_PAGE.search(product_page.text) else 0)
            + (14 if _QUANTITY_PAGE.search(quantity_page.text) else 0)
            + anchor.score * 0.05
        )
        year_match = _YEAR.search(anchor.text)
        if year_match:
            group_score += int(year_match.group(1)) / 10000
        ranked_groups.append((group_score, label, [anchor, product_page, quantity_page]))

    opening_year_match = re.match(r"(\d{4})-", opening_date or "")
    opening_year = int(opening_year_match.group(1)) if opening_year_match else None

    def group_priority(row: tuple[float, str, list[EvidenceChunk]]) -> tuple[bool, int, float]:
        score, _, chunks = row
        date_headers = [page for page in chunks if _YEAR.search(page.text)]
        year = int(_YEAR.search(date_headers[0].text).group(1)) if date_headers else -1
        in_window = opening_year is None or (year >= 0 and opening_year - 3 <= year <= opening_year)
        return (in_window, year, score)

    ordered_groups = sorted(ranked_groups, key=group_priority, reverse=True)
    used_years: set[str] = set()
    chosen_groups: list[tuple[float, str, list[EvidenceChunk]]] = []
    # Prefer dated contract groups first; undated specifications must not crowd out
    # order headers from distinct calendar years.
    for group in ordered_groups:
        anchor = group[2][0]
        year_match = _YEAR.search(anchor.text)
        year = year_match.group(1) if year_match else "unknown"
        if year != "unknown" and year not in used_years:
            chosen_groups.append(group)
            used_years.add(year)
        if len(chosen_groups) >= 3:
            break
    if len(chosen_groups) < 3:
        chosen_keys = {group[1] for group in chosen_groups}
        for group in ordered_groups:
            if group[1] in chosen_keys:
                continue
            anchor = group[2][0]
            if _YEAR.search(anchor.text):
                continue
            chosen_groups.append(group)
            chosen_keys.add(group[1])
            if len(chosen_groups) >= 3:
                break
    if len(chosen_groups) < 3:
        chosen_keys = {group[1] for group in chosen_groups}
        for group in ordered_groups:
            if group[1] in chosen_keys:
                continue
            chosen_groups.append(group)
            chosen_keys.add(group[1])
            if len(chosen_groups) >= 3:
                break
    for group_score, label, chunks in chosen_groups:
        for page in chunks:
            add(page, label, group_score)

    # Backfill with the best contract/product/delivery matches, including invoices or CRAC pages.
    general_rank = sorted(
        usable,
        key=lambda page: max(rank[id(page)][0], rank[id(page)][1], rank[id(page)][2]) + page.score * 0.05,
        reverse=True,
    )
    for page in general_rank:
        if len(selected) >= max_pages:
            break
        if (page.source_file, page.page) not in selected:
            scores = rank[id(page)]
            add(page, "transaction evidence", max(scores))

    return list(selected.values())[:max_pages]
