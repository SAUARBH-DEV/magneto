"""FastAPI backend for Magnet Passport India.

Uploaded images are decoded in memory. Identification and analysis remain
unchanged; nameplate OCR is available as a separate, additive endpoint.

No YOLO or Supabase functionality lives here. Uploaded images are never written
to disk and the passport database is never modified.
"""

from __future__ import annotations

import copy
import os
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI, File, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

# The modules in src/ use absolute imports and src/ is not a package. Adding
# its absolute path is the smallest fix that leaves those modules untouched.
SRC_DIR = Path(__file__).resolve().parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from identification import (  # noqa: E402
    IdentificationError,
    InvalidImageError,
    InvalidImagePathError,
    MotorIDNotFoundError,
    PassportDatabaseError,
    QRCodeNotDetectedError,
    QRCodeUnreadableError,
    identify_passport,
)
from decision_engine.decision_engine import decide_pathway  # noqa: E402
from ocr.ocr import (  # noqa: E402
    MAX_IMAGE_BYTES,
    ImageTooLargeError,
    InvalidNameplateImageError,
    OCRExtractionError,
    OCRInitializationError,
    extract_nameplate_fields,
)
from screening.manual_screening import (  # noqa: E402
    ManualScreeningInputError,
    build_manual_screening_response,
)
from recommendations.recommendations import recommend  # noqa: E402
from assessment_service import (  # noqa: E402
    AssessmentInputError,
    assess_motor_evidence,
    list_demo_scenarios,
)
from passport_lookup import DEFAULT_PASSPORT_PATH, load_passports, lookup_passport  # noqa: E402
from screening.screening import screen_passport  # noqa: E402


class ManualScreeningRequest(BaseModel):
    """Strict two-field payload for manual power-to-mass screening."""

    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    rated_power_kw: float = Field(gt=0)
    motor_mass_kg: float = Field(gt=0)


class QrLookupRequest(BaseModel):
    """Strict payload for looking up a motor record by already-decoded QR text."""

    model_config = ConfigDict(extra="forbid", strict=True)

    qr_payload: str = Field(min_length=1, max_length=512)


class AssessRequest(BaseModel):
    """Validated payload for unified Stage 1/2/3/demo shared assessment."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    stage: str | None = None
    motor_id: str | None = None
    scenario_id: str | None = None
    passport: dict[str, Any] | None = None
    ocr_fields: dict[str, Any] | None = None
    operator_inputs: dict[str, Any] | None = None


DEFAULT_ALLOWED_ORIGINS: list[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
]


def _resolve_cors_origins() -> list[str]:
    """Resolve allowed CORS origins from defaults and optional ALLOWED_ORIGINS env."""
    raw = os.getenv("ALLOWED_ORIGINS", "").strip()
    if not raw:
        return list(DEFAULT_ALLOWED_ORIGINS)
    if raw == "*":
        return ["*"]
    origins = list(DEFAULT_ALLOWED_ORIGINS)
    for origin in raw.split(","):
        cleaned = origin.strip()
        if cleaned and cleaned not in origins:
            origins.append(cleaned)
    return origins


app = FastAPI(title="Magnet Passport India", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_resolve_cors_origins(),
    allow_origin_regex=r"^https://.*\.vercel\.app$",
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    allow_credentials=False,
)


def _error_response(status_code: int, code: str, message: str) -> JSONResponse:
    """Build the single error envelope; messages never include filesystem paths."""
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {
                "code": code,
                "message": message,
                "status_code": status_code,
            }
        },
    )


@app.exception_handler(InvalidImagePathError)
async def invalid_image_path_handler(
    _request: Request, _exc: InvalidImagePathError
) -> JSONResponse:
    return _error_response(
        400, "INVALID_IMAGE_PATH", "The supplied image path is invalid."
    )


@app.exception_handler(InvalidImageError)
async def invalid_image_handler(
    _request: Request, _exc: InvalidImageError
) -> JSONResponse:
    return _error_response(
        400, "INVALID_IMAGE", "The uploaded file could not be read as a valid image."
    )


@app.exception_handler(QRCodeNotDetectedError)
async def qr_not_detected_handler(
    _request: Request, _exc: QRCodeNotDetectedError
) -> JSONResponse:
    return _error_response(
        422, "QR_CODE_NOT_DETECTED", "No QR code was detected in the uploaded image."
    )


@app.exception_handler(QRCodeUnreadableError)
async def qr_unreadable_handler(
    _request: Request, _exc: QRCodeUnreadableError
) -> JSONResponse:
    return _error_response(
        422,
        "QR_CODE_UNREADABLE",
        "A QR code was detected, but its payload could not be read.",
    )


@app.exception_handler(MotorIDNotFoundError)
async def motor_id_not_found_handler(
    _request: Request, _exc: MotorIDNotFoundError
) -> JSONResponse:
    return _error_response(
        404, "MOTOR_ID_NOT_FOUND", "No passport matches the decoded motor ID."
    )


@app.exception_handler(PassportDatabaseError)
async def passport_database_handler(
    _request: Request, _exc: PassportDatabaseError
) -> JSONResponse:
    return _error_response(
        503, "PASSPORT_DATABASE_ERROR", "The passport database is unavailable or invalid."
    )


@app.exception_handler(IdentificationError)
async def identification_error_handler(
    _request: Request, _exc: IdentificationError
) -> JSONResponse:
    return _error_response(
        500, "IDENTIFICATION_ERROR", "Identification could not be completed."
    )


@app.exception_handler(ImageTooLargeError)
async def image_too_large_handler(
    _request: Request, _exc: ImageTooLargeError
) -> JSONResponse:
    return _error_response(
        413, "IMAGE_TOO_LARGE", "The uploaded image is too large."
    )


@app.exception_handler(InvalidNameplateImageError)
async def invalid_nameplate_image_handler(
    _request: Request, _exc: InvalidNameplateImageError
) -> JSONResponse:
    return _error_response(
        400, "INVALID_IMAGE", "The uploaded file could not be read as a valid image."
    )


@app.exception_handler(OCRInitializationError)
async def ocr_initialization_error_handler(
    _request: Request, _exc: OCRInitializationError
) -> JSONResponse:
    return _error_response(
        503, "OCR_ENGINE_UNAVAILABLE", "The OCR engine is unavailable."
    )


@app.exception_handler(OCRExtractionError)
async def ocr_extraction_error_handler(
    _request: Request, _exc: OCRExtractionError
) -> JSONResponse:
    return _error_response(
        500, "OCR_EXTRACTION_FAILED", "OCR extraction could not be completed."
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _request: Request, _exc: RequestValidationError
) -> JSONResponse:
    return _error_response(
        422,
        "VALIDATION_ERROR",
        "The request is missing required data or is malformed.",
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(
    _request: Request, _exc: Exception
) -> JSONResponse:
    return _error_response(
        500, "INTERNAL_ERROR", "An unexpected server error occurred."
    )


@app.get("/")
def root() -> dict[str, str]:
    """Return basic service information."""
    return {"service": "Magnet Passport India", "version": "0.1.0"}


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness probe."""
    return {"status": "ok"}


