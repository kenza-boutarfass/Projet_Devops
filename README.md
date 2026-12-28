# Take Over My Work

**Your AI Agent. Your Work. Under Control.**

Take Over My Work is a role-aware, policy-governed personal workspace for **Students**, **Professors**, and **Professionals**. It combines task management, private document RAG (PDF/TXT/MD), downloadable PDF/Markdown generation, and a human-in-the-loop **Email Assistant** (with per-user **Google Gmail OAuth2** linking) under a full **DevSecOps** pipeline.

---

## Core Capabilities

- **3 Role-Specific Modes:**
  - `STUDENT` (*Take Over My Study*): study plans, course PDF summaries, TP/exam checklists, and professor/teammate emails.
  - `PROFESSOR` (*Take Over My Teaching*): TD/TP exercise and answer-key generation, project supervision, class announcements, and project feedback.
  - `PROFESSIONAL` (*Take Over My Work*): procedure summaries, weekly status updates, deliverable tracking, and stakeholder communication.
- **Policy-Governed AI Agent (`ALLOW` / `APPROVAL_REQUIRED` / `DENY`):**
  - Read-only tools (`list_tasks`, `read_project_summary`, `search_documents`, `answer_question`) execute under `ALLOW`.
  - Sensitive mutations & external actions (`create_task`, `generate_document`, `draft_email`, `send_email`, `delete_task`) require **explicit human approval**, enforced via `SHA-256` plan hashes, 24h TTL, and PostgreSQL row locking.
- **Email Assistant & Per-User Gmail OAuth2:**
  - Context-aware drafting grounded in tasks, projects, and uploaded documents.
  - Dedicated `/emails` workspace to review, edit, approve & send, reject, or delete drafts.
  - Per-user **Connect Google Gmail** (OAuth2 tokens encrypted at rest with AES-256-GCM) with safe `SANDBOX` fallback when OAuth credentials are not configured.
