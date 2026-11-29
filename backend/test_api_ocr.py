r"""Focused tests for the additive POST /ocr/extract endpoint.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_ocr.py -v

EasyOCR is always mocked here. No real model is downloaded or initialized, and
no test writes to the passport database or to disk.
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any

import cv2
import easyocr
import numpy as np
import pytest
from fastapi.testclient import TestClient

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
for path in (str(SRC_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

import main as main_module  # noqa: E402
import ocr.ocr as ocr_module  # noqa: E402
from main import app  # noqa: E402
from ocr.field_extraction import (  # noqa: E402
    OCRLine,
    TARGET_FIELDS,
    _analyse_table,
    _group_columns,
    _group_rows,
    _header_key,
    _overlaps_row,
    _table_cell,
    _table_scalar_match,
    extract_target_fields,
)
from ocr.preprocessing import preprocess_image  # noqa: E402
from passport_lookup import lookup_passport  # noqa: E402

client = TestClient(app)

QR_IMAGE = PROJECT_DIR / "dataset" / "raw" / "qr_codes" / "MAGNETO-MTR-001.png"
NON_QR_IMAGE = PROJECT_DIR / "test_images" / "motor_test.jpg"
DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.json"
LEGACY_DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"

EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"

FIELD_KEYS = {
    "value",
    "origin",
    "verification",
    "confidence",
    "evidence_ref",
    "status",
    "notes",
}
SCREENING_KEYS = {
    "motor_id",
    "screening_version",
    "screening_status",
    "screening_findings",
    "missing_information",
    "evidence_quality",
    "screening_explanation",
}
DECISION_KEYS = {
    "motor_id",
    "decision_version",
    "recommended_pathway",
    "decision_status",
    "alternative_pathways",
    "decision_findings",
    "required_additional_evidence",
    "decision_explanation",
    "demo_data_warning",
}

ALL_LINES: list[tuple[str, float]] = [
    ("MANUFACTURER: MAGNETO INDUSTRIES", 0.98),
    ("MODEL: MAG-PMSM-001", 0.97),
    ("S/N: DEMO-SN-001", 0.96),
    ("MFG YEAR: 2021", 0.95),
    ("RATED POWER 5.5 kW", 0.94),
    ("RATED VOLTAGE 415 V", 0.93),
    ("RATED CURRENT 12.5 A", 0.92),
    ("RATED SPEED 1500 RPM", 0.91),
    ("FREQUENCY 50 Hz", 0.90),
]


class FakeReader:
    """Stand-in for easyocr.Reader with deterministic, pre-supplied lines."""

    def __init__(self, *_args: Any, **_kwargs: Any) -> None:
        self.lines: list[tuple[str, float]] = list(ALL_LINES)
        self.calls = 0

    def readtext(self, _image: Any, **_kwargs: Any) -> list[tuple[str, float]]:
        self.calls += 1
        return list(self.lines)


@pytest.fixture(autouse=True)
def mocked_easyocr(monkeypatch: pytest.MonkeyPatch) -> FakeReader:
    """Replace EasyOCR before any lazy reader initialization can occur."""
    monkeypatch.setattr(ocr_module, "_READER", None)
    fake = FakeReader()
    monkeypatch.setattr(easyocr, "Reader", lambda *_args, **_kwargs: fake)
    return fake


def _upload(path: Path, content_type: str = "image/png") -> dict[str, Any]:
    return {"file": (path.name, path.read_bytes(), content_type)}


def _post_ocr(files: dict[str, Any] | None = None) -> Any:
    payload = files or _upload(NON_QR_IMAGE, "image/jpeg")
    return client.post("/ocr/extract", files=payload)


def _assert_error(response: Any, status_code: int, code: str) -> dict[str, Any]:
    assert response.status_code == status_code, response.text
    body = response.json()
    assert set(body) == {"error"}
    assert body["error"]["status_code"] == status_code
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str)
    assert body["error"]["message"]
    return body


def test_01_successful_ocr_extraction_returns_all_nine_fields() -> None:
    response = _post_ocr()

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"extracted_fields", "raw_text", "extraction_summary"}
    fields = body["extracted_fields"]
    assert tuple(fields) == TARGET_FIELDS

    expected = {
        "manufacturer": "MAGNETO INDUSTRIES",
        "model": "MAG-PMSM-001",
        "serial_number": "DEMO-SN-001",
        "manufacturing_year": 2021,
        "rated_power_kw": 5.5,
        "rated_voltage_v": 415,
        "rated_current_a": 12.5,
        "rated_speed_rpm": 1500,
        "frequency_hz": 50,
    }
    for field, value in expected.items():
        assert fields[field]["value"] == value, field

    summary = body["extraction_summary"]
    assert summary["fields_requested"] == 9
    assert summary["fields_extracted"] == 9
    assert summary["fields_unknown"] == 0
    assert summary["unknown_fields"] == []
    assert summary["engine"] == "easyocr"
    assert len(body["raw_text"]) == 9


def test_02_unreadable_fields_return_unknown(mocked_easyocr: FakeReader) -> None:
    mocked_easyocr.lines = [
        ("MANUFACTURER: MAGNETO INDUSTRIES", 0.9),
        ("RATED VOLTAGE 415 V", 0.8),
    ]

    response = _post_ocr()
    assert response.status_code == 200, response.text
    fields = response.json()["extracted_fields"]

    assert fields["manufacturer"]["value"] == "MAGNETO INDUSTRIES"
    assert fields["rated_voltage_v"]["value"] == 415
    for field in TARGET_FIELDS:
        if field in {"manufacturer", "rated_voltage_v"}:
            continue
        assert fields[field]["value"] == "UNKNOWN", field
        assert fields[field]["confidence"] is None, field
        assert fields[field]["evidence_ref"] is None, field


def test_03_numeric_conversion_and_validation(mocked_easyocr: FakeReader) -> None:
    mocked_easyocr.lines = [("OUTPUT 5500 W", 0.91)]
    body = _post_ocr().json()
    power = body["extracted_fields"]["rated_power_kw"]
    assert power["value"] == 5.5
    assert "W to kW" in power["notes"]

    mocked_easyocr.lines = [
        ("RATED POWER 5.5 kW / 7.5 kW", 0.9),
        ("VOLTAGE 0 V", 0.9),
    ]
    fields = _post_ocr().json()["extracted_fields"]
    assert fields["rated_power_kw"]["value"] == "UNKNOWN"
    assert fields["rated_voltage_v"]["value"] == "UNKNOWN"


def test_04_ocr_provenance() -> None:
    response = _post_ocr()
    assert response.status_code == 200, response.text
    fields = response.json()["extracted_fields"]

    for field, entry in fields.items():
        assert set(entry) == FIELD_KEYS, field
        assert entry["origin"] == "ocr_extracted", field
        assert entry["status"] == "unverified", field
        assert entry["verification"] == "extracted", field
        assert 0.0 <= entry["confidence"] <= 1.0, field
        assert entry["evidence_ref"].startswith("ocr-upload://sha256/"), field


def test_05_chemistry_inference_prevention(mocked_easyocr: FakeReader) -> None:
    mocked_easyocr.lines = ALL_LINES + [
        ("MAGNET NDFEB N42", 0.99),
        ("MANUFACTURER: NDFEB MOTORS", 0.9),
    ]

    body = _post_ocr().json()
    fields = body["extracted_fields"]
    assert set(fields) == set(TARGET_FIELDS)

    serialised_fields = json.dumps(fields).upper()
    for forbidden in ("NDFEB", "SMCO", "N42", "COMPOSITION", "LABORATORY_VERIFIED"):
        assert forbidden not in serialised_fields

    assert "MAGNET NDFEB N42" in body["raw_text"]


def test_06_invalid_image_handling() -> None:
    response = _post_ocr(
        {"file": ("broken.png", b"not an image", "image/png")}
    )
    _assert_error(response, 400, "INVALID_IMAGE")


def test_07_missing_upload_handling() -> None:
    response = client.post("/ocr/extract")
    _assert_error(response, 422, "VALIDATION_ERROR")


def test_08_ocr_initialization_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail(*_args: Any, **_kwargs: Any) -> None:
        raise RuntimeError("model download blocked")

    monkeypatch.setattr(ocr_module, "_READER", None)
    monkeypatch.setattr(easyocr, "Reader", fail)

    response = _post_ocr()
    _assert_error(response, 503, "OCR_ENGINE_UNAVAILABLE")


def test_09_image_too_large(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main_module, "MAX_IMAGE_BYTES", 10)
    monkeypatch.setattr(ocr_module, "MAX_IMAGE_BYTES", 10)

    response = _post_ocr()
    _assert_error(response, 413, "IMAGE_TOO_LARGE")


def test_10_database_integrity() -> None:
    db_before = hashlib.sha256(DB_PATH.read_bytes()).hexdigest()
    legacy_before = hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest()

    assert _post_ocr().status_code == 200

    db_after = hashlib.sha256(DB_PATH.read_bytes()).hexdigest()
    legacy_after = hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest()
    assert db_before == db_after == EXPECTED_DB_HASH
    assert legacy_before == legacy_after == EXPECTED_LEGACY_HASH


def test_11_identify_contract_unchanged() -> None:
    response = client.post("/identify", files=_upload(QR_IMAGE))
    assert response.status_code == 200, response.text

    body = response.json()
    assert len(body) == 32
    assert body == lookup_passport("MAGNETO-MTR-001")


def test_12_analyze_contract_unchanged() -> None:
    response = client.post("/analyze", files=_upload(QR_IMAGE))
    assert response.status_code == 200, response.text

    body = response.json()
    assert set(body) == {"passport", "screening", "decision"}
    assert body["passport"] == lookup_passport("MAGNETO-MTR-001")
    assert set(body["screening"]) == SCREENING_KEYS
    assert set(body["decision"]) == DECISION_KEYS


def test_13_original_image_is_primary_variant() -> None:
    frame = ocr_module.decode_uploaded_image(NON_QR_IMAGE.read_bytes())
    variants = preprocess_image(frame)

    assert variants
    variant, steps = variants[0]
    assert steps[0] == "original"
    assert np.array_equal(variant, frame)


def test_14_original_variant_is_not_destructively_modified() -> None:
    frame = ocr_module.decode_uploaded_image(NON_QR_IMAGE.read_bytes())
    before = frame.copy()
    variant, _steps = preprocess_image(frame)[0]

    variant[0, 0, 0] = (int(variant[0, 0, 0]) + 1) % 256
    assert np.array_equal(frame, before)


def test_15_no_image_writes_to_disk(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail_imwrite(*_args: Any, **_kwargs: Any) -> None:
        raise AssertionError("an image write was attempted")

    monkeypatch.setattr(cv2, "imwrite", fail_imwrite)
    assert _post_ocr().status_code == 200


def test_16_short_alphanumeric_model_code_is_accepted() -> None:
    fields = extract_target_fields([OCRLine("MODEL: 80M2-4", 0.9)], None)

    assert fields["model"]["value"] == "80M2-4"
    assert fields["model"]["status"] == "unverified"


def test_17_chemistry_like_text_is_not_promoted() -> None:
    lines = [
        OCRLine("MODEL: NDFEB N42", 0.99),
        OCRLine("MODEL: 80M2-4", 0.9),
    ]
    fields = extract_target_fields(lines, None)

    assert set(fields) == set(TARGET_FIELDS)
    assert fields["model"]["value"] == "80M2-4"
    serialised = json.dumps(fields).upper()
    for forbidden in ("NDFEB", "SMCO", "N42", "RARE EARTH", "COMPOSITION"):
        assert forbidden not in serialised


def test_18_adjacent_numeric_unit_lines_are_associated() -> None:
    cases = [
        (["0.75", "kW"], "rated_power_kw", 0.75),
        (["50", "Hz"], "frequency_hz", 50),
        (["1425", "RPM"], "rated_speed_rpm", 1425),
        (["230", "V"], "rated_voltage_v", 230),
        (["400", "V"], "rated_voltage_v", 400),
    ]
    for texts, field, expected in cases:
        lines = [OCRLine(text, 0.9) for text in texts]
        fields = extract_target_fields(lines, None)
        assert fields[field]["value"] == expected, (texts, fields[field])


def test_19_conflicting_voltage_values_return_unknown() -> None:
    lines = [
        OCRLine("230", 0.9),
        OCRLine("V", 0.9),
        OCRLine("400", 0.9),
        OCRLine("V", 0.9),
    ]

    voltage = extract_target_fields(lines, None)["rated_voltage_v"]
    assert voltage["value"] == "UNKNOWN"
    assert voltage["confidence"] is None


def test_20_conflicting_current_values_return_unknown() -> None:
    lines = [
        OCRLine("3.13", 0.9),
        OCRLine("A", 0.9),
        OCRLine("1.80", 0.9),
        OCRLine("A", 0.9),
    ]

    current = extract_target_fields(lines, None)["rated_current_a"]
    assert current["value"] == "UNKNOWN"
    assert current["confidence"] is None


def test_21_unsupported_standalone_year_returns_unknown() -> None:
    fields = extract_target_fields([OCRLine("2024", 0.9)], None)
    assert fields["manufacturing_year"]["value"] == "UNKNOWN"


def test_22_context_supported_manufacturing_year_is_extracted() -> None:
    lines = [OCRLine("MANUFACTURER: INTEC", 0.9), OCRLine("2024", 0.9)]

    year = extract_target_fields(lines, None)["manufacturing_year"]
    assert year["value"] == 2024
    assert year["status"] == "unverified"


def test_23_confidence_zero_is_preserved(mocked_easyocr: FakeReader) -> None:
    mocked_easyocr.lines = [("MANUFACTURER: INTEC", 0.0)]

    field = _post_ocr().json()["extracted_fields"]["manufacturer"]
    assert field["value"] == "INTEC"
    assert field["confidence"] == 0.0


def test_24_duplicate_ocr_lines_are_handled_safely(
    mocked_easyocr: FakeReader,
) -> None:
    merged = ocr_module._merge_lines(
        [
            ("MODEL: 80M2-4", 0.0),
            ("model: 80m2-4", 0.5),
            ("MODEL: OTHER-9", 0.9),
        ]
    )
    assert len(merged) == 2
    duplicate = next(
        line for line in merged if line.text.casefold() == "model: 80m2-4"
    )
    assert duplicate.confidence == 0.5
    assert any(line.text == "MODEL: OTHER-9" for line in merged)

    mocked_easyocr.lines = [
        ("MANUFACTURER: INTEC", 0.4),
        ("manufacturer: intec", 0.6),
    ]
    body = _post_ocr().json()
    assert len(body["raw_text"]) == 1


def test_25_bounding_boxes_and_variant_index_are_retained_internally() -> None:
    bbox = ((12, 20), (80, 20), (80, 44), (12, 44))

    line = ocr_module._coerce_line(
        (bbox, "MODEL: 80M2-4", 0.75), variant_index=2
    )

    assert line is not None
    assert line.text == "MODEL: 80M2-4"
    assert line.confidence == 0.75
    assert line.bbox == ((12.0, 20.0), (80.0, 20.0), (80.0, 44.0), (12.0, 44.0))
    assert line.variant_index == 2


def test_26_conflicting_ocr_lines_remain_unresolved() -> None:
    lines = [
        OCRLine("MODEL: 80M2-4", 0.99),
        OCRLine("MODEL: ABC-123", 0.50),
    ]

    model = extract_target_fields(lines, None)["model"]
    assert model["value"] == "UNKNOWN"
    assert model["confidence"] is None


def test_27_distant_numeric_and_unit_lines_are_not_combined() -> None:
    lines = [OCRLine("0.75", 0.9)]
    lines.extend(OCRLine("UNRELATED", 0.9) for _ in range(5))
    lines.append(OCRLine("kW", 0.9))

    power = extract_target_fields(lines, None)["rated_power_kw"]
    assert power["value"] == "UNKNOWN"


def test_28_existing_ocr_response_structure_is_unchanged() -> None:
    body = _post_ocr().json()

    assert set(body) == {"extracted_fields", "raw_text", "extraction_summary"}
    summary = body["extraction_summary"]
    assert set(summary) == {
        "engine",
        "engine_version",
        "fields_requested",
        "fields_extracted",
        "fields_unknown",
        "unknown_fields",
        "preprocessing_steps",
        "variants_attempted",
        "image",
        "warnings",
    }
    assert set(summary["image"]) == {"width", "height", "sha256"}
    assert isinstance(summary["warnings"], list)
    assert isinstance(body["raw_text"], list)
    assert all(isinstance(text, str) for text in body["raw_text"])
    assert set(body["extracted_fields"]) == set(TARGET_FIELDS)
    for entry in body["extracted_fields"].values():
        assert set(entry) == FIELD_KEYS


def test_29_low_confidence_adjacent_noise_does_not_create_false_conflict() -> None:
    lines = [
        OCRLine("0.037", 0.01),
        OCRLine("0.75", 0.95),
        OCRLine("kW", 0.90),
    ]

    power = extract_target_fields(lines, None)["rated_power_kw"]
    assert power["value"] == 0.75
    assert power["confidence"] == 0.95


def _bbox(
    x0: float, y0: float, x1: float, y1: float
) -> tuple[tuple[float, float], ...]:
    return (
        (float(x0), float(y0)),
        (float(x1), float(y0)),
        (float(x1), float(y1)),
        (float(x0), float(y1)),
    )


def _table_ocr_lines(
    rows: int = 3,
    *,
    consistent: bool = False,
    merged_frequency: bool = False,
    include_chemistry: bool = False,
    garbled_headers: bool = False,
) -> list[OCRLine]:
    """Synthetic bbox table with geometry comparable to the WEG nameplate."""
    lines = [
        OCRLine("kW", 0.95, _bbox(148, 50, 182, 74)),
        OCRLine("min'", 0.90, _bbox(200, 50, 250, 74)),
        OCRLine("PF", 0.99, _bbox(374, 50, 406, 74)),
    ]

    voltages = ["380/660", "400/690", "415"][:rows]
    frequencies = ["50", "50", "60"][:rows]
    powers = ["7.5", "7.5", "8.5"][:rows]
    speeds = ["1460", "1460", "1500"][:rows]
    currents = ["14.4/8.2", "14.4/8.2", "13.9/8.0"][:rows]
    if consistent:
        voltages = ["415"] * rows
        frequencies = ["50"] * rows
        powers = ["7.5"] * rows
        speeds = ["1460"] * rows
        currents = ["3.13"] * rows

    for index in range(rows):
        y0 = 130.0 + 25.0 * index
        y1 = y0 + 24.0
        voltage = voltages[index]
        voltage_x1 = 90.0 if "/" in voltage else 50.0
        lines.append(OCRLine(voltage, 0.95, _bbox(10, y0, voltage_x1, y1)))
        if not (merged_frequency and index > 0):
            lines.append(
                OCRLine(frequencies[index], 0.99, _bbox(105, y0, 135, y1))
            )
        lines.append(OCRLine(powers[index], 0.99, _bbox(148, y0, 182, y1)))
        lines.append(OCRLine(speeds[index], 0.99, _bbox(200, y0, 250, y1)))
        lines.append(OCRLine(currents[index], 0.88, _bbox(290, y0, 350, y1)))

    if merged_frequency and rows >= 3:
        lines.append(OCRLine("50", 0.99, _bbox(105, 155, 135, 204)))
    if garbled_headers:
        lines.append(OCRLine("VEAZXIHHZ", 0.38, _bbox(10, 50, 90, 74)))
        lines.append(OCRLine("U2 oV2", 0.61, _bbox(105, 50, 135, 74)))
    if include_chemistry:
        lines.append(
            OCRLine("MAGNET NDFEB N42", 0.99, _bbox(420, 300, 560, 324))
        )
    return lines


def _as_reader_lines(
    lines: list[OCRLine],
) -> list[tuple[tuple[tuple[float, float], ...], str, float | None]]:
    return [(line.bbox, line.text, line.confidence) for line in lines]


def test_30_bbox_rows_and_columns_are_grouped_without_reading_order() -> None:
    lines = _table_ocr_lines()

    rows = _group_rows(lines)
    columns = _group_columns(lines)

    assert len(rows) >= 4
    assert any(any(line.text == "415" for line in row) for row in rows)
    assert len(columns) >= 4
    assert any(any(line.text == "kW" for line in column) for column in columns)
    assert any(any(line.text == "PF" for line in column) for column in columns)


def test_31_minimum_table_structure_is_required() -> None:
    assert _analyse_table(_table_ocr_lines(rows=2)) is None

    table = _analyse_table(_table_ocr_lines())
    assert table is not None
    assert len(table.rows) == 3


def test_32_multiple_voltage_configurations_remain_unknown() -> None:
    lines = _table_ocr_lines()
    table = _analyse_table(lines)
    assert table is not None

    voltage_texts = [row.cells["rated_voltage_v"][0].text for row in table.rows]
    assert voltage_texts == ["380/660", "400/690", "415"]

    fields = extract_target_fields(lines, "ocr-upload://table")
    assert fields["rated_voltage_v"]["value"] == "UNKNOWN"
    assert fields["rated_voltage_v"]["confidence"] is None


def test_33_multiple_frequency_and_power_configurations_remain_unknown() -> None:
    lines = _table_ocr_lines()
    table = _analyse_table(lines)
    assert table is not None

    frequencies = [row.cells["frequency_hz"][0].text for row in table.rows]
    powers = [row.cells["rated_power_kw"][0].text for row in table.rows]
    assert frequencies == ["50", "50", "60"]
    assert powers == ["7.5", "7.5", "8.5"]

    fields = extract_target_fields(lines, "ocr-upload://table")
    assert fields["frequency_hz"]["value"] == "UNKNOWN"
    assert fields["rated_power_kw"]["value"] == "UNKNOWN"


def test_34_voltage_pairs_and_current_pairs_are_column_separated() -> None:
    table = _analyse_table(_table_ocr_lines())
    assert table is not None

    voltage = table.rows[0].cells["rated_voltage_v"][0]
    current = table.rows[0].cells["rated_current_a"][0]
    assert voltage.pair == (380.0, 660.0)
    assert current.pair == (14.4, 8.2)
    assert (
        table.field_columns["rated_voltage_v"]
        < table.field_columns["rated_current_a"]
    )
    assert _table_scalar_match("rated_voltage_v", table) is None
    assert _table_scalar_match("rated_current_a", table) is None


def test_35_merged_frequency_cell_is_associated_with_overlapped_rows() -> None:
    table = _analyse_table(_table_ocr_lines(merged_frequency=True))
    assert table is not None
    assert [row.cells["frequency_hz"][0].text for row in table.rows[1:]] == [
        "50",
        "50",
    ]

    merged = _table_cell(OCRLine("50", 0.99, _bbox(105, 155, 135, 204)))
    assert merged is not None
    assert _overlaps_row(merged, 155.0, 179.0)
    assert _overlaps_row(merged, 180.0, 204.0)


def test_36_garbled_headers_are_not_reliable_evidence() -> None:
    assert _header_key("VEAZXIHHZ") is None
    assert _header_key("U2 oV2") is None
    assert _header_key("min'") == "rated_speed_rpm"

    table = _analyse_table(_table_ocr_lines(garbled_headers=True))
    assert table is not None
    assert "rated_voltage_v" not in table.headers
    assert "frequency_hz" not in table.headers


def test_37_duplicate_text_in_separate_regions_is_preserved() -> None:
    lines = [
        OCRLine("L2", 0.99, _bbox(486, 170, 516, 194)),
        OCRLine("L3", 0.99, _bbox(532, 170, 560, 194)),
        OCRLine("L2", 0.99, _bbox(486, 266, 516, 290)),
        OCRLine("L3", 0.99, _bbox(532, 266, 560, 290)),
    ]

    rows = _group_rows(lines)
    l2_rows = [row for row in rows if any(line.text == "L2" for line in row)]
    assert len(l2_rows) == 2

    columns = _group_columns(lines)
    l2_columns = [
        column for column in columns if any(line.text == "L2" for line in column)
    ]
    assert len(l2_columns) == 1
    assert sum(line.text == "L2" for line in l2_columns[0]) == 2


def test_38_low_confidence_table_cells_are_rejected() -> None:
    assert _table_cell(OCRLine("415", 0.1, _bbox(10, 130, 50, 154))) is None

    lines = _table_ocr_lines()
    lines[3] = OCRLine("380/660", 0.1, lines[3].bbox)
    assert _analyse_table(lines) is None


def test_39_ambiguous_table_values_stay_unknown_and_unverified() -> None:
    fields = extract_target_fields(_table_ocr_lines(), "ocr-upload://table")

    for field in (
        "rated_voltage_v",
        "frequency_hz",
        "rated_power_kw",
        "rated_speed_rpm",
        "rated_current_a",
    ):
        assert fields[field]["value"] == "UNKNOWN", field
        assert fields[field]["confidence"] is None, field
        assert fields[field]["evidence_ref"] is None, field
        assert fields[field]["verification"] == "unknown", field
        assert fields[field]["status"] == "unverified", field


def test_40_first_image_style_values_are_preserved() -> None:
    lines = [
        OCRLine("MANUFACTURER: INTEC", 0.90, _bbox(440, 106, 488, 130)),
        OCRLine("2024", 0.9644, _bbox(440, 106, 488, 130)),
        OCRLine("Hz", 0.9998, _bbox(179, 129, 205, 149)),
        OCRLine("kW", 0.6311, _bbox(277, 129, 307, 149)),
        OCRLine("50", 0.9878, _bbox(179, 149, 205, 169)),
        OCRLine("0.75", 0.9130, _bbox(273, 149, 317, 169)),
    ]

    fields = extract_target_fields(lines, None)
    assert fields["manufacturing_year"]["value"] == 2024
    assert fields["rated_power_kw"]["value"] == 0.75
    assert fields["frequency_hz"]["value"] == 50


def test_41_single_line_nameplate_regression_is_preserved() -> None:
    fields = extract_target_fields(
        [OCRLine(text, confidence) for text, confidence in ALL_LINES], None
    )

    expected = {
        "manufacturer": "MAGNETO INDUSTRIES",
        "model": "MAG-PMSM-001",
        "serial_number": "DEMO-SN-001",
        "manufacturing_year": 2021,
        "rated_power_kw": 5.5,
        "rated_voltage_v": 415,
        "rated_current_a": 12.5,
        "rated_speed_rpm": 1500,
        "frequency_hz": 50,
    }
    for field, value in expected.items():
        assert fields[field]["value"] == value, field


def test_42_table_input_keeps_public_response_structure(
    mocked_easyocr: FakeReader,
) -> None:
    mocked_easyocr.lines = _as_reader_lines(
        _table_ocr_lines(include_chemistry=True)
    )

    response = _post_ocr()
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"extracted_fields", "raw_text", "extraction_summary"}
    assert set(body["extracted_fields"]) == set(TARGET_FIELDS)
    for entry in body["extracted_fields"].values():
        assert set(entry) == FIELD_KEYS
        assert entry["status"] == "unverified"


def test_43_table_output_contains_no_chemistry_or_lab_claims() -> None:
    fields = extract_target_fields(
        _table_ocr_lines(include_chemistry=True), "ocr-upload://table"
    )

    serialised = json.dumps(fields).upper()
    for forbidden in (
        "NDFEB",
        "SMCO",
        "N42",
        "RARE EARTH",
        "COMPOSITION",
        "LABORATORY_VERIFIED",
    ):
        assert forbidden not in serialised


def test_44_table_evidence_never_overrides_a_scalar_match() -> None:
    lines = [
        OCRLine("RATED POWER 5.5 kW", 0.95, _bbox(10, 300, 220, 324)),
        *[
            OCRLine("8.5" if line.text == "7.5" else line.text, line.confidence, line.bbox)
            for line in _table_ocr_lines(consistent=True)
        ],
    ]

    power = extract_target_fields(lines, None)["rated_power_kw"]
    assert power["value"] == 5.5
    assert power["confidence"] == 0.95


def test_45_overlapping_bbox_duplicates_are_merged() -> None:
    weak_bbox = _bbox(10, 20, 80, 44)
    strong_bbox = _bbox(11, 21, 81, 45)
    merged = ocr_module._merge_lines(
        [
            (weak_bbox, "MODEL: 80M2-4", 0.4),
            (strong_bbox, "model: 80m2-4", 0.9),
        ]
    )

    assert len(merged) == 1
    assert merged[0].confidence == 0.9
    assert merged[0].bbox == strong_bbox


def test_46_identical_text_in_separate_regions_is_preserved() -> None:
    upper_bbox = _bbox(486, 170, 516, 194)
    lower_bbox = _bbox(486, 266, 516, 290)
    merged = ocr_module._merge_lines(
        [
            (upper_bbox, "L2", 0.99),
            (lower_bbox, "L2", 0.97),
        ]
    )

    assert len(merged) == 2
    assert [line.bbox for line in merged] == [upper_bbox, lower_bbox]
    assert [line.confidence for line in merged] == [0.99, 0.97]


def test_47_repeated_l2_l3_tokens_in_table_and_wiring_regions() -> None:
    table_l2 = _bbox(486, 170, 516, 194)
    table_l3 = _bbox(532, 170, 560, 194)
    wiring_l2 = _bbox(486, 266, 516, 290)
    wiring_l3 = _bbox(532, 266, 560, 290)

    merged = ocr_module._merge_lines(
        [
            (table_l2, "L2", 0.9909),
            (table_l3, "L3", 0.9977),
            (wiring_l2, "L2", 0.9921),
            (wiring_l3, "L3", 0.9983),
        ]
    )

    assert [line.text for line in merged] == ["L2", "L3", "L2", "L3"]
    assert [line.bbox for line in merged] == [
        table_l2,
        table_l3,
        wiring_l2,
        wiring_l3,
    ]
    assert sum(line.text == "L2" for line in merged) == 2
    assert sum(line.text == "L3" for line in merged) == 2


def test_48_zero_confidence_is_preserved_when_merging_duplicates() -> None:
    bbox = _bbox(10, 20, 80, 44)
    merged = ocr_module._merge_lines(
        [(bbox, "MODEL: 80M2-4", 0.0), (bbox, "MODEL: 80M2-4", None)]
    )

    assert len(merged) == 1
    assert merged[0].confidence == 0.0


def test_49_bounding_boxes_are_preserved_for_distinct_occurrences() -> None:
    first_bbox = _bbox(10, 20, 80, 44)
    second_bbox = _bbox(100, 20, 170, 44)
    merged = ocr_module._merge_lines(
        [
            (first_bbox, "MODEL: 80M2-4", 0.9),
            (second_bbox, "MODEL: 80M2-4", 0.7),
        ]
    )

    assert len(merged) == 2
    assert {line.confidence for line in merged} == {0.9, 0.7}
    assert {line.bbox for line in merged} == {first_bbox, second_bbox}


def test_50_exact_no_bbox_duplicates_still_merge() -> None:
    merged = ocr_module._merge_lines(
        [
            ("MODEL: 80M2-4", 0.0),
            ("model: 80m2-4", 0.5),
            ("MODEL: OTHER-9", 0.9),
        ]
    )

    assert len(merged) == 2
    duplicate = next(
        line for line in merged if line.text.casefold() == "model: 80m2-4"
    )
    assert duplicate.confidence == 0.5


def test_51_spatial_duplicates_preserve_public_response_structure(
    mocked_easyocr: FakeReader,
) -> None:
    mocked_easyocr.lines = [
        (_bbox(486, 170, 516, 194), "L2", 0.99),
        (_bbox(486, 266, 516, 290), "L2", 0.98),
        (_bbox(10, 20, 220, 44), "MANUFACTURER: INTEC", 0.90),
    ]

    response = _post_ocr()
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"extracted_fields", "raw_text", "extraction_summary"}
    assert len(body["raw_text"]) == 3
    assert body["raw_text"].count("L2") == 2
    assert set(body["extracted_fields"]) == set(TARGET_FIELDS)
    for entry in body["extracted_fields"].values():
        assert set(entry) == FIELD_KEYS
        assert entry["status"] == "unverified"
