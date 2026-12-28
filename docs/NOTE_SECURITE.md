# Note de Sécurité & DevSecOps — Take Over My Work

- **Projet** : Take Over My Work (`React` + `Node.js/Express` + `PostgreSQL` + `Agent IA`)
- **Livrable** : Livrable officiel #6 — *Note de sécurité & DevSecOps* (`DO-13`, Chapitre 8)
- **Approche** : **Shift-Left Security** — intégration de contrôles automatisés et bloquants à chaque étape du cycle de vie (commit, Pull Request, build d'image, livraison continue et exécution).

---

## 1. Gestion des secrets

### 1.1 Règles d'isolation et de stockage
- **Aucun secret dans le dépôt Git** : les fichiers d'environnement locaux (`.env`, `.env.*`), les états Terraform (`*.tfstate`, `*.tfstate.*`, `*.tfvars`) et l'inventaire Ansible (`infra/ansible/inventory.ini`) sont explicitement exclus via `.gitignore`.
- **Modèles documentés sans valeur sensible** : seuls `.env.example`, `backend/.env.example`, `frontend/.env.example` et `infra/ansible/inventory.ini.example` sont versionnés.
- **Exclusion des contextes Docker** : `backend/.dockerignore` et `frontend/.dockerignore` empêchent l'inclusion accidentelle de `.env*`, `.git` ou artefacts de test dans les images construites.
- **Validation stricte au démarrage** (`backend/src/config.js`) : le serveur refuse de démarrer si `DATABASE_URL` ou `JWT_SECRET` (minimum 32 caractères) est absent ou invalide. En production, le build frontend impose `VITE_API_URL`.
- **Secrets CI/CD** : les jetons de publication (`GITHUB_TOKEN` scopé) sont fournis dynamiquement par GitHub Actions ; les bases de test CI utilisent des identifiants éphémères générés à la volée par exécution (`ci-${{ github.repository_id }}-${{ github.run_id }}`).

### 1.2 Procédure de réponse à incident en 5 étapes (fuite de secret)
En cas d'exposition accidentelle d'un secret (clé API, mot de passe DB, `JWT_SECRET`, jeton OAuth) :

1. **Révoquer** immédiatement le secret compromis auprès du fournisseur (PostgreSQL, Gmail OAuth, fournisseur IA, GitHub) afin de neutraliser tout accès actif.
2. **Remplacer** par un nouveau secret généré cryptographiquement (ex. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) et injecté uniquement via GitHub Secrets / variables d'environnement d'exécution.
3. **Nettoyer** l'historique Git si le secret a été commité (`git filter-repo` ou BFG Repo-Cleaner), puis forcer la mise à jour des branches concernées et purger les caches CI.
4. **Auditer** les journaux d'accès (logs structurés JSON du backend, journaux d'audit applicatifs, logs du fournisseur cloud/DB) pour vérifier si le secret a été exploité pendant la fenêtre d'exposition.
5. **Prévenir** la récidive en vérifiant la règle `Gitleaks` (`.gitleaks.toml`), `.gitignore` et `.dockerignore`, et en rappelant les bonnes pratiques en revue de PR.

---

## 2. Contrôles automatisés Shift-Left du pipeline CI/CD

Chaque `push` et chaque `pull_request` déclenche le pipeline `.github/workflows/ci.yml` composé de **Security Gates** bloquantes avant toute fusion ou publication vers `ghcr.io` :

| Couche | Outil | Périmètre & Configuration | Politique de blocage |
|---|---|---|---|
| **Détection de secrets** | **Gitleaks** (`v8.30.1`) | Historique Git complet (`fetch-depth: 0`), règles par défaut étendues via `.gitleaks.toml` (`useDefault = true`) | Bloquant à la moindre fuite détectée |
| **SAST (Analyse statique)** | **Semgrep** (`1.189.0`) | `backend/src`, `frontend/src`, `e2e/*.js`, `infra/deploy/release.mjs` — jeux de règles `p/javascript`, `p/nodejs`, `p/owasp-top-ten` (`--strict --error`) | Bloquant ; rapport archivé en artefact `semgrep` (`semgrep.json`) |
| **SCA (Dépendances npm)** | **`npm audit`** | `backend`, `frontend` et `e2e` après `npm ci` reproductible | Bloquant sur toute faille `--audit-level=high` (`HIGH` / `CRITICAL`) |
| **Mises à jour CVE continues** | **Dependabot** (`.github/dependabot.yml`) | Veille hebdomadaire sur `npm` (`/backend`, `/frontend`, `/e2e`), `docker` (`/backend`, `/frontend`) et `github-actions` (`/`) | Ouverture automatique de PR de correction |
| **Scan d'images Docker** | **Trivy** (`v0.77.0`) | Images construites `backend:${SHA}` et `frontend:${SHA}` (OS Alpine + runtime Node/Nginx + dépendances) | Bloquant sur CVE corrigibles `HIGH,CRITICAL` (`ignore-unfixed: true`, `exit-code: '1'`), rapport complet archivé (`trivy-<service>.json`) |
| **Supply Chain (SBOM)** | **Trivy CycloneDX** | Génération systématique de l'inventaire logiciel sur les mêmes images exactes | Artefacts `sbom-backend.cdx.json` et `sbom-frontend.cdx.json` archivés à chaque build |
| **Sécurité IaC** | **Trivy Config** + **Terraform** + **Ansible** | `terraform fmt -check`, `terraform validate`, `ansible-playbook --syntax-check`, `trivy config infra/terraform` | Bloquant en cas d'erreur de syntaxe ou de mauvaise configuration IaC |

