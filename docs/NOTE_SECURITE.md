# Note de Sécurité & DevSecOps — Take Over My Work

- **Projet** : Take Over My Work (`React` + `Node.js/Express` + `PostgreSQL` + `Agent IA & RAG`)
- **Livrable** : `#6` — Sécurité & DevSecOps (`DO-13`, Chapitre 8)
- **Principe directeur** : *Shift-Left Security*, moindre privilège, défense en profondeur et traçabilité complète.

---

## 1. Gestion des Secrets & Confidentialité

### 1.1 Isolation et hygiène Git / Docker / IaC
- Aucun secret n'est codé en dur dans `backend/src/`, `frontend/src/` ou `infra/`.
- Les fichiers `.env` locaux, les états Terraform (`*.tfstate`, `*.tfstate.*`, `*.tfvars`) et l'inventaire Ansible (`infra/ansible/inventory.ini`) sont exclus via `.gitignore`.
- `backend/.dockerignore` et `frontend/.dockerignore` empêchent l'inclusion de `.env*`, `.git` ou artefacts de test dans les images construites.
- Seuls des gabarits sans valeurs sensibles (`.env.example`, `backend/.env.example`, `frontend/.env.example`, `infra/ansible/inventory.ini.example`) sont versionnés.
- Au démarrage, `backend/src/config.js` valide la présence et le format des variables critiques (`DATABASE_URL`, `JWT_SECRET` ≥ 32 caractères, `PORT`, `AI_API_URL`, `EMAIL_DELIVERY_MODE`) et stoppe l'application explicitement en cas d'erreur. En production, le build frontend impose `VITE_API_URL`.
- En CI/CD (`.github/workflows/ci.yml` et `.github/workflows/cd.yml`), les identifiants temporaires de test sont générés dynamiquement par run (`ci-${{ github.repository_id }}-${{ github.run_id }}`) et les secrets de déploiement proviennent exclusivement de **GitHub Secrets** / **GitHub Environments**.

### 1.2 Chiffrement des jetons OAuth2 Gmail
- Les jetons Gmail par utilisateur (`user_email_connections`) sont chiffrés au repos en base PostgreSQL avec **AES-256-GCM** (`authTagLength: 16`, IV aléatoire de 12 octets) dans `backend/src/services/gmailOAuthService.js`.
- Le paramètre `state` du flux OAuth2 est signé par **HMAC-SHA256** avec expiration (TTL de 10 minutes) et vérifié en temps constant (`crypto.timingSafeEqual`).

### 1.3 Procédure d'incident en 5 étapes (fuite de secret)
En cas d'exposition accidentelle d'un secret (clé API, mot de passe DB, `JWT_SECRET`, jeton OAuth) :
1. **Révoquer** immédiatement la clé ou le jeton compromis côté fournisseur (Google Cloud, GitHub, PostgreSQL, API IA).
2. **Remplacer** par un nouveau secret généré cryptographiquement (ex. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) et mettre à jour `.env` / GitHub Secrets.
3. **Nettoyer** l'historique Git si le commit a été poussé (`git filter-repo` / réécriture d'historique + force push coordonné).
4. **Auditer** les journaux d'accès (`audit_events`, logs JSON structurés du backend, logs fournisseur, GitHub Audit Log) pour détecter toute utilisation non autorisée.
5. **Prévenir** la récidive en maintenant le scan **Gitleaks** bloquant sur chaque push et Pull Request.

---

## 2. Contrôles Automatisés Shift-Left du Pipeline CI/CD

Le workflow `.github/workflows/ci.yml` applique des barrières bloquantes (*Security Gates*) avant toute fusion ou publication d'image (`cd.yml`) :

| Contrôle | Outil | Cible | Règle bloquante |
|---|---|---|---|
| **Détection de secrets** | `Gitleaks` (`v8.30.1`) | Historique Git complet (`fetch-depth: 0`, `.gitleaks.toml`) | Échec immédiat si un secret est détecté |
| **Analyse statique (SAST)** | `Semgrep` (`1.189.0`) | `backend/src`, `frontend/src`, `e2e/*.js`, `infra/deploy/release.mjs` | Règles `p/javascript`, `p/nodejs`, `p/owasp-top-ten` (`--strict --error`), rapport `semgrep.json` archivé |
| **Audit des dépendances (SCA)** | `npm audit` | `backend`, `frontend`, `e2e` | Bloque toute vulnérabilité `HIGH` ou `CRITICAL` (`--audit-level=high`) |
| **Mises à jour de sécurité** | `Dependabot` (`.github/dependabot.yml`) | `npm` (`backend`, `frontend`, `e2e`), `docker`, `github-actions` | PR hebdomadaires automatisées |
| **Scan des images Docker** | `Trivy` (`v0.77.0`) | Images `backend:${sha}` et `frontend:${sha}` | Bloque les CVE `HIGH` et `CRITICAL` corrigibles (`ignore-unfixed: true`, `exit-code: '1'`), rapport complet `trivy-<service>.json` archivé |
| **Supply Chain (SBOM)** | `Trivy` (`cyclonedx`) | Images `backend` et `frontend` | Génère et archive `sbom-backend.cdx.json` et `sbom-frontend.cdx.json` |
| **Sécurité & validité IaC** | `Trivy Config` + `Terraform` + `Ansible` | `infra/terraform` et `infra/ansible` | `terraform fmt -check`, `terraform validate`, `ansible-playbook --syntax-check`, `trivy config infra/terraform` |
| **Tests & Couverture** | `node --test` + `Playwright` | Tests unitaires, intégration PostgreSQL et E2E | Seuils minimums (`47%` lignes, `66%` branches, `46%` fonctions) |

