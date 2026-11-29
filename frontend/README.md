# Magneto Frontend

React/Vite dashboard for Magnet Passport India. It provides QR upload and live capture flows, passport/screening/decision views, manual screening fallbacks, OCR review, and clearly labelled mock/demo mode.

## Stack

- React 19
- Vite 6
- Tailwind CSS 4
- `lucide-react`
- `jsqr`

## Local setup

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Production build:

```powershell
npm run build
```

`node_modules/` and `dist/` are intentionally excluded from the repository and are reproducible from `package.json` and `package-lock.json`.

## Environment

The safe template contains:

```text
VITE_API_BASE_URL=http://localhost:8000
VITE_USE_MOCK_DATA=false
```

`VITE_API_HEALTH_PATH` is optional and is only used when explicitly configured; the client does not guess health endpoints.

## API contract

The confirmed integration is `POST /analyze` with `multipart/form-data` field `file`, returning `{ passport, screening, decision }`. Mock data is isolated behind `VITE_USE_MOCK_DATA=true` and is never presented as verified analysis.

## Source notes

The approved source did not include a frontend `README.md` or a `public/` directory, so this file documents the application. The existing `.env.example` was retained without overwriting; it carries the same required safe values as the source example.
