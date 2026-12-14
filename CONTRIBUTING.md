# Guide de Contribution Git & DevSecOps

Ce document définit les règles de collaboration Git de l'équipe **Take Over My Work**, conformément aux bonnes pratiques DevOps (versionnement distribué, branches courtes, revue par les pairs et contrôles automatisés).

---

## 1. Stratégie de Branches

Nous appliquons un workflow par **branches de fonctionnalités courtes** (`feature/*`, `fix/*`, `ci/*`, `docs/*`) fusionnées vers `main` uniquement via **Pull Request** :

- **`main`** : branche principale stable et protégée (interdiction du push direct). Chaque commit sur `main` doit avoir validé l'ensemble de la pipeline CI/DevSecOps.
- **`feature/<nom-court>`** : développement d'une nouvelle fonctionnalité ou mission (ex. `feature/phase1-docker-governance`, `feature/prometheus-grafana`).
- **`fix/<nom-court>`** : correction d'un bug identifié.
- **`docs/<nom-court>`** ou **`ci/<nom-court>`** : évolutions documentaires ou pipeline CI/CD.

### Séquence type au quotidien

```bash
# 1. Mettre à jour main puis créer une branche isolée
git checkout main
git pull origin main
git checkout -b feature/ma-fonctionnalite

# 2. Vérifier systématiquement l'état avant de préparer l'index
git status
git diff

# 3. Composer un commit atomique et lisible (éviter d'embarquer un fichier oublié)
git add chemin/vers/fichier
git commit -m "feat(scope): explique l'intention du changement"

# 4. Publier la branche et ouvrir une Pull Request sur GitHub
git push -u origin feature/ma-fonctionnalite
```

---

## 2. Convention de Messages de Commit (Conventional Commits)

Un commit = **une seule intention cohérente**. Format obligatoire :

```text
<type>(<scope optionnel>): <résumé à l'impératif en moins de 72 caractères>
```

Types utilisés :
- `feat` : nouvelle fonctionnalité
- `fix` : correction de bug ou résolution de conflit
- `ci` : pipeline GitHub Actions / contrôles DevSecOps
- `docs` : documentation (`README.md`, `NOTE_SECURITE.md`, etc.)
- `test` : ajout ou amélioration de tests automatisés
- `refactor` : réorganisation du code sans changement de comportement
- `chore` : maintenance, configuration Docker / IaC

---

## 3. Revue de Code & Protection de `main`

Configuration attendue sur GitHub (**Settings → Branches → Branch protection rules → `main`**) :
1. **Require a pull request before merging** (au moins **1 approbation** d'un pair).
2. **Require status checks to pass before merging** :
   - `Backend tests and dependency audit`
   - `Frontend build and dependency audit`
   - `Secret scanning` (Gitleaks)
3. **Do not allow bypassing the above settings** (pas de push direct sur `main`).

En cas d'erreur sur une branche partagée, utiliser `git revert <commit>` (jamais `git rebase` ou `git push --force` sur une branche publique partagée).

---

## 4. Hygiène des Secrets

- **Jamais de secret dans un commit** (`.env`, clés API, mots de passe DB, `*.tfstate`).
- Si un secret fuite par accident : **1. Révoquer immédiatement** → **2. Remplacer** → **3. Nettoyer l'historique** → **4. Auditer les accès** → **5. Prévenir** (Gitleaks + `.gitignore`).

---

## 5. Versionnage Sémantique & Tags

Chaque version livrée stable sur `main` est marquée par un **tag annoté immuable** au format `vMAJEUR.MINEUR.CORRECTIF` :

```bash
git checkout main
git pull origin main
git tag -a v1.0.0 -m "Release v1.0.0"
git push origin v1.0.0
```
