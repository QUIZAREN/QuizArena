import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AuthLayout, TextField } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/connexion/$role")({
  beforeLoad: ({ params }) => {
    if (params.role !== "enseignant" && params.role !== "eleve") throw notFound();
  },
  head: () => seo("Connexion", "Connectez-vous à votre espace enseignant ou élève sur QuizArena."),
  component: Connexion,
});

function Connexion() {
  const { role } = Route.useParams();
  const navigate = useNavigate();
  const teacher = role === "enseignant";

  return (
    <AuthLayout label={teacher ? "Espace enseignant" : "Espace élève"}>
      <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">Connexion</h1>
      <p className="mt-1 text-muted-foreground">
        {teacher ? "Retrouvez vos quiz et vos classes." : "Retrouvez vos quiz et vos révisions."}
      </p>
      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void navigate({ to: teacher ? "/enseignant" : "/eleve" });
        }}
      >
        <TextField
          id="email"
          label="Adresse e-mail"
          type="email"
          required
          autoComplete="email"
          defaultValue={teacher ? "marie.dupont@college-voltaire.fr" : "chloe.lambert@college-voltaire.fr"}
        />
        <TextField
          id="password"
          label="Mot de passe"
          type="password"
          required
          autoComplete="current-password"
          defaultValue="quizarena"
        />
        <div className="text-right">
          <button
            type="button"
            className="cursor-pointer text-sm font-medium text-primary-text hover:underline"
            onClick={() => toast("La réinitialisation du mot de passe arrive bientôt.")}
          >
            Mot de passe oublié ?
          </button>
        </div>
        <Button type="submit" className="w-full">
          Se connecter
        </Button>
      </form>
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
    </AuthLayout>
  );
}
