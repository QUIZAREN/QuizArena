import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Award, CheckCircle2, TrendingUp } from "lucide-react";

import { PageHeader, Panel, SelectField } from "@/components/qa/kit";
import { QuizComparisonChart, QuizDistributionChart } from "@/components/qa/stats-charts";
import {
  AnimatedProgressBar,
  PeriodFilterPills,
  StatsEmptyState,
  StatsKpiCard,
  StatsSkeletonGrid,
  buildQuizComparisonSeries,
  filterResultsByPeriod,
  type StatsPeriod,
} from "@/components/qa/stats-ui";
import { getQuizAnalytics, listTeacherResults } from "@/lib/api/analytics";
import { listTeacherQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { percentToOutOfTwenty } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/analyses")({
  head: () =>
    seo(
      "Analyses et progression",
      "Répartition des notes sur 20, questions difficiles et progression globale par évaluation.",
    ),
  component: Analyses,
});

function Analyses() {
  const { profile } = useAuth();
  const [selectedTitle, setSelectedTitle] = useState("");
  const [period, setPeriod] = useState<StatsPeriod>("all");

  const quizzesQuery = useQuery({
    queryKey: ["teacher", "quizzes", profile?.id],
    queryFn: () => listTeacherQuizzes(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const quizzes = quizzesQuery.data ?? [];
  const selectedQuiz = quizzes.find((q) => q.title === selectedTitle) ?? quizzes[0] ?? null;

  const analyticsQuery = useQuery({
    queryKey: ["teacher", "analytics", selectedQuiz?.id],
    queryFn: () => getQuizAnalytics(selectedQuiz!.id),
    enabled: Boolean(selectedQuiz?.id),
  });

  const resultsQuery = useQuery({
    queryKey: ["teacher", "results", profile?.id],
    queryFn: () => listTeacherResults(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const periodResults = filterResultsByPeriod(resultsQuery.data ?? [], period);
  const quizComparison = buildQuizComparisonSeries(periodResults);
  const data = analyticsQuery.data;

  return (
    <>
      <PageHeader
        title="Analyses et progression"
        subtitle="Répartition des notes (/20 : 0–9, 10–11, 12–13, 14–15, 16–20), questions difficiles et progression par évaluation."
      />

      {quizzes.length === 0 && !quizzesQuery.isLoading ? (
        <StatsEmptyState
          title="Aucun quiz à analyser"
          description="Créez et publiez votre premier quiz pour visualiser la répartition des notes et les questions difficiles."
        />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-full max-w-md">
              <SelectField
                id="quiz-analytics"
                label="Quiz analysé"
                value={selectedQuiz?.title ?? ""}
                onValueChange={setSelectedTitle}
                options={quizzes.map((q) => q.title)}
              />
            </div>
            <PeriodFilterPills value={period} onChange={setPeriod} />
          </div>

          {analyticsQuery.isLoading ? (
            <StatsSkeletonGrid cards={3} />
          ) : analyticsQuery.isError || !data ? (
            <p
              role="alert"
              className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
            >
              {toFrenchErrorMessage(analyticsQuery.error)}
            </p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <StatsKpiCard
                  label="Copies remises"
                  numericValue={data.submitted_count}
                  icon={CheckCircle2}
                  tone="primary"
                  hint={`${data.expired_count} expirée${data.expired_count > 1 ? "s" : ""} · ${data.in_progress_count} en cours`}
                  delayMs={0}
                />
                <StatsKpiCard
                  label="Moyenne"
                  numericValue={data.submitted_count > 0 ? data.average_score : null}
                  suffix=" %"
                  value="—"
                  icon={TrendingUp}
                  tone="primary"
                  trendLabel={
                    data.submitted_count > 0
                      ? `${percentToOutOfTwenty(data.average_score)} / 20`
                      : undefined
                  }
                  hint={data.submitted_count > 0 ? "Sur les copies remises" : "Aucune copie notée"}
                  delayMs={60}
                />
                <StatsKpiCard
                  label="Taux de réussite"
                  numericValue={data.submitted_count > 0 ? data.pass_rate : null}
                  suffix=" %"
                  value="—"
                  icon={Award}
                  tone="success"
                  hint="Selon le seuil du quiz"
                  delayMs={120}
                />
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title="Répartition des notes (/20)" className="qa-fade-up qa-card-hover">
                  <QuizDistributionChart data={data.distribution} />
                </Panel>

                <Panel title="Questions les plus difficiles" className="qa-fade-up qa-card-hover">
                  {data.question_stats.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucune question associée.</p>
                  ) : (
                    <ul className="space-y-4">
                      {data.question_stats.slice(0, 6).map((h) => (
                        <li key={h.question_id}>
                          <div className="mb-1.5 flex items-baseline justify-between gap-3">
                            <span className="min-w-0 font-medium">{h.prompt}</span>
                            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                              {h.error_rate} % d’erreurs
                            </span>
                          </div>
                          <AnimatedProgressBar
                            value={h.error_rate}
                            tone={h.error_rate >= 60 ? "danger" : "warning"}
                            label={`Taux d’erreurs : ${h.prompt}`}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>

              <Panel
                title="Progression de la classe par évaluation"
                className="qa-fade-up qa-card-hover"
              >
                {quizComparison.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucune copie notée pour comparer la progression sur cette période.
                  </p>
                ) : (
                  <div className="space-y-6">
                    <QuizComparisonChart data={quizComparison} />
                    <ul className="space-y-3 border-t pt-4">
                      {quizComparison.map((qp) => (
                        <li key={qp.quizId}>
                          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 font-medium">{qp.title}</span>
                            <span className="shrink-0 text-muted-foreground tabular-nums">
                              {qp.average} % ({percentToOutOfTwenty(qp.average)}/20) ·{" "}
                              {qp.submittedCount} copie{qp.submittedCount > 1 ? "s" : ""}
                            </span>
                          </div>
                          <AnimatedProgressBar
                            value={qp.average}
                            tone={qp.average >= 50 ? "primary" : "warning"}
                            label={`Moyenne de la classe : ${qp.title}`}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Panel>
            </>
          )}
        </div>
      )}
    </>
  );
}
