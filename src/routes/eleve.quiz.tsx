import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  AssessmentTypeBadge,
  FilterPills,
  PageHeader,
  StatusBadge,
  statusTone,
} from "@/components/qa/kit";
import { listStudentQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import {
  ASSESSMENT_TYPE_LABELS,
  formatDateTimeFr,
  formatDurationSeconds,
  resolveStudentQuizAvailability,
} from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/quiz")({
  head: () => seo("Quiz disponibles", "Toutes vos révisions, vos devoirs et vos tests assignés."),
  component: QuizDisponibles,
});

const typeFilters = ["Tous", "Révision", "Devoir", "Test"] as const;

function QuizDisponibles() {
  const { profile } = useAuth();
  const [filter, setFilter] = useState<string>("Tous");

  const quizzesQuery = useQuery({
    queryKey: ["student", "quizzes"],
    queryFn: listStudentQuizzes,
    enabled: Boolean(profile?.id),
    refetchInterval: 30_000,
  });

  const allQuizzes = quizzesQuery.data ?? [];
  const serverNowMs = allQuizzes[0] ? new Date(allQuizzes[0].server_now).getTime() : Date.now();
  const quizzes = allQuizzes.filter(
    (q) => filter === "Tous" || ASSESSMENT_TYPE_LABELS[q.assessment_type] === filter,
  );

  return (
    <>
      <PageHeader
        title="Quiz disponibles"
        subtitle={`${allQuizzes.length} évaluation${allQuizzes.length > 1 ? "s" : ""} accessible${allQuizzes.length > 1 ? "s" : ""}${profile?.grade_level ? ` · ${profile.grade_level}` : ""}`}
      />
      <div className="mb-5">
        <FilterPills
          label="Filtrer par type"
          options={typeFilters}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {quizzesQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement des quiz…
        </div>
      ) : quizzesQuery.isError ? (
        <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {toFrenchErrorMessage(quizzesQuery.error)}
        </p>
      ) : quizzes.length === 0 ? (
        <p className="rounded-[14px] border bg-card p-8 text-center text-muted-foreground">
          Aucune évaluation ne correspond à ce filtre pour le moment.
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((q) => {
            const av = resolveStudentQuizAvailability(q, serverNowMs);
            const timingLine =
              q.assessment_type === "revision"
                ? "Libre · sans échéance"
                : q.assessment_type === "devoir"
                  ? `${formatDurationSeconds(q.duration_seconds)} · jusqu’au ${formatDateTimeFr(q.deadline_at)}`
                  : `Début : ${formatDateTimeFr(q.scheduled_start_at)}`;
            const attemptLine =
              q.assessment_type === "test"
                ? "1 tentative · 25 s / question"
                : `${q.attempts_used} / ${q.max_attempts} tentative${q.max_attempts > 1 ? "s" : ""}`;

            return (
              <article key={q.id} className="flex flex-col rounded-[14px] border bg-card p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <AssessmentTypeBadge type={q.assessment_type} />
                  <StatusBadge tone="neutral">{q.subject}</StatusBadge>
                  <StatusBadge tone={statusTone(av.label)}>{av.label}</StatusBadge>
                </div>
                <h2 className="mt-4 font-semibold">{q.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {q.question_count} questions · {attemptLine}
                </p>
                <p className="mt-1 mb-5 text-sm text-muted-foreground">{timingLine}</p>
                {q.latest_attempt?.status === "submitted" &&
                q.latest_attempt.score_percent !== null ? (
                  <p className="mb-3 text-sm font-medium text-success-text">
                    Dernier score : {q.latest_attempt.score_percent} % (
                    {q.latest_attempt.earned_points ?? 0} / {q.latest_attempt.total_points ?? 0}{" "}
                    pts)
                  </p>
                ) : q.latest_attempt?.status === "expired" ? (
                  <p className="mb-3 text-sm font-medium text-danger-text">
                    Dernière tentative expirée (non notée)
                  </p>
                ) : null}
                <Button
                  asChild
                  variant={av.canStartOrResume ? "default" : "outline"}
                  className="mt-auto w-full"
                >
                  <Link to="/eleve/consignes" search={{ quizId: q.id }}>
                    {av.state === "in_progress"
                      ? "Reprendre"
                      : av.state === "waiting_room"
                        ? "Entrer en salle d’attente"
                        : av.state === "live"
                          ? "Rejoindre le test"
                          : "Voir les consignes"}
                  </Link>
                </Button>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
