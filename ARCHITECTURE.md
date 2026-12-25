# TAKE OVER MY WORK - Architecture

## Actual architecture

### Frontend

React 19 and Vite 7 provide:

- Public landing, login, and registration pages
- Authenticated application shell (`AppShell`)
- Dashboard (`/dashboard`)
- Agent workspace (`/agent`) with RAG document upload & PDF/MD artifact download
- Task management (`/tasks`)
- Email Assistant (`/emails`) with role-aware drafting, inline review/edit, and per-user Google Gmail OAuth2 linking
- Activity history (`/activity`)
- Settings (`/settings`)

The frontend stores authentication data in `localStorage` and calls the Express API using `VITE_API_URL` (or `/api` behind Nginx in Docker).

### Backend

Express exposes REST routes for authentication (`/api/auth`), projects & data quality (`/api/projects/*`), agent executions & artifacts (`/api/agent`), tasks (`/api/tasks`), RAG documents (`/api/documents`), Email Assistant & Gmail OAuth2 (`/api/emails`), Prometheus metrics (`/metrics`), and health (`/api/health`).

The backend owns:

- JWT authentication, `bcryptjs` password hashing, and RBAC middleware (`STUDENT`, `PROFESSOR`, `PROFESSIONAL`)
- Centralized environment configuration and startup validation (`src/config.js`)
- Request validation middleware (`validateRequest.js`, `requestSchemas.js`)
- Policy Engine (`ALLOW`, `APPROVAL_REQUIRED`, `DENY`), cryptographic `SHA-256` plan hash + 24h TTL, and Tool Registry (`toolRegistry.js`)
- Optional external AI planner adapter (`aiPlannerAdapter.js`) with controlled retries and deterministic fallback (`agentPlanner.js`)
- Document RAG chunking/retrieval and PDF/Markdown generation (`documentService.js`)
- Role-aware Email Assistant (`emailService.js`) and per-user Google Gmail OAuth2 (`gmailOAuthService.js`, AES-256-GCM token encryption)
- Structured JSON logging and Prometheus Golden Signals (`observability.js`)
- Audit event persistence (`audit_events`)

### Database

PostgreSQL 16 (`src/db/schema.sql`) persists:

- `users`, `projects`, `datasets`, `quality_rules`, `data_contracts`, `validation_runs`, `quality_reports`
- `agent_executions`, `execution_steps`, `approval_requests`, `tasks`, `audit_events`
- `user_documents`, `document_chunks` (GIN `tsvector` index), `generated_artifacts`
- `email_drafts`, `user_email_connections` (encrypted Gmail OAuth2 tokens per user)

### Infrastructure & DevSecOps

- **Docker & Compose (`docker-compose.yml`):** Multi-stage non-root `frontend` (`nginx:1.30-alpine`), non-root `backend` (`node:22-alpine`), `postgres:16-alpine` with persistent volume `db_data`, `prometheus:v2.55.1`, and `grafana:11.3.1` on isolated `app_net`.
- **CI (`.github/workflows/ci.yml`):** Backend tests + coverage thresholds, Playwright E2E, Frontend build, `npm audit --audit-level=high`, Gitleaks secret scanning, Semgrep SAST, Trivy container vulnerability blocking, and CycloneDX SBOM generation.
- **CD (`.github/workflows/cd.yml`):** Publishes scanned images to GHCR (`ghcr.io`), runs smoke-tested `staging` deployment, and gates `production` tag releases behind manual approval (`infra/deploy/release.mjs`).
- **Pending (Phase E):** Terraform (`infra/terraform`) and Ansible (`infra/ansible`) IaC provisioning.
