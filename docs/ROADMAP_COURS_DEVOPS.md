# Roadmap DevOps & DevSecOps — Alignement Complet avec le Cours

- **Projet** : Take Over My Work (`React` + `Node.js/Express` + `PostgreSQL / Neon` + `Agent IA & RAG`)
- **Module** : Projet Tutoré et DevOps — **Pr. Youssef AOUNZOU**
- **Poids du projet** : **40 %** de l'évaluation du module
- **Objectif** : Couvrir **100 % des 8 chapitres et des 6 livrables officiels** attendus lors de l'évaluation et de la soutenance.

---

## 1. Matrice des 6 Livrables Officiels du Cours

| Livrable Officiel | Chapitre(s) du Cours | État Actuel | Cible Finale | Missions Associées |
|---|---|---|---|---|
| **1. Code source versionné** | Ch. 1 (Culture/DORA) & Ch. 2 (Git) | ✅ 100 % | Branches `feature/*`, PRs avec revue, protection `main`, Conventional Commits, Tag `v1.0.0` + Release, `README.md` complet | `DO-01`, `DO-14` |
| **2. Conteneurs fonctionnels** | Ch. 3 (Docker & Compose) | ✅ 100 % | `Dockerfile` multi-stage & non-root (`USER node` / `USER nginx`), `.dockerignore`, `docker-compose.yml` (réseau dédié, volume persistant `db_data`, `.env`) | `DO-02`, `DO-03` |
| **3. Pipeline CI/CD opérationnel** | Ch. 4 (CI) & Ch. 5 (CD) | ✅ 100 % | Tests 3 niveaux (Unitaires, Intégration, E2E Playwright) + Coverage + Build/Push image vers `ghcr.io` + CD (`staging` / `production`) | `DO-06`, `DO-09`, `DO-10` |
| **4. Infrastructure as Code (IaC)** | Ch. 6 (Terraform & Ansible) | ✅ 100 % | Provisioning déclaratif **Terraform** (`main.tf`, `variables.tf`, `outputs.tf`) + Configuration idempotente **Ansible** (`playbook.yml`) + validation CI | `DO-11`, `DO-12` |
| **5. Supervision en place** | Ch. 7 (Monitoring & Observabilité) | ✅ 100 % | Endpoint `/metrics`, logs structurés JSON, **Prometheus** (scraping 15s + règle d'alerte `TauxErreurEleve`), **Grafana** (**4 Signaux d'Or**) | `DO-04`, `DO-05` |
| **6. Note de sécurité & DevSecOps** | Ch. 8 & Ch. Tests/DevSecOps | ✅ 100 % | `Gitleaks` + `npm audit` + `Dependabot` + **SAST (`Semgrep`)** + **Scan Image (`Trivy` + `SBOM`)** + Moindre privilège + `docs/NOTE_SECURITE.md` | `DO-07`, `DO-08`, `DO-13` |

---

## 2. Acquis Déjà Réalisés (`COMPLETED`)

