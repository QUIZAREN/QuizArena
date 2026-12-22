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
import { resolveStudentQuizAvailability } from "@/lib/domain/assessment";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";
import type { AssessmentType } from "@/lib/supabase/database.types";

export const Route = createFileRoute("/eleve/quiz")({
  head: () =>
    seo("Available Quizzes", "All your revision quizzes, homework assignments, and tests."),
  component: QuizDisponibles,
});

const FILTER_KEYS = ["all", "revision", "devoir", "test"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function QuizDisponibles() {
  const { profile } = useAuth();
  const { dict, format, formatDateTime, formatDuration, formatStatus, formatError } = useI18n();
  const [filter, setFilter] = useState<FilterKey>("all");

  const quizzesQuery = useQuery({
    queryKey: ["student", "quizzes"],
    queryFn: listStudentQuizzes,
    enabled: Boolean(profile?.id),
    refetchInterval: 30_000,
  });

  const allQuizzes = quizzesQuery.data ?? [];
  const serverNowMs = allQuizzes[0] ? new Date(allQuizzes[0].server_now).getTime() : Date.now();
  const quizzes = allQuizzes.filter((q) => filter === "all" || q.assessment_type === filter);

  const filterLabels: Record<FilterKey, string> = {
    all: dict.common.all,
    revision: dict.types.revision,
    devoir: dict.types.devoir,
    test: dict.types.test,
  };
  const labelToKey = new Map<string, FilterKey>(FILTER_KEYS.map((k) => [filterLabels[k], k]));

  const subtitle = `${format(dict.studentQuizzes.subtitle, { count: allQuizzes.length })}${
    profile?.grade_level ? ` · ${profile.grade_level}` : ""
  }`;

  return (
    <>
      <PageHeader title={dict.studentQuizzes.title} subtitle={subtitle} />
      <div className="mb-5">
        <FilterPills
          label={dict.studentQuizzes.filterLabel}
          options={FILTER_KEYS.map((k) => filterLabels[k])}
          value={filterLabels[filter]}
          onChange={(val) => setFilter(labelToKey.get(val) ?? "all")}
        />
      </div>

      {quizzesQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {dict.studentQuizzes.loading}
        </div>
      ) : quizzesQuery.isError ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          {formatError(quizzesQuery.error)}
        </p>
      ) : quizzes.length === 0 ? (
        <p className="rounded-[16px] border bg-card p-8 text-center text-muted-foreground">
          {dict.studentQuizzes.empty}
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((q) => {
            const av = resolveStudentQuizAvailability(q, serverNowMs);
            const timingLine =
              q.assessment_type === "revision"
                ? dict.studentQuizzes.freeNoDeadline
                : q.assessment_type === "devoir"
                  ? `${formatDuration(q.duration_seconds)} · ${format(
                      dict.studentQuizzes.deadlinePrefix,
                      { date: formatDateTime(q.deadline_at) },
                    )}`
                  : format(dict.studentQuizzes.startPrefix, {
                      date: formatDateTime(q.scheduled_start_at),
                    });
            const attemptLine =
              q.assessment_type === "test"
                ? dict.studentQuizzes.testAttemptMeta
                : format(
                    q.max_attempts > 1
                      ? dict.studentDashboard.attemptsMeta
                      : dict.studentDashboard.attemptMetaSingle,
                    { used: q.attempts_used, max: q.max_attempts },
                  );

            return (
              <article
                key={q.id}
                className="flex flex-col rounded-[16px] border bg-card p-6 shadow-[0_4px_16px_-10px_rgba(32,51,84,0.14)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <AssessmentTypeBadge type={q.assessment_type as AssessmentType} />
                  <StatusBadge tone="neutral">{q.subject}</StatusBadge>
                  <StatusBadge tone={statusTone(av.label)}>{formatStatus(av.label)}</StatusBadge>
                </div>
                <h2 className="mt-4 font-semibold">{q.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {q.question_count === 1
                    ? dict.common.questionSingle
                    : format(dict.common.questions, { count: q.question_count })}{" "}
                  · {attemptLine}
                </p>
                <p className="mt-1 mb-5 text-sm text-muted-foreground">{timingLine}</p>
                {q.latest_attempt?.status === "submitted" &&
                q.latest_attempt.score_percent !== null ? (
                  <p className="mb-3 text-sm font-medium text-primary-text">
                    {format(dict.studentQuizzes.lastScoreLine, {
                      score: q.latest_attempt.score_percent,
                      earned: q.latest_attempt.earned_points ?? 0,
                      total: q.latest_attempt.total_points ?? 0,
                    })}
                  </p>
                ) : q.latest_attempt?.status === "expired" ? (
                  <p className="mb-3 text-sm font-medium text-danger-text">
                    {dict.studentQuizzes.expiredNotGraded}
                  </p>
                ) : null}
                <Button
                  asChild
                  variant={av.canStartOrResume ? "default" : "outline"}
                  className="mt-auto w-full"
                >
                  <Link to="/eleve/consignes" search={{ quizId: q.id }}>
                    {av.state === "in_progress"
                      ? dict.studentQuizzes.resume
                      : av.state === "waiting_room"
                        ? dict.studentQuizzes.enterWaitingRoom
                        : av.state === "live"
                          ? dict.studentQuizzes.joinTest
                          : dict.studentQuizzes.viewInstructions}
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
