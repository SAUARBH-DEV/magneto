# Magnet Passport India — Backend

## 1. Project overview

Magnet Passport India is a hackathon prototype for linking an end-of-life electric motor to a digital material passport through a QR code. The backend identifies a motor from an uploaded QR image, returns its stored passport, and exposes deterministic screening, decision, and recommendation layers for recycling decision support.

The current repository contains the **backend only**. It does not contain the dashboard/frontend application.

> **Demo-data disclaimer:** every passport in `dataset/passports/motors.json` is an illustrative synthetic demo record. Manufacturer, serial numbers, composition labels, and scenarios are not real manufacturer or laboratory data. No record establishes verified material composition.

## 2. Problem being addressed

End-of-life motors are often discarded without reliable information about whether they contain permanent magnets, what those magnets are made from, or which recovery route is appropriate. Exterior appearance, nameplate text, topology, and specific power cannot prove internal magnet chemistry.

This prototype demonstrates a conservative workflow:

1. Use a QR code that carries only a unique `motor_id`.
2. Look up a local digital passport.
3. Screen the passport with explicit provenance and evidence tiers.
4. Produce transparent pathway decisions and recommended next tests/actions.
5. Label demo data and unresolved information visibly at every layer.

## 3. Main objectives

- Provide read-only QR identification against a local passport database.
- Preserve stored passport values exactly, including sentinel values such as `UNKNOWN`, `UNVERIFIED`, and `NOT_APPLICABLE`.
- Keep screening, decision, and recommendation logic deterministic, pure, and auditable.
- Never infer chemistry from topology, cogging, OCR text, manual entry, declarations, or specific power.
- Distinguish recommendations for tests from completed test results.
- Never present demo records as verified operational evidence.
- Keep all processing in memory; never write uploaded images to disk or mutate passport databases.

## 4. Backend architecture

`main.py` is the FastAPI application. It adds `src/` to `sys.path` so the backend modules can use absolute imports without being packaged.

Request pipeline for analysis endpoints:

```text
Uploaded QR image
  -> cv2.imdecode(np.frombuffer(bytes), cv2.IMREAD_COLOR)
  -> identify_passport(frame) via run_in_threadpool
  -> deep copy for analysis
  -> screen_passport(passport_copy)
  -> decide_pathway(passport_copy, screening_result)
  -> recommend(passport, screening_result, decision_result)   [only for /analyze/recommendations]
```

The original identified passport is preserved. Analysis helpers receive deep copies, and the passport database is read-only.

## 5. Technologies used

- Python 3.12.6
- FastAPI and Uvicorn
- Pydantic
- OpenCV (`cv2`) for QR decoding and in-memory image handling
- NumPy and Pillow
- EasyOCR for optional nameplate OCR
- pytest and TestClient for focused backend tests
- Local JSON passport datasets

`requirements.txt` is encoded UTF-16 LE with BOM. Use a modern pip installation; if a tool cannot read it, re-save it as UTF-8 locally before installing. Do not change dependency versions without updating tests.

## 6. Project folder structure

```text
Magnet_Passport_India/
├── main.py                         FastAPI application and routes
├── requirements.txt                Backend dependencies
├── README.md                       This document
├── MASTER_DATA_SCHEMA.md           Master passport schema and evidence rules
├── PROJECT_STATUS.md               Historical project status record
├── generate_qr.py                  Protected legacy QR generator; do not run against migrated data
├── dataset/
│   ├── passports/
│   │   ├── motors.json             Ten illustrative demo passports
│   │   └── motors.legacy.json      Legacy fixture retained for regression/guard tests
│   └── raw/
│       └── qr_codes/               Ten small QR PNG assets for the demo passports
├── src/
│   ├── identification.py           QR identification error types and workflow
│   ├── passport_lookup.py          Read-only passport loading and lookup
│   ├── qr_scanner/qr_decoder.py    OpenCV QR decoding
│   ├── screening/
│   │   ├── screening.py            Passport screening engine
│   │   └── manual_screening.py     Pure manual power/mass screening helper
│   ├── decision_engine/
│   │   └── decision_engine.py      Transparent pathway decision engine
│   ├── recommendations/
│   │   └── recommendations.py      Pure recommendation engine
│   └── ocr/
│       ├── ocr.py                  Lazy EasyOCR wrapper
│       ├── preprocessing.py        In-memory image variants
│       └── field_extraction.py     Conservative nameplate field extraction
├── scripts/
│   ├── migrate_passports.py        Legacy migration utility
│   └── validate_passports.py       Passport validation utility
├── test_images/                    Local image fixtures for OCR/detection tests
├── test_*.py                       Focused backend test suites
├── venv/                           Local virtual environment (not committed)
├── runs/                           Generated YOLO output (not committed)
└── yolov8n.pt                      Local pretrained weight artifact (not committed)
```

## 7. Installation

Use Python 3.12 or newer. From the project root:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

On macOS/Linux, activate with:

