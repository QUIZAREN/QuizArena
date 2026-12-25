import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Award, BarChart3, CheckCircle2, Eye, TrendingUp } from "lucide-react";

import {
  AttemptSmartGuardSummaryBadge,
  TeacherAttemptReviewDialog,
} from "@/components/qa/attempt-answer-review";
import {
  GroupComparisonChart,
  QuizComparisonChart,
  ScoreEvolutionChart,
} from "@/components/qa/stats-charts";
import {
  PeriodFilterPills,
  StatsEmptyState,
  StatsKpiCard,
  StatsSkeletonGrid,
  buildClassComparisonSeries,
  buildQuizComparisonSeries,
  buildScoreEvolutionSeries,
  filterResultsByPeriod,
  type StatsPeriod,
} from "@/components/qa/stats-ui";
import { Button } from "@/components/ui/button";
import {
  AssessmentTypeBadge,
  Panel,
  SelectField,
  StatusBadge,
  scoreTone,
  statusTone,
} from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import { listTeacherResults, type TeacherResultRow } from "@/lib/api/analytics";
import { listTeacherClasses } from "@/lib/api/classes";
import { useAuth } from "@/lib/auth/auth-context";
import {
  ATTEMPT_STATUS_LABELS,
  formatDateTimeFr,
  percentToOutOfTwenty,
} from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/resultats")({
  head: () =>
    seo(
      "Tableau de bord des résultats",
      "Moyennes, taux de réussite, évolution temporelle et dernières copies.",
    ),
  component: AccueilResultats,
});

