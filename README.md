# Magneto — Magnet Passport India

TEAM MAGNETO's hackathon prototype for AI-assisted digital material passports for end-of-life electric motors. This monorepo is being prepared to unify the FastAPI backend and the React frontend under one repository.

> **Current assembly status (2026-11-30):** both backend and frontend are present in the target. The backend was copied from the approved backend workspace, and the working React source was copied into `frontend/` from a complete local M2 copy. Existing target files were not overwritten. No Git repository has been initialized and nothing has been committed or pushed.

Intended remote: `https://github.com/SAUARBH-DEV/magneto.git` (not configured locally).

## 1. Project overview

A QR code carries only a unique `motor_id`. The backend decodes that identifier from an uploaded image, reads a local digital passport, and exposes deterministic screening, decision, and recommendation layers. The frontend is intended to provide the operator dashboard for uploading images and presenting results.

The prototype deliberately avoids claiming laboratory verification. Stored values, provenance, and sentinel values such as `UNKNOWN`, `UNVERIFIED`, and `NOT_APPLICABLE` are preserved end to end.

## 2. Architecture

```text
React dashboard (frontend/)  --HTTP-->  FastAPI backend (backend/)
                                      |
                                      +-- QR decode (OpenCV)
                                      +-- read-only JSON passport lookup
                                      +-- screening engine
                                      +-- pathway decision engine
                                      +-- recommendation engine
                                      +-- optional lazy EasyOCR nameplate extraction
```

Analysis pipeline:

```text
Uploaded QR image
  -> cv2.imdecode(bytes)
  -> identify_passport(frame)
  -> deep copy for analysis
  -> screen_passport(copy)
  -> decide_pathway(copy, screening)
  -> recommend(passport, screening, decision)   [only for /analyze/recommendations]
```

The original passport is never mutated, uploaded images stay in memory, and the passport database is read-only.

## 3. Folder structure

```text
magneto/
├── frontend/
│   ├── package.json           Vite/React scripts and dependencies
│   ├── package-lock.json      Locked dependency tree
│   ├── index.html
│   ├── vite.config.js
│   ├── .env.example           Safe Vite environment template
│   ├── README.md              Frontend notes
│   └── src/                   React app, components, services, mocks, and utils
├── backend/
│   ├── main.py            FastAPI application and all endpoints
│   ├── requirements.txt   Pinned Python dependencies
│   ├── README.md          Detailed backend documentation
│   ├── MASTER_DATA_SCHEMA.md
│   ├── PROJECT_STATUS.md
│   ├── generate_qr.py     Protected legacy utility; do not execute
│   ├── dataset/
│   │   ├── passports/     Demo passports and legacy regression fixture
│   │   └── raw/qr_codes/  Ten demo QR PNG assets
│   ├── src/               Identification, lookup, screening, decisions, recommendations, OCR
│   ├── scripts/           Passport migration/validation utilities
│   ├── test_images/       Required image fixtures
│   └── test_*.py          Focused backend test suites
├── docs/
│   └── REPOSITORY_STATUS.md  Monorepo assembly notes
├── README.md              This document
└── .gitignore             Root Python/Node/env/cache/OS/IDE ignore rules
```

## 4. Backend setup and startup

Use Python 3.12 or newer. The project virtual environment is **not** committed; create one locally.

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
$env:PYTHONDONTWRITEBYTECODE = '1'
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

On macOS/Linux, activate with `source venv/bin/activate`.

The backend host and port are Uvicorn command-line settings. No API key, password, token, database server, or `.env` file is required.

API documentation is available after startup at:

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
- OpenAPI JSON: `http://127.0.0.1:8000/openapi.json`

CORS is configured for `http://localhost:5173` and `http://localhost:3000`.

## 5. Frontend setup and startup

The React/Vite application is present under `frontend/`. It uses the confirmed backend contract `POST /analyze` and keeps mock data disabled by default.

Local workflow:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
npm run build
```

The safe environment template contains:

```text
VITE_API_BASE_URL=http://localhost:8000
VITE_USE_MOCK_DATA=false
```

`node_modules/` and `dist/` were excluded from the monorepo; both are reproducible from `package.json` and `package-lock.json`. The frontend source did not include its own `README.md` or a `public/` directory, so the target README documents the application.

## 6. API endpoints

| Method | Path | Request | Response |
|---|---|---|---|
| `GET` | `/` | None | Service name and version |
| `GET` | `/health` | None | Liveness status |
| `POST` | `/identify` | `multipart/form-data` field `file` | Complete stored passport |
| `POST` | `/analyze` | `multipart/form-data` field `file` | `{"passport": ..., "screening": ..., "decision": ...}` |
| `POST` | `/analyze/recommendations` | `multipart/form-data` field `file` | Eight-key recommendation response, unwrapped |
| `POST` | `/ocr/extract` | `multipart/form-data` field `file` | `extracted_fields`, `raw_text`, `extraction_summary` |
| `POST` | `/screening/manual` | JSON `{"rated_power_kw": number, "motor_mass_kg": number}` | `subject`, `calculation`, `screening`, `decision`, `provenance` |

`POST /analyze/recommendations` returns only these top-level keys, in order: `motor_id`, `scenario`, `motor_assessment`, `sample_accessibility`, `recommended_tests`, `recovery_pathways`, `recommended_next_action`, `verification_requirements`.

Example request:

```powershell
curl -F "file=@backend/dataset/raw/qr_codes/MAGNETO-MTR-001.png" `
  http://127.0.0.1:8000/analyze/recommendations
```

## 7. Testing

Run focused backend suites individually from `backend/` with the local virtual environment. Do not use unrestricted pytest discovery.

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_recommendations.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_recommendations.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_analyze.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_screening.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_decision_engine.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_ocr.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_screening_manual.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_screening_manual.py -q
.\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_generate_qr_guard.py -q
```

Do not execute `generate_qr.py` against the migrated passport database.

## 8. Demo-data limitations

All ten passports in `backend/dataset/passports/motors.json` are synthetic demo records (`data_source = "demo_record"`, `passport_status = "Demo Record"`). Manufacturer names, serial numbers, composition labels, and scenarios are illustrative. They contain no personal contact details and are not verified material analysis.

`backend/dataset/passports/motors.legacy.json` is a legacy fixture retained for regression and generator-guard tests. It is not production data.

Do not present any API output derived from these records as verified chemistry or an operational recovery decision.

## 9. Scientific limitations and verification requirements

- QR codes contain only a `motor_id`; they are unsigned and are not production-grade traceability.
- Exterior images cannot establish internal magnet composition.
- Nameplate OCR, manual entry, manufacturer declarations, and estimates are not laboratory verification.
- Motor topology is not chemistry evidence.
- Specific power is a numerical consistency check only; cogging is a physical indication only.
- `UNKNOWN`, `UNVERIFIED`, `NOT_APPLICABLE`, and `null` are distinct and are never silently converted to `false`.
- XRF and XRD entries are recommendations for tests, not completed results.
- XRF is gated on explicit exposed-surface access; XRD is gated on explicit extracted-sample access.
- No sample accessibility is inferred from `disassembly_information`.
- Confirmed recovery routes require existing composition and process-feasibility evidence; the API does not invent those objects.
- Supabase is installed but not integrated. The backend uses the local JSON database only.
- `yolov8n.pt` and generated detection outputs are intentionally excluded from this repository.

## 10. Frontend repository reference

The frontend application is included directly in this monorepo under `frontend/`. No separate frontend repository URL is currently confirmed.
