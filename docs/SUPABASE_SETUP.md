# Configuration Supabase — QuizArena

> [!NOTE]
> `AGENTS.md` indique que ce dépôt provient initialement de Lovable. Si vous reconnectez ce projet à Lovable, vérifiez la synchronisation des migrations avant de pousser vers votre projet hébergé.

## 1. Créer un projet Supabase
1. Créez un projet sur [supabase.com](https://supabase.com) ou lancez une instance locale (`supabase start`).
2. Dans **Project Settings → API**, récupérez :
   - `Project URL` → `VITE_SUPABASE_URL`
   - `anon public key` → `VITE_SUPABASE_ANON_KEY`

## 2. Configurer les variables d’environnement
```bash
cp .env.example .env
```
Renseignez vos valeurs dans `.env`. **Ne placez jamais** `SUPABASE_SERVICE_ROLE_KEY` dans `.env` ou dans le code frontend.

## 3. Appliquer les migrations SQL
Via Supabase CLI :
```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```
Ou manuellement dans le **SQL Editor** de Supabase, dans l’ordre exact :
1. `supabase/migrations/20261221000001_initial_schema.sql`
2. `supabase/migrations/20261221000002_rls_policies.sql`
3. `supabase/migrations/20261221000003_rpcs_and_views.sql`

## 4. Créer le premier administrateur
1. Inscrivez d’abord un compte via l’interface ou Supabase Auth (`Authentication → Users`).
2. Exécutez ensuite dans le **SQL Editor** :
```sql
UPDATE public.profiles
   SET role = 'admin',
       account_status = 'approved',
       approved_at = now()
 WHERE email = 'admin@votre-etablissement.fr';
```
3. Connectez-vous sur `/connexion/admin` pour gérer les demandes d’approbation enseignants sur `/admin/enseignants`.

## 5. Paramètres Auth recommandés
- Activez **Email** provider.
- Configurez les **Redirect URLs** (`http://localhost:3000/**` et votre domaine de production).
- Pour le développement local, vous pouvez désactiver temporairement la confirmation d’e-mail (`enable_confirmations = false` dans `supabase/config.toml`).
