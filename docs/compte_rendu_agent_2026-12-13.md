# Compte Rendu d'Avancement — Plateforme « Take Over My Work »

- **Date** : 13 Décembre 2026
- **Périmètre** : Fondations Agent IA, Sécurité (Policy Engine), RAG & Génération de Documents (PDF/MD), Adaptation Multi-Rôles (Student / Professor / Professional)
- **Base de données** : Neon PostgreSQL (`neondb`)
- **Moteur IA** : Adaptateur OpenAI-compatible (testé avec **Ollama `qwen2.5:3b`** en local puis basculé sur **Google Gemini `gemini-2.5-flash`**)

---

## 1. Résumé Exécutif

Durant cette session, la plateforme **Take Over My Work** est passée d'un prototype déterministe limité à un seul outil (`create_task` par expression régulière) à une **architecture agentique complète, gouvernée par politiques de sécurité et enrichie par RAG** :

1. **Environnement & Base Cloud** : Installation complète des dépendances (`backend` + `frontend`), connexion et initialisation du schéma sur **Neon PostgreSQL**, aucun secret versionné dans Git.
2. **Permission & Policy Engine (`RM-07`)** : Centralisation des décisions `ALLOW`, `APPROVAL_REQUIRED` et `DENY` selon le rôle utilisateur et le niveau de risque de chaque outil, avec journalisation dans `audit_events`.
3. **Extension du Registre d'Outils (`RM-11`)** : Passage de **1 outil** à **9 outils vérifiés** (lecture de tâches/projets, recherche et synthèse RAG, tâches avec checklists automatiques, génération de PDF/Markdown téléchargeables, brouillons d'emails, suppression encadrée).
4. **AI Planning Adapter & Controlled Retry (`RM-10` & `RM-09`)** : Connexion d'un planificateur LLM côté serveur compatible Ollama et APIs Cloud (Gemini, Groq, OpenAI), avec validation cryptographique (`SHA-256 planHash` + `TTL`), fallback contrôlé et **retry automatique (`MAX_RETRIES = 3`)** sur erreurs transitoires (`HTTP 429/503`).
5. **Documents Privés & RAG (`RM-08` & `RM-12`)** : Upload de fichiers `.pdf`, `.txt`, `.md`, `.csv`, `.json` (jusqu'à 5 Mo), extraction texte (`pdf-parse` v2), découpage en chunks avec recouvrement, indexation PostgreSQL `tsvector` (GIN) isolée par utilisateur, et injection automatique du contexte dans le prompt de l'agent.
6. **Expérience Multi-Rôles & Supervision Professeur (`RM-13`)** : Personnalisation complète de l'Agent et du Dashboard pour le mode **Professor (*Take Over My Teaching*)**, **Student (*Take Over My Study*)**, et **Professional (*Take Over My Work*)**.

---

## 2. Détail des Réalisations Techniques

### 2.1 Sécurité : Permission & Policy Engine (`backend/src/services/policyEngine.js`)
Mise en place d'une matrice déclarative gouvernant chaque appel d'outil avant planification et avant exécution :

| Niveau | Comportement | Outils couverts |
|---|---|---|
| **`ALLOW`** | Exécution autonome immédiate + trace d'audit (`ACTION_AUTO_EXECUTED`) | `list_tasks`, `read_project_summary`, `search_documents`, `answer_question` |
| **`APPROVAL_REQUIRED`** | Mise en attente (`AWAITING_APPROVAL`), signature `SHA-256`, `TTL 24h`, validation humaine explicite | `create_task`, `update_task_status`, `add_task_checklist`, `draft_email`, `generate_document`, `delete_task` *(Student/Pro uniquement)* |
| **`DENY`** | Blocage immédiat (`HTTP 403`) + trace d'audit (`POLICY_BLOCKED`) | `delete_all_data`, `execute_shell`, tout outil inconnu ou rôle non autorisé (ex. `delete_task` pour `PROFESSOR`) |

### 2.2 Nouveaux Outils & Génération de Fichiers (`backend/src/services/toolRegistry.js`)
- **`answer_question`** : Synthèse structurée et lisible dans la langue de l'utilisateur à partir des documents RAG uploadés, avec affichage des sources.
- **`generate_document`** : Génération de vrais documents téléchargeables en **PDF** (via `pdfkit`) ou **Markdown (`.md`)** — sujets de TD/TP, corrigés, guides de révision, rapports — stockés dans la table `generated_artifacts` et servis via `GET /api/agent/artifacts/:id/download`.
- **`create_task` enrichi** : Génération et persistance automatique de **3 à 7 étapes de checklist** concrètes dès la création du plan.
- **`search_documents`, `list_tasks`, `read_project_summary`, `update_task_status`, `add_task_checklist`, `draft_email`, `delete_task`**.

### 2.3 Planificateur IA & Résilience (`backend/src/services/aiPlannerAdapter.js`)
- Format standard `/v1/chat/completions` permettant de basculer entre **Ollama local** et **Gemini API (`gemini-2.5-flash`)** uniquement via `.env` (`AI_API_URL`, `AI_MODEL`, `AI_API_KEY`, `AI_TIMEOUT_MS`).
- Parseur JSON robuste (`extractJsonObject`) préservant les blocs de code Markdown internes (ex. ````java ... ```` dans un TD généré).
- Mécanisme de **Retry contrôlé** (jusqu'à 3 tentatives avec backoff exponentiel léger) sur les codes transitoires `429, 500, 502, 503, 504`.
- Endpoint de santé `GET /api/agent/status` indiquant le fournisseur actif, le modèle et sa disponibilité.

### 2.4 Pipeline RAG Privé (`backend/src/services/documentService.js`)
- Nouvelles tables PostgreSQL : `user_documents` et `document_chunks` (colonne `tsv tsvector` générée + index GIN).
- Extraction PDF compatible `pdf-parse` v2 (`new PDFParse({ data }).getText()`) et fichiers texte.
- Recherche plein texte (`plainto_tsquery` + `ts_rank`) avec repli `ILIKE` et isolation multi-tenant stricte (`WHERE user_id = $1`).

### 2.5 Améliorations Frontend & UX (`frontend/src/`)
- **`AgentWorkspace.jsx`** :
  - Adaptation dynamique selon le rôle (`TAKE OVER MY STUDY`, `TAKE OVER MY TEACHING`, `TAKE OVER MY WORK`).
  - Section **Your Uploaded Documents (RAG)** (upload & suppression en direct).
  - Cartes de résultats formatées (réponses synthétisées avec sources, aperçu et bouton **Download PDF / MD**, aperçu d'emails, listes de tâches/projets, aperçu de la checklist avant approbation).
  - Renommage du bouton d'action en **`Run with Agent →`** pour refléter l'ensemble des capacités de l'agent.
- **`Dashboard.jsx`** :
  - Vue dédiée **Professor** avec supervision des projets étudiants (`Student projects`, `Course documents`, `Teaching tasks`, `Pending approvals`).
- **`ActivityHistory.jsx`** :
  - Correction du crash `ReferenceError: useState is not defined` (ajout de l'import React manquant).

---

## 3. Inventaire des Fichiers Créés et Modifiés

### Nouveaux fichiers
- `backend/src/services/policyEngine.js` — Moteur central de permissions (`ALLOW` / `APPROVAL_REQUIRED` / `DENY`).
- `backend/src/services/aiPlannerAdapter.js` — Adaptateur LLM OpenAI-compatible (Ollama / Gemini) + prompts par rôle + retry.
- `backend/src/services/documentService.js` — Extraction PDF/texte, chunking et recherche RAG PostgreSQL.
- `backend/src/controllers/documentController.js` — Contrôleur upload/liste/suppression de documents privés.
- `backend/src/routes/documents.js` — Routes `/api/documents` protégées par JWT et `multer` (limite 5 Mo).
- `backend/tests/policyEngine.test.js` — Tests unitaires du Policy Engine et du registre d'outils.
- `backend/tests/aiPlannerAdapter.test.js` — Tests unitaires de l'adaptateur IA, checklists, génération PDF, code fences et retry HTTP 503.
- `backend/tests/documentService.test.js` — Tests unitaires et d'intégration RAG (chunking, parsing PDF réel, isolation multi-tenant).

### Fichiers modifiés
- `backend/src/db/schema.sql` — Ajout des tables `user_documents`, `document_chunks` et `generated_artifacts`.
- `backend/src/config.js` & `backend/.env.example` — Validation de `AI_API_URL`, `AI_MODEL`, `AI_API_KEY`, `AI_TIMEOUT_MS`.
- `backend/src/services/toolRegistry.js` — Ajout des nouveaux outils et support des checklists automatiques + génération PDF/MD.
- `backend/src/services/agentPlanner.js` — Validation systématique via `policyEngine` et orchestration asynchrone `planRequestAsync`.
- `backend/src/controllers/agentController.js` & `backend/src/routes/agent.js` — Chargement du contexte RAG, auto-exécution `ALLOW`, statut IA et téléchargement PDF (`pdfkit`).
- `backend/src/app.js` — Montage de `/api/documents`.
- `backend/tests/config.test.js` & `backend/tests/tasks.test.js` — Tests de configuration IA et isolation déterministe des tests d'intégration.
- `frontend/src/services/api.js` — Clients HTTP pour `/agent/status`, `/documents`, et téléchargement binaire d'artefacts PDF/MD.
- `frontend/src/pages/AgentWorkspace.jsx`, `frontend/src/pages/Dashboard.jsx`, `frontend/src/pages/ActivityHistory.jsx`.

---

## 4. État des Tests et Vérifications

- **Tests Backend (`npm test`)** : **52 / 52 tests réussis (`0 échec`)** *(contre 28 tests au début de la session)*.
- **Build Production Frontend (`npm run build`)** : **Succès** (`vite build` sans erreur).
- **Hygiène Git & Secrets** : `backend/.env` et `frontend/.env` sont ignorés par `.gitignore` ; aucun commit ni push effectué.

---

## 5. Prochaines Étapes Recommandées (Roadmap DevSecOps)

1. **`RM-04` — Pipeline CI GitHub Actions** : Automatiser `npm test` (backend) et `npm run build` (frontend) à chaque Pull Request.
2. **`RM-05` & `RM-17` — Sécurité CI (Gitleaks & Semgrep)** : Détection automatique de secrets et analyse SAST bloquante (Security Gate).
3. **`RM-06` & `RM-18` — Conteneurisation Docker & Scan Trivy** : `Dockerfile` backend/frontend + `docker-compose.yml` + scan d'images.
4. **`RM-20` & `RM-21` — Observabilité & Self-Healing** : Métriques Prometheus, dashboards Grafana, logs centralisés et démonstration de redémarrage automatique sur panne.