@app.post("/identify", response_model=None)
async def identify(file: UploadFile = File(...)):
    """Identify a motor from an uploaded QR image and return its full passport.

    ``response_model=None`` is deliberate: the stored record contains mixed
    sentinel strings, numbers, booleans, and nested provenance data, and must be
    returned without field loss or coercion.
    """
    image_bytes = await file.read()
    try:
        frame = cv2.imdecode(
            np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR
        )
    except cv2.error as exc:
        raise InvalidImageError("Uploaded file could not be decoded as an image.") from exc

    if frame is None:
        raise InvalidImageError("Uploaded file could not be decoded as an image.")

    return await run_in_threadpool(identify_passport, frame)


@app.post("/api/scan/qr", response_model=None)
async def scan_qr_payload(request: Request):
    """Look up a motor record from QR text that was already decoded elsewhere.

    This is a read-only convenience for the optional manual code-entry field. It
    never accepts or writes an image, never modifies the passport database, and
    returns the stored record unchanged. The QR text is treated as a motor ID
    only; no chemistry, condition, or verification claim is inferred.
    """
    try:
        payload = await request.json()
    except ValueError:
        return _error_response(422, "VALIDATION_ERROR", "Invalid QR lookup input.")

    try:
        lookup_request = QrLookupRequest.model_validate(payload)
    except (ValidationError, ValueError):
        return _error_response(422, "VALIDATION_ERROR", "Invalid QR lookup input.")

    try:
        passports = await run_in_threadpool(load_passports, DEFAULT_PASSPORT_PATH)
    except (OSError, ValueError):
        return _error_response(
            503,
            "PASSPORT_DATABASE_ERROR",
            "The passport database is unavailable or invalid.",
        )

    passport = lookup_passport(lookup_request.qr_payload, passports=passports)
    if passport is None:
        return {
            "isMock": False,
            "status": "NOT_FOUND",
            "qrPayload": lookup_request.qr_payload,
            "message": "No matching motor record was found for this QR code.",
            "passport": None,
            "screening": None,
            "decision": None,
            "recommendations": None,
        }

    passport_copy = copy.deepcopy(passport)
    screening_result = screen_passport(passport_copy)
    decision_result = decide_pathway(passport_copy, screening_result)
    recommendations_result = recommend(passport, screening_result, decision_result)

    return {
        "isMock": False,
        "status": "FOUND",
        "qrPayload": lookup_request.qr_payload,
        "confidence": None,
        "passport": passport,
        "screening": screening_result,
        "decision": decision_result,
        "recommendations": recommendations_result,
    }


