# Schéma de base de données — QuizArena

Migrations situées dans :
- `supabase/migrations/20261221000001_initial_schema.sql`
- `supabase/migrations/20261221000002_rls_policies.sql`
- `supabase/migrations/20261221000003_rpcs_and_views.sql`

## Énumérations PostgreSQL
- `user_role` : `'student' | 'teacher' | 'admin'`
- `account_status` : `'pending' | 'approved' | 'rejected' | 'suspended'`
- `assessment_type` : `'revision' | 'devoir' | 'test'`
- `quiz_status` : `'draft' | 'published' | 'archived'`
- `question_difficulty` : `'facile' | 'moyen' | 'difficile'`
- `question_source` : `'manuelle' | 'bibliotheque' | 'import_csv' | 'import_json' | 'pdf'`
- `attempt_status` : `'in_progress' | 'submitted' | 'expired'`
- `smartguard_event_type`, `smartguard_category`, `smartguard_outcome`, `smartguard_stage`

## Tables principales

| Table | Rôle | Contraintes / Index clés |
|---|---|---|
| `profiles` | Profils liés à `auth.users(id)` | `email UNIQUE`, `total_earned_points >= 0`, triggers `handle_new_user` et `prevent_profile_privilege_escalation` |
| `classes` | Classes et groupes créés par un enseignant | `UNIQUE(teacher_id, name)` |
| `class_members` | Appartenance des élèves aux classes | `UNIQUE(class_id, student_id)`, trigger vérifiant `role = 'student'` |
| `questions` | Banque de questions de l’enseignant (+ drapeau `is_library`) | `points > 0`, index sur `teacher_id`, `(subject, difficulty)` |
| `question_choices` | Choix de réponse et drapeau secret `is_correct` | `UNIQUE(question_id, position)`, index partiel `UNIQUE(question_id) WHERE is_correct = true` |
| `quizzes` | Révisions, Devoirs et Tests | Contrainte `CHECK chk_quiz_type_settings` garantissant la cohérence par type |
| `quiz_questions` | Association ordonnée quiz ↔ questions | `UNIQUE(quiz_id, question_id)`, `UNIQUE(quiz_id, position)` |
| `quiz_assignments` | Destinataires individuels (`student_id`) ou groupes (`class_id`) | `CHECK ((student_id IS NOT NULL) <> (class_id IS NOT NULL))`, trigger interdisant les révisions |
| `attempts` | Tentatives d’élèves avec timestamps serveur et scores | `UNIQUE(quiz_id, student_id, attempt_number)`, index unique partiel pour 1 seule tentative `in_progress` |
| `attempt_answers` | Réponses enregistrées par question | `UNIQUE(attempt_id, question_id)` |
| `smartguard_events` | Métadonnées neutres d’incidents SmartGuard | `UNIQUE(attempt_id, client_event_id)` |

## Résumé des politiques RLS
- RLS activée et `REVOKE ALL FROM anon` sur **toutes** les 11 tables.
- `questions` & `question_choices` : **aucun `SELECT` direct pour les élèves**.
- `profiles` : lecture de son propre profil, lecture admin globale, lecture par un enseignant approuvé uniquement pour ses élèves autorisés.
- `attempts` & `attempt_answers` & `smartguard_events` : lecture strictement limitée à l’élève propriétaire, à l’enseignant propriétaire du quiz ou à l’admin ; **aucune écriture directe client** (mutations exclusivement via RPC validées).
