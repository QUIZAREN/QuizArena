# Tests — QuizArena

## Suites automatisées (`vitest run`)

| Fichier | Couverture |
|---|---|
| `src/test/quiz.test.ts` | Helpers de minuteur (`isTimeCritical`, `formatTime`), comptage et score. |
| `src/test/smartguard.test.ts` | Classification préventif/comportemental, libellés neutres, IDs uniques et dédoublonnage SmartGuard. |
| `src/test/use-smartguard.test.tsx` | Blocages clavier/presse-papiers/clic droit, répétition de touches, visibilité/blur/focus, plein écran uniquement après entrée, nettoyage des écouteurs. |
| `src/test/domain.test.ts` | Niveaux (`100 pts / niveau`), répartition française `/20` (`0–9` à `16–20`), gating SmartGuard par type, calcul d’échéance `Devoir`, timeline `Test` (`15 min / 3 s / 25 s`, entrée tardive/reconnexion), disponibilité élève, parseurs CSV et JSON. |
| `src/test/security-and-migrations.test.ts` | Vérifications statiques des migrations SQL : RLS + `REVOKE anon` sur toutes les tables, aucun `SELECT` élève sur `question_choices`/`questions`, blocage auto-inscription admin, enseignants en `pending`, interdiction des destinataires sur `revision`, expiration `devoir` sans notation, constantes `test`, `SET search_path = public` sur chaque `SECURITY DEFINER`, absence de clé `service_role` dans `src/`. |
| `src/test/auth-and-workflows.test.tsx` | Gardes d’autorisation `RequireRole` (non configuré, non connecté, enseignant en attente, élève bloqué sur `/enseignant`, enseignant approuvé) et couverture complète de toutes les routes. |
| `src/test/app-routing.test.tsx` | Vérification de la route racine `/`. |

## Commandes de vérification

```bash
npx tsc --noEmit
npm test
npm run lint
npm run build
```

## Limites de test sans projet Supabase live
Les politiques RLS réelles et les transactions SQL `SECURITY DEFINER` sont vérifiées statiquement par `security-and-migrations.test.ts`, mais devront être exécutées en bout-en-bout contre une instance PostgreSQL/Supabase réelle (via `supabase start` ou projet cloud) après renseignement de `.env`.