@app.post("/analyze", response_model=None)
async def analyze(file: UploadFile = File(...)):
    """Identify a motor and return its passport, screening, and decision.

    ``response_model=None`` preserves the stored passport and the additive
    screening/decision results without field loss or value coercion.
    """
    image_bytes = await file.read()
    try:
        frame = cv2.imdecode(
            np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR
        )
    except cv2.error as exc:
        raise InvalidImageError("Uploaded file could not be decoded as an image.") from exc

    if frame is None:
        raise InvalidImageError("Uploaded file could not be decoded as an image.")

    passport = await run_in_threadpool(identify_passport, frame)
    passport_copy = copy.deepcopy(passport)
    screening_result = screen_passport(passport_copy)
    decision_result = decide_pathway(passport_copy, screening_result)

    return {
        "passport": passport,
        "screening": screening_result,
        "decision": decision_result,
    }


@app.post("/analyze/recommendations", response_model=None)
async def analyze_recommendations(file: UploadFile = File(...)):
    """Identify a motor and return its additive recommendation response.

    The pipeline reuses the existing identification, screening, decision, and
    recommendation functions. ``response_model=None`` preserves the exact
    eight-key response order and all sentinel values without coercion.
    """
    image_bytes = await file.read()
    try:
        frame = cv2.imdecode(
            np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR
        )
    except cv2.error as exc:
        raise InvalidImageError("Uploaded file could not be decoded as an image.") from exc

    if frame is None:
        raise InvalidImageError("Uploaded file could not be decoded as an image.")

    passport = await run_in_threadpool(identify_passport, frame)
    passport_copy = copy.deepcopy(passport)
    screening_result = screen_passport(passport_copy)
    decision_result = decide_pathway(passport_copy, screening_result)

    return recommend(passport, screening_result, decision_result)


@app.post("/ocr/extract", response_model=None)
async def ocr_extract(file: UploadFile = File(...)):
    """Extract unverified nameplate fields from an uploaded image.

    This endpoint is independent of QR identification and analysis. It never
    loads or modifies the passport database and never writes uploaded images to
    disk. ``response_model=None`` preserves sentinel values without coercion.
    """
    if file.size is not None and file.size > MAX_IMAGE_BYTES:
        raise ImageTooLargeError("Uploaded image exceeds the size limit.")

    image_bytes = await file.read()
    return await run_in_threadpool(extract_nameplate_fields, image_bytes)


@app.post("/screening/manual", response_model=None)
async def screening_manual(request: Request):
    """Screen manual power and mass without creating or loading a passport.

    Input is validated by a strict Pydantic model and passed to a pure helper.
    The response is always inconclusive and never contains a fabricated motor
    ID, composition claim, or recovery route.
    """
    try:
        payload = await request.json()
    except ValueError:
        return _error_response(
            422, "VALIDATION_ERROR", "Invalid manual screening input."
        )

    try:
        manual_request = ManualScreeningRequest.model_validate(payload)
    except (ValidationError, ValueError):
        return _error_response(
            422, "VALIDATION_ERROR", "Invalid manual screening input."
        )

    try:
        return build_manual_screening_response(manual_request.model_dump())
    except ManualScreeningInputError:
        return _error_response(
            422, "VALIDATION_ERROR", "Invalid manual screening input."
        )


@app.get("/demo/scenarios", response_model=None)
def demo_scenarios() -> dict[str, Any]:
    """Return the three explicit synthetic demonstration scenarios."""
    return {"scenarios": list_demo_scenarios()}


@app.post("/assess", response_model=None)
async def assess(request: Request):
    """Evaluate combined Stage 1, Stage 2 (OCR/manual), Stage 3 (physical), or
    synthetic showcase inputs through the shared screening, decision, and
    recommendation engines without mutating any stored passport database.
    """
    try:
        payload = await request.json()
    except ValueError:
        return _error_response(422, "VALIDATION_ERROR", "Invalid assessment input.")

    try:
        assess_request = AssessRequest.model_validate(payload)
    except (ValidationError, ValueError):
        return _error_response(422, "VALIDATION_ERROR", "Invalid assessment input.")

    try:
        passports = await run_in_threadpool(load_passports, DEFAULT_PASSPORT_PATH)
    except (OSError, ValueError):
        passports = None

    try:
        return await run_in_threadpool(
            assess_motor_evidence,
            assess_request.model_dump(exclude_none=True),
            passports=passports,
        )
    except AssessmentInputError as exc:
        return _error_response(422, "VALIDATION_ERROR", str(exc))
