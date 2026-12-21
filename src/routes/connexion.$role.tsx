import { useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AuthLayout, TextField } from "@/components/qa/kit";
import { getCurrentProfile, requestPasswordReset, signInWithEmail } from "@/lib/api/auth";
import { useAuth } from "@/lib/auth/auth-context";
import { SupabaseConfigNotice } from "@/lib/auth/route-guard";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/connexion/$role")({
  beforeLoad: ({ params }) => {
    if (params.role !== "enseignant" && params.role !== "eleve" && params.role !== "admin") {
      throw notFound();
    }
  },
  head: () =>
    seo("Connexion", "Connectez-vous à votre espace enseignant, élève ou administrateur."),
  component: Connexion,
});

function Connexion() {
  const { role } = Route.useParams();
  const navigate = useNavigate();
  const { configured, refreshProfile } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!configured) return <SupabaseConfigNotice />;

  const label =
    role === "admin"
      ? "Administration"
      : role === "enseignant"
        ? "Espace enseignant"
        : "Espace élève";

  const subtitle =
    role === "admin"
      ? "Validez les comptes enseignants de l’établissement."
      : role === "enseignant"
        ? "Retrouvez vos quiz et vos classes."
        : "Retrouvez vos quiz et vos révisions.";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const authData = await signInWithEmail(email, password);
      const userId = authData.user?.id;
      if (!userId) throw new Error("Session utilisateur introuvable.");

      const profile = await getCurrentProfile(userId);
      await refreshProfile();

      if (!profile) {
        setError("Profil introuvable. Contactez un administrateur.");
        return;
      }

      if (profile.role === "admin") {
        void navigate({ to: "/admin/enseignants" });
        return;
      }
      if (profile.role === "teacher") {
        if (profile.account_status !== "approved") {
          void navigate({ to: "/en-attente" });
          return;
        }
        void navigate({ to: "/enseignant" });
        return;
      }
      void navigate({ to: "/eleve" });
    } catch (err) {
      setError(toFrenchErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim()) {
      toast.error("Renseignez d’abord votre adresse e-mail.");
      return;
    }
    try {
      await requestPasswordReset(email);
      toast.success("Un e-mail de réinitialisation a été envoyé si le compte existe.");
    } catch (err) {
      toast.error(toFrenchErrorMessage(err));
    }
  };

  return (
    <AuthLayout label={label}>
      <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">Connexion</h1>
      <p className="mt-1 text-muted-foreground">{subtitle}</p>
      <form className="mt-6 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        <TextField
          id="email"
          label="Adresse e-mail"
          type="email"
          required
          autoComplete="email"
          placeholder="prenom.nom@etablissement.fr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          id="password"
          label="Mot de passe"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <div className="text-right">
          <button
            type="button"
            className="cursor-pointer text-sm font-medium text-primary-text hover:underline"
            onClick={() => void handleReset()}
          >
            Mot de passe oublié ?
          </button>
        </div>
        {error ? (
          <p
            role="alert"
            className="rounded-[9px] bg-danger-soft px-3 py-2 text-sm text-danger-text"
          >
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? <Loader2 className="animate-spin" /> : null}
          Se connecter
        </Button>
      </form>
      {role !== "admin" ? (
        <p className="mt-5 text-center text-sm text-muted-foreground">
          Pas encore de compte ?{" "}
          <Link
            to="/inscription/$role"
            params={{ role }}
            className="font-medium text-primary-text hover:underline"
          >
            Créer un compte
          </Link>
        </p>
      ) : null}
    </AuthLayout>
  );
}