### Chaîne de confiance CI → CD
Les images publiées sur `ghcr.io` par `.github/workflows/cd.yml` ne sont **pas reconstruites** : le job `container-security` sauvegarde exactement l'archive `.tar` scannée par Trivy, et le job `publish` vérifie le label `org.opencontainers.image.revision == $GITHUB_SHA` avant de pousser et d'enregistrer les **digests immuables `sha256`**.

---

## 3. Durcissement des conteneurs (Docker Hardening)

Les `Dockerfile` du backend (`backend/Dockerfile`) et du frontend (`frontend/Dockerfile`) appliquent les bonnes pratiques DevSecOps :

- **Images de base légères et versionnées** : `node:22-alpine` et `nginx:1.30-alpine` (aucun tag `latest`), suivies de `apk upgrade --no-cache` pour intégrer les correctifs de sécurité OS.
- **Build multi-stage côté frontend** : le stage 1 (`node:22-alpine AS build`) compile le bundle React/Vite, puis seul `/app/dist` est copié dans l'image finale `nginx:1.30-alpine` (aucun code source, ni Node, ni `node_modules` dans le conteneur final).
- **Réduction de la surface d'attaque backend** : installation via `npm ci --omit=dev`, purge du cache npm, puis suppression des binaires `npm` et `npx` inutiles au runtime (`rm -rf /usr/local/lib/node_modules/npm ...`).
- **Exécution non-root** :
  - Backend : `COPY --chown=node:node src ./src` puis `USER node`.
  - Frontend : répertoires Nginx attribués à `nginx:nginx`, écoute sur le port non privilégié `8080`, puis `USER nginx`.
- **Healthchecks natifs & résilience** : `HEALTHCHECK` intégré sur `/api/health` (backend) et `/healthz` (frontend), réseau Docker dédié (`app_net`), redémarrage contrôlé (`restart: unless-stopped`) dans `docker-compose.yml`.

---

## 4. Principe du moindre privilège

Le moindre privilège est appliqué à trois niveaux :

### 4.1 Pipeline GitHub Actions
- Permission globale minimale en tête de `.github/workflows/ci.yml` et `.github/workflows/cd.yml` : `permissions: contents: read`.
- Élévation strictement cantonnée au job concerné :
  - `secrets` (Gitleaks) : `contents: read`, `pull-requests: read`.
  - `publish` (CD) : `contents: read`, `packages: write` uniquement pour pousser vers `ghcr.io`.
  - `staging` (CD) : retour immédiat à `contents: read`, `packages: read`.
- Environnement `production` protégé par une **approbation humaine obligatoire** dans GitHub Environments et déclenché uniquement sur tag sémantique `v*.*.*`.

### 4.2 Sécurité applicative & RBAC
- **Authentification JWT** (`backend/src/middleware/auth.js`, `backend/src/utils/jwt.js`) et contrôle d'accès par rôle (**RBAC**) sur 3 profils : `STUDENT`, `PROFESSOR`, `PROFESSIONAL`.
- **Isolation multi-tenant** : toutes les requêtes sur les tâches, documents, plans et approbations filtrent strictement par `user_id` authentifié.
- **Validation stricte des entrées** (`backend/src/middleware/validateRequest.js`, `requestSchemas.js`) : listes blanches de champs, validation des types/identifiants/tailles et gestion structurée des JSON malformés.
- **CORS maîtrisé** : origines autorisées configurables explicitement via `CORS_ORIGINS`.

### 4.3 Garde-fous de l'Agent IA (Policy Engine & Human-in-the-Loop)
- **Moteur de politique centralisé** (`backend/src/services/policyEngine.js`) classant chaque outil en `ALLOW` (lecture seule : `list_tasks`, `search_documents`, `answer_question`), `APPROVAL_REQUIRED` (actions persistantes ou externes : `create_task`, `update_task_status`, `delete_task`, `draft_email`, `send_email`, `generate_document`) ou `DENY`.
- **Intégrité cryptographique & expiration** : chaque plan généré est scellé par un hash `SHA-256` et limité par un `TTL`, empêchant toute altération entre la proposition et l'exécution après validation humaine.
- **Traçabilité complète** : journalisation des décisions de politique, approbations, rejets et exécutions en base d'audit, couplée aux métriques Prometheus (`agent_policy_decisions_total`, `agent_executions_total`) et logs JSON structurés.

---

## 5. Politique de revue de code et gouvernance Git

- **Protection de la branche `main`** : interdiction des pushs directs ; toute modification passe par une branche `feature/*` ou `fix/*` et une Pull Request.
- **Contrôles obligatoires avant fusion** : tous les jobs CI (`backend`, `frontend`, `e2e`, `iac-validation`, `secrets`, `sast`, `container-security`) doivent être au vert.
- **Checklist DevSecOps systématique** : chaque PR utilise le gabarit `.github/pull_request_template.md` vérifiant la lisibilité du code, la présence de tests, le build, l'absence de secrets, l'état des dépendances et le respect des **Conventional Commits** (`CONTRIBUTING.md`).
- **Releases traçables** : livraison versionnée par tags sémantiques annotés (`v1.0.0`), images immuables par digest `sha256`, et procédure de **rollback** documentée dans `docs/DEPLOIEMENT.md`.
