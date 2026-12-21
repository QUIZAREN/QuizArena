# Étude de faisabilité — Utilisation de NotebookLM pour générer des questions depuis un PDF

**Projet :** QuizArena v2 — Module Enseignant (Django REST Framework)

## 1. Objectif
Étudier la possibilité d’utiliser **Google NotebookLM** pour générer automatiquement des questions à choix multiples (QCM) à partir de cours PDF, avec relecture, modification, validation et import humain obligatoire avant publication.

## 2. Analyse technique de NotebookLM

| Option | API officielle REST | Génération QCM JSON structurée | Prérequis / Coût | Statut recommandé |
| :--- | :--- | :--- | :--- | :--- |
| **NotebookLM grand public** | Non disponible | Non (export manuel UI) | Gratuit (compte Google) | Complément manuel uniquement |
| **Gemini Notebook Enterprise API (`v1alpha`)** | Partielle (gestion carnets/sources PDF) | Non directe via un endpoint quiz | Licence Google Cloud Enterprise + IAM | Intégration future optionnelle |
| **API Gemini directe (serveur Django)** | **Oui** | **Oui (`responseMimeType: application/json`)** | `GEMINI_API_KEY` côté serveur | **Recommandée en production** |
| **Extracteur `pypdf` local intégré** | **Oui (100 % local)** | **Oui** | Aucun (gratuit, hors-ligne) | **Actif par défaut (fallback)** |

## 3. Workflow sécurisé implémenté dans Django REST Framework
1. `POST /api/pdf/generate/` : extraction texte via `pypdf` → génération via **Gemini API** (si `GEMINI_API_KEY` est défini côté serveur) ou repli automatique sur l’extracteur local → création des brouillons `PdfDraft` / `PdfDraftQuestion`.
2. `PATCH /api/pdf/draft-questions/{id}/` : l’enseignant relit, modifie l’énoncé/choix/barème/difficulté et **valide** chaque question.
3. `DELETE /api/pdf/draft-questions/{id}/` : écarte une question non pertinente.
4. `POST /api/pdf/drafts/{id}/import/` : importe **uniquement** les questions validées dans la banque réutilisable (`Question`) et peut les associer à un quiz (`quiz_id`).

## 4. Recommandations sécurité & RGPD
- Ne jamais exposer `GEMINI_API_KEY` dans le frontend React/Vite.
- Aucune question générée automatiquement n’est publiée sans validation humaine explicite.
- Les enseignants peuvent aussi exporter des QCM préparés manuellement dans NotebookLM au format CSV/JSON et les importer via `POST /api/questions/import/`.