```bash
source venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

No database server, Supabase account, API key, password, or token is required for the backend prototype.

## 8. Virtual environment setup

Use the project virtual environment for all commands:

```powershell
.\venv\Scripts\python.exe
.\venv\Scripts\python.exe -m pytest ...
.\venv\Scripts\python.exe -m uvicorn main:app ...
```

Do not commit `venv/`, `.venv/`, `__pycache__/`, or `.pytest_cache/`.

## 9. Dependency installation

`requirements.txt` pins the versions used during development. Do not install additional packages as part of normal setup. The backend code does not read API keys or secrets from the environment.

## 10. Starting FastAPI

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

The backend host and port are Uvicorn command-line settings. The application itself does not require a `.env` file or host/port environment variables.

## 11. API documentation

With the server running:

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
- OpenAPI JSON: `http://127.0.0.1:8000/openapi.json`

CORS is configured for `http://localhost:5173` and `http://localhost:3000`.

## 12. Available API endpoints

| Method | Path | Request | Response |
|---|---|---|---|
| `GET` | `/` | None | Service name and version |
| `GET` | `/health` | None | Liveness status |
| `POST` | `/identify` | `multipart/form-data` field `file` | Complete stored passport |
| `POST` | `/analyze` | `multipart/form-data` field `file` | `{"passport": ..., "screening": ..., "decision": ...}` |
| `POST` | `/analyze/recommendations` | `multipart/form-data` field `file` | Eight-key recommendation response, unwrapped |
| `POST` | `/ocr/extract` | `multipart/form-data` field `file` | `extracted_fields`, `raw_text`, `extraction_summary` |
| `POST` | `/screening/manual` | JSON `{"rated_power_kw": number, "motor_mass_kg": number}` | `subject`, `calculation`, `screening`, `decision`, `provenance` |

Example analyze request:

```powershell
curl -F "file=@dataset/raw/qr_codes/MAGNETO-MTR-001.png" `
  http://127.0.0.1:8000/analyze/recommendations
```

`POST /analyze/recommendations` returns exactly these top-level keys in order:

```text
motor_id
scenario
motor_assessment
sample_accessibility
recommended_tests
recovery_pathways
recommended_next_action
verification_requirements
```

It does not wrap the response and does not include the full passport, screening result, or decision result.

## 13. Testing instructions

Run focused suites individually. Do not use unrestricted pytest discovery. Legacy one-off YOLO scripts that had import-time side effects or required a locally supplied `yolov8n.pt` are intentionally excluded from this shared backend repository; use only the suites listed below.

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_recommendations.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_recommendations.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_analyze.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_screening.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_decision_engine.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_ocr.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_screening_manual.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_screening_manual.py -v
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_generate_qr_guard.py -v
```

Additional Python scripts are available for identification, passport lookup, and QR decoding:

```powershell
.\venv\Scripts\python.exe test_identification.py
.\venv\Scripts\python.exe test_passport_lookup.py
.\venv\Scripts\python.exe test_qr_decoding.py
```

`generate_qr.py` is a protected legacy utility. Do not execute it against the migrated passport database.

## 14. OCR model setup

EasyOCR is imported lazily by `src/ocr/ocr.py`. No model is loaded when the API starts, and no model cache is committed to this repository.

On the first successful `POST /ocr/extract` call, the backend initializes:

```python
easyocr.Reader(["en"], gpu=False, verbose=False)
```

This may download English detection and recognition models into EasyOCR's user-level model cache outside the repository. Ensure network access is available for that first run, or pre-populate the cache using your organization's approved process. Never commit `.EasyOCR/`, `.easyocr/`, or any downloaded model files.

The OCR test suite mocks EasyOCR and does not download models.

## 15. Scientific limitations

- QR codes contain only a `motor_id`; they are unsigned and are not production-grade traceability.
- Exterior images cannot establish internal magnet composition.
- Nameplate OCR, manual entry, manufacturer declarations, and estimates are not laboratory verification.
- Motor topology is not chemistry evidence.
- Specific power is a numerical consistency check only; cogging is a physical indication only.
- `UNKNOWN`, `UNVERIFIED`, `NOT_APPLICABLE`, and `null` are distinct and are never silently converted to false.
- XRF and XRD entries are recommendations for tests, not completed results.
- XRF is gated on explicit exposed-surface access; XRD is gated on explicit extracted-sample access.
- No sample accessibility is inferred from `disassembly_information`.
- Confirmed recovery routes require existing composition and process-feasibility evidence; the API does not invent those objects.
- Supabase is installed but not integrated. The backend uses the local JSON database only.
- The pretrained `yolov8n.pt` artifact is a local legacy/demo weight and is not used by the FastAPI endpoints.

## 16. Demo-data disclaimer

All ten passports in `dataset/passports/motors.json` are synthetic demo records (`data_source = "demo_record"`, `passport_status = "Demo Record"`). They use demo manufacturers, demo serial numbers, and demo scenarios. They contain no personal contact details.

`dataset/passports/motors.legacy.json` is a legacy 16-field fixture retained for regression and generator-guard tests. It is not a real production dataset.

Do not present any API output derived from these records as verified material analysis or an operational recovery decision.

## 17. Frontend repository reference

Frontend repository: **TODO — add URL when the dashboard repository is published.**

This backend does not currently serve a frontend application.
