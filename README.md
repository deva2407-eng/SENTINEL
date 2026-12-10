# SENTINEL

**See beyond the alert. Understand the threat.**

SENTINEL is an AI-powered security alert enrichment and analyst decision-support platform built with React 19, TypeScript, Tailwind CSS, Three.js, Recharts, Python FastAPI, SQLite (SQLAlchemy ORM, PostgreSQL-ready), and the **Groq API**.

## Product Scope & Boundaries

- **What SENTINEL does:** Ingests monitoring alerts (JSON exports or clearly marked `SIMULATED` synthetic scenarios), applies administrator-configured severity and ownership routing rules, enriches alerts with authorized asset context, runs versioned Groq AI structured analysis with strict schema and evidence verification, provides a Prompt Engineering Laboratory, supports human Analyst Review, alerts operators via distinct Critical/High SOC audio cues, and produces live database-driven Reports & Intelligence with immutable audit logging.
- **What SENTINEL does NOT do:** SENTINEL is not a firewall, antivirus, IDS, or external website attack scanner, and it never executes autonomous blocking, account disabling, device isolation, or remediation.

## Project Structure

- `frontend/` — React 19 + TypeScript + Tailwind CSS + Three.js + Recharts application
- `backend/` — Python 3.14 + FastAPI + SQLAlchemy (SQLite WAL) + Groq SDK REST API
- `_legacy_prototype/` — Archived earlier prototype preserved untouched
- `PROGRESS.md` — Complete milestone log (Phase 0 through Batch 3)

## Key Application Screens

- `/` — Public Landing Page (signature 3D Network Globe, honest scope boundaries, interactive report preview)
- `/sign-in` — Role-based Authentication (`Analyst` & `Administrator`)
- `/app/overview` — Operations Overview (4 live clickable KPIs, Attention Required, Recent Activity)
- `/app/alerts` — Alert Centre (search, multi-filter, sort, pagination, validated JSON Import, Synthetic Alert Generator)
- `/app/alerts/:id` — Alert Investigation (observed evidence, immutable raw JSON, authorized asset context, timeline, notes, Groq enrichment)
- `/app/analyses` & `/app/alerts/:id/analysis` — Structured AI Intelligence Analysis & Run Comparison
- `/app/prompt-lab` — Prompt Engineering Laboratory (8 modular prompts, versioning, non-destructive rollback, version diffing, 4-sample curated evaluation suite)
- `/app/assets` & `/app/assets/:id` — Authorized Asset Intelligence Directory & Profiles
- `/app/reviews` — Analyst Review Queue (human sign-off, escalation, reanalysis requests, audited history)
- `/app/reports` — Reports & Intelligence (live charts, period comparison, drill-down, CSV/JSON export)
- `/app/settings` — Settings & Administration (Workspace, Users & Roles, Ingestion, Severity Rules, Ownership & Routing, Groq AI Config, Prompt Governance, Data Protection, Immutable Audit History)

## Groq API Configuration (Server-Side Only)

1. Copy `backend/.env.example` to `backend/.env`.
2. Configure your server-side Groq credentials inside `backend/.env`:
   ```env
   AI_PROVIDER=groq
   GROQ_API_KEY=gsk_your_real_groq_api_key_here
   GROQ_MODEL=openai/gpt-oss-120b
   AI_TIMEOUT_SECONDS=45
   AI_MAX_RETRIES=2
   ```
3. Never commit `backend/.env` or expose `GROQ_API_KEY` to frontend code.

## Running Locally

### 1. Backend (FastAPI on port `8000`)
```bash
cd backend
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend (Vite on port `5173`, proxies `/api` to `8000`)
```bash
cd frontend
npm run dev
```

### 3. Automated Test Suite & Production Build
```bash
# Backend (19 tests — Batch 1, Batch 2, schema repair regressions, Batch 3)
cd backend && PYTHONPATH=. .venv/bin/pytest -v

# Frontend TypeScript check & production build
cd frontend && npm run build
```

### Seeded Local Demonstration Accounts
- **Analyst:** See the locally configured demonstration credentials.
- **Administrator:** See the locally configured demonstration credentials.
