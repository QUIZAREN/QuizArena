# Architecture — QuizArena

## Vue d’ensemble

QuizArena utilise une architecture unifiée sans backend concurrent :

- **Frontend / SSR** : TanStack Start (React 19, TanStack Router file-based, TanStack Query, Tailwind CSS v4, shadcn/ui).
- **Authentification** : Supabase Auth (sessions persistantes, refresh automatique).
- **Base de données & Autorisation** : PostgreSQL (Supabase) avec **Row Level Security (RLS)** activée sur toutes les tables et accès anonyme révoqué.
- **Logique sensible côté serveur** : fonctions PostgreSQL `SECURITY DEFINER` (`supabase/migrations/20261221000003_rpcs_and_views.sql`) avec `SET search_path = public` et vérifications `auth.uid()`.

## Couches applicatives

```
src/
├── lib/
│   ├── supabase/
│   │   ├── client.ts              # Client Supabase typé + détection de configuration
│   │   └── database.types.ts      # Types TypeScript alignés sur les migrations SQL
│   ├── domain/
│   │   ├── assessment.ts          # Types canoniques, statuts, timeline Test, Devoir, /20, niveaux
│   │   ├── import-parser.ts       # Parseur CSV & JSON réel avec validation par ligne
│   │   └── errors.ts              # Traduction française des erreurs Supabase / RPC
│   ├── api/
│   │   ├── auth.ts                # Session, profil, réinitialisation, revue admin
│   │   ├── classes.ts             # Classes, groupes, membres, recherche élèves
│   │   ├── questions.ts           # Banque de questions, bibliothèque, import en lot
│   │   ├── quizzes.ts             # CRUD quiz, liaisons questions, destinataires, publication
│   │   ├── attempts.ts            # Démarrage/reprise, sauvegarde, remise, correction, SmartGuard
│   │   └── analytics.ts           # Résultats, stats /20, suivi temps réel, classement, historique
│   ├── auth/
│   │   ├── auth-context.tsx       # Contexte React de session/profil réel
│   │   └── route-guard.tsx        # Garde de rôle, statut enseignant approuvé, notice config
│   ├── quiz.ts                    # Helpers de minuteur et formatage mm:ss
│   ├── smartguard.ts              # Classification et dédoublonnage SmartGuard
│   └── download.ts                # Export CSV UTF-8 BOM
├── hooks/
│   └── use-smartguard.ts          # Hook React SmartGuard (préventif + comportemental)
├── components/qa/                 # Composants de design partagés (kit, shell, leaderboard)
└── routes/                        # Routes TanStack Start (accueil, auth, admin, enseignant, élève, runner)
```

## Principes de sécurité

1. **Aucune donnée fictive en production** : `src/data/sample.ts` n’est plus importé par aucune route de production. Sans `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, l’application affiche un écran honnête de configuration requise.
2. **Zéro secret côté navigateur** : seule la clé publique `VITE_SUPABASE_ANON_KEY` est utilisée côté client. Aucune clé `service_role` n’est présente dans le dépôt.
3. **Protection des bonnes réponses** : les élèves n’ont aucun droit `SELECT` direct sur `questions` ou `question_choices`. Les questions sont servies par RPC sans `is_correct`, et la correction n’est accessible qu’après remise lorsque `show_correction = true`.
4. **Élévation de privilèges impossible** : le trigger `handle_new_user()` rétrograde tout rôle invalide ou `admin` vers `student` et force tout nouvel enseignant en `pending`. Le trigger `prevent_profile_privilege_escalation()` interdit à tout non-admin de modifier `role`, `account_status` ou `total_earned_points`.
5. **Autorité temporelle serveur** : les minuteurs `Devoir` et la timeline synchronisée `Test` reposent sur `now()` côté PostgreSQL et sur l’offset d’horloge serveur calculé au client.
