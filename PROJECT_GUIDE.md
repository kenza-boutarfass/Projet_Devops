# TAKE OVER MY WORK - Project Guide

## Product vision

TAKE OVER MY WORK is a secure agentic AI workspace for students, professors, and professionals. It turns approved instructions into bounded actions while preserving human control, backend authorization, verification, and auditability.

The product is not a general chatbot. Its current executable capability is limited to creating personal tasks through an explicit approval workflow.

## Technical stack

- Frontend: React 19, Vite 7, React Router 7, Tailwind CSS 4, Lucide React
- Backend: Node.js, Express 4, JWT, bcryptjs
- Database: PostgreSQL 19 through `pg`
- Testing: Node.js test runner
- Target hosting: Cloudflare Pages, Render, Supabase, Cloudflare Workers AI
- Target delivery: Docker, GitHub Actions, Semgrep, Gitleaks, Trivy, OWASP ZAP

## Architecture principles

1. The backend is the authorization boundary.
2. Frontend role labels and controls are not security controls.
3. Agent actions must come from a registered tool and be independently validated.
4. Sensitive actions require explicit human approval.
5. Plans have cryptographic integrity checks and expiration limits.
6. Execution results must be verified against persistent database state.
7. Every significant agent action must produce an audit event.
8. User data must remain isolated by `user_id`.
9. External providers must remain replaceable through service boundaries.

## Coding conventions

- Reuse existing Express, React, and CSS patterns.
- Keep HTTP orchestration in controllers and routes.
- Keep registered executable actions in the tool registry.
- Keep reusable plan logic in backend services.
- Use parameterized SQL; never concatenate user input into queries.
- Validate request bodies, query parameters, and route identifiers at the API boundary; reject unknown mutation fields.
- Use clear, explicit status values and avoid silent fallbacks.
- Preserve existing public API behavior unless a task explicitly changes an API contract.
- Add focused tests for each behavior change.
- GitHub Actions CI must use lockfile-based installs, run backend tests and frontend builds, and block high/critical dependency advisories.

## Security principles

- Validate authentication and authorization on every protected route.
- Verify ownership before reads, updates, deletes, approvals, or rejects.
- Use secure password hashing and short-lived signed credentials.
- Keep API keys and database credentials outside source control.
- Load backend secrets from environment configuration and fail startup when required values are missing or invalid.
- Require the frontend API URL for production builds; keep local development defaults non-sensitive.
- Reject unsupported agent intents instead of inventing executable actions.
- Use bounded retries and no arbitrary shell or code execution.
- Prefer allowlisted tools and permission checks.
- Scan secrets and dependencies before deployment.
- GitHub Actions scans changes for leaked secrets with Gitleaks; keep custom exceptions narrow and documented.

## Development rules

- Follow strict one-task-at-a-time roadmap execution.
- Inspect git status and relevant source before implementation.
- Do not modify shared database or API contracts without documenting integration impact.
- Do not commit, push, merge, or discard work without explicit instruction.
- Preserve parallel-work boundaries for the three team branches.
- Update project documentation after every completed task.