### Chaîne de confiance CI → CD
Les images publiées sur `ghcr.io` par `.github/workflows/cd.yml` ne sont **pas reconstruites** : le job `container-security` sauvegarde exactement l'archive `.tar` scannée par Trivy, et le job `publish` vérifie le label `org.opencontainers.image.revision == $GITHUB_SHA` avant de pousser et d'enregistrer les **digests immuables `sha256`**.

---

## 3. Durcissement des Conteneurs (Docker)

- **Images de base épinglées et légères** : `node:22-alpine` (`backend/Dockerfile`) et `nginx:1.30-alpine` (`frontend/Dockerfile`) — aucune utilisation du tag `latest`.
- **Correctifs système** : exécution de `apk upgrade --no-cache` lors de la construction pour éliminer les CVE OS connues.
- **Multi-stage build** (`frontend/Dockerfile`) : séparation stricte entre l'étape de build (`node:22-alpine AS build`) et l'image finale de runtime (`nginx:1.30-alpine`) qui ne contient ni `node_modules` ni code source brut.
- **Exécution non-root** : `USER node` dans `backend/Dockerfile` et `USER nginx` (port non privilégié `8080`) dans `frontend/Dockerfile`.
- **Surface d'attaque réduite & résilience** : installation `npm ci --omit=dev`, suppression de `npm`/`npx` dans l'image finale backend, `.dockerignore` dédiés, réseau Docker isolé (`app_net`), `restart: unless-stopped` et `HEALTHCHECK` sur `/api/health` et `/healthz`.

---

## 4. Principe du Moindre Privilège (CI/CD, Applicatif & Agent IA)

### 4.1 GitHub Actions & Environnements
- Le workflow `ci.yml` déclare `permissions: contents: read` au niveau global (`secrets` ajoute uniquement `pull-requests: read`).
- Le workflow `cd.yml` n'accorde `packages: write` que sur le job `publish` ; les jobs `staging` et `production` conservent uniquement `contents: read` / `packages: read` / `actions: read`.
- L'environnement `production` est protégé par une **approbation humaine obligatoire** dans GitHub Environments et n'est déclenché que sur un tag sémantique `v*.*.*`.

### 4.2 Sécurité Applicative & Multi-Tenancy
- Authentification par JWT signé (`jsonwebtoken`) et hachage des mots de passe avec `bcryptjs`.
- Contrôle d'accès par rôle (`STUDENT`, `PROFESSOR`, `PROFESSIONAL`) via `requireRoles`.
- Isolation stricte par `user_id` sur les tâches, documents RAG, exécutions d'agent et brouillons/envois d'e-mails (`403 Forbidden` en cas d'accès inter-locataires).
- Validation stricte des entrées via `validateRequest.js` et `requestSchemas.js` (listes blanches de champs, validation UUID, limites de taille JSON/upload) et CORS configurable via `CORS_ORIGINS`.

### 4.3 Gouvernance de l'Agent IA (Policy Engine & Human-in-the-Loop)
- **Matrice de politique centralisée** (`backend/src/services/policyEngine.js`) :
  - `ALLOW` : outils en lecture seule (`list_tasks`, `read_project_summary`, `search_documents`, `answer_question`).
  - `APPROVAL_REQUIRED` : mutations et actions externes (`create_task`, `update_task_status`, `add_task_checklist`, `generate_document`, `draft_email`, `send_email`, `delete_task`).
  - `DENY` : outils non autorisés ou destructeurs (`delete_all_data`, `execute_shell`).
- **Intégrité cryptographique & Anti-rejeu** : chaque plan généré est scellé par un hash **SHA-256** (`planHash`), assorti d'un **TTL de 24 h**, vérifié en transaction PostgreSQL (`SELECT ... FOR UPDATE`) lors de l'approbation.
- **Traçabilité complète** : chaque planification, approbation, rejet, tentative non autorisée, connexion Gmail et envoi d'e-mail est enregistré dans `audit_events`, complété par les métriques Prometheus (`agent_policy_decisions_total`, `agent_executions_total`) et les logs JSON structurés.

---

## 5. Politique de Revue de Code & Gouvernance Git

- **Protection de la branche `main`** : fusion obligatoire par Pull Request avec contrôles CI verts.
- **Conventions de commit** : **Conventional Commits** (`feat:`, `fix:`, `ci:`, `docs:`, `test:`, `chore:`) documentés dans `CONTRIBUTING.md`.
- **Revue systématique** : gabarit de Pull Request (`.github/pull_request_template.md`) intégrant la checklist qualité et sécurité.
- **Livraison & Rollback** : releases versionnées par tags sémantiques (`v1.0.0`), digests immuables `sha256` et procédure de retour arrière documentée dans `docs/DEPLOIEMENT.md`.
