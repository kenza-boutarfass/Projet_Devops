## Description

<!-- Résumez l'intention de cette Pull Request (le pourquoi du changement) -->

## Mission / Livrable associé

- Mission : `DO-XX`
- Chapitre(s) DevOps : <!-- ex. Ch. 2 Git / Ch. 3 Docker / Ch. 7 Monitoring -->

## Checklist de Revue de Code (DevSecOps)

- [ ] **Code lisible** : structure claire, nommage explicite, pas de duplication inutile
- [ ] **Tests présents** : tests unitaires / d'intégration passent localement et en CI (`npm test`)
- [ ] **Build vérifié** : le build frontend (`npm run build`) et/ou images Docker compilent sans erreur
- [ ] **Aucun secret exposé** : aucun `.env`, mot de passe, token ou clé API dans le code ou l'historique (`Gitleaks` vert)
- [ ] **Dépendances saines** : `npm audit --audit-level=high` ne remonte aucune vulnérabilité critique/haute
- [ ] **Conventions respectées** : messages de commit au format Conventional Commits (`feat:`, `fix:`, `ci:`, `docs:`, `test:`, `chore:`)
