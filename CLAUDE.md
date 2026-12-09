# BidCheck

## Purpose
Confidential automated tender eligibility checking for a college. The system compares bids with
tender requirements and supports procurement reviewers with evidence-backed eligibility verdicts.

## Stack
- **Frontend:** React, Vite, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion
- **Backend:** Python 3.12, FastAPI, Pydantic v2 / pydantic-settings
- **LLM providers:** Ollama (local) or Anthropic Claude (cloud), selected through one provider
  abstraction in `backend/app/services/llm/`
- **Data services:** PostgreSQL with pgvector, Redis, Ollama; orchestrated with Docker Compose
- **Config:** root `.env` for Docker Compose; backend settings are defined only in
  `backend/app/config.py`. See `.env.example` for supported variables.

## Folder structure
```
bidcheck/
├── docker-compose.yml       # frontend, API, PostgreSQL/pgvector, Redis, Ollama
├── .env.example             # local Compose configuration template
├── CLAUDE.md  README.md
├── frontend/                # React + Vite + TypeScript application
│   ├── Dockerfile
│   └── src/
│       ├── components/ui/   # shadcn/ui components
│       ├── lib/             # shared frontend utilities
│       └── App.tsx, main.tsx, index.css
└── backend/
  ├── Dockerfile  requirements.txt  .env.example
  └── app/
    ├── main.py          # FastAPI app, CORS, router registration
    ├── config.py        # pydantic-settings configuration
    ├── routers/         # thin APIRouter modules, including /health
    ├── schemas/          # Pydantic request/response models
    └── services/llm/    # provider interface, Ollama/Claude adapters, factory
```

## Coding conventions
**Backend**
- Type hints on every function signature and return type.
- Pydantic schemas for all request and response bodies; set `response_model` on routes.
- Config only through `app/config.py`; never read `os.environ` ad hoc or hardcode secrets.
- Keep routers thin; put business logic in separate modules.
- Route every LLM request through the configured provider interface/factory; never call provider
  APIs directly from routers or business features.

**Frontend**
- TypeScript strict mode; no `any`.
- ESLint (`npm run lint`) and Prettier (`npm run format`) must pass before committing.
- Use shadcn/ui components and Tailwind utilities; don't hand-edit `src/components/ui`
  unless deliberately customizing.
- Import via the `@/` alias (maps to `src/`).

## Hard rule: AI verdicts must include evidence
Every AI-generated compliance verdict MUST include evidence consisting of the source **document**,
the **page** number, and the **exact quote** relied on.

A verdict without all three must not be stored or shown; treat it as invalid (reject or mark
"unclear/needs human review"). Enforce this in Pydantic schemas so it cannot be bypassed.

## Confidentiality and isolation rules
- Never log document contents, extracted text, prompts containing document content, or provider
  request/response bodies. Log only non-sensitive identifiers and operational metadata.
- All LLM calls go through the provider abstraction so Ollama versus Claude is a configuration
  switch (`LLM_PROVIDER`). `PRIVACY_MODE=local` requires Ollama; `redacted` mode requires callers
  to attest that prompts have been redacted; `cloud` mode explicitly permits cloud processing.
- Each tender's vectors must be isolated. Every vector write and similarity query must be scoped
  to the owning `tender_id`; never perform an unscoped cross-tender search. Enforce the boundary
  at the data-access layer, not only in the UI.

## Running
- Docker Compose: copy `.env.example` to `.env`, then run `docker compose up --build` from the
  repository root. Frontend: port 5173; API: port 8000; PostgreSQL: 5432; Redis: 6379; Ollama:
  11434. Health endpoint: `http://localhost:8000/health`.
- Local frontend: `cd frontend && npm ci && npm run dev` (port 5173).
- Local backend: activate a Python 3.12 environment in `backend`, install
  `requirements.txt`, and run `uvicorn app.main:app --reload` (port 8000).
- Ollama models are not downloaded automatically; pull the configured `OLLAMA_MODEL` after the
  Ollama service is up before making local inference requests.
