import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, User, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  AttemptSmartGuardSummaryBadge,
  TeacherAttemptReviewDialog,
} from "@/components/qa/attempt-answer-review";
import {
  AnimatedProgressBar,
  PeriodFilterPills,
  StatsEmptyState,
  StatsSkeletonGrid,
  filterResultsByPeriod,
  type StatsPeriod,
} from "@/components/qa/stats-ui";
import {
  AssessmentTypeBadge,
  DataTable,
  SelectField,
  StatusBadge,
  scoreTone,
  statusTone,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import { listTeacherResults, type TeacherResultRow } from "@/lib/api/analytics";
import { useAuth } from "@/lib/auth/auth-context";
import { ATTEMPT_STATUS_LABELS, formatDurationSeconds } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/resultats-eleves")({
  head: () =>
    seo(
      "Résultats des élèves",
      "Score, points gagnés, temps et incidents SmartGuard par tentative.",
    ),
  component: ResultatsEleves,
});

function ResultatsEleves() {
  const { profile } = useAuth();
  const [quizFilter, setQuizFilter] = useState("Tous les quiz");
  const [period, setPeriod] = useState<StatsPeriod>("all");
  const [reviewTarget, setReviewTarget] = useState<TeacherResultRow | null>(null);

  const resultsQuery = useQuery({
    queryKey: ["teacher", "results", profile?.id],
    queryFn: () => listTeacherResults(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const all = resultsQuery.data ?? [];
  const quizOptions = ["Tous les quiz", ...Array.from(new Set(all.map((r) => r.quiz_title)))];
  const rows = filterResultsByPeriod(all, period).filter(
    (r) => quizFilter === "Tous les quiz" || r.quiz_title === quizFilter,
  );

  return (
    <>
      <TeacherHero
        icon={Users}
        accent="cyan"
        eyebrow="Copies & résultats"
        title="Résultats des élèves"
        subtitle={`${rows.length} tentative${rows.length > 1 ? "s" : ""} affichée${rows.length > 1 ? "s" : ""} · Consultez les scores, durées et rapports SmartGuard.`}
      />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-sm">
          <SelectField
            id="filter-quiz"
            label="Filtrer par quiz"
            value={quizFilter}
            onValueChange={setQuizFilter}
            options={quizOptions}
          />
        </div>
        <PeriodFilterPills value={period} onChange={setPeriod} />
      </div>

      {resultsQuery.isLoading ? (
        <StatsSkeletonGrid cards={3} />
      ) : resultsQuery.isError ? (
        <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {toFrenchErrorMessage(resultsQuery.error)}
        </p>
      ) : rows.length === 0 ? (
        <StatsEmptyState
          title="Aucun résultat trouvé"
          description="Aucune tentative ne correspond aux filtres choisis."
        />
      ) : (
        <DataTable minWidth={820}>
          <thead>
            <tr>
              <th className={thCls}>Élève</th>
              <th className={thCls}>Quiz</th>
              <th className={thCls}>Type</th>
              <th className={thCls}>Statut</th>
              <th className={thCls}>Score</th>
              <th className={thCls}>Durée</th>
              <th className={thCls}>SmartGuard</th>
              <th className={thCls}>
                <span className="sr-only">Réponses</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.attempt_id}>
                <td className={tdCls}>
                  <Link
                    to="/enseignant/fiche-eleve"
                    search={{ studentId: r.student_id }}
                    className="font-medium hover:text-primary-text hover:underline"
                  >
                    {r.student_name}
                  </Link>
                </td>
                <td className={`${tdCls} text-muted-foreground`}>{r.quiz_title}</td>
                <td className={tdCls}>
                  <AssessmentTypeBadge type={r.assessment_type} />
                </td>
                <td className={tdCls}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone={statusTone(ATTEMPT_STATUS_LABELS[r.status])}>
                      {ATTEMPT_STATUS_LABELS[r.status]}
                    </StatusBadge>
                    <AttemptSmartGuardSummaryBadge
                      hasFraudSuspicion={r.has_fraud_suspicion}
                      penalizedCount={r.smartguard_penalized_count}
                    />
                  </div>
                </td>
                <td className={tdCls}>
                  {r.status === "submitted" && r.score_percent !== null ? (
                    <div className="flex items-center gap-3">
                      <span className="w-14 shrink-0 font-medium whitespace-nowrap tabular-nums">
                        {r.score_percent} %
                      </span>
                      <div className="w-24">
                        <AnimatedProgressBar
                          value={r.score_percent}
                          tone={scoreTone(r.score_percent)}
                          label={`Score de ${r.student_name}`}
                        />
                      </div>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">Non notée</span>
                  )}
                </td>
                <td className={`${tdCls} text-muted-foreground tabular-nums`}>
                  {formatDurationSeconds(r.duration_elapsed_seconds)}
                </td>
                <td className={`${tdCls} text-sm tabular-nums`}>
                  {r.smartguard_count}
                  {r.smartguard_invalidated_count > 0
                    ? ` (${r.smartguard_invalidated_count} inval.)`
                    : r.smartguard_penalized_count > 0
                      ? ` (${r.smartguard_penalized_count} pénal.)`
                      : ""}
                </td>
                <td className={`${tdCls} text-right`}>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button asChild size="sm" variant="ghost">
                      <Link
                        to="/enseignant/fiche-eleve"
                        search={{ studentId: r.student_id }}
                        aria-label={`Ouvrir la fiche de ${r.student_name}`}
                      >
                        <User /> Fiche
                      </Link>
                    </Button>
                    {r.status === "submitted" ? (
                      <Button size="sm" variant="outline" onClick={() => setReviewTarget(r)}>
                        <Eye /> Voir la copie
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                  Aucun résultat pour le moment.
                </td>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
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
