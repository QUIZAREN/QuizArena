import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import {
  AssessmentTypeBadge,
  PageHeader,
  Panel,
  ProgressBar,
  Ring,
  StatusBadge,
  statusTone,
} from "@/components/qa/kit";
import { listStudentHistory } from "@/lib/api/analytics";
import { listStudentQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import {
  computeLevelProgress,
  formatDateTimeFr,
  resolveStudentQuizAvailability,
} from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/")({
  head: () => seo("Accueil élève", "Votre moyenne, vos points et les quiz à faire."),
  component: AccueilEleve,
});

function AccueilEleve() {
  const { profile } = useAuth();
  const quizzesQuery = useQuery({
    queryKey: ["student", "quizzes"],
    queryFn: listStudentQuizzes,
    enabled: Boolean(profile?.id),
  });
  const historyQuery = useQuery({
    queryKey: ["student", "history", profile?.id],
    queryFn: () => listStudentHistory(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const levelInfo = computeLevelProgress(profile?.total_earned_points ?? 0);
  const gradedAttempts = (historyQuery.data ?? []).filter(
    (h) => h.status === "submitted" && h.score_percent !== null,
  );
  const average =
    gradedAttempts.length > 0
      ? Math.round(
          gradedAttempts.reduce((sum, h) => sum + (h.score_percent ?? 0), 0) /
            gradedAttempts.length,
        )
      : 0;

  const quizzes = quizzesQuery.data ?? [];
  const serverNowMs = quizzes[0] ? new Date(quizzes[0].server_now).getTime() : Date.now();
  const actionableQuizzes = quizzes.filter((q) => {
    const av = resolveStudentQuizAvailability(q, serverNowMs);
    return av.canStartOrResume || av.state === "upcoming";
  });
  const firstName = (profile?.full_name ?? "Élève").split(" ")[0];

  return (
    <>
      <PageHeader
        title={`Bonjour, ${firstName}`}
        subtitle={
          actionableQuizzes.length === 0
            ? "Aucun quiz en attente pour le moment."
            : actionableQuizzes.length === 1
              ? "Un quiz vous attend."
              : `${actionableQuizzes.length} quiz disponibles ou à venir.`
        }
      />
      <Panel>
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
          <Ring value={average} label="Moyenne" />
          <div className="w-full min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xl font-bold tracking-tight">
                {(profile?.total_earned_points ?? 0).toLocaleString("fr-FR")} points
              </p>
              <StatusBadge tone="primary">Niveau {levelInfo.level}</StatusBadge>
            </div>
            <div className="mt-3">
              <ProgressBar
                value={levelInfo.progressPercent}
                label={`Progression vers le niveau ${levelInfo.level + 1}`}
              />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {levelInfo.pointsInCurrentLevel} / 100 points dans ce niveau · encore{" "}
              {levelInfo.pointsToNextLevel} points avant le niveau {levelInfo.level + 1}.
            </p>
          </div>
        </div>
      </Panel>
      <Panel
        title="Quiz à faire"
        className="mt-5"
        action={
          <Link to="/eleve/quiz" className="text-sm font-medium text-primary-text hover:underline">
            Tous les quiz
          </Link>
        }
      >
        {quizzesQuery.isLoading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Chargement de vos quiz…
          </div>
        ) : quizzesQuery.isError ? (
          <p role="alert" className="text-sm text-danger-text">
            {toFrenchErrorMessage(quizzesQuery.error)}
          </p>
        ) : actionableQuizzes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun quiz publié ou assigné à votre compte pour le moment.
          </p>
        ) : (
          <ul className="divide-y">
            {actionableQuizzes.slice(0, 5).map((q) => {
              const av = resolveStudentQuizAvailability(q, serverNowMs);
              const scheduleText =
                q.assessment_type === "test"
                  ? `Prévu le ${formatDateTimeFr(q.scheduled_start_at)}`
                  : q.assessment_type === "devoir"
                    ? `Limite : ${formatDateTimeFr(q.deadline_at)}`
                    : "Accessible librement";
              return (
                <li key={q.id} className="py-3 first:pt-0 last:pb-0">
                  <Link
                    to="/eleve/consignes"
                    search={{ quizId: q.id }}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{q.title}</span>
                        <AssessmentTypeBadge type={q.assessment_type} />
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                        {q.subject} · {q.question_count} questions · {scheduleText}
                      </span>
                    </span>
                    <StatusBadge tone={statusTone(av.label)}>{av.label}</StatusBadge>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
