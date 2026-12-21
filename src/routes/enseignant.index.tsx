import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { PageHeader, Panel, StatCard } from "@/components/qa/kit";
import { listTeacherClasses } from "@/lib/api/classes";
import { listTeacherQuestions } from "@/lib/api/questions";
import { listTeacherQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/")({
  head: () =>
    seo("Accueil enseignant", "Vue d’ensemble de vos quiz, classes et banque de questions."),
  component: Accueil,
});

const shortcuts = [
  {
    to: "/enseignant/nouveau-quiz",
    label: "Créer un nouveau quiz",
    hint: "Révision, Devoir ou Test en 3 étapes",
  },
  {
    to: "/enseignant/classes",
    label: "Gérer mes classes et groupes",
    hint: "Inscrire des élèves et cibler vos évaluations",
  },
  {
    to: "/enseignant/importer",
    label: "Importer des questions",
    hint: "Depuis un fichier CSV ou JSON vérifié",
  },
  {
    to: "/enseignant/resultats",
    label: "Voir les résultats",
    hint: "Copies remises, expirées et moyennes réelles",
  },
] as const;

function Accueil() {
  const { profile } = useAuth();
  const quizzesQuery = useQuery({
    queryKey: ["teacher", "quizzes", profile?.id],
    queryFn: () => listTeacherQuizzes(profile!.id),
    enabled: Boolean(profile?.id),
  });
  const questionsQuery = useQuery({
    queryKey: ["teacher", "questions", profile?.id],
    queryFn: () => listTeacherQuestions(profile!.id),
    enabled: Boolean(profile?.id),
  });
  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const quizzes = quizzesQuery.data ?? [];
  const publishedCount = quizzes.filter((q) => q.status === "published").length;
  const draftCount = quizzes.filter((q) => q.status === "draft").length;
  const questionCount = (questionsQuery.data ?? []).length;
  const classCount = (classesQuery.data ?? []).length;
  const firstName = (profile?.full_name ?? "Enseignant").split(" ")[0];

  return (
    <>
      <PageHeader title={`Bonjour, ${firstName}`} subtitle="Voici où en sont vos quiz." />
      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard
          label="Quiz"
          value={String(quizzes.length)}
          hint={`${publishedCount} publié${publishedCount > 1 ? "s" : ""} · ${draftCount} brouillon${draftCount > 1 ? "s" : ""}`}
        />
        <StatCard
          label="Questions dans la banque"
          value={String(questionCount)}
          hint="Réutilisables dans vos quiz"
        />
        <StatCard
          label="Classes et groupes"
          value={String(classCount)}
          hint="Groupes de destinataires"
        />
      </div>
      <Panel title="Raccourcis" className="mt-5">
        <ul className="grid gap-3 sm:grid-cols-2">
          {shortcuts.map((s) => (
            <li key={s.to}>
              <Link
                to={s.to}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[9px] border px-4 py-3 transition-colors hover:border-primary hover:bg-primary-soft/40"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{s.label}</span>
                  <span className="block text-sm text-muted-foreground">{s.hint}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