function AccueilResultats() {
  const { profile } = useAuth();
  const [period, setPeriod] = useState<StatsPeriod>("all");
  const [selectedClassName, setSelectedClassName] = useState("Toutes mes classes");
  const [selectedQuizTitle, setSelectedQuizTitle] = useState("Tous les quiz");
  const [reviewTarget, setReviewTarget] = useState<TeacherResultRow | null>(null);

  const resultsQuery = useQuery({
    queryKey: ["teacher", "results", profile?.id],
    queryFn: () => listTeacherResults(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const rawResults = resultsQuery.data ?? [];
  const classes = classesQuery.data ?? [];
  const activeClass = classes.find((c) => c.name === selectedClassName) ?? null;
  const classMemberIds = activeClass ? new Set(activeClass.members.map((m) => m.student_id)) : null;

  const quizOptions = [
    "Tous les quiz",
    ...Array.from(new Set(rawResults.map((r) => r.quiz_title))),
  ];

  const periodFiltered = filterResultsByPeriod(rawResults, period);
  const filtered = periodFiltered.filter((r) => {
    if (classMemberIds && !classMemberIds.has(r.student_id)) return false;
    if (selectedQuizTitle !== "Tous les quiz" && r.quiz_title !== selectedQuizTitle) return false;
    return true;
  });

  const submitted = filtered.filter((r) => r.status === "submitted" && r.score_percent !== null);
  const expired = filtered.filter((r) => r.status === "expired");
  const average =
    submitted.length > 0
      ? Math.round(submitted.reduce((s, r) => s + (r.score_percent ?? 0), 0) / submitted.length)
      : 0;
  const passCount = submitted.filter(
    (r) => (r.score_percent ?? 0) >= r.passing_score_percent,
  ).length;
  const passRate = submitted.length > 0 ? Math.round((passCount / submitted.length) * 100) : 0;
  const underFifty = new Set(
    submitted.filter((r) => (r.score_percent ?? 0) < 50).map((r) => r.student_id),
  ).size;

  const evolutionSeries = buildScoreEvolutionSeries(filtered);
  const quizComparisonSeries = buildQuizComparisonSeries(filtered);
  const groupComparisonSeries = buildClassComparisonSeries(classes, periodFiltered);

  return (
    <>
      <TeacherHero
        icon={BarChart3}
        accent="indigo"
        eyebrow="Bilan des évaluations"
        title="Tableau de bord des résultats"
        subtitle="Vue synthétique et interactive calculée en direct depuis vos évaluations Supabase."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              asChild
              size="sm"
              className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
            >
              <Link to="/enseignant/analyses">Analyses et progression</Link>
            </Button>
            <Button asChild size="sm" className="bg-white text-indigo-700 hover:bg-white/90">
              <Link to="/enseignant/resultats-eleves">Résultats des élèves</Link>
            </Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <PeriodFilterPills value={period} onChange={setPeriod} />
        <div className="flex flex-wrap gap-3">
          {classes.length > 0 ? (
            <div className="w-48">
              <SelectField
                id="dash-class-filter"
                label="Classe / groupe"
                value={selectedClassName}
                onValueChange={setSelectedClassName}
                options={["Toutes mes classes", ...classes.map((c) => c.name)]}
              />
            </div>
          ) : null}
          {quizOptions.length > 1 ? (
            <div className="w-52">
              <SelectField
                id="dash-quiz-filter"
                label="Évaluation"
                value={selectedQuizTitle}
                onValueChange={setSelectedQuizTitle}
                options={quizOptions}
              />
            </div>
          ) : null}
        </div>
      </div>

      {resultsQuery.isLoading ? (
        <StatsSkeletonGrid cards={4} />
      ) : resultsQuery.isError ? (
        <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {toFrenchErrorMessage(resultsQuery.error)}
        </p>
      ) : filtered.length === 0 ? (
        <StatsEmptyState
          title="Aucun résultat sur cette sélection"
          description="Aucune copie remise ou expirée ne correspond aux filtres sélectionnés. Élargissez la période ou sélectionnez un autre groupe."
          action={
            period !== "all" ||
            selectedClassName !== "Toutes mes classes" ||
            selectedQuizTitle !== "Tous les quiz" ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setPeriod("all");
                  setSelectedClassName("Toutes mes classes");
                  setSelectedQuizTitle("Tous les quiz");
                }}
              >
                Réinitialiser les filtres
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatsKpiCard
              label="Moyenne des copies"
              numericValue={submitted.length > 0 ? average : null}
              suffix=" %"
              value="—"
              icon={TrendingUp}
              tone="primary"
              trendLabel={
                submitted.length > 0 ? `${percentToOutOfTwenty(average)} / 20` : undefined
              }
              trendTone={average >= 50 ? "success" : "warning"}
              hint={`${submitted.length} copie${submitted.length > 1 ? "s" : ""} notée${submitted.length > 1 ? "s" : ""}`}
              delayMs={0}
            />
            <StatsKpiCard
              label="Taux de réussite"
              numericValue={submitted.length > 0 ? passRate : null}
              suffix=" %"
              value="—"
              icon={Award}
              tone="success"
              hint={`${passCount} copie${passCount > 1 ? "s" : ""} réussie${passCount > 1 ? "s" : ""} selon le seuil`}
              delayMs={60}
            />
            <StatsKpiCard
              label="Copies remises"
              numericValue={submitted.length}
              icon={CheckCircle2}
              tone="primary"
              hint={`${expired.length} expirée${expired.length > 1 ? "s" : ""} (non notées)`}
              delayMs={120}
            />
            <StatsKpiCard
              label="Élèves sous 50 %"
              numericValue={underFifty}
              icon={AlertTriangle}
              tone={underFifty > 0 ? "warning" : "success"}
              hint="Sur au moins une tentative notée"
              delayMs={180}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel
              title="Évolution des moyennes dans le temps"
              className="qa-fade-up qa-card-hover"
            >
              {evolutionSeries.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Aucune copie notée pour tracer la courbe d’évolution.
                </p>
              ) : (
                <ScoreEvolutionChart data={evolutionSeries} />
              )}
            </Panel>

            <Panel
              title={
                groupComparisonSeries.length > 0
                  ? "Comparaison entre classes et groupes"
                  : "Comparaison par évaluation"
              }
              className="qa-fade-up qa-card-hover"
            >
              {groupComparisonSeries.length > 0 ? (
                <GroupComparisonChart data={groupComparisonSeries} />
              ) : quizComparisonSeries.length > 0 ? (
                <QuizComparisonChart data={quizComparisonSeries} />
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Données insuffisantes pour comparer les résultats.
                </p>
              )}
            </Panel>
          </div>

          {groupComparisonSeries.length > 0 && quizComparisonSeries.length > 0 ? (
            <Panel title="Taux de réussite et moyenne par épreuve" className="qa-fade-up">
              <QuizComparisonChart data={quizComparisonSeries} />
            </Panel>
          ) : null}

          <Panel
            title="Dernières tentatives"
            className="qa-fade-up"
            action={
              <Link
                to="/enseignant/resultats-eleves"
                className="text-sm font-medium text-primary-text hover:underline"
              >
                Tout voir
              </Link>
            }
          >
            <ul className="divide-y">
              {filtered.slice(0, 8).map((r) => (
                <li
                  key={r.attempt_id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to="/enseignant/fiche-eleve"
                        search={{ studentId: r.student_id }}
                        className="truncate font-medium hover:text-primary-text hover:underline"
                      >
                        {r.student_name}
                      </Link>
                      <AssessmentTypeBadge type={r.assessment_type} />
                    </div>
                    <p className="truncate text-sm text-muted-foreground">
                      {r.quiz_title} · {formatDateTimeFr(r.submitted_at ?? r.expired_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <AttemptSmartGuardSummaryBadge
                      hasFraudSuspicion={r.has_fraud_suspicion}
                      penalizedCount={r.smartguard_penalized_count}
                    />
                    {r.status === "submitted" && r.score_percent !== null ? (
                      <>
                        <StatusBadge
                          tone={
                            scoreTone(r.score_percent) === "primary"
                              ? "primary"
                              : scoreTone(r.score_percent)
                          }
                        >
                          {r.score_percent} %
                        </StatusBadge>
                        <Button size="sm" variant="outline" onClick={() => setReviewTarget(r)}>
                          <Eye /> Voir la copie
                        </Button>
                      </>
                    ) : (
                      <StatusBadge tone={statusTone(ATTEMPT_STATUS_LABELS[r.status])}>
                        {ATTEMPT_STATUS_LABELS[r.status]}
                      </StatusBadge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}

      <TeacherAttemptReviewDialog
        attemptId={reviewTarget?.attempt_id ?? null}
        studentName={reviewTarget?.student_name ?? ""}
        quizTitle={reviewTarget?.quiz_title ?? ""}
        scorePercent={reviewTarget?.score_percent ?? null}
        open={reviewTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null);
        }}
      />
    </>
  );
}
