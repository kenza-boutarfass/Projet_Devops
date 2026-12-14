# Synthèse Technique — Conteneurisation Docker & Supervision Prometheus / Grafana

- **Date** : 14 Décembre 2026
- **Missions couvertes** : `DO-01`, `DO-02`, `DO-03` (Chapitres 2 & 3) et `DO-04`, `DO-05` (Chapitre 7)
- **Livrables officiels validés à 100 %** : **Livrable #2 (Conteneurs fonctionnels)** & **Livrable #5 (Supervision en place)**

---

## 1. Gouvernance Git (`DO-01` — Chapitre 2)

- **`CONTRIBUTING.md`** : Documentation de la convention **Conventional Commits** (`feat:`, `fix:`, `ci:`, `docs:`, `test:`, `chore:`), des règles d'hygiène des secrets (procédure en 5 étapes *Révoquer → Remplacer → Nettoyer → Auditer → Prévenir*), de la revue de code et du versionnage sémantique (`v1.0.0`).
- **`.github/pull_request_template.md`** : Checklist de revue DevSecOps systématique (*Code lisible, Tests présents, Build vérifié, Aucun secret exposé, Dépendances saines, Conventions respectées*).

---

## 2. Conteneurisation Docker & Docker Compose (`DO-02` & `DO-03` — Chapitre 3)

### Bonnes pratiques appliquées dans les `Dockerfile`s
1. **Fichiers `.dockerignore`** (`backend/.dockerignore`, `frontend/.dockerignore`) : exclusion de `node_modules`, `.git`, `.env*`, `tests`, `dist` et `coverage` pour alléger le contexte de build et empêcher toute fuite de secret dans l'image.
2. **Images légères et épinglées** : `node:22-alpine`, `nginx:1.27-alpine`, `postgres:16-alpine`, `prom/prometheus:v2.55.1`, `grafana/grafana:11.3.1` (aucun tag `latest`).
3. **Optimisation du cache des couches** : copie de `package*.json` et exécution de `npm ci` **avant** la copie du code source.
4. **Multi-stage build (`frontend/Dockerfile`)** :
   - *Stage 1 (`build`)* : compilation du bundle statique Vite/React.
   - *Stage 2 (runtime)* : serveur léger `nginx:1.27-alpine` avec routage SPA, en-têtes de sécurité HTTP et endpoint `/healthz`.
5. **Exécution non-root (Moindre privilège)** : `USER node` sur le backend (`:5000`) et `USER nginx` sur le frontend (`:8080`).

### Orchestration Multi-Conteneurs (`docker-compose.yml` + `.env.example`)
Une seule commande (`docker compose up -d --build`) démarre **5 services interconnectés** sur le réseau isolé `app_net` (`bridge`) :

| Conteneur | Image | Port Hôte | Persistance (Volume) | Healthcheck |
|---|---|---|---|---|
| `take_over_db` | `postgres:16-alpine` | *(interne `5432`)* | `db_data` | `pg_isready` |
| `take_over_backend` | `projet_devops-backend` | `5000:5000` | — | `GET /api/health` |
| `take_over_frontend` | `projet_devops-frontend` | `8080:8080` | — | `GET /healthz` |
| `take_over_prometheus` | `prom/prometheus:v2.55.1` | `9090:9090` | `prometheus_data` | `GET /-/healthy` |
| `take_over_grafana` | `grafana/grafana:11.3.1` | `3000:3000` | `grafana_data` | `GET /api/health` |

- Tous les services utilisent `restart: unless-stopped` (auto-réparation en cas de crash) et `depends_on` avec `condition: service_healthy`.
- Aucun mot de passe en dur dans `docker-compose.yml` : toutes les configurations passent par `.env` (ignoré par Git).

---

## 3. Monitoring, Alerting & Observabilité (`DO-04` & `DO-05` — Chapitre 7)

### Instrumentation Backend (`backend/src/middleware/observability.js`)
Application de la règle du cours : **« On alerte sur les métriques, on enquête dans les logs »** :
- **Endpoint `GET /metrics`** (`prom-client`) exposant **les 4 Signaux d'Or** + métriques métier de sécurité Agent :
  1. **Latence** : `http_request_duration_seconds` (histogramme permettant le calcul p50 / p95).
  2. **Trafic** : `http_requests_total` (requêtes par seconde, ventilées par méthode, route normalisée et code HTTP).
  3. **Erreurs** : `http_requests_total{status=~"5.."}` (proportion d'erreurs serveur).
  4. **Saturation** : `process_resident_memory_bytes`, `process_cpu_seconds_total`, `nodejs_eventloop_lag_seconds`.
  5. **Gouvernance Agent IA** : `agent_executions_total{intent,status}` et `agent_policy_decisions_total{decision}`.
- **Logs structurés JSON** : chaque requête HTTP génère une entrée JSON horodatée (`timestamp`, `level`, `method`, `path`, `route`, `status`, `durationMs`).

### Collecte & Règles d'Alerte Prometheus (`infra/monitoring/prometheus/`)
- **`prometheus.yml`** : scraping automatique de `backend:5000/metrics` toutes les **15 secondes**.
- **`alert_rules.yml`** : 3 règles d'alerte actives évaluées en continu (`Inactive → Pending → Firing`) :
  - `TauxErreurEleve` (`critical`) : part des réponses `5xx > 5 %` pendant `for: 5m`.
  - `LatenceHttpElevee` (`warning`) : latence `p95 > 300 ms` pendant `for: 5m`.
  - `BackendIndisponible` (`critical`) : `up{job="backend"} == 0` pendant `for: 1m`.

### Tableau de Bord Grafana Pré-Provisionné (`infra/monitoring/grafana/`)
- Datasource **Prometheus** et dashboard **`Take Over My Work — 4 Signaux d'Or & Agent IA`** (`take-over-golden-signals.json`) chargés automatiquement au démarrage en tant que page d'accueil Grafana, sans aucune configuration manuelle.

---

## 4. Vérifications, Tests & Accès Locaux

- **Tests Backend (`npm test`)** : **53 / 53 tests réussis (`0 échec`)**, incluant `backend/tests/observability.test.js`.
- **Audit de dépendances (`npm audit --audit-level=high`)** : **0 vulnérabilité** (`backend` et `frontend`).
- **Validation Docker Compose** : les **5 conteneurs** affichent le statut **`Up (healthy)`**.

### URLs locales de la pile complète
- **Application Frontend** : `http://localhost:8080`
- **API Healthcheck** : `http://localhost:5000/api/health`
- **Métriques Prometheus Backend** : `http://localhost:5000/metrics`
- **Interface Prometheus (Targets & Alertes)** : `http://localhost:9090/targets` & `http://localhost:9090/alerts`
- **Dashboard Grafana (4 Signaux d'Or)** : `http://localhost:3000` *(identifiants locaux par défaut : `admin` / `admin123`)*
