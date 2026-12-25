import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Activity, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  AssessmentTypeBadge,
  DataTable,
  Panel,
  SelectField,
  StatusBadge,
  statusTone,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import { getQuizMonitoring } from "@/lib/api/analytics";
import { listTeacherQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { ATTEMPT_STATUS_LABELS, formatDateTimeFr } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";

type SuiviSearch = { quizId?: string };

export const Route = createFileRoute("/enseignant/suivi")({
  validateSearch: (search: Record<string, unknown>): SuiviSearch => {
    const quizId = searchText(search["quizId"]);
    return quizId ? { quizId } : {};
  },
  head: () =>
    seo("Suivi des épreuves", "Suivez l’avancement des élèves et les alertes SmartGuard."),
  component: SuiviPage,
});

function SuiviPage() {
  const { profile } = useAuth();
  const { quizId: initialQuizId } = Route.useSearch();
  const [selectedTitle, setSelectedTitle] = useState<string>("");

  const quizzesQuery = useQuery({
    queryKey: ["teacher", "quizzes", profile?.id],
    queryFn: () => listTeacherQuizzes(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const quizzes = quizzesQuery.data ?? [];
  const selectedQuiz =
    quizzes.find((q) => q.id === initialQuizId && !selectedTitle) ??
    quizzes.find((q) => q.title === selectedTitle) ??
    quizzes[0] ??
    null;

  const monitoringQuery = useQuery({
    queryKey: ["teacher", "monitoring", selectedQuiz?.id],
    queryFn: () => getQuizMonitoring(selectedQuiz!.id),
    enabled: Boolean(selectedQuiz?.id),
    refetchInterval: 10_000,
  });

  return (
    <>
      <TeacherHero
        icon={Activity}
        accent="cyan"
        eyebrow="Monitoring temps réel"
        title="Suivi des épreuves"
        subtitle="Suivez l’avancement de vos élèves en direct et les compteurs SmartGuard."
        actions={
          <Button
            size="sm"
            className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
            disabled={!selectedQuiz || monitoringQuery.isFetching}
            onClick={() => void monitoringQuery.refetch()}
          >
            <RefreshCw className={monitoringQuery.isFetching ? "animate-spin" : undefined} />
            Actualiser
          </Button>
        }
      />

      {quizzes.length === 0 ? (
        <Panel>
          <p className="text-muted-foreground">Aucun quiz disponible pour le suivi.</p>
        </Panel>
      ) : (
        <div className="space-y-5">
          <div className="max-w-md">
            <SelectField
              id="quiz-monitor"
              label="Évaluation à suivre"
              value={selectedQuiz?.title ?? ""}
              onValueChange={setSelectedTitle}
              options={quizzes.map((q) => q.title)}
            />
          </div>

          {monitoringQuery.isLoading ? (
            <div className="flex items-center gap-2 py-10 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Chargement du suivi…
            </div>
          ) : monitoringQuery.isError || !monitoringQuery.data ? (
            <p
              role="alert"
              className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
            >
              {toFrenchErrorMessage(monitoringQuery.error)}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <AssessmentTypeBadge type={monitoringQuery.data.assessment_type} />
                {monitoringQuery.data.scheduled_start_at ? (
                  <span>
                    Début synchronisé : {formatDateTimeFr(monitoringQuery.data.scheduled_start_at)}
                  </span>
                ) : null}
                {monitoringQuery.data.deadline_at ? (
                  <span>Date limite : {formatDateTimeFr(monitoringQuery.data.deadline_at)}</span>
                ) : null}
              </div>

              <DataTable minWidth={780}>
                <thead>
                  <tr>
                    <th className={thCls}>Élève</th>
                    <th className={thCls}>Statut</th>
                    <th className={thCls}>Réponses</th>
                    <th className={thCls}>Score</th>
                    <th className={thCls}>SmartGuard (blocages / signaux)</th>
                  </tr>
                </thead>
                <tbody>
                  {monitoringQuery.data.students.map((s) => {
                    const label = ATTEMPT_STATUS_LABELS[s.status];
                    return (
                      <tr key={s.student_id}>
                        <td className={tdCls}>
                          <span className="block font-medium">{s.full_name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {s.grade_level ?? "—"}
                          </span>
                        </td>
                        <td className={tdCls}>
                          <StatusBadge tone={statusTone(label)}>{label}</StatusBadge>
                        </td>
                        <td className={`${tdCls} tabular-nums`}>{s.answered_count}</td>
                        <td className={`${tdCls} tabular-nums`}>
                          {s.status === "submitted" && s.score_percent !== null
                            ? `${s.score_percent} %`
                            : s.status === "expired"
                              ? "Expiré"
                              : "—"}
                        </td>
                        <td className={`${tdCls} text-sm tabular-nums`}>
                          {s.smartguard_preventive_count} / {s.smartguard_behavioral_count}
                        </td>
                      </tr>
                    );
                  })}
                  {monitoringQuery.data.students.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className={`${tdCls} py-10 text-center text-muted-foreground`}
                      >
                        Aucun élève assigné ou participant pour le moment.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </DataTable>
            </>
          )}
        </div>
      )}
    </>
  );
}
