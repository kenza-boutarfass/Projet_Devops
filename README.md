# Take Over My Work

**Your Governed Multi-Agent AI Workspace. Under Your Control.**

[![CI/CD DevSecOps](https://github.com/kenza-boutarfass/Projet_Devops/actions/workflows/ci.yml/badge.svg)](https://github.com/kenza-boutarfass/Projet_Devops/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/kenza-boutarfass/Projet_Devops?color=2563eb)](https://github.com/kenza-boutarfass/Projet_Devops/releases)
[![Live App](https://img.shields.io/badge/Live%20App-Vercel-09090b?logo=vercel)](https://projet-devops-three.vercel.app)
[![AI Engine](https://img.shields.io/badge/AI-NVIDIA%20NIM-76b900?logo=nvidia)](https://build.nvidia.com)
[![Stack](https://img.shields.io/badge/Stack-React%20%7C%20Express%20%7C%20PostgreSQL%20%7C%20K8s-2563eb)](#architecture-overview)

**Take Over My Work** is a role-aware, policy-governed **Multi-Agent AI Workspace** for **Students**, **Professors**, and **Professionals**. Unlike generic chatbots, it orchestrates **4 specialized sub-agents** across private **PDF RAG**, **PostgreSQL tasks**, **downloadable PDF reports**, **Mermaid architecture diagrams**, **AI illustrations**, and **per-user Gmail OAuth2** — all enforced by a central **Policy Engine (`ALLOW` / `APPROVAL_REQUIRED` / `DENY`)**, cryptographic **SHA-256 plan hashing**, and a complete **DevSecOps CI/CD + IaC + Kubernetes** stack.

> **Live Production Deployment (100% Cloud):**
> - **Web Application:** [https://projet-devops-three.vercel.app](https://projet-devops-three.vercel.app)
> - **API Health Endpoint:** [https://take-over-my-work-api.vercel.app/api/health](https://take-over-my-work-api.vercel.app/api/health)

---

## Key Highlights

- **Multi-Agent Orchestrator (`run_multi_agent_mission`) — 4 Specialized Sub-Agents:**
  - **Research Sub-Agent** (`documents:read` · `ALLOW`): Queries private uploaded PDFs/TXT/MD via RAG (`tsvector` full-text search) and workspace context.
  - **Planner Sub-Agent** (`tasks:write` · `APPROVAL_REQUIRED`): Creates prioritized tasks with actionable checklists in PostgreSQL.
  - **Architect & Writer Sub-Agent** (`documents:generate` · `APPROVAL_REQUIRED`): Produces downloadable **PDF/Markdown reports** and **Mermaid SVG diagrams**.
  - **Communicator Sub-Agent** (`email:draft` · `APPROVAL_REQUIRED`): Drafts context-aware multilingual emails ready to send via **Google Gmail OAuth2**.
- **AI Capabilities (NVIDIA NIM + Multimodal):**
  - Powered by **NVIDIA NIM (`qwen/qwen4-35b-a3b`)** with resilient fallback so live demos never fail.
  - **Real-time Auto-Intent Routing**: Detects prompt intent (FR/EN) as you type and highlights the matching 1-click action.
  - **Visual Generation**: Mermaid SVG diagrams (`generate_diagram`) and AI cover illustrations (`generate_image` via NVIDIA FLUX.1 with resilient fallback).
  - **Voice Assistant**: Bidirectional Speech-to-Text (FR/EN) and Text-to-Speech narration.
- **DevSecOps Policy Governance (Human-in-the-Loop):**
  - 🟢 **`ALLOW`**: Read-only tools (`list_tasks`, `read_project_summary`, `search_documents`, `answer_question`, `generate_diagram`, `generate_image`).
  - 🟠 **`APPROVAL_REQUIRED`**: State mutations & external actions (`run_multi_agent_mission`, `create_task`, `generate_document`, `draft_email`, `send_email`, `delete_task`) protected by **SHA-256 plan fingerprints**, 24h TTL, and PostgreSQL row locking.
  - 🔴 **`DENY`**: Destructive bulk operations (`delete_all_data`) blocked with `HTTP 403` and logged in `audit_events`.
- **3 Role-Tailored Workspaces:** `STUDENT` (*Take Over My Study*), `PROFESSOR` (*Take Over My Teaching*), and `PROFESSIONAL` (*Take Over My Work*).

---

## System & Multi-Agent Architecture

```mermaid
graph TB
  subgraph Client["Frontend SPA - React + Vite + Voice"]
    UI["Dashboard, Agent Workspace, Tasks, Email Assistant"]
  end

  subgraph Backend["Backend API - Node.js Express"]
    Auth["JWT Auth and RBAC"]
    Policy["Central Policy Engine - ALLOW / APPROVAL / DENY + SHA-256"]
    Orch["Multi-Agent Orchestrator"]
    R["Research Sub-Agent - RAG Read-Only"]
    P["Planner Sub-Agent - Tasks and Checklists"]
    A["Architect and Writer Sub-Agent - PDF and Mermaid"]
    C["Communicator Sub-Agent - Email Drafts"]
  end

  subgraph External["AI, Data and Integrations"]
    NIM["NVIDIA NIM - qwen4-35b-a3b and FLUX.1"]
    DB[("PostgreSQL 16 / Neon")]
    Gmail["Google Gmail OAuth2 API"]
    Obs["Prometheus and Grafana"]
  end

  UI -->|HTTPS JWT| Auth
  Auth --> Policy
  Policy -->|Approved Plan| Orch
  Orch --> R
  Orch --> P
  Orch --> A
  Orch --> C
  Orch <--> NIM
  R --> DB
  P --> DB
  A --> DB
  C --> DB
  C --> Gmail
  Obs -->|Scrape metrics| Auth
```

---

## Human-in-the-Loop Governance Flow (SHA-256)

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as Agent Workspace
  participant API as Express + Policy Engine
  participant AI as NVIDIA NIM Planner
  participant DB as PostgreSQL (Neon)

  User->>UI: Submit complex mission prompt
  UI->>API: POST /api/agent/executions
  API->>DB: Load user RAG chunks & tasks
  API->>AI: Plan multi-agent mission
  AI-->>API: Structured JSON plan
  API->>API: Evaluate Policy Engine & compute SHA-256 planHash
  API->>DB: Save execution (AWAITING_APPROVAL)
  API-->>UI: Return signed plan + planHash
  User->>UI: Review plan & click Approve
  UI->>API: POST /api/agent/executions/:id/approve (planHash)
  API->>DB: Lock row FOR UPDATE & verify SHA-256 integrity
  API->>DB: Execute 4 Sub-Agents atomically (Tasks, PDF, Diagram, Email)
  API->>DB: Record MULTI_AGENT_MISSION_COMPLETED in audit_events
  API-->>UI: Verified Multi-Agent Trace + Deliverables
```

---

## DevSecOps CI/CD Pipeline

```mermaid
graph LR
  Push["Git Push or Pull Request"] --> BE["Backend Tests, Coverage and Audit"]
  Push --> FE["Frontend Vite Build and Audit"]
  Push --> E2E["Playwright Chromium E2E"]
  Push --> IaC["Terraform, Ansible and Trivy IaC"]
  Push --> Sec["Gitleaks Secrets and Semgrep SAST"]
  Push --> Trivy["Trivy Container Scan and CycloneDX SBOM"]

  BE --> GHCR["Publish Scanned Images to GHCR"]
  FE --> GHCR
  E2E --> GHCR
  IaC --> GHCR
  Sec --> GHCR
  Trivy --> GHCR

  GHCR --> Staging["Deploy and Smoke-Test Staging"]
  Staging --> Gate{"Manual Production Approval"}
  Gate -->|Release Tag Approved| Prod["GitHub Release and Production"]
  Push -->|Merge to main| Vercel["Vercel Live Auto-Deploy"]
```

---

## Kubernetes Production Topology (`infra/k8s/`)

```mermaid
graph LR
  Internet["HTTPS Traffic"] --> Ing["NGINX Ingress - TLS Redirect"]
  Ing -->|Web Traffic| FESvc["Service: take-over-frontend :80"]
  Ing -->|API Traffic| BESvc["Service: take-over-backend :5000"]
  FESvc --> FEPods["Frontend Deployment - 2 Replicas Non-Root"]
  BESvc --> BEPods["Backend Deployment - HPA 2 to 6 Replicas"]
  NP["NetworkPolicy - Least Privilege"] -.->|Restricts Traffic| BEPods
  BEPods --> PG[("PostgreSQL Neon :5432")]
  BEPods --> AIExt["NVIDIA NIM and Gmail API :443"]
  Prom["Prometheus"] -->|Scrape metrics| BEPods
```

---

## Quick Start

### 1. Local Full Stack (Docker Compose)
```powershell
Copy-Item .env.example .env
docker compose up --build -d
```
- **Web App:** `http://localhost:8080`
- **Backend Health:** `http://localhost:5000/api/health`
- **Prometheus:** `http://localhost:9090` · **Grafana:** `http://localhost:3000`

### 2. Infrastructure as Code (Terraform & Ansible)
- **Terraform (`infra/terraform/`):** Declarative Docker network, PostgreSQL volume, app containers, Prometheus & Grafana. See [infra/terraform/README.md](infra/terraform/README.md).
- **Ansible (`infra/ansible/`):** Idempotent Debian/Ubuntu host setup and stack deployment with `/api/health` check. See [infra/ansible/README.md](infra/ansible/README.md).

### 3. Kubernetes (Kustomize)
```bash
kubectl apply -f infra/k8s/namespace.yaml
kubectl -n take-over-my-work create secret generic take-over-secrets \
  --from-literal=DATABASE_URL="postgresql://..." \
  --from-literal=JWT_SECRET="$(openssl rand -hex 32)" \
  --from-literal=AI_API_KEY="<YOUR_NVIDIA_API_KEY>"
kubectl apply -k infra/k8s
```
See [infra/k8s/README.md](infra/k8s/README.md) for HPA, NetworkPolicy, and Pod Security (`restricted`) details.

---

## DevOps Alignment (3 Ways & DORA Metrics)

| Pillar | Implementation in Take Over My Work |
|---|---|
| **First Way (Flow)** | Trunk-based workflow on `main`, PR checks, multi-stage Docker builds, GHCR promotion, and Vercel auto-deploy |
| **Second Way (Feedback)** | 3-level automated testing (Unit, PostgreSQL Integration, Playwright E2E), Prometheus alerting, Grafana 4 Golden Signals |
| **Third Way (Learning)** | Structured JSON logs, immutable `audit_events` trail, security documentation, and runbooks |
| **DORA Metrics** | Automated CI/CD to `staging` & tagged `v*.*.*` releases, Semgrep/Trivy/coverage gates preventing regressions, and `infra/deploy/release.mjs` rollback |

---

## Documentation Index

- [Security & DevSecOps Note](docs/NOTE_SECURITE.md)
- [Delivery & Rollback Runbook](docs/DEPLOIEMENT.md)
- [Docker, Prometheus & Grafana Guide](docs/docker_prometheus_grafana.md)
- [Kubernetes Deployment Guide](infra/k8s/README.md)
- [Terraform IaC Guide](infra/terraform/README.md)
- [Ansible Deployment Guide](infra/ansible/README.md)
- [Course DevOps Roadmap](docs/ROADMAP_COURS_DEVOPS.md)
- [Architecture](ARCHITECTURE.md)
- [Project Status](PROJECT_STATUS.md)
