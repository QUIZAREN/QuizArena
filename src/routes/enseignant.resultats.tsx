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
  PageHeader,
  Panel,
  StatCard,
  StatusBadge,
  scoreTone,
  statusTone,
} from "@/components/qa/kit";
import { listTeacherResults, type TeacherResultRow } from "@/lib/api/analytics";
import { useAuth } from "@/lib/auth/auth-context";
import { ATTEMPT_STATUS_LABELS, formatDateTimeFr } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/resultats")({
  head: () =>
    seo(
      "Tableau de bord des résultats",
      "Moyennes, taux de réussite et dernières copies remises ou expirées.",
    ),
  component: AccueilResultats,
});

function AccueilResultats() {
  const { profile } = useAuth();
  const [reviewTarget, setReviewTarget] = useState<TeacherResultRow | null>(null);
  const resultsQuery = useQuery({
    queryKey: ["teacher", "results", profile?.id],
    queryFn: () => listTeacherResults(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const all = resultsQuery.data ?? [];
  const submitted = all.filter((r) => r.status === "submitted" && r.score_percent !== null);
  const expired = all.filter((r) => r.status === "expired");
  const average =
    submitted.length > 0
      ? Math.round(submitted.reduce((s, r) => s + (r.score_percent ?? 0), 0) / submitted.length)
      : 0;
  const underFifty = new Set(
    submitted.filter((r) => (r.score_percent ?? 0) < 50).map((r) => r.student_id),
  ).size;

  return (
    <>
      <PageHeader
        title="Tableau de bord des résultats"
        subtitle="Vue synthétique des résultats calculés côté serveur à partir de vos évaluations."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/enseignant/analyses">Analyses et progression</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/enseignant/resultats-eleves">Résultats des élèves</Link>
            </Button>
          </div>
        }
      />

      {resultsQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement des résultats…
        </div>
      ) : resultsQuery.isError ? (
        <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {toFrenchErrorMessage(resultsQuery.error)}
        </p>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-3">
            <StatCard
              label="Moyenne des copies notées"
              value={submitted.length > 0 ? `${average} %` : "—"}
              hint={`${submitted.length} copie${submitted.length > 1 ? "s" : ""} remise${submitted.length > 1 ? "s" : ""}`}
            />
            <StatCard
              label="Tentatives expirées"
              value={String(expired.length)}
              hint="Devoirs non remis avant échéance"
            />
            <StatCard
              label="Élèves sous 50 %"
              value={String(underFifty)}
              hint="Sur au moins une tentative notée"
            />
          </div>
          <Panel
            title="Dernières tentatives"
            className="mt-5"
            action={
              <Link
                to="/enseignant/resultats-eleves"
                className="text-sm font-medium text-primary-text hover:underline"
              >
                Tout voir
              </Link>
            }
          >
            {all.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aucune tentative remise ou expirée pour le moment.
              </p>
            ) : (
              <ul className="divide-y">
                {all.slice(0, 8).map((r) => (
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
            )}
          </Panel>
        </>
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
