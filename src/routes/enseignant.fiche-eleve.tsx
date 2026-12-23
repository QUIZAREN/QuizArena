import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, Loader2 } from "lucide-react";

import {
  AttemptSmartGuardSummaryBadge,
  TeacherAttemptReviewDialog,
} from "@/components/qa/attempt-answer-review";
import { Button } from "@/components/ui/button";
import {
  AssessmentTypeBadge,
  DataTable,
  PageHeader,
  Panel,
  ProgressBar,
  StatCard,
  StatusBadge,
  scoreTone,
  statusTone,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { getTeacherStudentDetail, type TeacherResultRow } from "@/lib/api/analytics";
import { useAuth } from "@/lib/auth/auth-context";
import {
  ATTEMPT_STATUS_LABELS,
  computeLevelProgress,
  formatDateTimeFr,
  formatDurationSeconds,
} from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";

type FicheSearch = { studentId?: string };

export const Route = createFileRoute("/enseignant/fiche-eleve")({
  validateSearch: (search: Record<string, unknown>): FicheSearch => {
    const studentId = searchText(search["studentId"]);
    return studentId ? { studentId } : {};
  },
  head: () => seo("Fiche d’un élève", "Moyenne, points, niveau et historique d’un élève autorisé."),
  component: FicheEleve,
});

function FicheEleve() {
  const { studentId } = Route.useSearch();
  const { profile } = useAuth();
  const [reviewTarget, setReviewTarget] = useState<TeacherResultRow | null>(null);

  const detailQuery = useQuery({
    queryKey: ["teacher", "student", profile?.id, studentId],
    queryFn: () => getTeacherStudentDetail(profile!.id, studentId!),
    enabled: Boolean(profile?.id && studentId),
  });

  if (!studentId) {
    return (
      <Panel className="max-w-[560px]">
        <h1 className="text-xl font-bold tracking-tight">Aucun élève sélectionné</h1>
        <p className="mt-2 text-muted-foreground">
          Ouvrez la fiche d’un élève depuis la liste des résultats ou du classement.
        </p>
        <Button asChild className="mt-4">
          <Link to="/enseignant/resultats-eleves">Voir les résultats des élèves</Link>
        </Button>
      </Panel>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 py-12 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement de la fiche…
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data?.profile) {
    return (
      <Panel className="max-w-[560px]">
        <p className="text-danger-text">
          {detailQuery.isError
            ? toFrenchErrorMessage(detailQuery.error)
            : "Élève introuvable ou non autorisé pour votre compte enseignant."}
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/enseignant/resultats-eleves">← Retour aux résultats</Link>
        </Button>
      </Panel>
    );
  }

  const student = detailQuery.data.profile;
  const attempts = detailQuery.data.attempts;
  const graded = attempts.filter((a) => a.status === "submitted" && a.score_percent !== null);
  const average =
    graded.length > 0
      ? Math.round(graded.reduce((s, a) => s + (a.score_percent ?? 0), 0) / graded.length)
      : 0;
  const levelInfo = computeLevelProgress(student.total_earned_points);

  return (
    <>
      <PageHeader
        title={student.full_name}
        subtitle={`${student.grade_level ?? "—"} · ${graded.length} tentative${graded.length > 1 ? "s" : ""} notée${graded.length > 1 ? "s" : ""} dans vos quiz`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/enseignant/resultats-eleves">← Résultats des élèves</Link>
          </Button>
        }
      />
      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard
          label="Moyenne (vos quiz)"
          value={graded.length > 0 ? `${average} %` : "—"}
          hint={`${attempts.length} tentative${attempts.length > 1 ? "s" : ""} au total`}
        />
        <StatCard
          label="Points gagnés"
          value={student.total_earned_points.toLocaleString("fr-FR")}
          hint="Cumul des points obtenus"
        />
        <StatCard
          label="Niveau"
          value={String(levelInfo.level)}
          hint={`100 pts / niveau (${levelInfo.pointsInCurrentLevel}/100)`}
        />
      </div>

      <h2 className="mt-8 mb-3 text-base font-semibold">Historique (vos évaluations)</h2>
      <DataTable minWidth={720}>
        <thead>
          <tr>
            <th className={thCls}>Quiz</th>
            <th className={thCls}>Type</th>
            <th className={thCls}>Statut</th>
            <th className={thCls}>Score</th>
            <th className={thCls}>Durée</th>
            <th className={thCls}>Date</th>
            <th className={thCls}>
              <span className="sr-only">Réponses</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {attempts.map((h) => (
            <tr key={h.attempt_id}>
              <td className={`${tdCls} font-medium`}>{h.quiz_title}</td>
              <td className={tdCls}>
                <AssessmentTypeBadge type={h.assessment_type} />
              </td>
              <td className={tdCls}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge tone={statusTone(ATTEMPT_STATUS_LABELS[h.status])}>
                    {ATTEMPT_STATUS_LABELS[h.status]}
                  </StatusBadge>
                  <AttemptSmartGuardSummaryBadge
                    hasFraudSuspicion={h.has_fraud_suspicion}
                    penalizedCount={h.smartguard_penalized_count}
                  />
                </div>
              </td>
              <td className={tdCls}>
                {h.status === "submitted" && h.score_percent !== null ? (
                  <div className="flex items-center gap-3">
                    <span className="w-14 shrink-0 font-medium whitespace-nowrap tabular-nums">
                      {h.score_percent} %
                    </span>
                    <div className="w-24">
                      <ProgressBar
                        value={h.score_percent}
                        tone={scoreTone(h.score_percent)}
                        label={`Score : ${h.quiz_title}`}
                      />
                    </div>
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">Non notée</span>
                )}
              </td>
              <td className={`${tdCls} text-muted-foreground tabular-nums`}>
                {formatDurationSeconds(h.duration_elapsed_seconds)}
              </td>
              <td className={`${tdCls} text-sm text-muted-foreground`}>
                {formatDateTimeFr(h.submitted_at ?? h.expired_at)}
              </td>
              <td className={`${tdCls} text-right`}>
                {h.status === "submitted" ? (
                  <Button size="sm" variant="outline" onClick={() => setReviewTarget(h)}>
                    <Eye /> Voir la copie
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
          {attempts.length === 0 ? (
            <tr>
              <td colSpan={7} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                Aucune tentative enregistrée pour cet élève.
              </td>
            </tr>
          ) : null}
        </tbody>
      </DataTable>

      <TeacherAttemptReviewDialog
        attemptId={reviewTarget?.attempt_id ?? null}
        studentName={student.full_name}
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
