# Monorepo Assembly Status

_Last updated: 2026-11-30._

## Backend

- The approved backend was copied into `backend/` without moving, deleting, or modifying the original source directory.
- All 48 approved files were copied and byte-for-byte hash verified.
- Excluded from the copy: virtual environments, bytecode/test caches, YOLO weights, prediction outputs, empty/local-only folders, legacy one-off YOLO scripts, local secrets, and temporary files.
- Passport databases, the scientific algorithms, API contracts, and dependencies were not changed.
- `generate_qr.py` was preserved but not executed.

## Frontend

- The supplied frontend path was not present on this machine, so a complete local M2 copy was located and used as the approved frontend source.
- 39 frontend files were copied into `frontend/` and byte-for-byte hash verified.
- Included: `package.json`, `package-lock.json`, `index.html`, `vite.config.js`, and the complete `src/` application tree.
- No `public/` directory existed in the source; none was invented.
- The source contained no `README.md`, so the existing target `frontend/README.md` was retained and updated to describe the application.
- The existing target `.env.example` was retained rather than overwritten; it contains the same required safe values as the source example.
- Excluded: actual `.env`, `node_modules/`, `dist/`, caches, logs, temporary files, and secrets.

## Git

- No Git repository was initialized in the target.
- No files were staged, committed, or pushed.
- No remote was configured locally. The intended remote is `https://github.com/SAUARBH-DEV/magneto.git`.

## Integrity metadata note

The copied backend's `test_decision_engine.py` integrity snapshot was refreshed only to account for the intentionally excluded local artifacts. The protected scientific snapshot and authorized source hashes remain verified; no algorithm, endpoint, or passport record was changed.