- **Auditability & Observability:**
  - Full `audit_events` trail in **Activity History** (`/activity`).
  - Prometheus `/metrics` (4 Golden Signals + Agent metrics), structured JSON logs, alert rules, and pre-provisioned Grafana dashboard.

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (React + Vite)"] --> Nginx["Frontend Container (Nginx :8080)"]
  Nginx -->|/api/*| API["Backend Container (Express :5000)"]
  API --> DB[("PostgreSQL 16 (:5432)")]
  API -->|Optional AI| LLM["AI Planner (Ollama / OpenAI-compatible)"]
  API -->|Per-User OAuth2| Gmail["Google Gmail API"]
  Prom["Prometheus (:9090)"] -->|Scrape /metrics (15s)| API
  Grafana["Grafana (:3000)"] --> Prom
```

---

## Quick Start (1-Command Docker Compose)

1. Copy `.env.example` to `.env` at the repository root and set `POSTGRES_PASSWORD` and `JWT_SECRET` (at least 32 characters):

```powershell
Copy-Item .env.example .env
```

2. Start the full stack (**PostgreSQL + Backend + Frontend + Prometheus + Grafana**):

```powershell
docker compose up --build -d
```

3. Open the services:
   - **Application & Email Assistant:** [http://localhost:8080](http://localhost:8080)
   - **Backend Health:** [http://localhost:5000/api/health](http://localhost:5000/api/health)
   - **Prometheus:** [http://localhost:9090](http://localhost:9090)
   - **Grafana (4 Golden Signals):** [http://localhost:3000](http://localhost:3000)

### Optional: Per-User Google Gmail OAuth2
To enable **Connect Google Gmail** on `/emails`, configure a Google Cloud Web OAuth2 client with redirect URI `http://localhost:5000/api/emails/gmail/callback` and add to `.env`:

```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:5000/api/emails/gmail/callback
FRONTEND_URL=http://localhost:8080
```

Then restart the backend: `docker compose up -d backend`.

---

## Local Development (Without Docker)

- **Backend** (`http://localhost:5000`):
  Copy `backend/.env.example` to `backend/.env` (`DATABASE_URL`, `JWT_SECRET` ≥ 32 chars):
  ```bash
  cd backend
  npm install
  npm run db:init
  npm run dev
  ```
- **Frontend** (`http://localhost:5173`):
  Copy `frontend/.env.example` to `frontend/.env` (`VITE_API_URL=http://localhost:5000/api`):
  ```bash
  cd frontend
  npm install
  npm run dev
  ```

---

## Testing & CI/CD Pipeline

### Automated Tests (3 Levels)
- **Unit & PostgreSQL Integration (`backend/tests/`):** `npm run test:coverage --prefix backend` (enforces minimum coverage thresholds: **47% lines, 66% branches, 46% functions**, writing `backend/coverage/lcov.info`).
- **End-to-End Browser Tests (`e2e/`):** Playwright Chromium tests against Express (`:5100`) and Vite (`:4173`) verifying sign-in, session persistence, pending approval, task creation, and rejection.

### DevSecOps Pipeline (`.github/workflows/ci.yml` & `cd.yml`)
- **CI Security & Quality Gates:** `node --test` + coverage, Playwright E2E, Vite production build, `npm audit --audit-level=high`, **Gitleaks** secret scanning, **Semgrep** SAST (`p/javascript`, `p/nodejs`, `p/owasp-top-ten`), **Trivy** container vulnerability blocking + **CycloneDX SBOM** artifacts, **IaC validation** (`terraform fmt`/`validate`, `ansible-playbook --syntax-check`, `trivy config`), and **Dependabot** weekly updates.
- **Continuous Delivery (`cd.yml`):** Publishes scanned images to **GHCR** (`ghcr.io`), runs smoke-tested `staging` deployment, and gates `production` tag releases (`v*.*.*`) behind manual approval.

---

## Infrastructure as Code (Terraform & Ansible)

- **Terraform (`infra/terraform/`):** Declarative local Docker provisioning (`kreuzwerker/docker` provider) for the dedicated network, PostgreSQL volume, and `db`, `backend`, `frontend`, `prometheus`, and `grafana` containers. See [infra/terraform/README.md](infra/terraform/README.md).
- **Ansible (`infra/ansible/`):** Idempotent Debian/Ubuntu host setup (Docker Engine + Compose plugin) and stack deployment with `/api/health` verification. See [infra/ansible/README.md](infra/ansible/README.md).

---

## DevOps Course Alignment (3 Ways & DORA Metrics)

- **First Way (Flow):** Trunk-based integration on `main`, multi-stage Docker builds, automated CI gates, and GHCR image promotion.
- **Second Way (Feedback):** Fast automated test feedback (unit, integration, E2E), Prometheus alerting (`TauxErreurEleve`, `LatenceHttpElevee`, `BackendIndisponible`), and Grafana 4 Golden Signals.
- **Third Way (Continuous Learning):** Structured JSON logs, full `audit_events` traceability, and documented security/post-incident procedures.
- **DORA Metrics:**
  - *Deployment Frequency & Lead Time for Changes:* Automated CI/CD from commit to `staging` and tagged `v*.*.*` releases.
  - *Change Failure Rate & MTTR:* Enforced by Semgrep/Trivy/coverage gates, healthchecks, Prometheus alerts, and `infra/deploy/release.mjs` rollback support.

---

## Documentation Index

- [Security & DevSecOps Note](docs/NOTE_SECURITE.md)
- [Delivery & Rollback Runbook](docs/DEPLOIEMENT.md)
- [Docker, Prometheus & Grafana Guide](docs/docker_prometheus_grafana.md)
- [Architecture](ARCHITECTURE.md)
- [Course DevOps Roadmap](docs/ROADMAP_COURS_DEVOPS.md)
- [Terraform IaC Guide](infra/terraform/README.md)
- [Ansible Deployment Guide](infra/ansible/README.md)
- [Project Status](PROJECT_STATUS.md)
