# Règles métier — QuizArena

## Types d’évaluations

### 1. Révision (`revision`)
- Ouverte à **tous les élèves authentifiés** une fois le quiz publié (`status = 'published'`).
- **Aucun** destinataire ciblé (bloqué par trigger SQL `trg_quiz_assignments_validate`).
- **Aucune** date de début, date limite globale ou durée stricte.
- **SmartGuard désactivé**.
- Navigation libre entre les questions et correction côté serveur dès la remise.

### 2. Devoir (`devoir`)
- Réservé aux **élèves et/ou classes sélectionnés** (`quiz_assignments`).
- Possède une date de début (`available_from`), une date limite globale (`deadline_at`, avec `available_from < deadline_at`) et une durée personnelle (`duration_seconds > 0`).
- Le minuteur personnel démarre au lancement de la tentative (`started_at`) et est plafonné par la date limite globale : `expires_at = LEAST(started_at + duration_seconds, deadline_at)`.
- Actualiser la page ne réinitialise jamais le minuteur.
- **Comportement à expiration (confirmé)** : lorsque le minuteur personnel ou la date limite globale est atteint, la tentative passe au statut **`expired` sans remise automatique ni notation** (`score_percent = NULL`, `earned_points = NULL`). Les réponses enregistrées restent stockées mais ne comptent ni dans la moyenne ni dans les points gagnés.
- **SmartGuard actif** pendant la tentative (`quiz`) et l’écran de confirmation (`confirm`).

### 3. Test (`test`)
- Réservé aux **élèves et/ou classes sélectionnés**.
- Une seule tentative autorisée (`max_attempts = 1`), ordre des questions identique pour tous (`shuffle_questions = false`).
- Constantes fixes imposées par contrainte SQL :
  - **15 minutes** d’accès anticipé (salle d’attente avant `scheduled_start_at`).
  - **3 secondes** de compte à rebours initial avant la première question.
  - **25 secondes** par question avec avance automatique.
- Les questions restent **strictement masquées** pendant la salle d’attente et le décompte initial.
- **Aucune navigation manuelle** (précédent/suivant/carte de questions interdits).
- Une entrée tardive, une actualisation ou une reconnexion affiche immédiatement la question active et son temps restant selon l’horloge serveur partagée.
- **SmartGuard actif** pendant la phase de questions actives.

## Comptes, rôles et approbation
- **Élève (`student`)** : compte `approved` dès l’inscription ; accès uniquement aux révisions publiées et aux devoirs/tests qui lui sont assignés (directement ou via une classe).
- **Enseignant (`teacher`)** : compte **`pending`** à l’inscription ; ne peut accéder à `/enseignant/*` ni manipuler de quiz/données tant qu’un administrateur ne l’a pas approuvé (`/en-attente`).
- **Administrateur (`admin`)** : ne peut pas s’auto-inscrire ; promu manuellement en base SQL. Accède à `/admin/enseignants` pour approuver, refuser ou suspendre les comptes enseignants.

## Notation, niveaux et répartition statistique
- **Calcul des scores côté serveur** via `grade_attempt_internal()` (points gagnés, points totaux, pourcentage arrondi, bonnes/mauvaises/sans réponse).
- **Gamification (règle confirmée)** : **100 points gagnés cumulés par niveau** (`level = floor(total_earned_points / 100) + 1`). Aucune récompense additionnelle inventée.
- **Répartition des notes (confirmée)** — équivalent français sur 20 :
  - `0–9` : `< 50 %`
  - `10–11` : `50 % – 59 %`
  - `12–13` : `60 % – 69 %`
  - `14–15` : `70 % – 79 %`
  - `16–20` : `80 % – 100 %`

## SmartGuard
- Bloque copier (`copy`), coller (`paste`), couper (`cut`), menu contextuel (`contextmenu`) et raccourcis simples `Ctrl`/`Cmd` + `C`/`X`/`V` dans la zone du quiz.
- Ne bloque pas les raccourcis navigateur sans rapport et ne désactive pas la sélection globale de texte.
- Surveille la visibilité de l’onglet (`tab_hidden`), la perte de focus (`window_blur`) et la sortie de plein écran (`fullscreen_exit`) uniquement après entrée en plein écran.
- Dédoublonne les incidents proches (fenêtre de 1 s et épisode d’absence unique).
- Affiche des avertissements neutres uniquement pour les événements comportementaux.
- Ne collecte jamais le contenu du presse-papiers, les réponses, les mots de passe ou toute donnée personnelle non liée.
- Enregistré côté serveur de manière idempotente (`UNIQUE(attempt_id, client_event_id)`).
