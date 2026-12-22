import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { PageHeader, Panel, StatCard } from "@/components/qa/kit";
import { listTeacherClasses } from "@/lib/api/classes";
import { listTeacherQuestions } from "@/lib/api/questions";
import { listTeacherQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/")({
  head: () => seo("Teacher Dashboard", "Overview of your quizzes, classes, and question bank."),
  component: Accueil,
});

function Accueil() {
  const { profile } = useAuth();
  const { dict, format } = useI18n();

  const shortcuts = [
    {
      to: "/enseignant/nouveau-quiz",
      label: dict.teacherDashboard.shortcutNewQuizTitle,
      hint: dict.teacherDashboard.shortcutNewQuizHint,
    },
    {
      to: "/enseignant/classes",
      label: dict.teacherDashboard.shortcutClassesTitle,
      hint: dict.teacherDashboard.shortcutClassesHint,
    },
    {
      to: "/enseignant/importer",
      label: dict.teacherDashboard.shortcutImportTitle,
      hint: dict.teacherDashboard.shortcutImportHint,
    },
    {
      to: "/enseignant/resultats",
      label: dict.teacherDashboard.shortcutResultsTitle,
      hint: dict.teacherDashboard.shortcutResultsHint,
    },
  ] as const;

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
  const firstName = (profile?.full_name ?? dict.roles.teacherSpace).split(" ")[0] ?? "";

  return (
    <>
      <PageHeader
        title={format(dict.teacherDashboard.hello, { name: firstName })}
        subtitle={dict.teacherDashboard.subtitle}
      />
      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard
          label={dict.teacherDashboard.quizzesLabel}
          value={String(quizzes.length)}
          hint={format(dict.teacherDashboard.quizzesHint, {
            published: publishedCount,
            drafts: draftCount,
          })}
        />
        <StatCard
          label={dict.teacherDashboard.questionsLabel}
          value={String(questionCount)}
          hint={dict.teacherDashboard.questionsHint}
        />
        <StatCard
          label={dict.teacherDashboard.classesLabel}
          value={String(classCount)}
          hint={dict.teacherDashboard.classesHint}
        />
      </div>
      <Panel title={dict.teacherDashboard.shortcutsTitle} className="mt-5">
        <ul className="grid gap-3 sm:grid-cols-2">
          {shortcuts.map((s) => (
            <li key={s.to}>
              <Link
                to={s.to}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[12px] border bg-surface-tint-2/40 px-4 py-3 transition-colors hover:border-primary/45 hover:bg-primary-soft/50"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{s.label}</span>
                  <span className="block text-sm text-muted-foreground">{s.hint}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-primary-text" strokeWidth={1.75} />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
