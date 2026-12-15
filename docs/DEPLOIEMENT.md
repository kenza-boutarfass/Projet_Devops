# Phase D — Livraison des images et déploiement local

Les deux environnements persistants tournent sur le PC avec Docker Desktop. Ils restent accessibles sur la boucle locale tant que les conteneurs tournent. Cette variante du cours ne nécessite aucun serveur payant. Elle couvre la démonstration locale de DO-10. Un hébergement public reste hors de cette configuration.

| Environnement | Interface | Santé de l’API et de PostgreSQL | Projet Compose |
| --- | --- | --- | --- |
| Développement | [localhost:8080](http://localhost:8080) | [port 5000](http://localhost:5000/api/health) | Compose à la racine |
| Staging | [127.0.0.1:18080](http://127.0.0.1:18080) | [port 18080](http://127.0.0.1:18080/api/health) | `take-over-staging` |
| Production locale | [127.0.0.1:18081](http://127.0.0.1:18081) | [port 18081](http://127.0.0.1:18081/api/health) | `take-over-production` |

## Démonstration sur le PC

Depuis la racine du dépôt, avec Node.js 22 et Docker Compose v2 ou plus récent, lancer les commandes suivantes dans PowerShell.

```powershell
node infra/deploy/release.mjs stage
node infra/deploy/release.mjs status
```

1. `stage` construit les images à partir des fichiers locaux, prépare le schéma PostgreSQL et démarre staging. Ce mode fonctionne sans compte GHCR. La CI de publication applique en plus ses contrôles DevSecOps.
2. Vérifier la ligne `staging … OK`, puis ouvrir l’interface. Les bases démarrent sans comptes de démonstration. Créer son propre compte pour essayer la connexion.
3. Pour approuver la mise en production sur le PC, remplacer `<ID_STAGING>` par les 16 caractères de `current` affichés pour staging.

```powershell
node infra/deploy/release.mjs promote <ID_STAGING>
node infra/deploy/release.mjs status
```

La promotion vérifie à nouveau les deux identifiants d’images et les réponses de `/`, `/healthz` et `/api/health`. L’API doit renvoyer `healthy` et `database.connected = true`. Un identifiant périmé ou un staging indisponible bloque la promotion. Les mêmes images passent en production sans reconstruction. Les comptes et les données restent dans leur environnement d’origine.

Pour libérer les ressources puis reprendre la version courante, utiliser `stop` et `start` avec `staging` ou `production`.

```powershell
node infra/deploy/release.mjs stop staging
node infra/deploy/release.mjs start staging
```

## DO-09 — Publication GHCR après la CI

[ci.yml](../.github/workflows/ci.yml) attend les tests backend, Playwright, le build frontend, les audits npm, Gitleaks, Semgrep et les deux contrôles Trivy. Les jobs Docker enregistrent les images analysées et les inventaires CycloneDX. Les archives Docker de transfert ont une rétention d’un jour. Après expiration, relancer la CI complète.

[cd.yml](../.github/workflows/cd.yml) est appelé pour un push sur `main` ou un tag de version `vX.Y.Z`. Le job de publication contrôle la référence et le SHA inscrit dans chaque image. Seul ce job utilise `packages: write` avec `GITHUB_TOKEN`. Les pull requests et branches Dependabot restent limitées à la CI.

| Image | Étiquettes |
| --- | --- |
| `ghcr.io/kenza-boutarfass/projet_devops-backend` | SHA complet et, pour une version, `vX.Y.Z` |
| `ghcr.io/kenza-boutarfass/projet_devops-frontend` | SHA complet et, pour une version, `vX.Y.Z` |

Le résumé de publication donne les deux références `@sha256:…` et le lien vers les rapports. Le manifeste `release.json` associe ces références exactes au commit. Les déploiements utilisent les empreintes, même si une étiquette change ensuite.

## DO-10 — Validation GitHub et activation sur le PC

Avant la première livraison versionnée, configurer [les environnements GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) dans **Settings → Environments**.

- **staging** autorise l’exécution automatique. Après publication, un runner GitHub temporaire récupère les images GHCR en lecture seule, vérifie leur révision et lance la pile Compose avec des secrets générés pour ce test. La pile disparaît en fin de job.
- **production** doit avoir au moins un responsable dans **Required reviewers**. Restreindre les déploiements aux tags de version et désactiver le contournement des règles si disponible. Un push sur `main` s’arrête après staging. Pour un tag, le job vérifie [l’approbation de production enregistrée pour cette exécution](https://docs.github.com/en/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run) avant de fournir l’artefact `approved-production-vX.Y.Z`. Sans approbation enregistrée, la livraison échoue.

Le runner GitHub ne contrôle pas le PC. Pour installer une version publiée, récupérer l’artefact approuvé de l’exécution souhaitée et extraire `release.json`. Pour des images privées, ouvrir une session Docker avec un compte autorisé en lecture selon la [documentation GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry). Garder les jetons hors du dépôt.

```powershell
node infra/deploy/release.mjs stage "$HOME\Downloads\release.json"
node infra/deploy/release.mjs status
node infra/deploy/release.mjs promote <ID_STAGING>
```

Le script vérifie le dépôt, les empreintes Docker et le SHA des deux images. Il appartient à l’opérateur de choisir l’artefact approuvé dans GitHub et de confirmer l’identifiant local. Une construction locale reste indépendante de l’approbation GitHub.

### Isolation et secrets

[compose.yml](../infra/deploy/compose.yml) crée un réseau et un volume PostgreSQL par projet. Seul Nginx écoute sur un port du PC. Le frontend utilise `/api` et Nginx transmet la requête au backend du même réseau. Les identifiants PostgreSQL et les clés JWT sont tirés au hasard au premier lancement de chaque environnement.

Le dossier `infra/deploy/.state/` contient les secrets en clair sur le PC, les versions courante et précédente et les sauvegardes. Git l’ignore. Restreindre son accès au compte local et protéger sa sauvegarde. Conserver les images courante et précédente ainsi que les volumes Docker. Le fichier `.env` du développement ne fournit aucun des secrets de livraison.

### Retour arrière et données

```powershell
node infra/deploy/release.mjs status
node infra/deploy/release.mjs rollback production <ID_PREVIOUS_PRODUCTION>
node infra/deploy/release.mjs status
```

Utiliser l’identifiant `previous` de l’environnement concerné. Pour tester la procédure en staging, remplacer `production` par `staging` et utiliser son propre identifiant précédent. Le script redémarre la paire précédente sans appliquer un ancien schéma SQL. Les données récentes sont conservées. Si le démarrage d’une nouvelle version ou son test HTTP échoue, le script tente de rétablir la paire active avant le changement.

Avant chaque changement de version, `pg_dump` écrit une sauvegarde au format personnalisé dans `.state/<environnement>-<id>-<date>.dump`. Vérifier une sauvegarde avec `pg_restore --exit-on-error` dans une base isolée. Une restauration en production nécessite une décision distincte après vérification des écritures récentes. Le retour arrière applicatif suppose des migrations compatibles avec les deux versions. Ajouter d’abord les nouvelles colonnes, migrer les données, puis retirer les anciennes colonnes après la période de retour arrière.

### Stratégie Blue-Green

La procédure Compose actuelle remplace les conteneurs sur place et peut occasionner une brève interruption. Pour passer au Blue-Green, conserver la version active **Blue** derrière un proxy stable. Démarrer **Green** sur un autre réseau avec les images approuvées et un schéma compatible. Vérifier la connexion, les routes HTTP et les erreurs avant de basculer le proxy vers Green. Conserver Blue pendant l’observation. En cas de régression, rediriger le trafic vers Blue avant de retirer Green.
