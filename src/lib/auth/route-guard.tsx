import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2, ShieldAlert, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/qa/kit";
import { useAuth } from "@/lib/auth/auth-context";
import type { UserRole } from "@/lib/supabase/database.types";

export function SupabaseConfigNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <Panel className="max-w-[540px]">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning-text">
            <Wrench className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Configuration Supabase requise</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Aucune connexion backend active n’est configurée. QuizArena refuse d’afficher des
              données fictives ou une authentification simulée en production.
            </p>
            <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>
                Créez un fichier <code className="rounded bg-muted px-1">.env</code> à partir de{" "}
                <code className="rounded bg-muted px-1">.env.example</code>.
              </li>
              <li>
                Renseignez <code className="rounded bg-muted px-1">VITE_SUPABASE_URL</code> et{" "}
                <code className="rounded bg-muted px-1">VITE_SUPABASE_ANON_KEY</code>.
              </li>
              <li>
                Appliquez les migrations dans{" "}
                <code className="rounded bg-muted px-1">supabase/migrations/</code>.
              </li>
            </ol>
            <div className="mt-5">
              <Button asChild variant="outline">
                <Link to="/">← Retour à l’accueil</Link>
              </Button>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export function RequireRole({
  allowedRoles,
  loginRole,
  requireApproved = true,
  children,
}: {
  allowedRoles: readonly UserRole[];
  loginRole: "enseignant" | "eleve" | "admin";
  requireApproved?: boolean;
  children: ReactNode;
}) {
  const { configured, loading, session, profile, signOut } = useAuth();

  if (!configured) return <SupabaseConfigNotice />;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
          <span>Vérification de votre session…</span>
        </div>
      </div>
    );
  }

  if (!session || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[440px] text-center">
          <ShieldAlert className="mx-auto size-10 text-primary-text" />
          <h1 className="mt-3 text-xl font-bold tracking-tight">Connexion requise</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Connectez-vous pour accéder à cet espace QuizArena.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/connexion/$role" params={{ role: loginRole }}>
                Se connecter
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/">Accueil</Link>
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (!allowedRoles.includes(profile.role)) {
    const homeTo =
      profile.role === "admin"
        ? "/admin/enseignants"
        : profile.role === "teacher"
          ? profile.account_status === "approved"
            ? "/enseignant"
            : "/en-attente"
          : "/eleve";
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[460px] text-center">
          <ShieldAlert className="mx-auto size-10 text-danger-text" />
          <h1 className="mt-3 text-xl font-bold tracking-tight">Accès refusé</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Votre compte ({profile.email}) ne dispose pas des droits requis pour cette page.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to={homeTo}>Aller à mon espace</Link>
            </Button>
            <Button variant="outline" onClick={() => void signOut()}>
              Se déconnecter
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (requireApproved && profile.account_status !== "approved") {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[480px] text-center">
          <ShieldAlert className="mx-auto size-10 text-warning-text" />
          <h1 className="mt-3 text-xl font-bold tracking-tight">
            {profile.account_status === "pending"
              ? "Compte en attente de validation"
              : profile.account_status === "rejected"
                ? "Demande refusée"
                : "Compte suspendu"}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {profile.account_status === "pending"
              ? "Votre compte enseignant doit être approuvé par un administrateur avant d’accéder aux outils de création et de gestion."
              : "Contactez l’administrateur de votre établissement pour plus d’informations."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/en-attente">Voir le statut de mon compte</Link>
            </Button>
            <Button variant="outline" onClick={() => void signOut()}>
              Se déconnecter
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  return <>{children}</>;
}
