# API et fonctions RPC — QuizArena

Toutes les opérations sensibles passent par des fonctions PostgreSQL `SECURITY DEFINER` exécutées via `supabase.rpc(...)`.

## Référence horloge
- `get_server_time() -> timestamptz` : retourne l’heure serveur PostgreSQL (`now()`) pour synchroniser les comptes à rebours.

## Administration
- `review_teacher_account(p_teacher_id uuid, p_decision account_status) -> profiles`
  - Réservé à `admin`. Approuve, refuse, suspend ou remet en attente un compte enseignant.

## Enseignant (compte `approved` requis)
- `search_students_for_teacher(p_query text) -> table(id, email, full_name, grade_level)`
  - Permet de rechercher des élèves approuvés pour les inscrire dans une classe ou les assigner à un devoir/test.
- `publish_quiz(p_quiz_id uuid) -> quizzes`
  - Valide au moins 1 question, 1 bonne réponse par question, dates/durée (`devoir`), horaire (`test`) et destinataires (`devoir`/`test`).
- `duplicate_quiz(p_quiz_id uuid) -> quizzes`
  - Duplique un quiz et ses questions en brouillon sans reprendre les échéances passées.
- `import_questions_batch(p_questions jsonb) -> integer`
  - Import transactionnel atomique de questions et choix dans la banque de l’enseignant.
- `get_quiz_analytics(p_quiz_id uuid) -> jsonb`
  - Retourne moyennes, taux de réussite, compteurs `submitted`/`expired`/`in_progress`, répartition `/20` (`0–9`, `10–11`, `12–13`, `14–15`, `16–20`) et statistiques d’erreur par question.
- `get_quiz_monitoring(p_quiz_id uuid) -> jsonb`
  - Retourne l’état de chaque élève assigné/participant ainsi que les compteurs SmartGuard préventifs/comportementaux.

## Élève (`student` approuvé requis)
- `list_student_quizzes() -> jsonb`
  - Retourne les révisions publiées + les devoirs/tests assignés directement ou via classe, avec compteurs de tentatives et `server_now`.
- `start_or_resume_attempt(p_quiz_id uuid) -> jsonb`
  - Crée ou reprend la tentative `in_progress` sans réinitialiser le minuteur (`devoir`), ou ouvre la salle d’attente (`test` dès `-15 min`).
- `get_attempt_state(p_attempt_id uuid) -> jsonb`
  - Synchronise l’état autoritatif serveur, applique l’expiration `devoir` (sans notation) ou la clôture `test` (avec notation), et masque strictement les questions hors phase `active` pour un `test`.
- `save_attempt_answer(p_attempt_id uuid, p_question_id uuid, p_choice_id uuid) -> jsonb`
  - Vérifie l’appartenance de la question/choix, bloque les réponses tardives (`devoir` → `expired`) et verrouille sur la question active (`test` → `question_locked`).
- `submit_attempt(p_attempt_id uuid) -> jsonb`
  - Note côté serveur de façon idempotente. Si un `devoir` a déjà expiré, marque `expired` sans notation.
- `get_attempt_correction(p_attempt_id uuid) -> jsonb`
  - Expose `is_correct` et `explanation` uniquement après soumission (`submitted`) et si `show_correction = true` (ou pour l’enseignant propriétaire / admin).
- `record_smartguard_event(...) -> boolean`
  - Journalise de façon idempotente les métadonnées neutres (interdit pour `revision`).

## Partagé
- `get_leaderboard(p_class_id uuid default null) -> table(...)`
  - Retourne rang, nom, points gagnés, niveau (`floor(pts / 100) + 1`) et moyenne sans exposer les e-mails ni les détails privés des tentatives.
