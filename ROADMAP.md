# TAKE OVER MY WORK - Development Roadmap

Status values: NOT STARTED, READY, IN PROGRESS, COMPLETED, BLOCKED.

## Phase 1 - Repository and security foundations

### RM-01 - Add persistent audit and roadmap setup
- Status: COMPLETED
- Priority: P0
- Dependencies: Initial repository audit
- Acceptance: The project guide, architecture, roadmap, and status documents exist and reflect the audited state.

### RM-02 - Repair and centralize environment configuration
- Status: COMPLETED
- Priority: P0
- Dependencies: RM-01
- Acceptance: No hardcoded credentials remain, required variables are documented, startup fails clearly for missing configuration, and `.env.example` covers every required variable.

### RM-03 - Add automated API input validation
- Status: COMPLETED
- Priority: P0
- Dependencies: RM-02
- Acceptance: Authentication and mutable API endpoints reject malformed input consistently; validation tests cover edge cases.

### RM-04 - Establish CI test and dependency gates
- Status: COMPLETED
- Priority: P0
- Dependencies: RM-03
- Acceptance: GitHub Actions runs backend tests and frontend build on pushes and pull requests, and blocks high or critical npm dependency advisories. Secret scanning is handled separately by RM-05.

### RM-05 - Add secret scanning
- Status: COMPLETED
- Priority: P0
- Dependencies: RM-04
- Acceptance: Gitleaks configuration and CI scan are documented and executable.

### RM-06 - Add containerization
- Status: COMPLETED
- Priority: P1
- Dependencies: RM-02
- Acceptance: Backend, frontend, PostgreSQL, Prometheus, and Grafana services build and run through `docker-compose.yml`.

## Phase 2 - Agent platform foundations

### RM-07 - Extract a backend permission and policy engine
- Status: COMPLETED
- Priority: P0
- Dependencies: RM-03
- Acceptance: ALLOW, APPROVAL_REQUIRED, and DENY decisions are centralized in `policyEngine.js` and covered by tests.

### RM-08 - Expand context and memory management
- Status: COMPLETED
- Priority: P1
- Dependencies: RM-07
- Acceptance: Workspace tasks, projects, and user-scoped RAG document excerpts (`user_documents` / `document_chunks`) are retrieved only for their owner.

### RM-09 - Add controlled retry and recovery
- Status: COMPLETED
- Priority: P1
- Dependencies: RM-07
- Acceptance: Retries are capped, idempotent, logged, and exposed as explicit execution outcomes.

### RM-10 - Add profile-aware AI planning adapter
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-07, RM-08
- Acceptance: Server-side AI provider calls produce bounded plans that are revalidated before execution.

### RM-11 - Expand the registered tool set
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-07
- Acceptance: Additional tools are allowlisted, role-aware, approved where sensitive, verified, and audited.

## Phase 3 - Profile capabilities

### RM-12 - Add private document support
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-08, RM-11
- Acceptance: Authenticated users can upload bounded private documents and receive profile-scoped assistance.

### RM-13 - Add professor course and communication assistance
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-10, RM-12
- Acceptance: Professor users can generate or organize approved teaching artifacts.

### RM-14 - Add student study assistance
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-10, RM-12
- Acceptance: Student users can organize study tasks and use private course material with verification.

### RM-15 - Add professional workflow assistance
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-10, RM-12
- Acceptance: Professional users can manage authorized work documents and communications.

### RM-16 - Add email draft and mailbox integrations
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-11
- Acceptance: Mailbox access is explicit, reading is scoped, and sending drafts requires approval.

## Phase 4 - DevSecOps and reliability

### RM-17 - Add Semgrep SAST gate
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-04
- Acceptance: SAST runs in CI and findings are triaged through a defined policy.

### RM-18 - Add container image scanning
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-06
- Acceptance: Trivy runs against application images and critical findings block promotion.

### RM-19 - Add DAST and OWASP ZAP
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-06
- Acceptance: A deployed test instance receives an authenticated DAST scan and reports are preserved.

### RM-20 - Add health metrics and monitoring
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-06
- Acceptance: Liveness/readiness metrics, structured logs, Prometheus targets, and Grafana dashboards are available.

### RM-21 - Demonstrate controlled self-healing
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-20
- Acceptance: A bounded recovery scenario is measurable and does not retry non-idempotent actions.

## Phase 5 - Cloud deployment

### RM-22 - Deploy backend and database
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-02, RM-04, RM-06
- Acceptance: Render backend and hosted PostgreSQL operate with secrets outside the repository.

### RM-23 - Deploy frontend globally
- Status: NOT STARTED
- Priority: P1
- Dependencies: RM-22
- Acceptance: Cloudflare Pages serves the frontend against the deployed API.

### RM-24 - Configure server-side AI inference
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-10, RM-22
- Acceptance: AI inference is server-side and provider secrets never reach the browser.

### RM-25 - Production verification and university demonstration
- Status: NOT STARTED
- Priority: P2
- Dependencies: RM-21, RM-23
- Acceptance: Smoke tests, security gates, recovery checks, and demo credentials/documentation are complete.
