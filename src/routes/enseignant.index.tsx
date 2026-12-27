import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  FileText,
  Library,
  ListChecks,
  Plus,
  PlusCircle,
  Sparkles,
  Upload,
  UserRound,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { AssessmentTypeBadge, Panel, StatusBadge, statusTone } from "@/components/qa/kit";
import { TeacherHero, TeacherQuickTile, TeacherStatCard } from "@/components/qa/teacher-fx";
import { listTeacherQuestions } from "@/lib/api/questions";
import { listTeacherQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { QUIZ_STATUS_LABELS } from "@/lib/domain/assessment";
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
    hint: "Révision, Devoir ou Test live",
    icon: PlusCircle,
    accent: "indigo",
  },
  {
    to: "/enseignant/emploi-du-temps",
    label: "Emploi du temps des groupes",
    hint: "Planning par groupe et type de quiz",
    icon: CalendarClock,
    accent: "cyan",
    badge: "",
  },
  {
    to: "/enseignant/banque",
    label: "Banque de questions",
    hint: "Organiser et exporter en CSV / JSON",
    icon: Library,
    accent: "emerald",
  },
  {
    to: "/enseignant/importer",
    label: "Importer CSV / JSON",
    hint: "Validation instantanée avant import",
    icon: Upload,
    accent: "amber",
  },
  {
    to: "/enseignant/questions-pretes",
    label: "API Open Trivia DB",
    hint: "Récupérer et importer",
    icon: Sparkles,
    accent: "violet",
  },
  {
    to: "/enseignant/pdf",
    label: "Générer depuis un PDF",
    hint: "crée des questions à partir d’un document PDF",
    icon: FileText,
    accent: "rose",
  },
  {
    to: "/enseignant/resultats",
    label: "Résultats & analyses",
    hint: "Copies remises, moyennes et graphiques",
    icon: BarChart3,
    accent: "indigo",
  },
  {
    to: "/enseignant/profil",
    label: "Mon profil",
    hint: "Consulter et modifier mes informations",
    icon: UserRound,
    accent: "cyan",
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

  const quizzes = quizzesQuery.data ?? [];
  const publishedCount = quizzes.filter((q) => q.status === "published").length;
  const draftCount = quizzes.filter((q) => q.status === "draft").length;
  const publishRate = quizzes.length > 0 ? Math.round((publishedCount / quizzes.length) * 100) : 0;
  const questionCount = (questionsQuery.data ?? []).length;
  const firstName = (profile?.full_name ?? "Enseignant").split(" ")[0];

  return (
    <>
      <TeacherHero
        icon={Sparkles}
        accent="indigo"
        eyebrow="Tableau de bord enseignant"
        title={`Bonjour, ${firstName} !`}
        subtitle="Créez, configurez, animez et publiez vos quiz en quelques clics depuis un espace coloré et dynamique."
        actions={
          <>
            <Button
              asChild
              size="sm"
              className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
            >
              <Link to="/enseignant/emploi-du-temps">
                <CalendarClock className="size-4" /> Emploi du temps
              </Link>
            </Button>
            <Button asChild size="sm" className="bg-white text-indigo-700 shadow-sm hover:bg-white/92">
              <Link to="/enseignant/nouveau-quiz">
                <Plus className="size-4" /> Nouveau quiz
              </Link>
            </Button>
          </>
        }
      />

      <div className="qa-stagger grid gap-4 sm:grid-cols-3">
        <TeacherStatCard
          label="Quiz créés"
          value={String(quizzes.length)}
          hint={`${publishedCount} publié${publishedCount > 1 ? "s" : ""} · ${draftCount} brouillon${draftCount > 1 ? "s" : ""}`}
          icon={ListChecks}
          accent="indigo"
        />
        <TeacherStatCard
          label="Questions en banque"
          value={String(questionCount)}
          hint="Réutilisables dans tous vos quiz"
          icon={Library}
          accent="emerald"
        />
        <TeacherStatCard
          label="Taux de publication"
          value={`${publishRate} %`}
          hint={`${publishedCount} quiz ouvert${publishedCount > 1 ? "s" : ""} aux élèves`}
          icon={CheckCircle2}
          accent="rose"
        />
      </div>

      <Panel title="Actions rapides" className="mt-6">
        <div className="qa-stagger grid gap-3 sm:grid-cols-2">
          {shortcuts.map((s) => (
            <TeacherQuickTile
              key={s.to}
              to={s.to}
              label={s.label}
              hint={s.hint}
              icon={s.icon}
              accent={s.accent}
              badge={"badge" in s ? s.badge : undefined}
            />
          ))}
        </div>
      </Panel>

      <Panel
        title="Vos derniers quiz"
        className="mt-6"
        action={
          <Link
            to="/enseignant/quiz"
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary-text hover:underline"
          >
            Tout gérer <ArrowRight className="size-4" />
          </Link>
        }
      >
        {quizzes.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-dashed bg-muted/25 p-5">
            <p className="text-sm text-muted-foreground">
              Vous n’avez pas encore créé de quiz. Lancez-vous !
            </p>
            <Button asChild size="sm">
              <Link to="/enseignant/nouveau-quiz">
                <Plus className="size-4" /> Créer mon premier quiz
              </Link>
            </Button>
          </div>
        ) : (
          <ul className="divide-y">
            {quizzes.slice(0, 5).map((q) => {
              const statusLabel = QUIZ_STATUS_LABELS[q.status];
              return (
                <li
                  key={q.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] px-2 py-3 transition-colors first:pt-1 last:pb-1 hover:bg-primary-soft/35"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">{q.title}</span>
                      <AssessmentTypeBadge type={q.assessment_type} />
                      <StatusBadge tone={statusTone(statusLabel)}>{statusLabel}</StatusBadge>
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {q.subject} · {q.question_count} question
                      {q.question_count > 1 ? "s" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link to="/enseignant/editeur" search={{ quizId: q.id }}>
                        Questions
                      </Link>
                    </Button>
                    {q.status === "published" ? (
                      <Button asChild size="sm">
                        <Link to="/enseignant/suivi" search={{ quizId: q.id }}>
                          Suivi
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild size="sm" variant="outline">
                        <Link to="/enseignant/nouveau-quiz" search={{ quizId: q.id }}>
                          Configurer
                        </Link>
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