- [x] **Application & Architecture Agentique** : Authentification JWT, RBAC 3 rôles (`STUDENT`, `PROFESSOR`, `PROFESSIONAL`), Policy Engine (`ALLOW / APPROVAL_REQUIRED / DENY`), Plan Hash `SHA-256` + `TTL`, Audit Logs, RAG PDF/Texte, Génération PDF/MD, Retry contrôlé (`MAX_RETRIES = 3`).
- [x] **Configuration & Validation des Entrées** : Variables centralisées et validées au démarrage (`config.js`), `.env` exclus via `.gitignore`, validation stricte des requêtes API, CORS multi-origines configurable (`CORS_ORIGINS`).
- [x] **Socle Tests Unitaires & Intégration** : **53 tests automatisés** côté backend (mocks unitaires + intégration PostgreSQL + test `/metrics` Prometheus).
- [x] **Socle CI & Secrets (`RM-04` & `RM-05`)** : Workflow GitHub Actions (`.github/workflows/ci.yml`) exécutant `npm ci`, `npm audit --audit-level=high`, `db:init` sur service `postgres:16`, `npm test`, `npm run build`, et scan de secrets **Gitleaks** avec `permissions: contents: read`.
- [x] **Gouvernance Git & Conteneurisation (`DO-01`, `DO-02`, `DO-03`)** : `CONTRIBUTING.md`, `.github/pull_request_template.md`, `Dockerfile`s durcis (`alpine` épinglé, cache des couches, multi-stage Nginx, non-root `USER node` / `USER nginx`, `.dockerignore`) et `docker-compose.yml` (réseau `app_net`, volumes persistants, `healthcheck`s).
- [x] **Monitoring, Alerting & Observabilité (`DO-04`, `DO-05`)** : Endpoint `/metrics` (`prom-client`), logs JSON structurés, **Prometheus** (scraping 15s + `alert_rules.yml`) et Dashboard **Grafana** auto-provisionné (**4 Signaux d'Or & Agent IA**).
- [x] **Tests 3 Niveaux, DevSecOps & CD (`DO-06` → `DO-10`)** : Couverture backend, E2E Playwright, Semgrep SAST, Dependabot, Trivy + SBOM CycloneDX, publication `ghcr.io`, environnements `staging` & `production`.
- [x] **Infrastructure as Code (`DO-11`, `DO-12`)** : Provisioning déclaratif **Terraform** (`infra/terraform/`), configuration idempotente **Ansible** (`infra/ansible/`) et job CI `iac-validation` (`terraform fmt`/`validate`, `ansible-playbook --syntax-check`, `trivy config`).
- [x] **Documentation & Sécurité (`DO-13`, `DO-14`)** : `docs/NOTE_SECURITE.md`, `README.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md` et préparation de la release `v1.0.0`.

---

## 3. Plan d'Exécution Détaillé (`DO-01` → `DO-14`)

> **Workflow Git de l'équipe (Chapitre 2)** : Développement en intégration continue (*Trunk-based* sur `main`) avec commits atomiques au format **Conventional Commits**, vérification systématique par la CI GitHub Actions, et gabarit de revue disponible dans `.github/pull_request_template.md` & `CONTRIBUTING.md`.

---

### Phase A — Gouvernance Git & Conteneurisation (Chapitres 2 & 3)

#### `DO-01` — Mettre en place le workflow Git collaboratif & Protection de branche
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#1` (Ch. 2)
- **Actions** :
  - Activer la règle de protection sur `main` dans GitHub (*Require a pull request before merging*, *Require status checks to pass (`CI`)*, *Require ≥ 1 approval*).
  - Ajouter un modèle de Pull Request `.github/pull_request_template.md` intégrant la **Checklist de revue du Chapitre 8** (*Code lisible, Tests présents, Aucun secret exposé, Conventions respectées*).
  - Utiliser systématiquement les **Conventional Commits** (`feat:`, `fix:`, `ci:`, `docs:`, `test:`, `chore:`).
- **Critère d'acceptation** : `main` refuse les pushs directs ; l'historique GitHub montre des branches `feature/*` fusionnées par PR avec revue.

#### `DO-02` — Conteneuriser le Backend et le Frontend (Bonnes pratiques Dockerfile)
- **Branche** : `main` (commit `7ea9994`)
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#2` (Ch. 3 & Ch. DevSecOps)
- **Actions** :
  - Créer `backend/.dockerignore` et `frontend/.dockerignore` (exclure `node_modules`, `.git`, `.env*`, `tests`, `dist`).
  - Créer `backend/Dockerfile` :
    - Image légère versionnée : `FROM node:22-alpine` (jamais `latest`).
    - Optimisation du cache des couches : `COPY package*.json ./` puis `RUN npm ci --omit=dev && npm cache clean --force` **avant** `COPY src ./src`.
    - Exécution **non-root** : `USER node`.
    - `EXPOSE 5000`, `HEALTHCHECK` sur `/api/health`, `CMD ["node", "src/server.js"]`.
  - Créer `frontend/Dockerfile` en **Multi-stage build** (exactement comme au Chapitre 3) :
    - Stage 1 (`AS build`) : `FROM node:22-alpine AS build`, `npm ci`, `ARG VITE_API_URL`, `npm run build`.
    - Stage 2 (runtime léger non-root) : `FROM nginx:1.27-alpine`, configuration Nginx SPA (`frontend/nginx.conf`), `COPY --from=build /app/dist /usr/share/nginx/html`, `USER nginx`, `EXPOSE 8080`, `HEALTHCHECK` sur `/healthz`.
- **Critère d'acceptation** : `docker build` réussit pour les 2 images, aucune exécution root (`backend` ni `frontend`), taille d'image réduite grâce à `alpine` et au multi-stage.

#### `DO-03` — Orchestration Multi-Conteneurs avec Docker Compose
- **Branche** : `main` (commit `7ea9994`)
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#2` (Ch. 3)
- **Actions** :
  - Créer `docker-compose.yml` et `.env.example` à la racine :
    - Service `db` : `postgres:16-alpine`, variables `${POSTGRES_USER}`, `${POSTGRES_PASSWORD}`, `${POSTGRES_DB}`, **volume nommé** `db_data:/var/lib/postgresql/data`, `healthcheck` (`pg_isready`).
    - Service `backend` : `depends_on` (`db: condition: service_healthy`), initialisation auto du schéma, variables injectées via `.env`, `restart: unless-stopped` (auto-réparation / self-healing).
    - Service `frontend` : port `8080:8080`, `depends_on` (`backend: condition: service_healthy`), `restart: unless-stopped`.
    - **Réseau dédié** `app_net` (`driver: bridge`) pour la résolution DNS interne inter-conteneurs.
- **Critère d'acceptation** : `docker compose up -d` démarre toute l'application en une commande ; `docker compose down` suivi de `docker compose up -d` conserve les données PostgreSQL grâce au volume `db_data`.

---

### Phase B — Monitoring, Observabilité & Alerting (Chapitre 7)

#### `DO-04` — Instrumenter le Backend : Métriques Prometheus & Logs Structurés
- **Branche** : `main`
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#5` (Ch. 7)
- **Actions** :
  - Installer `prom-client` dans `backend` et exposer `GET /metrics` couvrant **les 4 Signaux d'Or du cours** :
    1. **Latence** : `http_request_duration_seconds` (Histogramme par méthode/route/statut, calcul p95).
    2. **Trafic** : `http_requests_total` (Compteur de requêtes HTTP/sec).
    3. **Erreurs** : `http_requests_total{status=~"5.."}` (Proportion d'erreurs serveur 5xx).
    4. **Saturation** : Métriques processus par défaut (`process_cpu_seconds_total`, `process_resident_memory_bytes`, `nodejs_eventloop_lag_seconds`).
    - *Métriques métier Agent* : `agent_executions_total{intent,status}` et `agent_policy_decisions_total{decision}`.
  - Ajouter un middleware de **logs structurés JSON** horodatés (`timestamp`, `level`, `method`, `path`, `status`, `durationMs`) conformément au principe du cours : *« On alerte sur les métriques, on enquête dans les logs »*.
  - Ajouter des tests unitaires vérifiant que `GET /metrics` répond `200` au format Prometheus.
- **Critère d'acceptation** : `/metrics` expose les 4 signaux d'or et les logs backend sont structurés et horodatés.

#### `DO-05` — Déployer Prometheus, Règles d'Alerte & Dashboard Grafana
- **Branche** : `main`
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#5` (Ch. 7)
- **Actions** :
  - Créer `infra/monitoring/prometheus/prometheus.yml` (scraping `backend:5000/metrics` toutes les `15s`).
  - Créer `infra/monitoring/prometheus/alert_rules.yml` implémentant les alertes du Chapitre 7 :
    - `TauxErreurEleve` : taux de réponses `5xx > 5 %` pendant `for: 5m` (`severity: critical`).
    - `LatenceHttpElevee` : p95 `> 0.3s` (SLO `< 300ms`) pendant `for: 5m` (`severity: warning`).
    - `BackendIndisponible` : `up{job="backend"} == 0` pendant `for: 1m` (`severity: critical`).
  - Créer le provisioning automatique Grafana :
    - `infra/monitoring/grafana/provisioning/datasources/datasource.yml` (Prometheus par défaut).
    - `infra/monitoring/grafana/provisioning/dashboards/dashboard.yml` + `take-over-golden-signals.json` affichant **les 4 Signaux d'Or (Latence, Trafic, Erreurs, Saturation)** + activité de l'Agent IA.
  - Intégrer `prometheus` (`:9090`) et `grafana` (`:3000`) dans `docker-compose.yml` avec volumes persistants.
- **Critère d'acceptation** : `docker compose up -d` ouvre un dashboard Grafana fonctionnel sur `http://localhost:3000` affichant en direct les 4 signaux d'or sans configuration manuelle.

---

### Phase C — Tests 3 Niveaux, Qualité & Pipeline DevSecOps (Chapitres 4, 8 & Tests)

#### `DO-06` — Compléter la Pyramide de Tests : Couverture & Tests E2E Playwright
- **Branche** : `main` (commit `9f08cfe`)
- **Statut** : `COMPLETED` | **Priorité** : `P1` | **Livrables** : `#3` & `#6` (Ch. 4 & Ch. Tests)
- **Actions** :
  - Activer le rapport de couverture de code sur les tests backend (`node --test --experimental-test-coverage`).
  - Ajouter **Playwright** (`e2e/`) avec 2 tests fonctionnels critiques (exactement comme au Chapitre Tests) :
    1. Page publique `/` + connexion réussie `/login` → redirection `/dashboard`.
    2. Création d'une action dans `/agent` et vérification de l'affichage dans *Pending Approvals*.
  - Exécuter la couverture dans la CI GitHub Actions.
- **Critère d'acceptation** : Les 3 niveaux du cours (**Unitaires + Intégration + Fonctionnels E2E**) sont présents, documentés et exécutés automatiquement.

#### `DO-07` — Ajouter l'Analyse Statique (SAST Semgrep) & Dependabot
- **Branche** : `main` (commit `9f08cfe`)
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#6` (Ch. 8 & Ch. DevSecOps)
- **Actions** :
  - Ajouter un job **SAST (`Semgrep`)** bloquant dans `.github/workflows/ci.yml` (règles `p/javascript`, `p/nodejs`, `p/owasp-top-ten`).
  - Créer `.github/dependabot.yml` pour surveiller chaque semaine les vulnérabilités CVE sur :
    - `npm` (`/backend` et `/frontend`)
    - `docker`
    - `github-actions`
- **Critère d'acceptation** : La CI échoue si un pattern de code vulnérable (ex. injection, `eval`) est introduit ; Dependabot est actif sur le dépôt.

#### `DO-08` — Ajouter le Build Docker, le Scan Trivy & la Génération SBOM en CI
- **Branche** : `main` (commit `9f08cfe`)
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrables** : `#2`, `#3` & `#6` (Ch. 8 & Supply Chain)
- **Actions** :
  - Ajouter un job `container-security` dans `.github/workflows/ci.yml` :
    1. Construire `backend:${{ github.sha }}` et `frontend:${{ github.sha }}`.
    2. Scanner les images avec **Trivy** (`aquasecurity/trivy-action`) en mode bloquant (`exit-code: '1'`, `severity: 'HIGH,CRITICAL'`, `ignore-unfixed: true`).
    3. Générer un **SBOM CycloneDX** (`sbom-backend.cdx.json`, `sbom-frontend.cdx.json`) via Trivy et l'archiver comme artefact CI (preuve Supply Chain du Chapitre DevSecOps).
- **Critère d'acceptation** : Toute faille critique dans l'image Docker bloque le pipeline avant publication ; les fichiers SBOM sont générés à chaque build.

---

### Phase D — Déploiement Continu (CD) & Registre d'Images (Chapitre 5)

Le [guide de livraison](DEPLOIEMENT.md) décrit la variante Docker Desktop sur le PC. La publication GHCR, les approbations GitHub et l’hébergement cloud restent à distinguer des tests locaux.

#### `DO-09` — Publier les Images Validées sur GitHub Container Registry (`ghcr.io`)
- **Branche** : `main`
- **Statut** : `COMPLETED` | **Priorité** : `P1` | **Livrable** : `#3` (Ch. 5)
- **Actions** :
  - Créer `.github/workflows/cd.yml` déclenché uniquement après succès sur `main` ou sur un tag `v*.*.*`.
  - Appliquer le **principe du moindre privilège** (`permissions: contents: read, packages: write` uniquement sur le job de push).
  - Taguer et pousser `ghcr.io/<owner>/projet_devops-backend` et `ghcr.io/<owner>/projet_devops-frontend` avec le SHA du commit (`${{ github.sha }}`) et le tag de version (`v1.0.0`).
- **Critère d'acceptation** : Les images validées par les Security Gates sont publiées et versionnées automatiquement dans le registre `ghcr.io`.

#### `DO-10` — Environnements (`staging` / `production`) & Stratégie de Déploiement
- **Branche** : `main`
- **Statut** : `COMPLETED` | **Priorité** : `P1` | **Livrable** : `#3` (Ch. 5)
- **Actions** :
  - Structurer `cd.yml` en 2 environnements GitHub distincts conformément au Chapitre 5 (*Continuous Delivery*) :
    1. `staging` : déploiement automatique après publication des images + smoke test HTTP sur `/api/health`.
    2. `production` : environnement protégé (approbation humaine requise dans GitHub Environments) + déploiement cloud (Render / Cloudflare Pages ou webhook) + documentation de la procédure de **Rollback** et de la stratégie **Blue-Green**.
- **Critère d'acceptation** : Séparation claire `dev` / `staging` / `production` avec secrets isolés et validation avant mise en production.

---

### Phase E — Infrastructure as Code : Terraform & Ansible (Chapitre 6)

#### `DO-11` — Provisionnement Déclaratif avec Terraform
- **Branche** : `feature/iac-terraform` (fusionnée sur `main`)
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#4` (Ch. 6)
- **Actions** :
  - Ajouter `*.tfstate`, `*.tfstate.*`, `.terraform/` et `*.tfvars` dans `.gitignore` (bonne pratique explicite du Chapitre 6).
  - Créer `infra/terraform/` utilisant le provider `kreuzwerker/docker` (100 % gratuit et reproductible localement par le professeur lors de l'évaluation !) :
    - `versions.tf` & `variables.tf` (ports, tags d'images, environnement `dev`/`staging` — aucune valeur sensible en dur).
    - `main.tf` : déclaration du réseau Docker, du volume persistant PostgreSQL, et des conteneurs `db`, `backend`, `frontend`, `prometheus`, `grafana`.
    - `outputs.tf` : URLs de l'application, de l'API healthcheck et du dashboard Grafana.
- **Critère d'acceptation** : `terraform init`, `terraform plan` et `terraform apply` provisionnent l'infrastructure de manière idempotente (une 2e exécution affiche `No changes. Your infrastructure matches the configuration.`).

#### `DO-12` — Configuration Automatisée avec Ansible & Contrôle IaC en CI
- **Branche** : `feature/iac-ansible` (fusionnée sur `main`)
- **Statut** : `COMPLETED` | **Priorité** : `P1` | **Livrable** : `#4` (Ch. 6)
- **Actions** :
  - Créer `infra/ansible/` illustrant la complémentarité *« Terraform construit, Ansible aménage »* :
    - `inventory.ini.example` (groupe `[app_servers]`).
    - `playbook.yml` idempotent (`state: present` / `started`) : installation de Docker & Docker Compose sur un hôte Linux cible, copie sécurisée de la configuration, déploiement de la stack et vérification HTTP `/api/health`.
  - Ajouter un job `iac-validation` dans `.github/workflows/ci.yml` exécutant :
    - `terraform fmt -check` & `terraform validate`
    - `ansible-playbook --syntax-check`
    - Scan de configuration IaC avec **Trivy Config** (`trivy config infra/terraform`).
- **Critère d'acceptation** : La syntaxe et la sécurité des fichiers Terraform et Ansible sont vérifiées automatiquement à chaque Pull Request.

---

### Phase F — Documentation Finale, Note de Sécurité & Release `v1.0.0` (Chapitres 1, 2 & 8)

#### `DO-13` — Rédiger la Note de Sécurité Officielle (`docs/NOTE_SECURITE.md`)
- **Branche** : `main`
- **Statut** : `COMPLETED` | **Priorité** : `P0` | **Livrable** : `#6` (Ch. 8)
- **Actions** :
  - Rédiger `docs/NOTE_SECURITE.md` (livrable #6 explicitement demandé par le cours) couvrant :
    1. **Gestion des secrets** (`.gitignore`, `.dockerignore`, GitHub Secrets, procédure en 5 étapes *Révoquer → Remplacer → Nettoyer → Auditer → Prévenir*).
    2. **Les contrôles automatisés Shift-Left du pipeline** : `Gitleaks` (secrets), `Semgrep` (SAST), `npm audit` + `Dependabot` (SCA), `Trivy` (images Docker + IaC + SBOM CycloneDX).
    3. **Durcissement des conteneurs** (multi-stage build, `alpine` versionné, exécution non-root `USER node`).
    4. **Principe du moindre privilège** (permissions granulaires par job GitHub Actions + RBAC applicatif + Policy Engine de l'Agent IA).
    5. **Politique de revue de code** (branches protégées, PR template, contrôles verts obligatoires).

#### `DO-14` — Finaliser le `README.md`, Synchroniser la Doc & Taguer la Release `v1.0.0`
- **Branche** : `feature/release-v1`
- **Statut** : `COMPLETED` (`README.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md`, `ROADMAP_COURS_DEVOPS.md` synchronisés ; prêt pour le tag `v1.0.0`) | **Priorité** : `P0` | **Livrable** : `#1` (Ch. 1 & Ch. 2)
- **Actions** :
  - Mettre à jour `README.md`, `ARCHITECTURE.md`, `ROADMAP.md` et `PROJECT_STATUS.md` :
    - Schéma d'architecture global + lien avec **les 3 Voies DevOps** et **les 4 Indicateurs DORA** (Chapitre 1).
    - Guide de démarrage en 1 commande (`docker compose up -d`), guide Terraform/Ansible, accès Grafana (`:3000`) et Prometheus (`:9090`).
  - Après fusion de la dernière PR sur `main`, poser le tag annoté sémantique :
    ```bash
    git tag -a v1.0.0 -m "Release v1.0.0 - Plateforme Take Over My Work DevSecOps"
    git push origin v1.0.0
    ```
  - Publier la **GitHub Release `v1.0.0`** avec les notes de version et les artefacts SBOM.

---

## 4. Répartition Recommandée pour l'Équipe (3 Membres)

| Membre | Périmètre Principal | Missions Assignées |
|---|---|---|
| **Membre 1 (Agent IA & Qualité / Tests)** | Couverture de tests, E2E Playwright, métriques métier Agent, documentation fonctionnelle | `DO-04` (volet métriques Agent), `DO-06`, `DO-14` |
| **Membre 2 (Conteneurisation & IaC)** | Dockerfiles, Docker Compose, Terraform, Ansible | `DO-02`, `DO-03`, `DO-11`, `DO-12` |
| **Membre 3 (CI/CD, Sécurité & Monitoring)** | Prometheus/Grafana, SAST Semgrep, Trivy + SBOM, CD `ghcr.io`, Note de sécurité | `DO-01`, `DO-05`, `DO-07`, `DO-08`, `DO-09`, `DO-10`, `DO-13` |

---

## 5. Aide-Mémoire Soutenance — Questions Flash du Cours à Maîtriser

1. **Ch. 1 — « DevOps, c'est juste installer Docker et Jenkins ? »**
   Non : c'est d'abord une **culture de collaboration** Dev + Ops structurée par **les 3 voies** (*Flux*, *Rétroaction*, *Apprentissage continu*) et mesurée par **les 4 indicateurs DORA** (*Fréquence de déploiement, Lead time, Change failure rate, MTTR*).
2. **Ch. 2 — Différence entre Commit, Tag et Pull Request ?**
   *Commit* = instantané dans l'historique ; *Tag* = étiquette immuable sur un commit marquant une version livrée (`v1.0.0`) ; *Pull Request* = demande formelle de fusion avec revue de code et contrôles CI.
3. **Ch. 3 — Pourquoi copier `package*.json` avant `COPY . .` et pourquoi un volume ?**
   Pour exploiter le **cache des couches Docker** (on ne réinstalle pas `npm ci` si seul le code change). Le **volume nommé** conserve les données hors du cycle de vie éphémère du conteneur.
4. **Ch. 4 & 5 — Continuous Delivery vs Continuous Deployment & Rollback rapide ?**
   *Delivery* = prêt à déployer, déclenchement prod validé humainement ; *Deployment* = mise en prod 100 % automatique. Pour un rollback quasi instantané : **Blue-Green deployment**.
5. **Ch. 6 — Pourquoi Terraform et Ansible sont complémentaires ?**
   *Terraform* **provisionne** l'infrastructure (déclaratif avec fichier d'état `tfstate`) ; *Ansible* **configure** les machines et déploie les services (playbooks YAML sans agent, idempotents via SSH).
6. **Ch. 7 — Monitoring vs Observabilité & Métrique vs Log ?**
   *Monitoring* = détecter *qu'*il y a un problème (seuils connus, voyant moteur) ; *Observabilité* = comprendre *pourquoi* via **Métriques, Logs et Traces**. *On alerte sur les métriques (légères, agrégées), on enquête dans les logs (détaillés, horodatés)*.
7. **Ch. 8 — Pourquoi scanner l'image Docker avec Trivy si notre code est sain ?**
   Parce que l'image embarque aussi un OS de base (`alpine`), des librairies système (`libssl`, `zlib`) et un runtime (`node`) pouvant contenir des CVE critiques.
