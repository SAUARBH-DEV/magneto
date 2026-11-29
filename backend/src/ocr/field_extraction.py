"""Label-aware, unit-aware extraction of the nine motor nameplate fields.

This module never loads the passport database, never infers magnet chemistry,
and never upgrades an OCR transcription to a verified fact. Numeric evidence is
accepted only when a value and a unit/label are on the same OCR line or on a
nearby line with compatible image coordinates. A strictly gated, additive table
model may supply evidence for otherwise-UNKNOWN numeric fields using bounding-
box geometry. Conflicting plausible values are rejected as UNKNOWN rather than
resolved by confidence.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Iterator, Sequence

__all__ = ["OCRLine", "extract_target_fields"]

TARGET_FIELDS: tuple[str, ...] = (
    "manufacturer",
    "model",
    "serial_number",
    "manufacturing_year",
    "rated_power_kw",
    "rated_voltage_v",
    "rated_current_a",
    "rated_speed_rpm",
    "frequency_hz",
)

UNKNOWN = "UNKNOWN"
# Reserved for schema use only. OCR must never infer NOT_APPLICABLE.
NOT_APPLICABLE = "NOT_APPLICABLE"

_ORIGIN = "ocr_extracted"
_VERIFIED_EXTRACTED = "extracted"
_VERIFICATION_UNKNOWN = "unknown"
_STATUS = "unverified"

_SENTINELS = frozenset({UNKNOWN, "UNVERIFIED", NOT_APPLICABLE})
_CHEMISTRY_RE = re.compile(
    r"\b(?:NdFeB|SmCo|AlNiCo|Ferrite|Nd|Sm|rare\s*earth|"
    r"magnet\s*(?:composition|grade)|N\d{2}[MHS]{0,2})\b",
    re.IGNORECASE,
)

_LABEL_PATTERNS: dict[str, tuple[str, ...]] = {
    "manufacturer": (
        r"\bmanufacturer\b",
        r"\bmanufactured\s+by\b",
        r"\bmfr\b",
        r"\bmake\b",
        r"\bbrand\b",
    ),
    "model": (
        r"\bmodel\b",
        r"\bmdl\b",
        r"\btype\b",
        r"\bdesign\b",
        r"\bseries\b",
    ),
    "serial_number": (
        r"\bserial(?:\s*(?:no\.?|number))?\b",
        r"\bs\s*/?\s*n\b",
        r"\bsr\.?\s*no\b",
    ),
    "manufacturing_year": (
        r"\bmanufacturing\s*(?:year|date)?\b",
        r"\bmanufactured\s*(?:year|date)?\b",
        r"\bmfg\s*year\b",
        r"\byear\s*of\s*mfg\b",
        r"\byom\b",
        r"\bmfd\b",
        r"\byear\b",
    ),
    "rated_power_kw": (
        r"\brated\s+power\b",
        r"\bpower\b",
        r"\brated\s+output\b",
        r"\boutput\b",
        r"\bkilowatts?\b",
        r"\bkw\b",
    ),
    "rated_voltage_v": (
        r"\brated\s+voltage\b",
        r"\bvoltage\b",
        r"\bvolts?\b",
        r"\bv\b",
    ),
    "rated_current_a": (
        r"\brated\s+current\b",
        r"\bcurrent\b",
        r"\bamperes?\b",
        r"\bamps?\b",
        r"\ba\b",
    ),
    "rated_speed_rpm": (
        r"\brated\s+speed\b",
        r"\bspeed\b",
        r"\brpm\b",
        r"\br\s*/\s*min\b",
        r"\brevolutions?\s+per\s+minute\b",
    ),
    "frequency_hz": (
        r"\brated\s+frequency\b",
        r"\bfrequency\b",
        r"\bfreq\b",
        r"\bhertz\b",
        r"\bhz\b",
    ),
}

_UNIT_PATTERNS: dict[str, re.Pattern[str]] = {
    "rated_power_kw": re.compile(
        r"(?<![A-Za-z])(?:kilowatts?|kW|KW|Kw|watts?|W|w)(?![A-Za-z])",
        re.IGNORECASE,
    ),
    "rated_voltage_v": re.compile(
        r"(?<![A-Za-z])(?:volts?|V|v)(?![A-Za-z])", re.IGNORECASE
    ),
    "rated_current_a": re.compile(
        r"(?<![A-Za-z])(?:amperes?|amps?|A|a)(?![A-Za-z])", re.IGNORECASE
    ),
    "rated_speed_rpm": re.compile(
        r"(?<![A-Za-z])(?:r\s*/\s*min|rev\s*/\s*min|"
        r"revolutions?\s+per\s+minute|rpm)(?![A-Za-z])",
        re.IGNORECASE,
    ),
    "frequency_hz": re.compile(
        r"(?<![A-Za-z])(?:hertz|Hz)(?![A-Za-z])", re.IGNORECASE
    ),
}

_NUMBER_RE = re.compile(
    r"(?<![\d.])(?P<num>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d{1,3})?)(?!\d)"
)
_ALL_LABEL_RES = [
    re.compile(pattern, re.IGNORECASE)
    for patterns in _LABEL_PATTERNS.values()
    for pattern in patterns
]
_UNIT_DISTANCE = 18
_ADJACENT_INDEX_GAP_WITH_BOX = 6
_ADJACENT_INDEX_GAP_WITHOUT_BOX = 2
_ADJACENT_PIXEL_GAP = 40.0
_COLUMN_TOLERANCE = 40.0
_MIN_NUMERIC_CONFIDENCE = 0.2

# Table-aware parsing is strictly additive. It is used only to supply evidence
# when the existing scalar path has no reliable match, and it never changes the
# public response shape.
_TABLE_MIN_CONFIDENCE = 0.2
_TABLE_ROW_TOLERANCE = 12.0
_TABLE_COLUMN_TOLERANCE = 18.0
_TABLE_HEADER_TOLERANCE = 20.0
_TABLE_MIN_RATING_ROWS = 3
_TABLE_MIN_COLUMNS = 4
_TABLE_HEADER_PATTERNS: dict[str, re.Pattern[str]] = {
    "rated_power_kw": re.compile(r"^(?:kilowatts?|kw)\s*\.?$", re.IGNORECASE),
    "rated_speed_rpm": re.compile(
        r"^(?:rpm|r\s*/\s*min|revolutions?\s+per\s+minute|"
        r"min\s*['’]?\s*-?\s*1?)\s*\.?$",
        re.IGNORECASE,
    ),
    "frequency_hz": re.compile(r"^(?:hertz|hz)\s*\.?$", re.IGNORECASE),
    "rated_voltage_v": re.compile(r"^(?:volts?|v)\s*\.?$", re.IGNORECASE),
    "rated_current_a": re.compile(
        r"^(?:amperes?|amps?|a)\s*\.?$", re.IGNORECASE
    ),
    "power_factor": re.compile(r"^pf\b.*$", re.IGNORECASE),
}
_VOLTAGE_SINGLE_RE = re.compile(r"^\d{3},?$", re.IGNORECASE)
_VOLTAGE_PAIR_RE = re.compile(
    r"^\d{3}\s*/\s*\d{3}\s*[^\d]*$", re.IGNORECASE
)
_VOLTAGE_GARBLED_RE = re.compile(r"^\d{7}[^\d]*$", re.IGNORECASE)
_FREQUENCY_CELL_RE = re.compile(r"^\d{1,3},?$", re.IGNORECASE)
_SINGLE_VALUE_RE = re.compile(
    r"^\d{1,4}(?:[.,]\d{1,3})?[^\d]*$", re.IGNORECASE
)
_PAIR_VALUE_RE = re.compile(
    r"^\s*(?P<first>\d+(?:[.,]\d+)?)\s*/\s*"
    r"(?P<second>\d+(?:[.,]\d+)?)\s*(?P<tail>[^\d]*)\s*$"
)
_TABLE_FIELDS = (
    "rated_voltage_v",
    "frequency_hz",
    "rated_power_kw",
    "rated_speed_rpm",
    "rated_current_a",
)


@dataclass(frozen=True)
class OCRLine:
    """One OCR line with its actual confidence and optional source metadata."""

    text: str
    confidence: float | None = None
    bbox: tuple[tuple[float, float], ...] | None = None
    variant_index: int | None = None


@dataclass(frozen=True)
class FieldMatch:
    """A successfully parsed field with its source-line confidence."""

    value: str | int | float
    confidence: float | None
    notes: str


def _normalise_text(text: str) -> str:
    return re.sub(r"\s+", " ", str(text).replace("\u00a0", " ")).strip()


def _to_float(token: str) -> float | None:
    if re.fullmatch(r"\d{1,3}(?:,\d{3})+", token):
        return float(token.replace(",", ""))
    try:
        return float(token.replace(",", "."))
    except ValueError:
        return None


def _normalise_number(value: float) -> int | float:
    rounded = round(value, 6)
    return int(rounded) if float(rounded).is_integer() else rounded


def _is_sentinel(value: str) -> bool:
    return value.strip().upper() in _SENTINELS


def _is_chemistry(value: str) -> bool:
    return bool(_CHEMISTRY_RE.search(value))


def _confidence_key(confidence: float | None) -> float:
    """Keep a real 0.0 confidence distinct from a missing confidence."""
    return -1.0 if confidence is None else confidence


def _bbox_bounds(
    bbox: tuple[tuple[float, float], ...],
) -> tuple[float, float, float, float]:
    xs = [float(point[0]) for point in bbox]
    ys = [float(point[1]) for point in bbox]
    return min(xs), max(xs), min(ys), max(ys)


def _is_nearby_line(
    first_index: int,
    first: OCRLine,
    second_index: int,
    second: OCRLine,
) -> bool:
    """Return whether two OCR lines are close enough for evidence association."""
    if first.variant_index is not None and second.variant_index is not None:
        if first.variant_index != second.variant_index:
            return False

    if first.bbox is None or second.bbox is None:
        return abs(first_index - second_index) <= _ADJACENT_INDEX_GAP_WITHOUT_BOX
    if abs(first_index - second_index) > _ADJACENT_INDEX_GAP_WITH_BOX:
        return False

    try:
        fx0, fx1, fy0, fy1 = _bbox_bounds(first.bbox)
        sx0, sx1, sy0, sy1 = _bbox_bounds(second.bbox)
    except (TypeError, ValueError, IndexError):
        return abs(first_index - second_index) <= _ADJACENT_INDEX_GAP_WITHOUT_BOX

    vertical_gap = max(sy0 - fy1, fy0 - sy1, 0.0)
    if vertical_gap > _ADJACENT_PIXEL_GAP:
        return False
    horizontal_overlap = min(fx1, sx1) - max(fx0, sx0)
    if horizontal_overlap > 0:
        return True
    return abs(((fx0 + fx1) / 2.0) - ((sx0 + sx1) / 2.0)) <= (
        _COLUMN_TOLERANCE / 2.0
    )


def _nearby_lines(index: int, lines: Sequence[OCRLine]) -> Iterator[tuple[int, OCRLine]]:
    limit = (
        _ADJACENT_INDEX_GAP_WITH_BOX
        if lines[index].bbox is not None
        else _ADJACENT_INDEX_GAP_WITHOUT_BOX
    )
    for offset in range(1, limit + 1):
        for candidate in (index + offset, index - offset):
            if 0 <= candidate < len(lines) and _is_nearby_line(
                index, lines[index], candidate, lines[candidate]
            ):
                yield candidate, lines[candidate]


def _label_matches(field: str, text: str) -> list[re.Match[str]]:
    matches: list[re.Match[str]] = []
    for pattern in _LABEL_PATTERNS[field]:
        match = re.search(pattern, text, re.IGNORECASE)
        if match is not None:
            matches.append(match)
    return matches


def _has_nameplate_context(index: int, lines: Sequence[OCRLine]) -> bool:
    """Require a nearby label or unit before accepting a bare four-digit year."""
    for _candidate, line in _nearby_lines(index, lines):
        text = _normalise_text(line.text)
        if any(pattern.search(text) for pattern in _ALL_LABEL_RES):
            return True
        if any(pattern.search(text) for pattern in _UNIT_PATTERNS.values()):
            return True
    return False


def _after_label(text: str, match: re.Match[str]) -> str:
    rest = text[match.end() :]
    return re.sub(r"^[\s:;=#\-]+", "", rest).strip()


def _truncate_at_next_label(value: str) -> str:
    cut = len(value)
    for pattern in _ALL_LABEL_RES:
        match = pattern.search(value)
        if not match:
            continue
        start = match.start()
        if start == 0 or start >= cut:
            continue
        previous = value[start - 1]
        following = value[match.end() : match.end() + 1]
        if not (previous.isspace() or previous in ":;=#-|"):
            continue
        if following and following not in ":;=# \t":
            continue
        cut = start
    return value[:cut].strip()


def _clean_text_value(field: str, raw: str) -> str | None:
    value = _truncate_at_next_label(_normalise_text(raw))
    value = value.strip(" .,:;=#-\t")
    if not value or len(value) > 96:
        return None
    if _is_sentinel(value) or _is_chemistry(value):
        return None

    letters = sum(char.isalpha() for char in value)
    digits = sum(char.isdigit() for char in value)
    if field in {"model", "serial_number"}:
        # Short alphanumeric codes such as 80M2-4 are legitimate. Require one
        # letter and one digit, while still rejecting pure words and pure
        # numbers for these fields.
        if letters < 1 or digits < 1:
            return None
        if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
            return None
    elif letters < 2:
        return None
    if any(not (char.isalnum() or char in " .,-/&#_()+") for char in value):
        return None
    return value


def _best_candidate(candidates: list[FieldMatch]) -> FieldMatch | None:
    """Deduplicate equivalent readings and reject distinct conflicts."""
    unique: dict[str, FieldMatch] = {}
    for candidate in candidates:
        key = " ".join(str(candidate.value).casefold().split())
        current = unique.get(key)
        if current is None or _confidence_key(candidate.confidence) > _confidence_key(
            current.confidence
        ):
            unique[key] = candidate
    if len(unique) != 1:
        return None
    return next(iter(unique.values()))


def _find_text_match(field: str, lines: Sequence[OCRLine]) -> FieldMatch | None:
    candidates: list[FieldMatch] = []
    for index, line in enumerate(lines):
        text = _normalise_text(line.text)
        for pattern in _LABEL_PATTERNS[field]:
            label_match = re.search(pattern, text, re.IGNORECASE)
            if not label_match:
                continue
            raw = _after_label(text, label_match)
            source = line
            if not raw:
                for _candidate, nearby in _nearby_lines(index, lines):
                    source = nearby
                    raw = source.text
                    break
            value = _clean_text_value(field, raw)
            if value is not None:
                candidates.append(
                    FieldMatch(
                        value=value,
                        confidence=source.confidence,
                        notes="Label-aware OCR match; unverified transcription.",
                    )
                )
            break
    return _best_candidate(candidates)


def _year_values(text: str) -> list[int]:
    current_year = datetime.now(timezone.utc).year + 1
    years: list[int] = []
    for match in _NUMBER_RE.finditer(text):
        token = match.group("num")
        if not re.fullmatch(r"\d{4}", token):
            continue
        year = int(token)
        if 1900 <= year <= current_year:
            years.append(year)
    return years


def _find_year_match(lines: Sequence[OCRLine]) -> FieldMatch | None:
    candidates: list[FieldMatch] = []
    for index, line in enumerate(lines):
        text = _normalise_text(line.text)
        labelled = any(
            re.search(pattern, text, re.IGNORECASE)
            for pattern in _LABEL_PATTERNS["manufacturing_year"]
        )
        source = line
        years = _year_values(text)
        if labelled:
            if not years:
                for _candidate, nearby in _nearby_lines(index, lines):
                    nearby_years = _year_values(nearby.text)
                    if nearby_years:
                        source = nearby
                        years = nearby_years
                        break
            notes = "Label-aware OCR match; unverified transcription."
        else:
            if not years or not _has_nameplate_context(index, lines):
                continue
            notes = "Context-supported OCR match; unverified transcription."

        for year in sorted(set(years)):
            candidates.append(
                FieldMatch(value=year, confidence=source.confidence, notes=notes)
            )
    return _best_candidate(candidates)


def _numeric_is_valid(field: str, value: float) -> bool:
    if field == "rated_power_kw":
        return value >= 0
    if field == "rated_voltage_v":
        return value > 0
    if field == "rated_current_a":
        return value >= 0
    if field == "rated_speed_rpm":
        return value >= 0
    if field == "frequency_hz":
        return value >= 0
    return False


def _find_numeric_match(field: str, lines: Sequence[OCRLine]) -> FieldMatch | None:
    """Collect all supported numeric evidence, then reject conflicts."""
    unit_pattern = _UNIT_PATTERNS[field]
    raw_candidates: list[tuple[float, str, OCRLine]] = []

    for index, line in enumerate(lines):
        if (
            line.confidence is not None
            and line.confidence < _MIN_NUMERIC_CONFIDENCE
        ):
            continue
        text = _normalise_text(line.text)
        unit_matches = list(unit_pattern.finditer(text))
        label_matches = _label_matches(field, text)
        number_matches = list(_NUMBER_RE.finditer(text))
        handled_spans: set[tuple[int, int]] = set()

        for number_match in number_matches:
            nearby_units = [
                unit
                for unit in unit_matches
                if abs(number_match.start() - unit.start()) <= _UNIT_DISTANCE
            ]
            if not nearby_units:
                continue
            number = _to_float(number_match.group("num"))
            if number is None:
                continue
            raw_candidates.append(
                (number, nearby_units[0].group(0).casefold(), line)
            )
            handled_spans.add((number_match.start(), number_match.end()))

        if not handled_spans and field != "rated_power_kw" and label_matches:
            rest = _truncate_at_next_label(_after_label(text, label_matches[0]))
            for number_match in _NUMBER_RE.finditer(rest):
                number = _to_float(number_match.group("num"))
                if number is not None:
                    raw_candidates.append((number, "label", line))
            handled_spans.update(
                (match.start(), match.end()) for match in number_matches
            )

        for number_match in number_matches:
            if (number_match.start(), number_match.end()) in handled_spans:
                continue
            number = _to_float(number_match.group("num"))
            if number is None:
                continue

            evidence: str | None = None
            for _candidate, other in _nearby_lines(index, lines):
                other_text = _normalise_text(other.text)
                # A separate evidence line must be a unit/label line. A line
                # that already carries its own numeric reading belongs to that
                # reading and must not be borrowed by another field.
                if _NUMBER_RE.search(other_text):
                    continue
                other_units = list(unit_pattern.finditer(other_text))
                if other_units:
                    evidence = other_units[0].group(0).casefold()
                    break
                if _label_matches(field, other_text):
                    evidence = "label"
                    break
            if evidence is not None:
                raw_candidates.append((number, evidence, line))

    values: list[tuple[float, bool, OCRLine]] = []
    for number, unit, source in raw_candidates:
        converted = False
        if field == "rated_power_kw" and (unit.startswith("w") or "watt" in unit):
            number /= 1000.0
            converted = True
        if _numeric_is_valid(field, number):
            values.append((number, converted, source))

    unique_values = {_normalise_number(value) for value, _converted, _source in values}
    if len(unique_values) != 1:
        return None

    expected = next(iter(unique_values))
    matching = [entry for entry in values if _normalise_number(entry[0]) == expected]
    chosen = max(
        matching,
        key=lambda entry: (
            _confidence_key(entry[2].confidence),
            entry[1],
        ),
    )
    notes = (
        "Unit-aware OCR match converted from W to kW; unverified transcription."
        if chosen[1]
        else "Label/unit-aware OCR match; unverified transcription."
    )
    return FieldMatch(
        value=expected,
        confidence=chosen[2].confidence,
        notes=notes,
    )


@dataclass
class _TableCell:
    """Internal OCR token with geometry for table analysis."""

    line: OCRLine
    x0: float
    x1: float
    y0: float
    y1: float
    cx: float
    cy: float
    column: str | None = None


@dataclass(frozen=True)
class _CellValue:
    """Conservative interpretation of one table cell."""

    text: str
    confidence: float | None
    pair: tuple[float, float] | None
    scalars: tuple[float, ...]
    ambiguous: bool


@dataclass(frozen=True)
class _RatingRow:
    """One detected rating row with field-keyed cell evidence."""

    index: int
    y0: float
    y1: float
    cells: dict[str, tuple[_CellValue, ...]]


@dataclass(frozen=True)
class _TableModel:
    """Internal table interpretation; never exposed publicly."""

    rows: tuple[_RatingRow, ...]
    column_centres: tuple[float, ...]
    field_columns: dict[str, float | None]
    headers: dict[str, str]
    ambiguous_cells: tuple[str, ...]


def _table_cell(line: OCRLine) -> _TableCell | None:
    if line.bbox is None:
        return None
    if (
        line.confidence is not None
        and line.confidence < _TABLE_MIN_CONFIDENCE
    ):
        return None
    try:
        x0, x1, y0, y1 = _bbox_bounds(line.bbox)
    except (TypeError, ValueError, IndexError):
        return None
    return _TableCell(
        line=line,
        x0=x0,
        x1=x1,
        y0=y0,
        y1=y1,
        cx=(x0 + x1) / 2.0,
        cy=(y0 + y1) / 2.0,
    )


def _cluster_table_cells(
    cells: list[_TableCell], axis: str, tolerance: float
) -> list[list[_TableCell]]:
    """Group cells by a running centre value without deduplicating text."""
    groups: list[list[_TableCell]] = []
    means: list[float] = []
    ordered = sorted(
        cells, key=lambda cell: cell.cx if axis == "x" else cell.cy
    )
    for cell in ordered:
        value = cell.cx if axis == "x" else cell.cy
        if groups and abs(value - means[-1]) <= tolerance:
            groups[-1].append(cell)
            means[-1] = sum(
                item.cx if axis == "x" else item.cy for item in groups[-1]
            ) / len(groups[-1])
        else:
            groups.append([cell])
            means.append(value)
    return groups


def _group_rows(
    lines: Sequence[OCRLine], tolerance: float = _TABLE_ROW_TOLERANCE
) -> tuple[tuple[OCRLine, ...], ...]:
    """Return bbox-based row groups, preserving spatially separate duplicates."""
    cells = [cell for line in lines if (cell := _table_cell(line)) is not None]
    return tuple(
        tuple(cell.line for cell in group)
        for group in _cluster_table_cells(cells, "y", tolerance)
    )


def _group_columns(
    lines: Sequence[OCRLine], tolerance: float = _TABLE_COLUMN_TOLERANCE
) -> tuple[tuple[OCRLine, ...], ...]:
    """Return bbox-based column groups, preserving spatially separate duplicates."""
    cells = [cell for line in lines if (cell := _table_cell(line)) is not None]
    return tuple(
        tuple(cell.line for cell in group)
        for group in _cluster_table_cells(cells, "x", tolerance)
    )


def _header_key(text: str) -> str | None:
    normalised = _normalise_text(text)
    for key, pattern in _TABLE_HEADER_PATTERNS.items():
        if pattern.fullmatch(normalised):
            return key
    return None


def _looks_voltage_text(text: str) -> bool:
    normalised = _normalise_text(text)
    return bool(
        _VOLTAGE_SINGLE_RE.fullmatch(normalised)
        or _VOLTAGE_PAIR_RE.fullmatch(normalised)
        or _VOLTAGE_GARBLED_RE.fullmatch(normalised)
    )


def _looks_frequency_text(text: str) -> bool:
    return bool(_FREQUENCY_CELL_RE.fullmatch(_normalise_text(text)))


def _looks_numeric_text(text: str) -> bool:
    return bool(_SINGLE_VALUE_RE.fullmatch(_normalise_text(text)))


def _looks_current_text(text: str) -> bool:
    normalised = _normalise_text(text)
    return any(char.isdigit() for char in normalised) and (
        "." in normalised or "/" in normalised
    )


def _cell_matches_field(field: str, text: str) -> bool:
    if field == "rated_voltage_v":
        return _looks_voltage_text(text)
    if field == "frequency_hz":
        return _looks_frequency_text(text)
    if field in {"rated_power_kw", "rated_speed_rpm"}:
        return _looks_numeric_text(text)
    if field == "rated_current_a":
        return _looks_current_text(text)
    return False


def _cell_value(line: OCRLine) -> _CellValue:
    text = _normalise_text(line.text)
    pair_match = _PAIR_VALUE_RE.fullmatch(text)
    if pair_match is not None:
        first = _to_float(pair_match.group("first"))
        second = _to_float(pair_match.group("second"))
        if first is not None and second is not None:
            return _CellValue(
                text=text,
                confidence=line.confidence,
                pair=(first, second),
                scalars=(),
                ambiguous=False,
            )
    if _SINGLE_VALUE_RE.fullmatch(text):
        token = text.rstrip(" .,:;_#-+()")
        number = _to_float(token)
        if number is not None:
            return _CellValue(
                text=text,
                confidence=line.confidence,
                pair=None,
                scalars=(number,),
                ambiguous=False,
            )
    return _CellValue(
        text=text,
        confidence=line.confidence,
        pair=None,
        scalars=(),
        ambiguous=True,
    )


def _overlaps_row(cell: _TableCell, y0: float, y1: float) -> bool:
    overlap = min(cell.y1, y1) - max(cell.y0, y0)
    if overlap <= 0:
        return False
    height = min(cell.y1 - cell.y0, y1 - y0)
    return overlap >= max(4.0, 0.25 * height)


def _table_scalar_number(value: _CellValue, field: str) -> float | None:
    if value.ambiguous or value.pair is not None or len(value.scalars) != 1:
        return None
    number = value.scalars[0]
    return number if _numeric_is_valid(field, number) else None


def _analyse_table(lines: Sequence[OCRLine]) -> _TableModel | None:
    """Build a strictly gated internal table model from bbox geometry."""
    cells = [cell for line in lines if (cell := _table_cell(line)) is not None]
    if len(cells) < 12:
        return None
    variants = {
        cell.line.variant_index
        for cell in cells
        if cell.line.variant_index is not None
    }
    if len(variants) > 1:
        return None

    column_groups = _cluster_table_cells(
        cells, "x", _TABLE_COLUMN_TOLERANCE
    )
    if len(column_groups) < _TABLE_MIN_COLUMNS:
        return None
    column_centres = tuple(
        round(sum(cell.cx for cell in group) / len(group), 3)
        for group in column_groups
    )

    headers: dict[str, str] = {}
    for cell in cells:
        key = _header_key(cell.line.text)
        if key is not None and key not in headers:
            headers[key] = cell.line.text
    if "rated_power_kw" not in headers or len(headers) < 2:
        return None

    def anchor(key: str) -> _TableCell | None:
        for cell in cells:
            if _header_key(cell.line.text) == key:
                return cell
        return None

    power = anchor("rated_power_kw")
    speed = anchor("rated_speed_rpm")
    pf = anchor("power_factor")
    if power is None:
        return None

    voltage_cells = [
        cell
        for cell in cells
        if cell.cx < power.cx - _TABLE_HEADER_TOLERANCE
        and _looks_voltage_text(cell.line.text)
    ]
    if len(voltage_cells) < _TABLE_MIN_RATING_ROWS:
        return None
    voltage_lo = min(cell.cx for cell in voltage_cells) - 10.0
    voltage_hi = max(cell.cx for cell in voltage_cells) + 10.0

    frequency_cells = [
        cell
        for cell in cells
        if voltage_hi < cell.cx < power.cx - _TABLE_HEADER_TOLERANCE
        and _looks_frequency_text(cell.line.text)
    ]
    if len(frequency_cells) < 2:
        return None

    current_lo = (
        speed.cx + _TABLE_HEADER_TOLERANCE
        if speed is not None
        else power.cx + _TABLE_HEADER_TOLERANCE
    )
    current_hi = (
        pf.cx - _TABLE_HEADER_TOLERANCE if pf is not None else None
    )
    current_cells = [
        cell
        for cell in cells
        if cell.cx > current_lo
        and (current_hi is None or cell.cx < current_hi)
        and _looks_current_text(cell.line.text)
    ]
    if len(current_cells) < _TABLE_MIN_RATING_ROWS:
        return None

    power_value_cells = [
        cell
        for cell in cells
        if abs(cell.cx - power.cx) <= _TABLE_HEADER_TOLERANCE
        and _header_key(cell.line.text) is None
        and _looks_numeric_text(cell.line.text)
    ]
    if len(power_value_cells) < 2:
        return None

    speed_value_cells: list[_TableCell] = []
    if speed is not None:
        speed_value_cells = [
            cell
            for cell in cells
            if abs(cell.cx - speed.cx) <= _TABLE_HEADER_TOLERANCE
            and _header_key(cell.line.text) is None
            and _looks_numeric_text(cell.line.text)
        ]
        if not speed_value_cells:
            return None

    bands: dict[str, tuple[float, float]] = {
        "rated_voltage_v": (voltage_lo, voltage_hi),
        "frequency_hz": (
            voltage_hi,
            power.cx - _TABLE_HEADER_TOLERANCE,
        ),
        "rated_power_kw": (
            power.cx - _TABLE_HEADER_TOLERANCE,
            power.cx + _TABLE_HEADER_TOLERANCE,
        ),
        "rated_current_a": (
            current_lo,
            current_hi if current_hi is not None else float("inf"),
        ),
    }
    if speed is not None:
        bands["rated_speed_rpm"] = (
            speed.cx - _TABLE_HEADER_TOLERANCE,
            speed.cx + _TABLE_HEADER_TOLERANCE,
        )

    for cell in cells:
        if _header_key(cell.line.text) is not None:
            continue
        text = _normalise_text(cell.line.text)
        for field, (low, high) in bands.items():
            if low <= cell.cx <= high and _cell_matches_field(field, text):
                cell.column = field
                break

    anchors = [
        cell
        for cell in voltage_cells
        if cell.column == "rated_voltage_v"
    ]
    if len(anchors) < _TABLE_MIN_RATING_ROWS:
        return None
    anchors.sort(key=lambda cell: (cell.y0, cell.cx))

    rows: list[_RatingRow] = []
    for index, anchor in enumerate(anchors):
        by_field: dict[str, tuple[_CellValue, ...]] = {}
        for field in _TABLE_FIELDS:
            matches = [
                cell
                for cell in cells
                if cell.column == field and _overlaps_row(cell, anchor.y0, anchor.y1)
            ]
            matches.sort(key=lambda cell: (cell.cx, cell.y0))
            by_field[field] = tuple(_cell_value(cell.line) for cell in matches)
        rows.append(
            _RatingRow(
                index=index,
                y0=anchor.y0,
                y1=anchor.y1,
                cells=by_field,
            )
        )

    ambiguous: list[str] = []
    for row in rows:
        for values in row.cells.values():
            for value in values:
                if value.ambiguous and value.text not in ambiguous:
                    ambiguous.append(value.text)

    field_columns: dict[str, float | None] = {
        "rated_voltage_v": (voltage_lo + voltage_hi) / 2.0,
        "frequency_hz": (voltage_hi + power.cx - _TABLE_HEADER_TOLERANCE) / 2.0,
        "rated_power_kw": power.cx,
        "rated_speed_rpm": speed.cx if speed is not None else None,
        "rated_current_a": (
            (current_lo + current_hi) / 2.0
            if current_hi is not None
            else current_lo
        ),
    }
    return _TableModel(
        rows=tuple(rows),
        column_centres=column_centres,
        field_columns=field_columns,
        headers=headers,
        ambiguous_cells=tuple(ambiguous),
    )


def _table_scalar_match(field: str, model: _TableModel) -> FieldMatch | None:
    """Resolve a scalar only when every rating row agrees unambiguously."""
    if field not in model.field_columns:
        return None
    values: list[tuple[float, float | None]] = []
    for row in model.rows:
        cells = row.cells.get(field, ())
        if len(cells) != 1:
            return None
        number = _table_scalar_number(cells[0], field)
        if number is None:
            return None
        values.append((number, cells[0].confidence))
    unique_values = {_normalise_number(value) for value, _confidence in values}
    if len(unique_values) != 1:
        return None
    expected = next(iter(unique_values))
    chosen = max(values, key=lambda entry: _confidence_key(entry[1]))
    return FieldMatch(
        value=expected,
        confidence=chosen[1],
        notes="Table-aware OCR match; unverified transcription.",
    )


def _unknown_field(field: str) -> dict[str, Any]:
    return {
        "value": UNKNOWN,
        "origin": _ORIGIN,
        "verification": _VERIFICATION_UNKNOWN,
        "confidence": None,
        "evidence_ref": None,
        "status": _STATUS,
        "notes": f"No reliable OCR match for {field}; UNKNOWN preserved.",
    }


def _extracted_field(
    match: FieldMatch, evidence_ref: str | None
) -> dict[str, Any]:
    return {
        "value": match.value,
        "origin": _ORIGIN,
        "verification": _VERIFIED_EXTRACTED,
        "confidence": match.confidence,
        "evidence_ref": evidence_ref,
        "status": _STATUS,
        "notes": match.notes,
    }


def extract_target_fields(
    lines: Sequence[OCRLine], evidence_ref: str | None
) -> dict[str, dict[str, Any]]:
    """Extract only the nine target fields from OCR lines.

    The existing scalar parser always runs first. Table geometry is consulted
    only for fields that remain unresolved, and a scalar match is never
    replaced by table evidence.
    """
    matches: dict[str, FieldMatch | None] = {}
    for field in TARGET_FIELDS:
        if field in {"manufacturer", "model", "serial_number"}:
            matches[field] = _find_text_match(field, lines)
        elif field == "manufacturing_year":
            matches[field] = _find_year_match(lines)
        else:
            matches[field] = _find_numeric_match(field, lines)

    unresolved_table_fields = [
        field for field in _TABLE_FIELDS if matches.get(field) is None
    ]
    if unresolved_table_fields:
        table = _analyse_table(lines)
        if table is not None:
            for field in unresolved_table_fields:
                table_match = _table_scalar_match(field, table)
                if table_match is not None:
                    matches[field] = table_match

    return {
        field: (
            _extracted_field(match, evidence_ref)
            if match is not None
            else _unknown_field(field)
        )
        for field, match in matches.items()
    }
