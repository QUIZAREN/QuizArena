# QuizArena

Plateforme d’évaluation en ligne pour les établissements scolaires (enseignants, élèves et administrateurs), bâtie avec **TanStack Start**, **React 19**, **Tailwind CSS v4**, **Supabase Auth**, **PostgreSQL** et **Row Level Security (RLS)**.

## Fonctionnalités principales

- **Trois types d’évaluations canoniques** :
  - **Révision** : ouverte à tous les élèves authentifiés dès publication, sans destinataires ciblés, sans échéance, sans minuteur strict et sans SmartGuard.
  - **Devoir** : réservé aux élèves/classes sélectionnés, période de disponibilité et date limite globale, minuteur personnel persistant côté serveur (l’actualisation ne le réinitialise jamais), **SmartGuard actif**. À l’expiration du minuteur personnel ou de la date limite, la tentative est marquée **expirée sans remise automatique ni notation**.
  - **Test** : réservé aux élèves/classes sélectionnés, salle d’attente 15 minutes avant l’heure prévue (questions masquées), compte à rebours initial de 3 secondes, 25 secondes par question avec avance automatique synchronisée côté serveur, aucune navigation manuelle.
- **Authentification & approbation enseignant** :
  - Inscription élève (accès immédiat) et inscription enseignant (`account_status = 'pending'` jusqu’à approbation par un administrateur).
  - Rôle `admin` impossible à obtenir via auto-inscription ; console dédiée `/admin/enseignants`.
- **Gestion enseignant complète** :
  - Classes et groupes (`/enseignant/classes`), création/édition/duplication/publication/archivage de quiz (`/enseignant/quiz`, `/enseignant/nouveau-quiz`), éditeur de questions (`/enseignant/editeur`), banque de questions (`/enseignant/banque`), import CSV/JSON validé (`/enseignant/importer`), suivi en direct (`/enseignant/suivi`), résultats, analyses avec répartition française `/20` (`0–9`, `10–11`, `12–13`, `14–15`, `16–20`), fiches élèves, classement, niveaux (`100 pts / niveau`) et export CSV.
- **Espace élève complet** :
  - Tableau de bord, liste filtrable par type (`Révision`, `Devoir`, `Test`), consignes dédiées, passage synchronisé (`/passer-le-quiz`), correction détaillée (si activée), historique et progression en niveaux.
- **SmartGuard préservé** :
  - Bloque copier/coller/couper/clic droit et `Ctrl`/`Cmd` + `C`/`X`/`V` pendant les phases actives (`quiz`, `confirm`).
  - Détecte visibilité d’onglet, perte de focus et sortie de plein écran (uniquement après entrée en plein écran), avec dédoublonnage et avertissements neutres.
  - Aucune collecte de contenu du presse-papiers, de réponses, de mots de passe ou de données privées.

## Démarrage rapide

```bash
npm install
cp .env.example .env
# Renseignez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans .env
npm run dev
```

Voir [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) pour appliquer les migrations SQL dans `supabase/migrations/`.

## Scripts disponibles

| Commande | Action |
|---|---|
| `npm run dev` | Serveur de développement Vite |
| `npm run build` | Build de production TanStack Start / Nitro |
| `npm run test` | Tests unitaires, sécurité SQL et routing (Vitest) |
| `npx tsc --noEmit` | Vérification TypeScript stricte |
| `npm run lint` | Vérification ESLint |

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Règles métier](docs/BUSINESS_RULES.md)
- [Schéma de base de données](docs/DATABASE_SCHEMA.md)
- [Configuration Supabase](docs/SUPABASE_SETUP.md)
- [API et fonctions RPC](docs/API_AND_RPC.md)
- [Tests](docs/TESTING.md)
- [Déploiement](docs/DEPLOYMENT.md)

## Limitations connues

- Aucun projet Supabase live n’est encore connecté dans ce dépôt : configurez `.env` et appliquez les migrations pour activer la persistance.
- La génération automatique de questions depuis un PDF (`/enseignant/pdf`, `/eleve/pdf`) nécessite un fournisseur IA côté serveur non configuré à ce stade.
- Les badges et défis quotidiens supplémentaires ne sont pas activés tant que leurs règles métier ne sont pas confirmées.
