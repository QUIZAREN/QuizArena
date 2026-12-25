import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Award, Eye, Loader2, TrendingDown, TrendingUp, User } from "lucide-react";

import {
  AttemptSmartGuardSummaryBadge,
  TeacherAttemptReviewDialog,
} from "@/components/qa/attempt-answer-review";
import { StudentEvolutionChart } from "@/components/qa/stats-charts";
import { AnimatedProgressBar, StatsKpiCard } from "@/components/qa/stats-ui";
import { Button } from "@/components/ui/button";
import {
  AssessmentTypeBadge,
  DataTable,
  Panel,
  StatusBadge,
  scoreTone,
  statusTone,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import { getTeacherStudentDetail, type TeacherResultRow } from "@/lib/api/analytics";
import { useAuth } from "@/lib/auth/auth-context";
import {
  ATTEMPT_STATUS_LABELS,
  POINTS_PER_LEVEL,
  computeLevelProgress,
  formatDateTimeFr,
  formatDurationSeconds,
  percentToOutOfTwenty,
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
  const chronologicalGraded = [...graded].sort((a, b) => {
    const ta = new Date(a.submitted_at ?? a.started_at).getTime();
    const tb = new Date(b.submitted_at ?? b.started_at).getTime();
    return ta - tb;
  });

  const average =
    graded.length > 0
      ? Math.round(graded.reduce((s, a) => s + (a.score_percent ?? 0), 0) / graded.length)
      : 0;
  const levelInfo = computeLevelProgress(student.total_earned_points);

  const firstScore = chronologicalGraded[0]?.score_percent ?? null;
  const latestScore = chronologicalGraded[chronologicalGraded.length - 1]?.score_percent ?? null;
  const trendDelta =
    chronologicalGraded.length >= 2 && firstScore !== null && latestScore !== null
      ? latestScore - firstScore
      : null;

  // Compute real subject averages for strengths & weaknesses
  const bySubject = new Map<string, { sum: number; count: number }>();
  for (const a of graded) {
    const subj = a.subject || "Autre";
    const cur = bySubject.get(subj) ?? { sum: 0, count: 0 };
    cur.sum += a.score_percent ?? 0;
    cur.count += 1;
    bySubject.set(subj, cur);
  }
  const subjectStats = Array.from(bySubject.entries())
    .map(([subject, { sum, count }]) => ({
      subject,
      average: Math.round(sum / count),
      count,
    }))
    .sort((a, b) => b.average - a.average);

  const strengths = subjectStats.filter((s) => s.average >= 70);
  const weaknesses = [...subjectStats].reverse().filter((s) => s.average < 60);
  const evolutionChartData = chronologicalGraded.map((a) => {
    const score = a.score_percent ?? 0;
    const d = new Date(a.submitted_at ?? a.started_at);
    const label = Number.isNaN(d.getTime())
      ? a.quiz_title.slice(0, 10)
      : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
    return {
      label,
      quizTitle: a.quiz_title,
      score,
      note20: percentToOutOfTwenty(score),
    };
  });

  return (
    <>
      <TeacherHero
        icon={User}
        accent="indigo"
        eyebrow="Fiche individuelle"
        title={student.full_name}
        subtitle={`${student.grade_level ?? "Niveau non précisé"} · ${graded.length} tentative${graded.length > 1 ? "s" : ""} notée${graded.length > 1 ? "s" : ""} dans vos quiz`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/enseignant/resultats-eleves">← Résultats des élèves</Link>
          </Button>
        }
      />

      {/* Informations générales & progression individuelle */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatsKpiCard
          label="Moyenne (vos quiz)"
          numericValue={graded.length > 0 ? average : null}
          suffix=" %"
          value="—"
          icon={TrendingUp}
          tone="primary"
          trendLabel={graded.length > 0 ? `${percentToOutOfTwenty(average)} / 20` : undefined}
          hint={`${attempts.length} tentative${attempts.length > 1 ? "s" : ""} au total`}
          delayMs={0}
        />
        <StatsKpiCard
          label="Points gagnés"
          numericValue={student.total_earned_points}
          icon={Award}
          tone="success"
          hint="Cumul des points obtenus"
          delayMs={60}
        />
        <StatsKpiCard
          label="Niveau"
          value={`Niveau ${levelInfo.level}`}
          icon={Award}
          tone="primary"
          hint={`${levelInfo.pointsInCurrentLevel} / ${POINTS_PER_LEVEL} pts · encore ${levelInfo.pointsToNextLevel} pts`}
          delayMs={120}
        />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Informations générales & progression" className="qa-fade-up qa-card-hover">
          <dl className="divide-y text-sm">
            <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
              <dt className="text-muted-foreground">Nom complet</dt>
              <dd className="font-medium">{student.full_name}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Adresse e-mail</dt>
              <dd className="font-medium">{student.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Niveau / classe</dt>
              <dd className="font-medium">{student.grade_level ?? "—"}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Inscrit le</dt>
              <dd className="font-medium">{formatDateTimeFr(student.created_at)}</dd>
            </div>
          </dl>
          <div className="mt-4 border-t pt-4">
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <span className="font-medium">Progression vers le niveau {levelInfo.level + 1}</span>
              <span className="text-muted-foreground tabular-nums">
                {levelInfo.pointsInCurrentLevel} / {POINTS_PER_LEVEL} pts
              </span>
            </div>
            <AnimatedProgressBar
              value={levelInfo.progressPercent}
              label={`Progression de ${student.full_name}`}
            />
          </div>
        </Panel>

        <Panel
          title="Évolution des performances"
          className="qa-fade-up qa-card-hover"
          action={
            trendDelta !== null ? (
              <StatusBadge
                tone={trendDelta > 0 ? "success" : trendDelta < 0 ? "danger" : "neutral"}
              >
                {trendDelta > 0 ? (
                  <TrendingUp className="mr-1 size-3.5" />
                ) : trendDelta < 0 ? (
                  <TrendingDown className="mr-1 size-3.5" />
                ) : null}
                {trendDelta > 0
                  ? `+${trendDelta} %`
                  : trendDelta < 0
                    ? `${trendDelta} %`
                    : "Stable"}
              </StatusBadge>
            ) : null
          }
        >
          {evolutionChartData.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune évaluation notée pour tracer l’évolution de cet élève.
            </p>
          ) : (
            <StudentEvolutionChart data={evolutionChartData} />
          )}
        </Panel>
      </div>

      {/* Points forts et points faibles */}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Points forts (≥ 70 %)">
          {strengths.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {graded.length === 0
                ? "Pas encore de données notées."
                : "Aucune matière n’atteint 70 % de moyenne pour le moment."}
            </p>
          ) : (
            <ul className="divide-y">
              {strengths.map((s) => (
                <li
                  key={s.subject}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="font-medium">{s.subject}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.count} évaluation{s.count > 1 ? "s" : ""}
                    </p>
                  </div>
                  <StatusBadge tone="success">{s.average} %</StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Points à renforcer (< 60 %)">
          {weaknesses.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {graded.length === 0
                ? "Pas encore de données notées."
                : "Aucune matière sous 60 % sur vos évaluations."}
            </p>
          ) : (
            <ul className="divide-y">
              {weaknesses.map((s) => (
                <li
                  key={s.subject}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="font-medium">{s.subject}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.count} évaluation{s.count > 1 ? "s" : ""}
                    </p>
                  </div>
                  <StatusBadge tone="danger">{s.average} %</StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <h2 className="mt-8 mb-3 text-base font-semibold">
        Historique des épreuves (vos évaluations)
      </h2>
      <DataTable minWidth={720}>
        <thead>
          <tr>
            <th className={thCls}>Quiz</th>
            <th className={thCls}>Type</th>
            <th className={thCls}>Statut</th>
            <th className={thCls}>Note</th>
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
                    <span className="w-24 shrink-0 font-medium whitespace-nowrap tabular-nums">
                      {h.score_percent} % ({percentToOutOfTwenty(h.score_percent)}/20)
                    </span>
                    <div className="w-20">
                      <AnimatedProgressBar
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
