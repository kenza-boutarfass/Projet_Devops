# Take Over My Work

## Your AI Agent. Your Work. Under Control.

Take Over My Work is a personal workspace for students, professors, and professionals. It is designed to help people organize tasks and, over time, work with their academic and professional documents and workflows.

The current agent capability is deliberately limited: it can plan the creation of a personal task, request the user's approval, create the task after approval, and verify that it was saved. It does not currently read documents, summarize courses, connect to email, or send messages.

## Available now

- Account registration and sign-in with Student, Professor, and Professional profiles.
- Personal tasks: view, start, and complete tasks.
- Agent-assisted task creation with explicit human approval.
- Activity history for agent plans, approvals, and task actions.
- Authenticated API access with user-scoped task data.

## Planned

- Private document upload and document assistance.
- Study guides, teaching materials, and professional content preparation.
- Email provider connection, message reading, and draft assistance.
- Further agent tools and workflows.

Planned capabilities are shown as such in the application and are not simulated.

## Stack

- Frontend: React, React Router, Vite, JavaScript.
- Backend: Node.js, Express, PostgreSQL, JWT authentication.

## Development

### Backend

Before starting the backend, copy `backend/.env.example` to `backend/.env` and set:

- `DATABASE_URL` to your PostgreSQL connection URL.
- `JWT_SECRET` to a random secret of at least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

`PORT` defaults to `5000` and `JWT_EXPIRES_IN` defaults to `7d`. `AI_API_KEY` is optional and is not used by the current application. The backend exits with an explicit error if its required configuration is missing or invalid. Never commit `.env` files.

```bash
cd backend
npm install
npm run db:init
npm run dev
```

Backend URL: `http://localhost:5000`

Health endpoint: `http://localhost:5000/api/health`

Backend tests:

```bash
npm test
```

### Continuous integration

GitHub Actions runs on pushes and pull requests. The backend job provisions PostgreSQL, installs from the lockfile, blocks high or critical npm audit findings, initializes the test schema, and runs the test suite. The frontend job installs from its lockfile, applies the same dependency audit threshold, and runs the production build. A separate Gitleaks job scans the pushed or proposed commits using the default rules extended by `.gitleaks.toml`.

The workflow generates temporary CI-only database and JWT credentials; configure no repository secrets for these jobs. Gitleaks does not post pull request comments or upload scan artifacts. Personal repositories do not need a Gitleaks license; if this repository is moved under an organization account, add the encrypted `GITLEAKS_LICENSE` repository or organization secret.

### Frontend

Copy `frontend/.env.example` to `frontend/.env`. `VITE_API_URL` defaults to `http://localhost:5000/api` during development and is required for production builds and deployments.

```bash
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:5173`
