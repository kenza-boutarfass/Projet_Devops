# TAKE OVER MY WORK - Architecture

## Actual architecture

### Frontend

React and Vite provide:

- Public landing, login, and registration pages
- Authenticated application shell
- Dashboard
- Agent workspace
- Task management
- Activity history
- Settings

The frontend stores authentication data in `localStorage` and calls the Express API using `VITE_API_URL`.
The backend centralizes environment loading and validates database, JWT, and port configuration before startup; production frontend builds require an explicit API URL.

### Backend

Express exposes REST routes for authentication, projects, datasets, quality rules, contracts, validations, reports, agent executions, tasks, and health.

The backend currently owns:

- JWT authentication
- Password hashing
- Role checking middleware
- User-scoped task operations
- Agent plan creation
- Human approval and rejection
- Registered task tool execution
- Database result verification
- Audit event persistence

### Database

PostgreSQL owns persistent users, projects, datasets, quality rules, contracts, validation runs, quality reports, agent executions, tasks, execution steps, approval requests, and audit events.

Key relationships:

- A user owns projects and tasks.
- A project owns datasets and quality entities.
- An agent execution belongs to one user.
- An execution may create one task through `source_execution_id`.
- Execution steps and approval requests belong to an execution.
- Audit events belong to a user and may belong to an execution.

### Agent implementation

The implemented agent is intentionally limited to task creation:

1. Validate a text request.
2. Parse a `Create a task to...` or reminder request.
3. Build a signed-in-user plan.
4. Require the `create_task` tool.
5. Require human approval.
6. Enforce plan hash, TTL, state, and ownership checks.
7. Execute through the tool registry.
8. Verify the resulting task in PostgreSQL.
9. Persist audit events.

This is partially aligned with the target orchestration diagrams but does not yet include context, memory, AI inference, policy modules, retry orchestration, or external tools.

## Target architecture

- Cloudflare Pages serves the React frontend.
- Render hosts the Express API.
- Supabase or an equivalent managed PostgreSQL service hosts data.
- Cloudflare Workers AI provides optional server-side model inference.
- Docker provides repeatable application builds.
- GitHub Actions provides CI and deployment gates.
- Semgrep provides source scanning; Gitleaks secret scanning runs in CI with its default rules.
- Trivy provides container scanning.
- OWASP ZAP provides DAST.
- Prometheus and Grafana provide metrics and dashboards.

Provider-specific code must remain behind environment configuration and service boundaries.

## API relationships

The frontend depends on `/api/auth`, `/api/tasks`, `/api/agent`, and project-quality routes. Protected routes use a bearer JWT. Task and agent routes enforce user ownership in the backend.
Request validation middleware checks route parameters, query filters, and mutation bodies before controllers run. Invalid JSON and oversized uploads receive structured client errors.

## Infrastructure status

- PostgreSQL is local and initialized for development.
- Frontend and backend environment files are local and gitignored.
- Docker is not configured.
- No Cloudflare, Render, Supabase, or Workers AI deployment configuration exists.
- GitHub Actions CI runs backend tests against an ephemeral PostgreSQL service, frontend production builds, and npm dependency audits.
