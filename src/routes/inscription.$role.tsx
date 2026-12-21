import { useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AuthLayout, SelectField, TextField } from "@/components/qa/kit";
import { signUpWithEmail } from "@/lib/api/auth";
import { useAuth } from "@/lib/auth/auth-context";
import { SupabaseConfigNotice } from "@/lib/auth/route-guard";
import { GRADE_LEVELS, SUBJECTS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/inscription/$role")({
  beforeLoad: ({ params }) => {
    if (params.role !== "enseignant" && params.role !== "eleve") throw notFound();
  },
  head: () => seo("Créer un compte", "Créez votre compte enseignant ou élève sur QuizArena."),
  component: Inscription,
});

function Inscription() {
  const { role } = Route.useParams();
  const navigate = useNavigate();
  const { configured, refreshProfile } = useAuth();
  const teacher = role === "enseignant";
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [choice, setChoice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  if (!configured) return <SupabaseConfigNotice />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Les deux mots de passe ne sont pas identiques.");
      return;
    }
    if (!choice) {
      setError(teacher ? "Choisissez votre matière." : "Choisissez votre classe.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await signUpWithEmail({
        email,
        password,
        fullName,
        role: teacher ? "teacher" : "student",
        ...(teacher ? { subject: choice } : { gradeLevel: choice }),
      });

      if (!data.session) {
        setConfirmationSent(true);
        toast.success("Compte créé. Vérifiez votre messagerie pour confirmer votre adresse.");
        return;
      }

      await refreshProfile();
      if (teacher) {
        toast.success("Compte créé. Un administrateur doit valider votre accès.");
        void navigate({ to: "/en-attente" });
      } else {
        toast.success("Bienvenue sur QuizArena !");
        void navigate({ to: "/eleve" });
      }
    } catch (err) {
      setError(toFrenchErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmationSent) {
    return (
      <AuthLayout label={teacher ? "Espace enseignant" : "Espace élève"}>
        <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">
          Vérifiez vos e-mails
        </h1>
        <p className="mt-2 text-muted-foreground">
          Un lien de confirmation a été envoyé à <strong>{email}</strong>.
          {teacher
            ? " Une fois votre adresse confirmée, votre compte enseignant restera en attente jusqu’à validation par un administrateur."
            : " Une fois confirmé, vous pourrez accéder à vos quiz."}
        </p>
        <Button asChild className="mt-6 w-full">
          <Link to="/connexion/$role" params={{ role }}>
            Aller à la connexion
          </Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout label={teacher ? "Espace enseignant" : "Espace élève"}>
      <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">Créer un compte</h1>
      <p className="mt-1 text-muted-foreground">
        {teacher
          ? "Les comptes enseignants sont validés par un administrateur avant activation."
          : "Quelques informations et vous êtes prêt."}
      </p>
      <form className="mt-6 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        <TextField
          id="name"
          label="Nom complet"
          required
          autoComplete="name"
          placeholder={teacher ? "Marie Dupont" : "Chloé Lambert"}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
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
        {teacher ? (
          <SelectField
            id="subject"
            label="Matière enseignée"
            value={choice}
            onValueChange={setChoice}
            options={SUBJECTS}
            placeholder="Choisir une matière"
          />
        ) : (
          <SelectField
            id="level"
            label="Classe / niveau"
            value={choice}
            onValueChange={setChoice}
            options={GRADE_LEVELS}
            placeholder="Choisir une classe"
          />
        )}
        <TextField
          id="password"
          label="Mot de passe"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <TextField
          id="confirm"
          label="Confirmer le mot de passe"
          type="password"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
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
          Créer mon compte
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        Déjà inscrit ?{" "}
        <Link
          to="/connexion/$role"
          params={{ role }}
          className="font-medium text-primary-text hover:underline"
        >
          Se connecter
        </Link>
      </p>
    </AuthLayout>
  );
}
