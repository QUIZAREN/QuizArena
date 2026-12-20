import { useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { AuthLayout, SelectField, TextField } from "@/components/qa/kit";
import { matieres, niveaux } from "@/data/sample";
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
  const teacher = role === "enseignant";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [choice, setChoice] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <AuthLayout label={teacher ? "Espace enseignant" : "Espace élève"}>
      <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">Créer un compte</h1>
      <p className="mt-1 text-muted-foreground">Quelques informations et vous êtes prêt.</p>
      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (password !== confirm) {
            setError("Les deux mots de passe ne sont pas identiques.");
            return;
          }
          if (!choice) {
            setError(teacher ? "Choisissez votre matière." : "Choisissez votre classe.");
            return;
          }
          void navigate({ to: teacher ? "/enseignant" : "/eleve" });
        }}
      >
        <TextField id="name" label="Nom complet" required autoComplete="name" placeholder={teacher ? "Marie Dupont" : "Chloé Lambert"} />
        <TextField id="email" label="Adresse e-mail" type="email" required autoComplete="email" placeholder="prenom.nom@college-voltaire.fr" />
        {teacher ? (
          <SelectField id="subject" label="Matière enseignée" value={choice} onValueChange={setChoice} options={matieres} placeholder="Choisir une matière" />
        ) : (
          <SelectField id="level" label="Classe / niveau" value={choice} onValueChange={setChoice} options={niveaux} placeholder="Choisir une classe" />
        )}
        <TextField id="password" label="Mot de passe" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <TextField id="confirm" label="Confirmer le mot de passe" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error ? (
          <p role="alert" className="rounded-[9px] bg-danger-soft px-3 py-2 text-sm text-danger-text">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full">
          Créer mon compte
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        Déjà inscrit ?{" "}
        <Link to="/connexion/$role" params={{ role }} className="font-medium text-primary-text hover:underline">
          Se connecter
        </Link>
      </p>
    </AuthLayout>
  );
}
