# Déploiement — QuizArena

## Prérequis
1. Un projet **Supabase** avec les 3 migrations appliquées (`supabase/migrations/`).
2. Un compte administrateur initial promu via SQL (voir [SUPABASE_SETUP.md](SUPABASE_SETUP.md)).
3. Variables d’environnement configurées sur la plateforme d’hébergement :
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

## Build de production
```bash
npm install
npx tsc --noEmit
npm test
npm run build
```

Le build TanStack Start + Nitro génère `.output/` prêt pour Cloudflare Workers (cible par défaut configurée via `@lovable.dev/vite-tanstack-config`) ou tout hébergeur Node/Edge compatible Nitro.

## Déploiement Cloudflare Workers (via Nitro)
```bash
npx nitro deploy --prebuilt
```

## Checklist avant mise en production
- [ ] Vérifier que les redirections Supabase Auth incluent le domaine HTTPS de production.
- [ ] Activer la confirmation d’e-mail Supabase Auth en production.
- [ ] Confirmer qu’aucun compte enseignant non approuvé ne peut accéder à `/enseignant`.
- [ ] Tester un flux complet enseignant → élève pour **Révision**, **Devoir** (expiration incluse) et **Test** (salle d’attente + reconnexion).
- [ ] Vérifier qu’aucune clé `SUPABASE_SERVICE_ROLE_KEY` n’est exposée dans les variables `VITE_*`.
